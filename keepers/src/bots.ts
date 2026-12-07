// Demo traders so markets show activity. THEY ARE BOTS: their pubkeys are written to
// keepers/.state.json → "bots", and the UI must label them. Never count them as users/traction.
//   npx tsx src/bots.ts --once        one round of trades
//   npx tsx src/bots.ts               every BOT_TICK_SECS (default 60)
// Strategies (all use real tile data):
//   momentum   — long tiles whose real YoY > 0, short those < 0
//   contrarian — opposite side of the crowded side (earns the fee waiver)
//   hedger     — shorts the falling metro (an "Owner Shield" style hedge)
// Each bot also buys a prediction share and one bot builds a 2-leg parlay.
import { getOrCreateAssociatedTokenAccount, mintTo, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { LAMPORTS_PER_SOL, SystemProgram as SP, Transaction } from "@solana/web3.js";
import path from "node:path";
import fs from "node:fs";
import {
  admin, BN, connection, cu, Keypair, KEYS_DIR, loadKeypair, loadTiles, log, pda, perps, predict, PERP_TILES,
  PublicKey, readState, sleep, SystemProgram, writeState, openWithin,
} from "./common";

const STRATS = ["momentum", "contrarian", "hedger"] as const;

function botKey(name: string): Keypair {
  fs.mkdirSync(KEYS_DIR, { recursive: true });
  const p = path.join(KEYS_DIR, `bot-${name}.json`);
  if (!fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify([...Keypair.generate().secretKey]));
  return loadKeypair(p);
}

async function fund(bot: Keypair, usdc: PublicKey) {
  const conn = connection();
  if ((await conn.getBalance(bot.publicKey)) < 0.1 * LAMPORTS_PER_SOL) {
    await conn.sendTransaction(new Transaction().add(SP.transfer({ fromPubkey: admin.publicKey, toPubkey: bot.publicKey, lamports: 0.5 * LAMPORTS_PER_SOL })), [admin]);
    await sleep(800);
  }
  const ata = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, bot.publicKey);
  if (Number(ata.amount) < 500 * 1e6) await mintTo(conn, admin, usdc, ata.address, admin, 2_000 * 1e6);
  return ata.address;
}

async function tradePerp(bot: Keypair, ata: PublicKey, tileId: string, isLong: boolean, collateral: number, lev: number) {
  const feed = pda.feed(tileId);
  const market = pda.market(feed);
  const position = pda.pos(market, bot.publicKey, isLong);
  const accts = { owner: bot.publicKey, market, feed, vault: pda.vault(market), position, ownerUsdc: ata, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId };
  if (await connection().getAccountInfo(position)) {
    await perps.methods.closePosition().accountsPartial(accts).signers([bot]).rpc();
    log(`[bot] close ${isLong ? "long" : "short"} ${tileId}`);
  } else {
    const used = await openWithin(lev, (l) => perps.methods.openPosition(isLong, new BN(collateral * 1e6), l).accountsPartial(accts).signers([bot]).rpc());
    log(`[bot] open ${isLong ? "LONG" : "SHORT"} ${tileId} $${collateral} × ${used}${used < lev ? ` (capped from ${lev} by volatility margin)` : ""}`);
  }
}

async function main() {
  const state = readState();
  const usdc = new PublicKey(state.usdcMint);
  const tiles = loadTiles();
  const perpTiles = PERP_TILES(tiles);
  const bots = STRATS.map((s) => ({ s, k: botKey(s) }));
  state.bots = bots.map((b) => b.k.publicKey.toBase58());
  writeState(state);
  const once = process.argv.includes("--once");
  let nonce = Date.now();

  do {
    for (const { s, k } of bots) {
      const ata = await fund(k, usdc);
      try {
        const t = perpTiles[Math.floor(Math.random() * perpTiles.length)];
        if (s === "momentum") await tradePerp(k, ata, t.id, (t.yoy_pct ?? 0) >= 0, 50, 3);
        if (s === "contrarian") {
          const m: any = await perps.account.market.fetch(pda.market(pda.feed(t.id)));
          await tradePerp(k, ata, t.id, Number(m.oiLong) <= Number(m.oiShort), 40, 2);
        }
        if (s === "hedger") {
          const worst = [...perpTiles].sort((a, b) => (a.yoy_pct ?? 0) - (b.yoy_pct ?? 0))[0];
          await tradePerp(k, ata, worst.id, false, 100, 1);
        }
      } catch (e: any) { log(`[bot ${s}] perp skip: ${e.message?.slice(0, 90)}`); }

      // prediction: buy the side that matches the strategy's view on a random open market
      try {
        const open = ((await predict.account.pmMarket.all()) as any[]).filter((m) => !m.account.resolved && Number(m.account.expiryTs) > Date.now() / 1000);
        if (open.length) {
          const m = open[Math.floor(Math.random() * open.length)];
          const yes = s !== "contrarian";
          await predict.methods.buy(yes, new BN(10 * 1e6), new BN(0)).accountsPartial({
            owner: k.publicKey, market: m.publicKey, feed: m.account.feed, vault: m.account.vault, shares: pda.shares(m.publicKey, k.publicKey),
            userUsdc: ata, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
          }).preInstructions([cu()]).signers([k]).rpc();
          const after: any = await predict.account.pmMarket.fetch(m.publicKey);
          log(`[bot] ${yes ? "YES" : "NO"} $10 on ${m.publicKey.toBase58().slice(0, 6)} · d=${after.d.toFixed(2)}`);
        }
        // parlay legs must be on different tiles (audit M4)
        const legs = open.filter((m, i) => open.findIndex((x) => x.account.feed.equals(m.account.feed)) === i).slice(0, 2);
        // at most 3 open parlays per bot: each one reserves pool money until its legs resolve (keepers settle
        // and close them), so an unbounded bot would fill the $200k pool for real users within days
        const openParlays = s === "momentum" ? (await predict.account.parlay.all([{ memcmp: { offset: 8, bytes: k.publicKey.toBase58() } }])).length : 99;
        if (s === "momentum" && legs.length >= 2 && openParlays < 3) {
          const pool = pda.parlayPool(usdc);
          const parlay = PublicKey.findProgramAddressSync([Buffer.from("parlay"), k.publicKey.toBuffer(), new BN(++nonce).toArrayLike(Buffer, "le", 8)], predict.programId)[0];
          await predict.methods.createParlay(new BN(nonce), [true, true], new BN(5 * 1e6)).accountsPartial({
            owner: k.publicKey, pool, vault: pda.parlayVault(pool), parlay, userUsdc: ata,
            tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
          }).remainingAccounts(legs.map((l) => ({ pubkey: l.publicKey, isSigner: false, isWritable: false })))
            .preInstructions([cu()]).signers([k]).rpc();
          const p: any = await predict.account.parlay.fetch(parlay);
          log(`[bot] parlay 2 legs $5 → pays $${Number(p.payout) / 1e6}`);
        }
      } catch (e: any) { log(`[bot ${s}] predict skip: ${e.message?.slice(0, 90)}`); }
    }
    if (!once) await sleep(Number(process.env.BOT_TICK_SECS ?? 60) * 1000);
  } while (!once);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
