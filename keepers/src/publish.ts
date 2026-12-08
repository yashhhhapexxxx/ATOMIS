// Council publisher: commit → reveal → finalize for each tile.
//   npx tsx src/publish.ts                       # LIVE: latest real values from indexer/out/tiles.json
//   npx tsx src/publish.ts --replay MIAMI-HOME --from 2006-01 --steps 24 --every 10
//        REPLAY: real historical months, one oracle round every N seconds (labelled REPLAY in the UI)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getOrCreateAssociatedTokenAccount, mintTo, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { Keypair, sendAndConfirmTransaction, Transaction } from "@solana/web3.js";
import { admin, BN, CLUSTER, connection, councilKeys, ensureInsurance, feedId, HISTORY_DIR, KEYS_DIR, loadTiles, log, MARKET_PARAMS_V2, NO_METHOD_HASH, oracle, pda, perps, priorityIx, PRIORITY, PublicKey, readState, REPLAY_ALLOWED, REPLAY_TAG, sendRetry, sleep, sourceSha, SystemProgram, withFailover, writeState } from "./common";

// Salts are written to disk BEFORE committing, so a crash between commit and reveal can resume the round
// instead of bricking the feed (secret until revealed: kept next to the council keys, git-ignored).
const SALT_DIR = path.join(KEYS_DIR, "salts");
const saltFile = (feed: PublicKey, round: number) => path.join(SALT_DIR, `${feed.toBase58()}-${round}.json`);

const THRESHOLD = 3;
// Demo stake per council member, in the stake mint's raw units (the demo USDC mint, 6 decimals).
const STAKE_AMOUNT = 1_000_000_000n;

/**
 * Registers and stakes each council member so its commits are accepted (commit needs an active Member PDA:
 * register_member, then stake_member >= council.min_stake). Idempotent: members already active are skipped.
 */
export async function ensureMembers(members: Keypair[]) {
  const council: any = await withFailover("fetch council", () => oracle.account.council.fetch(pda.council()));
  const minStake = BigInt(council.minStake.toString());
  const amount = STAKE_AMOUNT > minStake ? STAKE_AMOUNT : minStake;
  const mint = new PublicKey(readState().usdcMint);
  for (const m of members) {
    const who = m.publicKey.toBase58().slice(0, 6);
    const memberState = pda.member(m.publicKey);
    const st: any = await withFailover("fetch member", () => oracle.account.member.fetch(memberState).catch(() => null));
    if (st?.active) continue;
    if (!st) {
      await withFailover("register_member", () => oracle.methods.registerMember()
        .accountsPartial({ member: m.publicKey, council: pda.council(), memberState, systemProgram: SystemProgram.programId })
        .signers([m]).rpc());
      log(`council ${who} registered`);
    }
    const ata = await getOrCreateAssociatedTokenAccount(connection(), admin, mint, m.publicKey);
    if (ata.amount < amount) await mintTo(connection(), admin, mint, ata.address, admin, amount);
    await withFailover("stake_member", () => oracle.methods.stakeMember(new BN(amount.toString()))
      .accountsPartial({ member: m.publicKey, council: pda.council(), memberState, memberToken: ata.address, vault: pda.councilVault(), tokenProgram: TOKEN_PROGRAM_ID })
      .signers([m]).rpc());
    log(`council ${who} staked ${Number(amount) / 1e6}`);
  }
}

function hashCommit(value: bigint, yieldBps: number, sha: number[], salt: Buffer, member: PublicKey): number[] {
  const v = Buffer.alloc(8); v.writeBigUInt64LE(value);
  const y = Buffer.alloc(4); y.writeUInt32LE(yieldBps);
  return [...crypto.createHash("sha256").update(Buffer.concat([v, y, Buffer.from(sha), salt, member.toBuffer()])).digest()];
}

/**
 * One oracle round. `value`/`sha` may be one value for all members, or one per member
 * (3-source oracle: member i reveals the value implied by source i; the chain takes the median).
 * The 3 commits go in one transaction and the 3 reveals in a second one.
 */
