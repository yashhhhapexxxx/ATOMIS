// Council publisher: commit → reveal → finalize for each tile.
//   npx tsx src/publish.ts                       # LIVE: latest real values from indexer/out/tiles.json
//   npx tsx src/publish.ts --replay MIAMI-HOME --from 2006-01 --steps 24 --every 10
//        REPLAY: real historical months, one oracle round every N seconds (labelled REPLAY in the UI)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getOrCreateAssociatedTokenAccount, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { admin, BN, connection, councilKeys, feedId, HISTORY_DIR, loadTiles, log, oracle, pda, perps, PublicKey, readState, sleep, sourceSha, SystemProgram, withFailover } from "./common";

const THRESHOLD = 3;

function hashCommit(value: bigint, yieldBps: number, sha: number[], salt: Buffer, member: PublicKey): number[] {
  const v = Buffer.alloc(8); v.writeBigUInt64LE(value);
  const y = Buffer.alloc(4); y.writeUInt32LE(yieldBps);
  return [...crypto.createHash("sha256").update(Buffer.concat([v, y, Buffer.from(sha), salt, member.toBuffer()])).digest()];
}

export async function publishRound(tile: string, value: bigint, yieldBps: number, sha: number[]) {
  const feed = pda.feed(tile);
  const council = pda.council();
  const f: any = await withFailover("fetch feed", () => oracle.account.feed.fetch(feed));
  const round = Number(f.round) + 1;
  const members = councilKeys().slice(0, THRESHOLD);
  const salts = members.map(() => crypto.randomBytes(32));

  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    await withFailover("commit", () => oracle.methods
      .commit(new BN(round), hashCommit(value, yieldBps, sha, salts[i], m.publicKey))
      .accountsPartial({ member: m.publicKey, council, feed, submission: pda.sub(feed, round, m.publicKey), systemProgram: SystemProgram.programId })
      .signers([m]).rpc());
  }
  await sleep(800); // reveal must land in a later slot than the commit
  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    await withFailover("reveal", () => oracle.methods
      .reveal(new BN(round), new BN(value.toString()), yieldBps, sha, [...salts[i]])
      .accountsPartial({ member: m.publicKey, council, feed, submission: pda.sub(feed, round, m.publicKey) })
      .signers([m]).rpc());
  }
  await withFailover("finalize", () => oracle.methods.finalize(new BN(round))
    .accountsPartial({ council, feed })
    .remainingAccounts(members.map((m) => ({ pubkey: pda.sub(feed, round, m.publicKey), isSigner: false, isWritable: false })))
    .rpc());
  const after: any = await oracle.account.feed.fetch(feed);
  log(`${tile} round ${round}: value=${Number(after.value) / 1e6} yield=${after.yield_bps ?? after.yieldBps}bps paused=${after.paused}`);
  return after;
}

async function live() {
  for (const t of loadTiles()) {
    // audit K1: a new round = a new print. Never republish the same data: markets would resolve on nothing new.
    const f: any = await oracle.account.feed.fetch(pda.feed(t.id)).catch(() => null);
    const sha = sourceSha(t);
    if (f && Number(f.round) > 0 && BigInt(f.value.toString()) === BigInt(t.value) && Number(f.yieldBps) === (t.yield_bps ?? 0) && Buffer.from(f.sourceSha).equals(Buffer.from(sha))) {
      log(`${t.id}: unchanged since round ${f.round} (${t.as_of}) — skip`);
      continue;
    }
    await publishRound(t.id, BigInt(t.value), t.yield_bps ?? 0, sha);
  }
}

async function replay(tile: string, from: string, steps: number, everySec: number) {
  const hist: { d: string; v: number; yield_bps?: number | null }[] = JSON.parse(fs.readFileSync(path.join(HISTORY_DIR, `${tile}.json`), "utf8"));
  const start = hist.findIndex((h) => h.d >= from);
  if (start < 0) throw new Error(`no history for ${tile} from ${from}`);
  // REPLAY runs on its own feed "R:<tile>" so live feeds keep their real latest value.
  const rid = `R:${tile}`.slice(0, 16);
  await ensureReplayFeed(rid, hist[start]);
  log(`REPLAY ${rid}: ${hist[start].d} → ${hist[Math.min(start + steps - 1, hist.length - 1)].d} (real data)`);
  for (let i = start + 1; i < Math.min(start + steps, hist.length); i++) {
    const h = hist[i];
    const sha = [...Buffer.from(crypto.createHash("sha256").update(`${tile}:${h.d}:${h.v}`).digest())];
    log(`REPLAY month ${h.d}`);
    await publishRound(rid, BigInt(Math.round(h.v * 1e6)), h.yield_bps ?? 0, sha);
    await sleep(everySec * 1000);
  }
}

async function ensureReplayFeed(rid: string, first: { d: string; v: number; yield_bps?: number | null }) {
  const feed = pda.feed(rid);
  const conn = connection();
  if (!(await conn.getAccountInfo(feed))) {
    await oracle.methods.initFeed(feedId(rid), new BN(Math.round(first.v * 1e6).toString()), first.yield_bps ?? 0, 500, new BN(120 * 86400))
      .accountsPartial({ admin: admin.publicKey, council: pda.council(), feed, systemProgram: SystemProgram.programId }).rpc();
    log(`replay feed ${rid} starts at ${first.d} = ${first.v}`);
  }
  const market = pda.market(feed);
  const st = readState();
  if (st.usdcMint && first.yield_bps && !(await conn.getAccountInfo(market))) {
    const usdc = new PublicKey(st.usdcMint);
    const ata = (await getOrCreateAssociatedTokenAccount(conn, admin, usdc, admin.publicKey)).address;
    await perps.methods.initMarket({
      kappaBps: 10_000, iotaBps: 0, gammaBps: 5, usdcRateBps: 400, skewPremiumBps: 50,
      maxLeverage: 5, oiCapSide: new BN(250_000 * 1e6), fundingIntervalSecs: new BN(Number(process.env.REPLAY_FUNDING_SECS ?? 60)),
    }).accountsPartial({ admin: admin.publicKey, feed, usdcMint: usdc, market, vault: pda.vault(market), tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId }).rpc();
    await perps.methods.depositLp(new BN(100_000 * 1e6)).accountsPartial({
      owner: admin.publicKey, market, feed, vault: pda.vault(market), lp: pda.lp(market, admin.publicKey), userUsdc: ata,
      tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    }).rpc();
    log(`replay perp market for ${rid} (funding every ${process.env.REPLAY_FUNDING_SECS ?? 60}s)`);
  }
}

if (require.main === module) {
  const a = process.argv;
  const ri = a.indexOf("--replay");
  const arg = (k: string, d: string) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  (ri >= 0 ? replay(a[ri + 1], arg("--from", "2006-01"), Number(arg("--steps", "24")), Number(arg("--every", "10"))) : live())
    .then(() => process.exit(0))
    .catch((e) => { console.error(e); process.exit(1); });
}
