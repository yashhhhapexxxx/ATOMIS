// One-time setup on a cluster: council, one feed per real tile, demo USDC mint,
// a perp market + LP seed for every tile with a rental yield, and the parlay pool.
//   npx tsx src/bootstrap.ts            (idempotent: skips anything that exists)
//   BOOTSTRAP_ONLY=oracle npx tsx src/bootstrap.ts   (only the oracle step: mint, council, feeds)
import { createMint, getAccount, getOrCreateAssociatedTokenAccount, mintTo, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { LAMPORTS_PER_SOL, sendAndConfirmTransaction, SystemProgram as SP, Transaction } from "@solana/web3.js";
import {
  admin, BN, CLUSTER, connection, councilKeys, ensureInsurance, feedId, loadTiles, log, MARKET_PARAMS_V2, NO_METHOD_HASH,
  cashRateBps, maxMoveBps, oracle, pda, perps, predict, PERP_TILES, PublicKey, readState, shield, SystemProgram, writeState,
} from "./common";

const exists = async (k: any) => (await connection().getAccountInfo(k)) !== null;

async function main() {
  const conn = connection();
  const state = readState();
  const members = councilKeys(true);

  // demo USDC (devnet/local only). A saved mint that does not exist on this cluster (state file from
  // another cluster or a reset validator) is replaced instead of crashing later. Not when the council
  // already exists on chain: its stake vault, markets and feeds were made with the old mint.
  const councilExists = await exists(pda.council());
  if (state.usdcMint && !(await exists(new (await import("@solana/web3.js")).PublicKey(state.usdcMint)))) {
    if (councilExists) throw new Error(`saved USDC mint ${state.usdcMint} is missing on ${CLUSTER} but the council exists on chain: restore keepers/.state.${CLUSTER}.json, do not recreate the mint`);
    log(`saved USDC mint ${state.usdcMint} not found on ${CLUSTER}: creating a new one`);
    delete state.usdcMint;
  }
  if (!state.usdcMint && councilExists) throw new Error(`no USDC mint in keepers/.state.${CLUSTER}.json but the council exists on ${CLUSTER}: restore the state file (a new mint would not match the on-chain markets)`);
  if (!state.usdcMint) {
    const mint = await createMint(conn, admin, admin.publicKey, null, 6);
    state.usdcMint = mint.toBase58();
    writeState(state);
    log(`demo USDC mint ${state.usdcMint}`);
  }
  const usdc = new PublicKey(state.usdcMint);
  const adminAta = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, admin.publicKey);
  // demo USDC for 200+ perp LP vaults + prediction-market liquidity
  if (Number(adminAta.amount) < 40_000_000 * 1e6) await mintTo(conn, admin, usdc, adminAta.address, admin, 60_000_000 * 1e6);

  // the council stakes this mint (demo USDC here; members register and stake before their first commit)
  const council = pda.council();
  // fund council members for tx fees + submission rent (≤ 0.2 SOL each, only when below 0.05; after the
  // checks above, so a refused run spends nothing)
  for (const m of members) {
    const bal = await conn.getBalance(m.publicKey);
    if (bal < 0.05 * LAMPORTS_PER_SOL) {
      const tx = new Transaction().add(SP.transfer({ fromPubkey: admin.publicKey, toPubkey: m.publicKey, lamports: 0.2 * LAMPORTS_PER_SOL }));
      await sendAndConfirmTransaction(conn, tx, [admin], { commitment: "confirmed" });
    }
  }
  if (!councilExists) {
    await oracle.methods.initCouncil(members.map((m) => m.publicKey), 3)
      .accountsPartial({
        admin: admin.publicKey, council, stakeMint: usdc, vault: pda.councilVault(),
        tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
      }).rpc();
    log("council created (3 of 5)");
  }

  const tiles = loadTiles();
  for (const t of tiles) {
    const feed = pda.feed(t.id);
    if (await exists(feed)) continue;
    // monthly data: allow ±5% per round; snapshots (stays) ±25%; stale after 120 days
    const maxMove = maxMoveBps(t);
    await oracle.methods.initFeed(feedId(t.id), new BN(t.value.toString()), t.yield_bps ?? 0, maxMove, new BN(120 * 86400), NO_METHOD_HASH)
      .accountsPartial({ admin: admin.publicKey, council, feed, systemProgram: SystemProgram.programId }).rpc();
    log(`feed ${t.id} = ${t.level} ${t.unit}`);
  }

  // BOOTSTRAP_ONLY=oracle: stop after the oracle program's setup (mint, council, feeds), before perps/predict/shield
  if (process.env.BOOTSTRAP_ONLY === "oracle") { log(`oracle step done: council + ${tiles.length} feeds`); return; }

  const interval = Number(process.env.FUNDING_INTERVAL_SECS ?? 8 * 3600);
  for (const t of PERP_TILES(tiles)) {
    const feed = pda.feed(t.id);
    const market = pda.market(feed);
    // Liquidity tiers (Parcl lesson: don't spread LP money evenly thin): top-20 metros + US get $500k, others $100k.
    const rank = (t as any).size_rank;
    const big = t.kind === "home" && (t.id === "US-HOME" || rank == null || rank <= 20);
    const lpUsd = big ? 500_000 : 100_000;
    // init and LP deposit are checked separately, so a run that died between them is completed on re-run
    // (a market without LP would reject every trade with LpCapacity)
    if (!(await exists(market))) {
      await perps.methods.initMarket({
        kappaBps: 200, iotaBps: 0, gammaBps: 0, usdcRateBps: cashRateBps(t), skewPremiumBps: 50, // 3.80% = 12-month avg 3-month T-bill; full skew → longs pay ≈11%/yr premium to the pool
        maxLeverage: 5, oiCapSide: new BN((lpUsd / 2) * 1e6), fundingIntervalSecs: new BN(interval),
        ...MARKET_PARAMS_V2,
      }).accountsPartial({
        admin: admin.publicKey, feed, usdcMint: usdc, market, vault: pda.vault(market),
        tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
      }).rpc();
    }
    // insurance fund for liquidations (init_insurance runs once per market; liquidate needs it)
    await ensureInsurance(market, usdc);
    if (!(await exists(pda.lp(market, admin.publicKey)))) {
      await perps.methods.depositLp(new BN(lpUsd * 1e6)).accountsPartial({
        owner: admin.publicKey, market, feed, vault: pda.vault(market), lp: pda.lp(market, admin.publicKey),
        userUsdc: adminAta.address, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
      }).rpc();
      log(`perp ${t.id}: LP $${lpUsd / 1000}k, rent yield ${t.yield_bps}bps`);
    }
  }

  const pool = pda.parlayPool(usdc);
  if (!(await exists(pool))) {
    await predict.methods.initParlayPool().accountsPartial({
      admin: admin.publicKey, usdcMint: usdc, pool, vault: pda.parlayVault(pool),
      tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    }).rpc();
  }
  const pv = await getAccount(conn, pda.parlayVault(pool));
  if (pv.amount === 0n) {
    await mintTo(conn, admin, usdc, pda.parlayVault(pool), admin, 200_000 * 1e6);
    log("parlay pool seeded with $200k demo USDC");
  }
  // Owner Shield: the program needs its config (with the attestor's key) before any owner can attest.
  // The app's dev attestor signs with the admin key (ATTESTOR_KEYPAIR_PATH / FAUCET_KEYPAIR_PATH), so the
  // attestor here is the admin. Idempotent: skipped if the config already exists.
  const shieldConfig = pda.shieldConfig();
  if (!(await connection().getAccountInfo(shieldConfig))) {
    await shield.methods.initConfig(admin.publicKey).accountsPartial({ admin: admin.publicKey, config: shieldConfig, systemProgram: SystemProgram.programId }).rpc();
    log(`shield config created (attestor ${admin.publicKey.toBase58().slice(0, 6)})`);
  } else log("shield config present");
  log("bootstrap done");
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
