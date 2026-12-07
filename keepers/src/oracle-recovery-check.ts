// Oracle crash-recovery check (run against a local validator after bootstrap).
//   npx tsx src/oracle-recovery-check.ts
// 1. "salts lost": commits land on chain, the publisher dies → next publishRound must abort_round + recommit + finalize.
// 2. "salts saved": commits land and the salt file survives → next publishRound must resume (reveal only) + finalize.
// 3. After finalize the submissions are closed (rent returned) and the salt file is deleted.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { admin, BN, connection, councilKeys, feedId, KEYS_DIR, log, NO_METHOD_HASH, oracle, pda, SystemProgram } from "./common";
import { ensureMembers, publishRound } from "./publish";

const TILE = "T:RECOVERY";
const fail = (m: string) => { throw new Error(`❌ ${m}`); };

async function commitOnly(round: number, value: bigint, saveSalts: boolean) {
  const feed = pda.feed(TILE);
  const members = councilKeys().slice(0, 3);
  await ensureMembers(members);
  const sha = [...Buffer.alloc(32, 7)];
  const salts = members.map(() => crypto.randomBytes(32));
  for (let i = 0; i < 3; i++) {
    const m = members[i];
    const v = Buffer.alloc(8); v.writeBigUInt64LE(value);
    const y = Buffer.alloc(4); y.writeUInt32LE(500);
    const h = [...crypto.createHash("sha256").update(Buffer.concat([v, y, Buffer.from(sha), salts[i], m.publicKey.toBuffer()])).digest()];
    await oracle.methods.commit(new BN(round), h)
      .accountsPartial({ member: m.publicKey, council: pda.council(), feed, memberState: pda.member(m.publicKey), submission: pda.sub(feed, round, m.publicKey), systemProgram: SystemProgram.programId })
      .signers([m]).rpc();
  }
  if (saveSalts) {
    const dir = path.join(KEYS_DIR, "salts");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${feed.toBase58()}-${round}.json`), JSON.stringify({
      tile: TILE, salts: salts.map((s) => s.toString("hex")), vals: [value, value, value].map(String), shas: [sha, sha, sha],
    }));
  }
}

async function main() {
  const feed = pda.feed(TILE);
  if (!(await connection().getAccountInfo(feed))) {
    await oracle.methods.initFeed(feedId(TILE), new BN(100_000_000), 500, 500, new BN(120 * 86400), NO_METHOD_HASH)
      .accountsPartial({ admin: admin.publicKey, council: pda.council(), feed, systemProgram: SystemProgram.programId }).rpc();
  }
  let f: any = await oracle.account.feed.fetch(feed);
  if (Number(f.commits) > 0) {
    // a previous run stopped mid-round: let the publisher finish it (resume or abort) so this check can start clean
    await publishRound(TILE, BigInt(f.value.toString()), 500, [...Buffer.alloc(32, 6)]);
    f = await oracle.account.feed.fetch(feed);
  }
  const start = Number(f.value);

  // 1. salts lost
  let round = Number(f.round) + 1;
  await commitOnly(round, BigInt(start + 1_000_000), false);
  log(`simulated crash after commit (round ${round}, salts lost)`);
  await publishRound(TILE, BigInt(start + 2_000_000), 500, [...Buffer.alloc(32, 8)]);
  f = await oracle.account.feed.fetch(feed);
  if (Number(f.round) !== round || Number(f.value) !== start + 2_000_000) fail(`round ${round} not finalized after abort (round ${f.round}, value ${f.value})`);
  log(`✅ salts lost → abort_round + recommit → round ${round} finalized at ${Number(f.value) / 1e6}`);

  // 2. salts saved
  round += 1;
  await commitOnly(round, BigInt(start + 3_000_000), true);
  log(`simulated crash after commit (round ${round}, salts saved)`);
  await publishRound(TILE, BigInt(start + 9_999_999), 500, [...Buffer.alloc(32, 9)]); // value ignored: resumes the saved round
  f = await oracle.account.feed.fetch(feed);
  if (Number(f.round) !== round || Number(f.value) !== start + 3_000_000) fail(`round ${round} not resumed (round ${f.round}, value ${f.value})`);
  log(`✅ salts saved → resumed reveal → round ${round} finalized at the originally committed ${Number(f.value) / 1e6}`);

  // 3. submissions closed, salt file gone
  const subs = councilKeys().slice(0, 3).map((m) => pda.sub(feed, round, m.publicKey));
  const infos = await connection().getMultipleAccountsInfo(subs);
  if (infos.some((a) => a)) fail("submissions still open after finalize");
  if (fs.existsSync(path.join(KEYS_DIR, "salts", `${feed.toBase58()}-${round}.json`))) fail("salt file not deleted");
  log("✅ submissions closed (rent returned to the council) and salt file deleted");
  log("oracle recovery: all 3 checks passed");
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