export async function publishRound(tile: string, value: bigint | bigint[], yieldBps: number, sha: number[] | number[][]) {
  const feed = pda.feed(tile);
  const council = pda.council();
  const f: any = await withFailover("fetch feed", () => oracle.account.feed.fetch(feed));
  const round = Number(f.round) + 1;
  const members = councilKeys().slice(0, THRESHOLD);
  const subs = members.map((m) => pda.sub(feed, round, m.publicKey));
  let vals = members.map((_, i) => (Array.isArray(value) ? value[i] : value));
  let shas = members.map((_, i) => (Array.isArray(sha[0]) ? (sha as number[][])[i] : (sha as number[])));
  let salts = members.map(() => crypto.randomBytes(32));
  const send = (label: string, ixs: any[]) => withFailover(label, () => sendRetry(label, () =>
    sendAndConfirmTransaction(connection(), new Transaction().add(...(PRIORITY > 0 ? [priorityIx()] : []), ...ixs), [admin, ...members], { commitment: "confirmed" })));

  // Recovery: commits for this round already on chain (an earlier run crashed mid-round)?
  const existing = await connection().getMultipleAccountsInfo(subs);
  let resume = false;
  if (existing.some((a) => a)) {
    const sf = saltFile(feed, round);
    if (fs.existsSync(sf)) {
      const saved = JSON.parse(fs.readFileSync(sf, "utf8"));
      salts = saved.salts.map((h: string) => Buffer.from(h, "hex"));
      vals = saved.vals.map((v: string) => BigInt(v));
      shas = saved.shas;
      resume = true;
      log(`${tile} round ${round}: resuming from saved salts`);
    } else {
      // salts lost: the admin aborts the round (closes the stale submissions) and we start it again
      await withFailover("abort_round", () => oracle.methods.abortRound(new BN(round))
        .accountsPartial({ admin: admin.publicKey, council, feed })
        .remainingAccounts(subs.filter((_, i) => existing[i]).map((pubkey) => ({ pubkey, isSigner: false, isWritable: true })))
        .rpc());
      log(`${tile} round ${round}: stale commits without salts → abort_round, recommitting`);
    }
  }

  if (!resume) {
    await ensureMembers(members);
    fs.mkdirSync(SALT_DIR, { recursive: true });
    fs.writeFileSync(saltFile(feed, round), JSON.stringify({
      tile, salts: salts.map((x) => x.toString("hex")), vals: vals.map((v) => v.toString()), shas,
    }));
    const commits = await Promise.all(members.map((m, i) => oracle.methods
      .commit(new BN(round), hashCommit(vals[i], yieldBps, shas[i], salts[i], m.publicKey))
      .accountsPartial({ member: m.publicKey, council, feed, memberState: pda.member(m.publicKey), submission: subs[i], systemProgram: SystemProgram.programId })
      .instruction()));
    const commitSig = await send("commit", commits);
    // reveal must land in a later slot than the commit (and be simulated against one): wait for the confirmed slot to pass it
    const commitSlot = (await connection().getSignatureStatus(commitSig)).value?.slot ?? (await connection().getSlot("confirmed"));
    while ((await connection().getSlot("confirmed")) <= commitSlot) await sleep(200);
  }
  const reveals = await Promise.all(members.map((m, i) => oracle.methods
    .reveal(new BN(round), new BN(vals[i].toString()), yieldBps, shas[i], [...salts[i]])
    .accountsPartial({ member: m.publicKey, council, feed, memberState: pda.member(m.publicKey), submission: pda.sub(feed, round, m.publicKey) })
    .instruction()));
  // a resumed round may already have some reveals on chain: only send the missing ones
  const subData = await oracle.account.submission.fetchMultiple(subs);
  // reveals must land (and simulate) in a slot after EVERY commit, including commits from a crashed earlier run
  const lastCommit = Math.max(...subData.map((x: any) => Number(x?.committedSlot ?? 0)));
  while ((await connection().getSlot("confirmed")) <= lastCommit) await sleep(200);
  const pending = reveals.filter((_, i) => !(subData[i] as any)?.revealed);
  // reveals + finalize in ONE transaction: revealed values are never visible on chain before the round is final
  // (otherwise someone could read the Submission accounts and trade the outcome in between)
  const fin = await oracle.methods.finalize(new BN(round))
    .accountsPartial({ council, feed })
    .remainingAccounts(subs.map((pubkey) => ({ pubkey, isSigner: false, isWritable: false })))
    .instruction();
  await send("reveal+finalize", [...pending, fin]);
  // reclaim the 3 submissions' rent (≈0.006 SOL per tile per round) and forget the salts
  const closes = await Promise.all(members.map((m, i) => oracle.methods.closeSubmission()
    .accountsPartial({ member: m.publicKey, feed, submission: subs[i] }).instruction()));
  await send("close", closes).catch((e: any) => log(`${tile}: close_submission skipped (${String(e?.message ?? e).slice(0, 80)})`));
  fs.rmSync(saltFile(feed, round), { force: true });
  const after: any = await oracle.account.feed.fetch(feed);
  log(`${tile} round ${round}: value=${Number(after.value) / 1e6} yield=${after.yield_bps ?? after.yieldBps}bps paused=${after.paused}`);
  return after;
}

