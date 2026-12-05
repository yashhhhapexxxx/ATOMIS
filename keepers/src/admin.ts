// Operator commands for when something needs a human.
//   npx tsx src/admin.ts status                     feeds: round, value, paused, open commits
//   npx tsx src/admin.ts unpause <TILE> [value]     after a >5% move: accept the indexer's value (or a given one)
//   npx tsx src/admin.ts abort <TILE>               clear a half-finished round (commits whose salts are lost)
//   npx tsx src/admin.ts set-members                rotate the council to the keys now in COUNCIL_KEYS_DIR
import { BN, councilKeys, loadTiles, log, oracle, pda, admin } from "./common";

async function main() {
  const [cmd, tile, val] = process.argv.slice(2);
  const council = pda.council();
  if (cmd === "status") {
    const feeds: any[] = await oracle.account.feed.all();
    const bad = feeds.filter((f) => f.account.paused || Number(f.account.commits) > 0);
    log(`${feeds.length} feeds · ${feeds.filter((f) => f.account.paused).length} paused · ${feeds.filter((f) => Number(f.account.commits) > 0).length} mid-round`);
    for (const { account: f } of bad) {
      const id = Buffer.from(f.id).toString("utf8").replace(/\0+$/, "");
      log(`  ${id}: round ${f.round} value ${Number(f.value) / 1e6} paused=${f.paused} commits=${f.commits}`);
    }
  } else if (cmd === "unpause" && tile) {
    const t = loadTiles().find((x) => x.id === tile);
    const value = val ? BigInt(Math.round(Number(val) * 1e6)) : BigInt(t?.value ?? 0);
    if (!value) throw new Error(`no value for ${tile}: pass one`);
    await oracle.methods.unpause(new BN(value.toString()), t?.yield_bps ?? 0)
      .accountsPartial({ admin: admin.publicKey, council, feed: pda.feed(tile) }).rpc();
    log(`${tile} unpaused at ${Number(value) / 1e6}`);
  } else if (cmd === "abort" && tile) {
    const feed = pda.feed(tile);
    const f: any = await oracle.account.feed.fetch(feed);
    const round = Number(f.round) + 1;
    const subs = (await oracle.account.submission.all())
      .filter((s: any) => s.account.feed.equals(feed) && Number(s.account.round) === round).map((s: any) => s.publicKey);
    await oracle.methods.abortRound(new BN(round)).accountsPartial({ admin: admin.publicKey, council, feed })
      .remainingAccounts(subs.map((pubkey: any) => ({ pubkey, isSigner: false, isWritable: true }))).rpc();
    log(`${tile} round ${round} aborted (${subs.length} submissions closed)`);
  } else if (cmd === "set-members") {
    const keys = councilKeys().map((k) => k.publicKey);
    await oracle.methods.setMembers(keys, 3).accountsPartial({ admin: admin.publicKey, council }).rpc();
    log(`council rotated: ${keys.map((k) => k.toBase58().slice(0, 6)).join(", ")} (3 of ${keys.length})`);
  } else {
    console.log("usage: admin.ts status | unpause <TILE> [value] | abort <TILE> | set-members");
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
