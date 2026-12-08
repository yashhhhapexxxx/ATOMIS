// Permissionless keeper loop. Anyone can run it.
//   npx tsx src/keepers.ts            (loops every KEEPER_TICK_SECS, default 30)
// Jobs per tick:
//   1. funding   — crank every perp market whose interval elapsed
//   2. liquidate — any public position with equity < maintenance (liquidate, with the market's insurance accounts);
//                  private positions are attempted with liquidate_private (the program refuses healthy ones)
//   3. leverage  — every LEVERAGE_SYNC_TICKS ticks: sync_leverage_cap for markets whose blocks_shield Opacity exists
//   4. markets   — for every feed, make sure the next-print markets exist; resolve finished ones, return the
//                  unused seed USDC (sweep), void markets whose print can never arrive
//   5. parlays   — settle parlays whose legs are all resolved (pays winners, frees pool reserve, closes the account)
//   6. arbitrage — HOUSE vs RENT bundle gap over ARB_THRESHOLD_BPS: dry-run log by default, trades only with ARB_EXECUTE=1
//   7. payouts   — after resolution, redeem_for every holder: winners are paid to their wallet with no click
import { getAssociatedTokenAddressSync, getOrCreateAssociatedTokenAccount, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  admin, BN, connection, cu, ensureInsurance, loadTiles, log, oracle, pda, perps, predict, PERP_TILES, provider, PublicKey, shield,
  readState, REPLAY_ALLOWED, isReplayFeedId, sleep, SHIELD_PROGRAM_ID, SystemProgram, withFailover,
} from "./common";
import { arbitrage } from "./arbitrage";

const TICK = Number(process.env.KEEPER_TICK_SECS ?? 30);
// sync_leverage_cap reads blocks_shield's Opacity PDA per market: not every tick
const LEVERAGE_SYNC_TICKS = Number(process.env.LEVERAGE_SYNC_TICKS ?? 10);
const VOID_GRACE = 45 * 86400; // = blocks_predict::VOID_GRACE_SECS
// PmMarket.resolved byte offset: 8 disc + 4×32 keys + ref_value 8 + strike 4 + round_target 8 + open 8 + expiry 8
// + l 8 + d 8 + yes_out 8 + no_out 8 + volume 8 = 212 → fetch only unresolved markets ("1" = base58 of 0x00)
const UNRESOLVED = [{ memcmp: { offset: 212, bytes: "1" } }];
// P5: trading must close before the next print is public. Zillow publishes monthly; the release day is
// configurable (ZILLOW_RELEASE_DAY, default 16: monthly data update per zillow.com/research/calendar) and
// trading closes RELEASE_BUFFER_DAYS before it. Markets whose window has already closed are not created.
const RELEASE_DAY = Number(process.env.ZILLOW_RELEASE_DAY ?? 16); // zillow.com/research/calendar: monthly update on the 16th
const RELEASE_BUFFER_DAYS = Number(process.env.RELEASE_BUFFER_DAYS ?? 2);
/** Trading close for the next print: RELEASE_DAY − buffer of the next month strictly after `nowSecs`. */
export function nextCloseTs(nowSecs: number): number {
  const d = new Date(nowSecs * 1000);
  for (let add = 0; add < 3; add++) {
    const close = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + add, RELEASE_DAY - RELEASE_BUFFER_DAYS) / 1000;
    if (close > nowSecs + 86400) return close; // at least one day of trading left
  }
  return nowSecs; // unreachable in practice
}
const STRIKES = [0, 30]; // "up at all?" and "up ≥ 0.3%?"
const RATE = 1_000_000_000n;
const PRICE = 1_000_000n;

const n = (x: any) => BigInt(x.toString());