async function live() {
  const failed: string[] = [];
  const tiles = loadTiles();
  // each member fronts one Submission's rent per tile and gets it back via close_submission after finalize:
  // keep a buffer for 20 open rounds (crash recovery) instead of funding a whole pass
  const need = 20 * (await connection().getMinimumBalanceForRentExemption(oracle.account.submission.size));
  for (const m of councilKeys().slice(0, THRESHOLD)) {
    const bal = await connection().getBalance(m.publicKey);
    if (bal < need) {
      await sendAndConfirmTransaction(connection(), new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: m.publicKey, lamports: need - bal + 10_000_000 })), [admin]);
      log(`council ${m.publicKey.toBase58().slice(0, 6)} topped up to ${(need + 10_000_000) / 1e9} SOL`);
    }
  }
  const state = readState();
  state.published ??= {};
  for (const t of tiles) {
    // audit K1: a new round = a new print. Never republish the same data: markets would resolve on nothing new.
    const f: any = await oracle.account.feed.fetch(pda.feed(t.id)).catch(() => null);
    if (!f) {
      // a tile the indexer added after bootstrap: create its feed by re-running bootstrap (idempotent)
      failed.push(t.id);
      log(`${t.id}: no feed on chain yet — run bootstrap`);
      continue;
    }
    if (f.paused) {
      // publishing into a paused feed would burn a round per run (markets targeting it could never resolve)
      // publish does not force a round into a paused feed; the operator decides (see admin.ts resume)
      log(`${t.id}: PAUSED (>max move) — check the sources; admin.ts resume after 24h paused; skipped`);
      failed.push(t.id);
      continue;
    }
    // H6: a new round needs a new Zillow month. A Realtor/FHFA-only refresh changes the consensus but is
    // not a new print, so it waits for the next Zillow month.
    if (Number(f.round) > 0 && state.published[t.id] && t.as_of <= state.published[t.id]) {
      log(`${t.id}: no new Zillow month since ${state.published[t.id]} — skip`);
      continue;
    }
    // t.value is the 3-source median, which is exactly what the chain stores after finalize
    if (f && Number(f.round) > 0 && BigInt(f.value.toString()) === BigInt(t.value) && Number(f.yieldBps) === (t.yield_bps ?? 0)) {
      log(`${t.id}: unchanged since round ${f.round} (${t.as_of}) — skip`);
      continue;
    }
    const o = (t as any).oracle;
    try {
      if (o) {
        await publishRound(t.id, o.values.map((v: number) => BigInt(v)), t.yield_bps ?? 0,
          o.shas.map((h: string) => [...Buffer.from(h, "hex")]));
        log(`  sources ${o.sources.join(" / ")} → median ${o.consensus / 1e6}`);
      } else {
        await publishRound(t.id, BigInt(t.value), t.yield_bps ?? 0, sourceSha(t));
      }
      state.published[t.id] = t.as_of;
      writeState(state);
    } catch (e: any) {
      // one stuck feed must not block the other 200
      failed.push(t.id);
      log(`${t.id}: FAILED ${String(e?.message ?? e).split("\n")[0].slice(0, 160)}`);
    }
  }
  if (failed.length) throw new Error(`${failed.length} tile(s) failed: ${failed.join(", ")}`);
}

