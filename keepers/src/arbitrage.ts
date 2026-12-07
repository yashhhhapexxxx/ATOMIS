// Arbitrage keeper: HOUSE vs RENT bundle gap (indexer/out/bundles.json, written by indexer/bundles.py).
//   npx tsx src/arbitrage.ts              dry-run: logs "ARB (dry-run)" lines, no transactions
//   npx tsx src/arbitrage.ts --once       one pass
//   ARB_EXECUTE=1 npx tsx src/arbitrage.ts  submits the paired trade on blocks_perps
// Parts (existing perps, nothing new on chain): HOUSE = <METRO>-HOME, RENT = <METRO>-RENT.
// gap_bps > 0: HOUSE is rich vs RENT → long RENT (cheaper), short HOUSE (richer).
// gap_bps < 0: HOUSE is cheap vs RENT → long HOUSE (cheaper), short RENT (richer).
// Equal notional per leg (ARB_NOTIONAL_USDC, leverage 1). Both legs must have an open market and no open position
// on our account before anything is sent; if the second leg fails, the first is closed again.
import fs from "node:fs";
import path from "node:path";
import { getOrCreateAssociatedTokenAccount, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { admin, BN, connection, cu, log, pda, perps, PublicKey, readState, ROOT, SystemProgram, sleep, withFailover } from "./common";

export const BUNDLES = path.join(ROOT, "indexer/out/bundles.json");
export const ARB_THRESHOLD_BPS = Number(process.env.ARB_THRESHOLD_BPS ?? 150);
export const ARB_EXECUTE = process.env.ARB_EXECUTE === "1";
const NOTIONAL_USDC = Number(process.env.ARB_NOTIONAL_USDC ?? 100);
const TAG = ARB_EXECUTE ? "ARB" : "ARB (dry-run)";

export interface Bundle {
  metro: string; as_of: string; home_value: number; rent_monthly: number; yield_target_bps: number;
  implied_value: number; gap_bps: number; parts: { HOUSE: string; RENT: string };
}

/** The cheaper leg is bought, the richer leg is sold. */
export function legsOf(b: Bundle): { long: string; short: string } {
  return b.gap_bps > 0 ? { long: b.parts.RENT, short: b.parts.HOUSE } : { long: b.parts.HOUSE, short: b.parts.RENT };
}

export function loadBundles(): Bundle[] {
  if (!fs.existsSync(BUNDLES)) return [];
  return JSON.parse(fs.readFileSync(BUNDLES, "utf8")).bundles;
}

/** Read-only: the perp market for a tile exists on chain. */
async function marketOpen(tile: string): Promise<boolean> {
  const market = pda.market(pda.feed(tile));
  return (await withFailover("arb-market", () => perps.account.market.fetchNullable(market))) !== null;
}

/** Read-only: we have no open position on this tile, so the leg is free to open. */
async function legFree(tile: string, isLong: boolean): Promise<boolean> {
  const position = pda.pos(pda.market(pda.feed(tile)), admin.publicKey, isLong);
  return (await withFailover("arb-pos", () => connection().getAccountInfo(position))) === null;
}

async function openLeg(tile: string, isLong: boolean, ownerUsdc: PublicKey) {
  const feed = pda.feed(tile);
  const market = pda.market(feed);
  const accts = {
    owner: admin.publicKey, market, feed, vault: pda.vault(market), position: pda.pos(market, admin.publicKey, isLong),
    ownerUsdc, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
  };
  await perps.methods.openPosition(isLong, new BN(NOTIONAL_USDC * 1e6), 1).accountsPartial(accts).preInstructions([cu()]).rpc();
}

async function closeLeg(tile: string, isLong: boolean, ownerUsdc: PublicKey) {
  const feed = pda.feed(tile);
  const market = pda.market(feed);
  await perps.methods.closePosition().accountsPartial({
    owner: admin.publicKey, market, feed, vault: pda.vault(market), position: pda.pos(market, admin.publicKey, isLong),
    ownerUsdc, tokenProgram: TOKEN_PROGRAM_ID,
  }).rpc();
}

/** One pass over the bundles. Returns the number of opportunities found. */
export async function arbitrage(): Promise<number> {
  const bundles = loadBundles();
  let found = 0;
  for (const b of bundles) {
    if (Math.abs(b.gap_bps) <= ARB_THRESHOLD_BPS) continue;
    found++;
    const { long, short } = legsOf(b);
    log(`${TAG} ${b.metro} gap=${b.gap_bps}bps (home ${b.home_value.toFixed(0)} vs implied ${b.implied_value.toFixed(0)}): ` +
      `LONG ${long} / SHORT ${short} $${NOTIONAL_USDC} each, as of ${b.as_of}`);

    // preflight (read-only, also in dry-run so the log says whether execution is possible at all)
    const checks = await Promise.all([marketOpen(long), marketOpen(short), legFree(long, true), legFree(short, false)]);
    if (!checks[0] || !checks[1]) {
      log(`${TAG} ${b.metro} skip: no perp market on chain for ${[!checks[0] && long, !checks[1] && short].filter(Boolean).join(", ")}`);
      continue;
    }
    if (!checks[2] || !checks[3]) {
      log(`${TAG} ${b.metro} skip: position already open on this account`);
      continue;
    }
    if (!ARB_EXECUTE) continue;

    const usdc = new PublicKey(readState().usdcMint);
    const ownerUsdc = (await getOrCreateAssociatedTokenAccount(connection(), admin, usdc, admin.publicKey)).address;
    try {
      await openLeg(long, true, ownerUsdc);
    } catch (e: any) {
      log(`ARB ${b.metro} long leg failed: ${e.message?.slice(0, 80)}`);
      continue;
    }
    try {
      await openLeg(short, false, ownerUsdc);
      log(`ARB ${b.metro} executed: LONG ${long} / SHORT ${short} $${NOTIONAL_USDC} each`);
    } catch (e: any) {
      log(`ARB ${b.metro} short leg failed, unwinding long: ${e.message?.slice(0, 80)}`);
      await closeLeg(long, true, ownerUsdc).catch((x: any) => log(`ARB ${b.metro} UNWIND FAILED, close ${long} by hand: ${x.message?.slice(0, 80)}`));
    }
  }
  return found;
}

// standalone: `npm run arb`
if (require.main === module) {
  const once = process.argv.includes("--once");
  const TICK = Number(process.env.KEEPER_TICK_SECS ?? 30);
  log(`arb keeper up · ${ARB_EXECUTE ? "EXECUTE" : "dry-run"} · threshold ${ARB_THRESHOLD_BPS}bps · ${loadBundles().length} bundles`);
  (async () => {
    do {
      try { await arbitrage(); } catch (e: any) { log(`arb error: ${e.message?.slice(0, 120)}`); }
      if (!once) await sleep(TICK * 1000);
    } while (!once);
    process.exit(0);
  })();
}