/** Same math as programs/blocks_perps/src/math.rs */
function markPrice(index: bigint, oiL: bigint, oiS: bigint, skewBps: bigint): bigint {
  const tot = oiL + oiS;
  const skew = tot === 0n ? 0n : ((oiL - oiS) * RATE) / tot;
  return (index * (RATE + (skew * skewBps) / 10_000n)) / RATE;
}
function positionEquity(p: any, m: any, index: bigint) {
  const mark = markPrice(index, n(m.oiLong), n(m.oiShort), n(m.params.skewPremiumBps));
  const size = n(p.size), entry = n(p.entry);
  let pnl = (size * (mark - entry)) / (entry === 0n ? 1n : entry);
  if (!p.isLong) pnl = -pnl;
  let owed = ((n(m.cumFunding) - n(p.cumEntry)) * size) / RATE;
  if (!p.isLong) owed = -owed;
  return { equity: n(p.collateral) + pnl - owed, maint: (size * 1000n) / 10_000n };
}

async function funding(now: number) {
  const markets = await perps.account.market.all();
  for (const { publicKey, account: m } of markets as any[]) {
    if (now - Number(m.lastFundingTs) < Number(m.params.fundingIntervalSecs)) continue;
    try {
      await withFailover("crank", () => perps.methods.crankFunding().accountsPartial({ market: publicKey, feed: m.feed }).rpc());
      const after: any = await perps.account.market.fetch(publicKey);
      log(`funding ${publicKey.toBase58().slice(0, 6)} rate=${Number(after.lastFundingRate) / 1e9}`);
    } catch (e: any) { log(`funding skip: ${e.message?.slice(0, 80)}`); }
  }
}

async function liquidations(keeperUsdc: PublicKey) {
  const markets: any[] = await perps.account.market.all();
  const byKey = new Map(markets.map((x) => [x.publicKey.toBase58(), x.account]));
  const feeds = new Map<string, any>();
  const insured = new Set<string>();
  for (const { publicKey, account: p } of (await perps.account.position.all()) as any[]) {
    const isPrivate = !!p.isPrivate;
    // a private position hides its size on chain: it is only eligible when it has a size bucket
    if (!isPrivate && n(p.size) === 0n) continue;
    if (isPrivate && Number(p.sizeBucket) === 0) continue;
    const m = byKey.get(p.market.toBase58());
    if (!m) continue;
    const fk = m.feed.toBase58();
    if (!feeds.has(fk)) feeds.set(fk, await oracle.account.feed.fetch(m.feed));
    // liquidate / liquidate_private need the market's insurance fund: create it if this market has none yet
    const mk = p.market.toBase58();
    if (!insured.has(mk)) {
      await ensureInsurance(p.market, m.usdcMint).catch((e: any) => log(`init_insurance skip: ${e.message?.slice(0, 80)}`));
      insured.add(mk);
    }
    const accts = {
      keeper: admin.publicKey, market: p.market, feed: m.feed, vault: m.vault, position: publicKey,
      keeperUsdc, tokenProgram: TOKEN_PROGRAM_ID,
      insurance: pda.insurance(p.market), insuranceVault: pda.insVault(p.market),
    };
    if (isPrivate) {
      // the keeper cannot compute equity for a hidden position: let the program decide
      try {
        await perps.methods.liquidatePrivate().accountsPartial(accts).rpc();
        log(`liquidated (private) ${publicKey.toBase58().slice(0, 6)}`);
      } catch (e: any) { /* healthy positions are refused by the program: nothing to do */ }
      continue;
    }
    const { equity, maint } = positionEquity(p, m, n(feeds.get(fk).value));
    if (equity >= maint) continue;
    try {
      await perps.methods.liquidate().accountsPartial(accts).rpc();
      log(`liquidated (partial) ${publicKey.toBase58().slice(0, 6)} equity=${Number(equity) / 1e6}`);
    } catch (e: any) { log(`liquidate skip: ${e.message?.slice(0, 80)}`); }
  }
}

