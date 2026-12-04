// Permissionless keeper loop. Anyone can run it.
//   npx tsx src/keepers.ts            (loops every KEEPER_TICK_SECS, default 15)
// Jobs per tick:
//   1. funding   — crank every perp market whose interval elapsed
//   2. liquidate — any position with equity < 10% maintenance
//   3. markets   — for every feed, make sure the next-print markets exist; resolve finished ones
import { getOrCreateAssociatedTokenAccount, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import {
  admin, BN, connection, cu, loadTiles, log, oracle, pda, perps, predict, PERP_TILES, PublicKey,
  readState, sleep, SystemProgram, withFailover,
} from "./common";

const TICK = Number(process.env.KEEPER_TICK_SECS ?? 15);
const MARKET_WINDOW = Number(process.env.MARKET_WINDOW_SECS ?? 25 * 86400); // trading closes before the next print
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
  for (const { publicKey, account: p } of (await perps.account.position.all()) as any[]) {
    if (n(p.size) === 0n) continue;
    const m = byKey.get(p.market.toBase58());
    if (!m) continue;
    const fk = m.feed.toBase58();
    if (!feeds.has(fk)) feeds.set(fk, await oracle.account.feed.fetch(m.feed));
    const { equity, maint } = positionEquity(p, m, n(feeds.get(fk).value));
    if (equity >= maint) continue;
    try {
      await perps.methods.liquidate().accountsPartial({
        keeper: admin.publicKey, market: p.market, feed: m.feed, vault: m.vault, position: publicKey,
        keeperUsdc, tokenProgram: TOKEN_PROGRAM_ID,
      }).rpc();
      log(`liquidated (partial) ${publicKey.toBase58().slice(0, 6)} equity=${Number(equity) / 1e6}`);
    } catch (e: any) { log(`liquidate skip: ${e.message?.slice(0, 80)}`); }
  }
}

async function markets(now: number, usdc: PublicKey) {
  const adminAta = (await getOrCreateAssociatedTokenAccount(connection(), admin, usdc, admin.publicKey)).address;
  // resolve
  for (const { publicKey, account: m } of (await predict.account.pmMarket.all()) as any[]) {
    if (m.resolved) continue;
    const f: any = await oracle.account.feed.fetch(m.feed);
    if (Number(f.round) >= Number(m.roundTarget) && !f.paused) {
      try {
        await predict.methods.resolve().accountsPartial({ market: publicKey, feed: m.feed }).rpc();
        const r: any = await predict.account.pmMarket.fetch(publicKey);
        log(`resolved ${publicKey.toBase58().slice(0, 6)} → ${r.outcomeYes ? "YES" : "NO"}`);
      } catch (e: any) { log(`resolve skip: ${e.message?.slice(0, 80)}`); }
    }
  }
  // create next-print markets for every tile with a monthly series
  for (const { publicKey: feed, account: f } of (await oracle.account.feed.all()) as any[]) {
    const id = Buffer.from(f.id).toString("utf8").replace(/\0+$/, "");
    if (id.endsWith("-STAY") || f.paused) continue;
    const t = { id, as_of: new Date(Number(f.asOf) * 1000).toISOString().slice(0, 10) };
    const round = Number(f.round) + 1;
    for (const strike of STRIKES) {
      const pm = pda.pm(feed, round, strike);
      if (await connection().getAccountInfo(pm)) continue;
      try {
        await predict.methods
          .createMarket(new BN(round), strike, new BN(now + MARKET_WINDOW), new BN(2_000), 5_000)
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

async function main() {
  const state = readState();
  if (!state.usdcMint) throw new Error("run bootstrap first");
  const usdc = new PublicKey(state.usdcMint);
  const keeperUsdc = (await getOrCreateAssociatedTokenAccount(connection(), admin, usdc, admin.publicKey)).address;
  const once = process.argv.includes("--once");
  log(`keepers up · tick ${TICK}s · ${PERP_TILES(loadTiles()).length} perp tiles`);
  do {
    const now = Math.floor(Date.now() / 1000);
    for (const [name, job] of [["funding", () => funding(now)], ["liquidations", () => liquidations(keeperUsdc)], ["markets", () => markets(now, usdc)]] as const) {
      try { await job(); } catch (e: any) { log(`${name} error: ${e.message?.slice(0, 120)}`); }
    }
    if (!once) await sleep(TICK * 1000);
  } while (!once);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