async function replay(tile: string, from: string, steps: number, everySec: number) {
  if (!REPLAY_ALLOWED) throw new Error(`replay refused on ${CLUSTER}: replay feeds are localnet-only (publish live data here)`);
  const hist: { d: string; v: number; yield_bps?: number | null }[] = JSON.parse(fs.readFileSync(path.join(HISTORY_DIR, `${tile}.json`), "utf8"));
  const start = hist.findIndex((h) => h.d >= from);
  if (start < 0) throw new Error(`no history for ${tile} from ${from}`);
  // REPLAY runs on its own feed "R:<tile>" so live feeds keep their real latest value.
  // A re-run reuses the feed; set REPLAY_TAG (e.g. "2") to get a fresh one (see ensureReplayFeed).
  const rid = `R${REPLAY_TAG}:${tile}`.slice(0, 16);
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
    await oracle.methods.initFeed(feedId(rid), new BN(Math.round(first.v * 1e6).toString()), first.yield_bps ?? 0, 500, new BN(120 * 86400), NO_METHOD_HASH)
      .accountsPartial({ admin: admin.publicKey, council: pda.council(), feed, systemProgram: SystemProgram.programId }).rpc();
    log(`replay feed ${rid} starts at ${first.d} = ${first.v}`);
  } else {
    // An existing feed keeps its last value: the first step may trip the 5% max move and pause it (no unpause
    // instruction any more). For a clean re-run use a new REPLAY_TAG.
    log(`replay feed ${rid} exists: continuing from its last value (set REPLAY_TAG for a fresh feed)`);
  }
  const market = pda.market(feed);
  const st = readState();
  if (st.usdcMint && first.yield_bps && !(await conn.getAccountInfo(market))) {
    const usdc = new PublicKey(st.usdcMint);
    const ata = (await getOrCreateAssociatedTokenAccount(conn, admin, usdc, admin.publicKey)).address;
    await perps.methods.initMarket({
      kappaBps: 200, iotaBps: 0, gammaBps: 0, usdcRateBps: 380, skewPremiumBps: 50,
      maxLeverage: 5, oiCapSide: new BN(250_000 * 1e6), fundingIntervalSecs: new BN(Number(process.env.REPLAY_FUNDING_SECS ?? 60)),
      ...MARKET_PARAMS_V2,
    }).accountsPartial({ admin: admin.publicKey, feed, usdcMint: usdc, market, vault: pda.vault(market), tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId }).rpc();
    await perps.methods.depositLp(new BN(100_000 * 1e6)).accountsPartial({
      owner: admin.publicKey, market, feed, vault: pda.vault(market), lp: pda.lp(market, admin.publicKey), userUsdc: ata,
      tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    }).rpc();
    log(`replay perp market for ${rid} (funding every ${process.env.REPLAY_FUNDING_SECS ?? 60}s)`);
  }
  // liquidations need the market's insurance fund (once per market; also for markets created before this)
  if (st.usdcMint && (await conn.getAccountInfo(market))) await ensureInsurance(market, new PublicKey(st.usdcMint));
}

if (require.main === module) {
  const a = process.argv;
  const ri = a.indexOf("--replay");
  const arg = (k: string, d: string) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  if (ri >= 0 && !REPLAY_ALLOWED) { console.error(`--replay refused on ${CLUSTER}: localnet only`); process.exit(1); }
  (ri >= 0 ? replay(a[ri + 1], arg("--from", "2006-01"), Number(arg("--steps", "24")), Number(arg("--every", "10"))) : live())
    .then(() => process.exit(0))
    .catch((e) => { console.error(e); process.exit(1); });
}