/** sync_leverage_cap for every market whose feed has a blocks_shield Opacity account (permissionless). */
async function leverageCaps() {
  const markets: any[] = await perps.account.market.all();
  if (markets.length === 0) return;
  const opacity = markets.map((x) => pda.opacity(x.account.feed));
  // getMultipleAccounts takes at most 100 keys per request: read in chunks
  const infos: any[] = [];
  try {
    for (let i = 0; i < opacity.length; i += 100) infos.push(...await connection().getMultipleAccountsInfo(opacity.slice(i, i + 100)));
  } catch (e: any) { log(`leverage sync: could not read Opacity accounts: ${e.message?.slice(0, 80)}`); return; }
  for (let i = 0; i < markets.length; i++) {
    if (!infos[i]) continue; // no blocks_shield Opacity for this feed yet: nothing to sync
    const { publicKey, account: m } = markets[i];
    try {
      await perps.methods.syncLeverageCap().accountsPartial({ keeper: admin.publicKey, market: publicKey, opacity: opacity[i] }).rpc();
      log(`leverage cap ${publicKey.toBase58().slice(0, 6)} synced (was ${m.leverageCap})`);
    } catch (e: any) { log(`leverage sync skip: ${e.message?.slice(0, 80)}`); }
  }
}

async function markets(now: number, usdc: PublicKey) {
  const adminAta = (await getOrCreateAssociatedTokenAccount(connection(), admin, usdc, admin.publicKey)).address;
  // resolve
  const feedsByKey = new Map<string, any>(((await oracle.account.feed.all()) as any[]).map((x) => [x.publicKey.toBase58(), x.account]));
  for (const { publicKey, account: m } of (await predict.account.pmMarket.all(UNRESOLVED)) as any[]) {
    if (m.resolved) continue;
    const f: any = feedsByKey.get(m.feed.toBase58());
    if (!f) continue;
    const stalled = Number(f.round) < Number(m.roundTarget) && now >= Number(m.expiryTs) + VOID_GRACE;
    if (Number(f.round) >= Number(m.roundTarget) || stalled) {
      try {
        try {
          await predict.methods.resolve().accountsPartial({ market: publicKey, feed: m.feed }).rpc();
        } catch (e: any) {
          // the target print can never arrive (fell out of history, or feed stalled 45 days past expiry):
          // void → every share redeems at $0.50 instead of being locked forever
          if (!/NotReady/.test(String(e?.message)) || now < Number(m.expiryTs)) throw e;
          await predict.methods.voidMarket().accountsPartial({ market: publicKey, feed: m.feed }).rpc();
          log(`voided ${publicKey.toBase58().slice(0, 6)} (print for round ${m.roundTarget} unavailable)`);
          continue;
        }
        const r: any = await predict.account.pmMarket.fetch(publicKey);
        log(`resolved ${publicKey.toBase58().slice(0, 6)} → ${r.outcomeYes ? "YES" : "NO"}`);
        if (m.creator.equals(admin.publicKey)) {
          // return the seed liquidity not needed to pay winners (winning shares stay fully covered)
          await predict.methods.sweep().accountsPartial({ creator: admin.publicKey, market: publicKey, vault: m.vault, creatorUsdc: adminAta, tokenProgram: TOKEN_PROGRAM_ID }).rpc()
            .catch((e: any) => log(`sweep skip: ${e.message?.slice(0, 80)}`));
        }
      } catch (e: any) { log(`resolve skip: ${e.message?.slice(0, 80)}`); }
    }
  }
  // create next-print markets for every tile with a monthly series
  // which next-print markets are missing? one batched RPC call per 100 accounts instead of one call each
  const wanted: { feed: any; id: string; round: number; strike: number; pm: PublicKey }[] = [];
  for (const { publicKey: feed, account: f } of (await oracle.account.feed.all()) as any[]) {
    const id = Buffer.from(f.id).toString("utf8").replace(/\0+$/, "");
    if (id.endsWith("-STAY") || f.paused) continue;
    // replay feeds (R<tag>:<tile>) get their markets only on localnet (publish.ts refuses --replay elsewhere)
    if (!REPLAY_ALLOWED && isReplayFeedId(id)) continue;
    const round = Number(f.round) + 1;
    for (const strike of STRIKES) wanted.push({ feed, id, round, strike, pm: pda.pm(feed, round, strike) });
  }
  const exists = new Set<string>();
  for (let i = 0; i < wanted.length; i += 100) {
    const infos = await connection().getMultipleAccountsInfo(wanted.slice(i, i + 100).map((w) => w.pm));
    infos.forEach((info, j) => { if (info) exists.add(wanted[i + j].pm.toBase58()); });
  }
  for (const { feed, id, round, strike, pm } of wanted) {
    {
      const t = { id };
      if (exists.has(pm.toBase58())) continue;
      // the snapshot above can be stale: a publish running alongside the keepers may have moved the feed on.
      // create_market requires round_target > feed.round (BadParams otherwise), so skip and let the next tick
      // create the market for the current round.
      const liveRound = Number(((await oracle.account.feed.fetch(feed)) as any).round) + 1;
      if (liveRound !== round) continue;
      const close = nextCloseTs(now);
      try {
        await predict.methods
          .createMarket(new BN(round), strike, new BN(close), new BN(2_000), 5_000)
          .accountsPartial({
            creator: admin.publicKey, feed, usdcMint: usdc, market: pm, vault: pda.pmVault(pm), creatorUsdc: adminAta,
            tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
          })
          .preInstructions([cu()])
          .rpc();
        log(`market ${t.id} round ${round}: "≥ ${strike / 100}% vs current value?"`);
      } catch (e: any) { log(`create skip ${t.id}: ${e.message?.slice(0, 80)}`); }
    }
  }
}

