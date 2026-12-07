// Scripted scenario used for testing and the demo video:
//   "Austin 2022–23, real Zillow data": a 5x long gets liquidated, a homeowner's 1x short hedge profits,
//   and the "Austin up ≥ 0% next month?" market resolves NO.
//   1) npx tsx src/publish.ts --replay AUSTIN-HOME --from 2022-06 --steps 1     (creates R:AUSTIN-HOME at Jun 2022)
//   2) npx tsx src/scenario.ts open       (opens positions + buys YES)
//   3) npx tsx src/publish.ts --replay AUSTIN-HOME --from 2022-06 --steps 10 --every 2   while keepers run
//   4) npx tsx src/scenario.ts report
import { getOrCreateAssociatedTokenAccount, mintTo, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { LAMPORTS_PER_SOL, SystemProgram as SP, Transaction } from "@solana/web3.js";
import fs from "node:fs";
import path from "node:path";
import { admin, BN, connection, cu, Keypair, KEYS_DIR, loadKeypair, log, oracle, pda, perps, predict, PublicKey, readState, sleep, SystemProgram, openWithin } from "./common";

const RID = "R:AUSTIN-HOME";

function key(name: string) {
  fs.mkdirSync(KEYS_DIR, { recursive: true });
  const p = path.join(KEYS_DIR, `scenario-${name}.json`);
  if (!fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify([...Keypair.generate().secretKey]));
  return loadKeypair(p);
}

async function setup(k: Keypair, usdc: PublicKey) {
  const conn = connection();
  if ((await conn.getBalance(k.publicKey)) < 0.1 * LAMPORTS_PER_SOL) {
    await conn.sendTransaction(new Transaction().add(SP.transfer({ fromPubkey: admin.publicKey, toPubkey: k.publicKey, lamports: 0.5 * LAMPORTS_PER_SOL })), [admin]);
    await sleep(800);
  }
  const ata = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, k.publicKey);
  if (Number(ata.amount) < 1000 * 1e6) await mintTo(conn, admin, usdc, ata.address, admin, 1_000 * 1e6);
  return ata.address;
}

async function open() {
  const usdc = new PublicKey(readState().usdcMint);
  const feed = pda.feed(RID);
  const market = pda.market(feed);
  const degen = key("degen"), owner = key("homeowner");
  for (const [k, isLong, coll, lev] of [[degen, true, 100, 5], [owner, false, 200, 1]] as const) {
    const ata = await setup(k, usdc);
    // re-run (rehearsal → live demo): clear the previous run's position first, or open_position's init fails
    const pos = pda.pos(market, k.publicKey, isLong);
    const prev: any = await perps.account.position.fetchNullable(pos);
    if (prev && Number(prev.size) > 0) {
      await perps.methods.closePosition().accountsPartial({ owner: k.publicKey, market, feed, vault: pda.vault(market), position: pos, ownerUsdc: ata, tokenProgram: TOKEN_PROGRAM_ID })
        .signers([k]).rpc();
    } else if (prev) {
      await perps.methods.reapPosition().accountsPartial({ owner: k.publicKey, position: pos }).signers([k]).rpc();
    }
    const used = await openWithin(lev, (l) => perps.methods.openPosition(isLong, new BN(coll * 1e6), l).accountsPartial({
      owner: k.publicKey, market, feed, vault: pda.vault(market), position: pda.pos(market, k.publicKey, isLong), ownerUsdc: ata,
      tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    }).signers([k]).rpc());
    log(`${isLong ? "degen LONG" : "homeowner SHORT"} $${coll} × ${used}${used < lev ? ` (capped from ${lev} by volatility margin)` : ""} on ${RID}`);
  }
  // degen also bets YES on "Austin ≥ 0% next month" (created by keepers for the replay feed)
  const f: any = await oracle.account.feed.fetch(feed);
  const pm = pda.pm(feed, Number(f.round) + 1, 0);
  if (await connection().getAccountInfo(pm)) {
    const ata = await setup(degen, usdc);
    const m: any = await predict.account.pmMarket.fetch(pm);
    await predict.methods.buy(true, new BN(20 * 1e6), new BN(0)).accountsPartial({
      owner: degen.publicKey, market: pm, feed, vault: m.vault, shares: pda.shares(pm, degen.publicKey), userUsdc: ata,
      tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    }).preInstructions([cu()]).signers([degen]).rpc();
    log("degen buys YES $20 on 'Austin up next month?'");
  } else log("no next-round market yet — run keepers once first");
}

async function report() {
  const feed = pda.feed(RID);
  const f: any = await oracle.account.feed.fetch(feed);
  log(`${RID} round ${f.round} value $${(Number(f.value) / 1e6).toFixed(0)} yield ${f.yieldBps}bps`);
  const market = pda.market(feed);
  for (const [name, isLong] of [["degen", true], ["homeowner", false]] as const) {
    const k = key(name);
    const p: any = await perps.account.position.fetch(pda.pos(market, k.publicKey, isLong)).catch(() => null);
    log(`${name}: ${p ? `size $${Number(p.size) / 1e6} collateral $${(Number(p.collateral) / 1e6).toFixed(2)} entry ${Number(p.entry) / 1e6}` : "closed"}`);
  }
  for (const { publicKey, account: m } of (await predict.account.pmMarket.all()) as any[]) {
    if (!m.feed.equals(feed)) continue;
    log(`market round ${m.roundTarget} strike ${m.strikeBps}bps: ${m.resolved ? (m.outcomeYes ? "YES" : "NO") : "open"} ${publicKey.toBase58().slice(0, 6)}`);
  }
}

(process.argv[2] === "open" ? open() : report()).then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
