// One-time setup on a cluster: council, one feed per real tile, demo USDC mint,
// a perp market + LP seed for every tile with a rental yield, and the parlay pool.
//   npx tsx src/bootstrap.ts            (idempotent: skips anything that exists)
import { createMint, getOrCreateAssociatedTokenAccount, mintTo, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { LAMPORTS_PER_SOL, SystemProgram as SP, Transaction } from "@solana/web3.js";
import {
  admin, BN, connection, councilKeys, feedId, loadTiles, log, oracle, pda, perps, predict, PERP_TILES,
  readState, SystemProgram, writeState,
} from "./common";

const exists = async (k: any) => (await connection().getAccountInfo(k)) !== null;

async function main() {
  const conn = connection();
  const state = readState();
  const members = councilKeys();

  // fund council members for tx fees + submission rent
  for (const m of members) {
    const bal = await conn.getBalance(m.publicKey);
    if (bal < 0.05 * LAMPORTS_PER_SOL) {
      const tx = new Transaction().add(SP.transfer({ fromPubkey: admin.publicKey, toPubkey: m.publicKey, lamports: 0.2 * LAMPORTS_PER_SOL }));
      await conn.sendTransaction(tx, [admin]);
    }
  }

  const council = pda.council();
  if (!(await exists(council))) {
    await oracle.methods.initCouncil(members.map((m) => m.publicKey), 3)
      .accountsPartial({ admin: admin.publicKey, council, systemProgram: SystemProgram.programId }).rpc();
    log("council created (3 of 5)");
  }

  const tiles = loadTiles();
  for (const t of tiles) {
    const feed = pda.feed(t.id);
    if (await exists(feed)) continue;
    // monthly data: allow ±5% per round; snapshots (stays) ±25%; stale after 120 days
    const maxMove = t.kind === "stay" ? 2500 : 500;
    await oracle.methods.initFeed(feedId(t.id), new BN(t.value.toString()), t.yield_bps ?? 0, maxMove, new BN(120 * 86400))
      .accountsPartial({ admin: admin.publicKey, council, feed, systemProgram: SystemProgram.programId }).rpc();
    log(`feed ${t.id} = ${t.level} ${t.unit}`);
  }

  // demo USDC (devnet/local only)
  if (!state.usdcMint) {
    const mint = await createMint(conn, admin, admin.publicKey, null, 6);
    state.usdcMint = mint.toBase58();
    writeState(state);
    log(`demo USDC mint ${state.usdcMint}`);
  }
  const { PublicKey } = await import("@solana/web3.js");
  const usdc = new PublicKey(state.usdcMint);
  const adminAta = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, admin.publicKey);
  if (Number(adminAta.amount) < 1_000_000 * 1e6) await mintTo(conn, admin, usdc, adminAta.address, admin, 10_000_000 * 1e6);

  const interval = Number(process.env.FUNDING_INTERVAL_SECS ?? 8 * 3600);
  for (const t of PERP_TILES(tiles)) {
    const feed = pda.feed(t.id);
    const market = pda.market(feed);
    if (!(await exists(market))) {
      await perps.methods.initMarket({
        kappaBps: 10_000, iotaBps: 0, gammaBps: 5, usdcRateBps: 400, skewPremiumBps: 50,
        maxLeverage: 5, oiCapSide: new BN(250_000 * 1e6), fundingIntervalSecs: new BN(interval),
      }).accountsPartial({
        admin: admin.publicKey, feed, usdcMint: usdc, market, vault: pda.vault(market),
        tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
      }).rpc();
      await perps.methods.depositLp(new BN(500_000 * 1e6)).accountsPartial({
        owner: admin.publicKey, market, feed, vault: pda.vault(market), lp: pda.lp(market, admin.publicKey),
        userUsdc: adminAta.address, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
      }).rpc();
      log(`perp ${t.id}: LP $500k, rent yield ${t.yield_bps}bps`);
    }
  }

  const pool = pda.parlayPool(usdc);
  if (!(await exists(pool))) {
    await predict.methods.initParlayPool().accountsPartial({
      admin: admin.publicKey, usdcMint: usdc, pool, vault: pda.parlayVault(pool),
      tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    }).rpc();
    await mintTo(conn, admin, usdc, pda.parlayVault(pool), admin, 200_000 * 1e6);
    log("parlay pool seeded with $200k demo USDC");
  }
  log("bootstrap done");
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