async function parlays() {
  const all: any[] = await predict.account.parlay.all();
  for (const { publicKey, account: pl } of all) {
    if (pl.settled) continue;
    const legs: PublicKey[] = pl.legs.slice(0, pl.n);
    const ms: any[] = await predict.account.pmMarket.fetchMultiple(legs);
    if (ms.some((m) => !m || !m.resolved)) continue;
    const pool = pda.parlayPool(ms[0].usdcMint);
    try {
      await predict.methods.settleParlay().accountsPartial({
        pool, vault: pda.parlayVault(pool), parlay: publicKey, owner: pl.owner,
        ownerUsdc: getAssociatedTokenAddressSync(ms[0].usdcMint, pl.owner, true), tokenProgram: TOKEN_PROGRAM_ID,
      }).remainingAccounts(legs.map((pubkey) => ({ pubkey, isSigner: false, isWritable: false }))).rpc();
      log(`parlay ${publicKey.toBase58().slice(0, 6)} settled`);
    } catch (e: any) { log(`parlay skip: ${e.message?.slice(0, 80)}`); }
  }
}

// a long-running keeper must survive a stray rejected promise (e.g. a websocket error inside web3.js)
process.on("unhandledRejection", (e: any) => log(`unhandled: ${String(e?.message ?? e).slice(0, 120)}`));

async function royalties() {
  // Route each market's accrued taker fees into blocks_shield's royalty pool for the current epoch.
  const markets: any[] = await perps.account.market.all();
  const epoch = Math.floor(Date.now() / 1000 / (30 * 86400));
  for (const { publicKey, account: m } of markets) {
    if (Number(m.feesAccrued.toString()) < 1_000) continue; // skip dust (routing rounds to 20% anyway)
    const feed = m.feed as PublicKey;
    if (!(await connection().getAccountInfo(pda.royaltyOut(publicKey)))) {
      try {
        await perps.methods.initRoyaltyOut().accountsPartial({
          admin: admin.publicKey, market: publicKey, usdcMint: m.usdcMint, royaltyFunder: pda.royaltyFunder(publicKey),
          royaltyOut: pda.royaltyOut(publicKey), tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
        }).rpc();
        log(`royalty account created for ${publicKey.toBase58().slice(0, 6)}`);
      } catch (e: any) { log(`init royalty skip: ${e.message?.slice(0, 80)}`); continue; }
    }
    if (!(await connection().getAccountInfo(pda.royaltyPool(feed)))) {
      try {
        await shield.methods.initRoyaltyPool().accountsPartial({
          payer: admin.publicKey, feed, market: publicKey, usdcMint: m.usdcMint, pool: pda.royaltyPool(feed),
          vault: pda.royaltyVault(feed), tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
        }).rpc();
        log(`royalty pool created for ${feed.toBase58().slice(0, 6)}`);
      } catch (e: any) { log(`init royalty pool skip: ${e.message?.slice(0, 80)}`); continue; }
    }
    const accts = {
      payer: admin.publicKey, market: publicKey, vault: m.vault, royaltyFunder: pda.royaltyFunder(publicKey),
      royaltyOut: pda.royaltyOut(publicKey), feed, pool: pda.royaltyPool(feed), royaltyVault: pda.royaltyVault(feed),
      epochTotals: pda.epochTotals(feed, epoch), shieldProgram: SHIELD_PROGRAM_ID, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    };
    try {
      await perps.methods.routeRoyalties().accountsPartial(accts).rpc();
      log(`royalties routed for ${publicKey.toBase58().slice(0, 6)} (epoch ${epoch})`);
    } catch (e: any) { log(`royalty skip: ${e.message?.slice(0, 80)}`); }
  }
}

/** Permissionless payouts: after resolution, redeem_for pays each holder's USDC to their own wallet. Up to 5 ix per tx. */
async function payouts() {
  const resolved: any[] = await predict.account.pmMarket.all([{ memcmp: { offset: 212, bytes: "2" } }]); // resolved == true
  for (const { publicKey: market, account: m } of resolved) {
    const holders: any[] = await predict.account.userShares.all([{ memcmp: { offset: 40, bytes: market.toBase58() } }]);
    const ixs: TransactionInstruction[] = [];
    const flush = async () => {
      if (ixs.length === 0) return;
      const batch = ixs.splice(0);
      try {
        await withFailover("payout", () => provider.sendAndConfirm(new Transaction().add(cu(), ...batch)));
        log(`paid ${batch.length} holder(s) in market ${market.toBase58().slice(0, 6)}`);
      } catch (e: any) { log(`payout skip: ${e.message?.slice(0, 80)}`); }
    };
    for (const { account: s } of holders) {
      const owner: PublicKey = s.owner;
      const ownerUsdc = getAssociatedTokenAddressSync(m.usdcMint, owner);
      // never create the holder's token account at their expense: skip and log instead
      if (!(await connection().getAccountInfo(ownerUsdc))) { log(`payout skip ${owner.toBase58().slice(0, 6)}: no USDC account`); continue; }
      ixs.push(await predict.methods.redeemFor().accountsPartial({
        owner, market, vault: m.vault, shares: pda.shares(market, owner), ownerUsdc, tokenProgram: TOKEN_PROGRAM_ID,
      }).instruction());
      if (ixs.length === 5) await flush();
    }
    await flush();
  }
}

async function main() {
  const state = readState();
  if (!state.usdcMint) throw new Error("run bootstrap first");
  const usdc = new PublicKey(state.usdcMint);
  const keeperUsdc = (await getOrCreateAssociatedTokenAccount(connection(), admin, usdc, admin.publicKey)).address;
  const once = process.argv.includes("--once");
  let tick = 0;
  log(`keepers up · tick ${TICK}s · ${PERP_TILES(loadTiles()).length} perp tiles`);
  do {
    const now = Math.floor(Date.now() / 1000);
    const syncLeverage = tick++ % LEVERAGE_SYNC_TICKS === 0;
    const jobs: [string, () => Promise<unknown>][] = [
      ["funding", () => funding(now)],
      ["liquidations", () => liquidations(keeperUsdc)],
      ["leverage", () => (syncLeverage ? leverageCaps() : Promise.resolve())],
      ["markets", () => markets(now, usdc)],
      ["payouts", () => payouts()],
      ["parlays", () => parlays()],
      ["royalties", () => royalties()],
      ["arbitrage", () => arbitrage()],
    ];
    for (const [name, job] of jobs) {
      try { await job(); } catch (e: any) { log(`${name} error: ${e.message?.slice(0, 120)}`); }
    }
    if (!once) await sleep(TICK * 1000);
  } while (!once);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
