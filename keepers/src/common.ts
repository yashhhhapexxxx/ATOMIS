// Shared setup: RPC (with failover), wallet, programs, PDAs, tile data.
import { AnchorProvider, BN, Program, Wallet } from "@anchor-lang/core";
import { Connection, Keypair, PublicKey, SystemProgram, ComputeBudgetProgram } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

export const ROOT = path.resolve(__dirname, "../..");

// ---------- .env (KEY=VALUE lines; already-exported variables win) ----------
for (const f of [path.join(ROOT, ".env"), path.join(ROOT, "keepers/.env")]) {
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2] !== "" && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
/** Suffix for the replay feed id (R<tag>:<tile>); empty by default. A new tag gives a fresh replay feed. */
export const REPLAY_TAG = process.env.REPLAY_TAG ?? "";
export const IDL_DIR = path.join(ROOT, "blocks/target/idl");
export const TILES = path.join(ROOT, "indexer/out/tiles.json");
export const HISTORY_DIR = path.join(ROOT, "indexer/out/history");
export const KEYS_DIR = process.env.COUNCIL_KEYS_DIR ?? path.join(ROOT, "keepers/.keys");

// ---------- RPC with failover (Helius primary, OrbitFlare fallback, then RPC_URL) ----------
/** localnet | devnet | mainnet | custom: from CLUSTER, else from the URL. Failover never crosses clusters. */
export function clusterOf(url: string): string {
  if (/127\.0\.0\.1|localhost/.test(url)) return "localnet";
  if (/devnet/i.test(url)) return "devnet";
  if (/mainnet/i.test(url)) return "mainnet";
  return "custom";
}
export function rpcUrls(): string[] {
  const urls = [process.env.HELIUS_RPC_URL, process.env.ORBITFLARE_RPC_URL, process.env.RPC_URL]
    .filter((u): u is string => !!u && u.length > 0);
  // no URL at all: only localnet may default to the local validator; any other cluster must say where it is
  const want = process.env.CLUSTER ?? (urls.length ? clusterOf(urls[0]) : "localnet");
  if (!urls.length) {
    if (want === "localnet") return ["http://127.0.0.1:8899"];
    throw new Error(`CLUSTER=${want} but no RPC URL is set (HELIUS_RPC_URL / ORBITFLARE_RPC_URL / RPC_URL). Refusing to fall back to 127.0.0.1:8899.`);
  }
  const same = urls.filter((u) => clusterOf(u) === want || clusterOf(u) === "custom");
  // never hand back a URL from another cluster (e.g. a localnet URL while CLUSTER=devnet)
  if (!same.length) throw new Error(`CLUSTER=${want} but none of the RPC URLs belong to it. Refusing to use another cluster's URL.`);
  return same;
}
export const CLUSTER = process.env.CLUSTER ?? clusterOf(rpcUrls()[0]);
/** Replay feeds (R<tag>:<tile>) and their markets exist on localnet only: never on devnet or mainnet. */
export const REPLAY_ALLOWED = CLUSTER === "localnet";
export const isReplayFeedId = (id: string) => id.includes(":");
// usdc mint etc. written by bootstrap, one file per cluster (a localnet mint is useless on devnet)
export const STATE_FILE = path.join(ROOT, `keepers/.state.${CLUSTER}.json`);
const LEGACY_STATE = path.join(ROOT, "keepers/.state.json");
if (CLUSTER === "localnet" && !fs.existsSync(STATE_FILE) && fs.existsSync(LEGACY_STATE)) fs.renameSync(LEGACY_STATE, STATE_FILE);
let rpcIndex = 0;
export function connection(): Connection {
  return new Connection(rpcUrls()[rpcIndex % rpcUrls().length], "confirmed");
}
/** Run `fn`; on network-type failure switch to the next RPC and retry once per URL. */
export async function withFailover<T>(label: string, fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < rpcUrls().length; i++) {
    try {
      return await fn();
    } catch (e: any) {
      lastErr = e;
      const msg = String(e?.message ?? e);
      const network = /fetch failed|ECONNREFUSED|ETIMEDOUT|429|502|503|socket hang up|ENOTFOUND/i.test(msg);
      if (!network) throw e;
      rpcIndex++;
      console.warn(`[rpc] ${label}: ${msg.slice(0, 80)} → switching to ${rpcUrls()[rpcIndex % rpcUrls().length]}`);
      rebuild();
    }
  }
  throw lastErr;
}

// ---------- wallet + programs ----------
export function loadKeypair(p: string): Keypair {
  const file = p.startsWith("~") ? path.join(os.homedir(), p.slice(1)) : p;
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8"))));
}
export const admin = loadKeypair(process.env.ADMIN_KEYPAIR ?? "~/.config/solana/blocks-dev.json");

function idl(name: string) {
  return JSON.parse(fs.readFileSync(path.join(IDL_DIR, `${name}.json`), "utf8"));
}
export let provider: AnchorProvider;
export let oracle: any; // Program<any>, typed loosely: IDL-generated types come in the frontend
export let perps: any;
export let predict: any;
export let shield: any;
export const PRIORITY = Number(process.env.PRIORITY_MICROLAMPORTS ?? (CLUSTER === "localnet" ? 0 : 20_000));
export const priorityIx = () => ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRIORITY });
const EXPIRED = /block height exceeded|Blockhash not found|blockhash.*expired|TransactionExpired/i;
/** Send with a priority fee (devnet congestion) and re-send up to 3× if the blockhash expired. */
export async function sendRetry<T>(label: string, send: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await send();
    } catch (e: any) {
      if (i >= 2 || !EXPIRED.test(String(e?.message ?? e))) throw e;
      console.warn(`[rpc] ${label}: blockhash expired, re-sending (${i + 1}/3)`);
    }
  }
}
export function rebuild() {
  provider = new AnchorProvider(connection(), new Wallet(admin), { commitment: "confirmed" });
  const raw = provider.sendAndConfirm.bind(provider);
  provider.sendAndConfirm = (tx: any, signers?: any, opts?: any) => sendRetry("tx", () => {
    if (PRIORITY > 0 && "instructions" in tx && !tx.instructions.some((ix: any) => ix.programId.equals(ComputeBudgetProgram.programId) && ix.data[0] === 3)) {
      tx.instructions.unshift(priorityIx());
    }
    return raw(tx, signers, opts);
  });
  oracle = new Program(idl("blocks_oracle"), provider);
  perps = new Program(idl("blocks_perps"), provider);
  predict = new Program(idl("blocks_predict"), provider);
  shield = new Program(idl("blocks_shield"), provider);
}
rebuild();

export const cu = () => ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 });
export { BN, PublicKey, SystemProgram, Keypair };

// ---------- PDAs (same seeds as the Rust programs) ----------
const enc = (s: string) => Buffer.from(s);
export const u64le = (n: number | bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
export const i32le = (n: number) => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b; };
export function feedId(tile: string): number[] {
  const b = Buffer.alloc(16);
  Buffer.from(tile).copy(b, 0, 0, 16);
  return [...b];
}
export const pda = {
  council: () => PublicKey.findProgramAddressSync([enc("council")], oracle.programId)[0],
  feed: (tile: string) => PublicKey.findProgramAddressSync([enc("feed"), Buffer.from(feedId(tile))], oracle.programId)[0],
  sub: (feed: PublicKey, round: number, member: PublicKey) =>
    PublicKey.findProgramAddressSync([enc("sub"), feed.toBuffer(), u64le(round), member.toBuffer()], oracle.programId)[0],
  market: (feed: PublicKey) => PublicKey.findProgramAddressSync([enc("market"), feed.toBuffer()], perps.programId)[0],
  vault: (market: PublicKey) => PublicKey.findProgramAddressSync([enc("vault"), market.toBuffer()], perps.programId)[0],
  lp: (market: PublicKey, owner: PublicKey) => PublicKey.findProgramAddressSync([enc("lp"), market.toBuffer(), owner.toBuffer()], perps.programId)[0],
  pos: (market: PublicKey, owner: PublicKey, isLong: boolean) =>
    PublicKey.findProgramAddressSync([enc("pos"), market.toBuffer(), owner.toBuffer(), Buffer.from([isLong ? 1 : 0])], perps.programId)[0],
  pm: (feed: PublicKey, round: number, strikeBps: number) =>
    PublicKey.findProgramAddressSync([enc("pm"), feed.toBuffer(), u64le(round), i32le(strikeBps)], predict.programId)[0],
  pmVault: (pm: PublicKey) => PublicKey.findProgramAddressSync([enc("pm_vault"), pm.toBuffer()], predict.programId)[0],
  shares: (pm: PublicKey, owner: PublicKey) => PublicKey.findProgramAddressSync([enc("shares"), pm.toBuffer(), owner.toBuffer()], predict.programId)[0],
  parlayPool: (mint: PublicKey) => PublicKey.findProgramAddressSync([enc("parlay_pool"), mint.toBuffer()], predict.programId)[0],
  parlayVault: (pool: PublicKey) => PublicKey.findProgramAddressSync([enc("parlay_vault"), pool.toBuffer()], predict.programId)[0],
  /** Oracle stake vault (token authority = council). */
  councilVault: () => PublicKey.findProgramAddressSync([enc("vault")], oracle.programId)[0],
  /** Council member state: ["member", council, member]. */
  member: (member: PublicKey) => PublicKey.findProgramAddressSync([enc("member"), pda.council().toBuffer(), member.toBuffer()], oracle.programId)[0],
  insurance: (market: PublicKey) => PublicKey.findProgramAddressSync([enc("insurance"), market.toBuffer()], perps.programId)[0],
  insVault: (market: PublicKey) => PublicKey.findProgramAddressSync([enc("ins_vault"), market.toBuffer()], perps.programId)[0],
  /** blocks_shield's Opacity account for a feed (owner = SHIELD_PROGRAM_ID). */
  opacity: (feed: PublicKey) => PublicKey.findProgramAddressSync([enc("opacity"), feed.toBuffer()], SHIELD_PROGRAM_ID)[0],
  /** blocks_shield config PDA (["shield_config"]). */
  shieldConfig: () => PublicKey.findProgramAddressSync([enc("shield_config")], SHIELD_PROGRAM_ID)[0],
  /** Royalty accounts: perps-side funder + USDC carrier, and blocks_shield's pool, vault and epoch totals. */
  royaltyFunder: (market: PublicKey) => PublicKey.findProgramAddressSync([enc("royalty_funder"), market.toBuffer()], PERPS_ID)[0],
  royaltyOut: (market: PublicKey) => PublicKey.findProgramAddressSync([enc("royalty_out"), market.toBuffer()], PERPS_ID)[0],
  royaltyPool: (feed: PublicKey) => PublicKey.findProgramAddressSync([enc("royalty_pool"), feed.toBuffer()], SHIELD_PROGRAM_ID)[0],
  royaltyVault: (feed: PublicKey) => PublicKey.findProgramAddressSync([enc("royalty_vault"), feed.toBuffer()], SHIELD_PROGRAM_ID)[0],
  epochTotals: (feed: PublicKey, epoch: number) => PublicKey.findProgramAddressSync(
    [enc("epoch_totals"), feed.toBuffer(), Buffer.from(new Uint32Array([epoch]).buffer)], SHIELD_PROGRAM_ID)[0],
};

// blocks_shield declare_id! (blocks_perps reads Opacity accounts owned by this program)
export const SHIELD_PROGRAM_ID = new PublicKey("2cvz6moMvi3si5mkQ8TfD4hQHaJiBduL7kc9WLXVkeLu");
export const PERPS_ID = new PublicKey("CeCXAMhvKfZy7wnc5A3spUSvbwPko7p5Hmy2dur9SxZA");
/** MarketParams v2 fields. Zeros = the program's defaults. */
export const MARKET_PARAMS_V2 = { insuranceShareBps: 0, volBaseBps: 0, volK: 0, volMinBps: 0, volMaxBps: 0 };
/** Feed.method_hash for a feed with no proposed method change (all zeros). */
export const NO_METHOD_HASH: number[] = new Array(32).fill(0);

/** Creates the market's insurance fund and vault if missing (init_insurance is once per market). */
export async function ensureInsurance(market: PublicKey, usdcMint: PublicKey): Promise<boolean> {
  const insurance = pda.insurance(market);
  if (await connection().getAccountInfo(insurance)) return false;
  await perps.methods.initInsurance().accountsPartial({
    admin: admin.publicKey, market, usdcMint, insurance, insuranceVault: pda.insVault(market),
    tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
  }).rpc();
  return true;
}

// ---------- tile data from the indexer ----------
export interface Tile {
  id: string; name: string; kind: string; unit: string; as_of: string; level: number; value: number; max_move_bps?: number;
  mom_pct: number | null; yoy_pct: number | null; yield_bps: number | null;
  source: Record<string, { url: string; sha256: string; attribution: string }>;
}
export function loadTiles(): Tile[] {
  return JSON.parse(fs.readFileSync(TILES, "utf8")).tiles;
}
export function sourceSha(t: Tile): number[] {
  const first = Object.values(t.source)[0];
  return [...Buffer.from(first.sha256, "hex")];
}
/** Tiles that get a perp market: anything with a rental yield. */
// Perp markets: homes (carry = rent yield − cash rate) and rent indices (Zillow ZORI, real monthly data).
// A rent index pays no yield, so its market runs with yield 0 and cash rate 0: funding is skew-only.
// Non-housing perps: US-DINING (Census) and the FRED "macro" tiles (BLS CPI and prices, housing starts),
// all skew-only funding. Simulated and Airbnb-snapshot tiles stay index-only (no reliable monthly source).
export const PERP_TILES = (tiles: Tile[]) =>
  tiles.filter((t) => (t.kind === "home" && t.yield_bps) || t.kind === "rent" || t.kind === "macro" || t.id === "US-DINING");
/** Annual cash rate (bps) in a market's carry: 3.80% (12-month avg 3-month T-bill) for homes, 0 for rent indices. */
export const cashRateBps = (t: Tile) => (t.kind === "home" ? 380 : 0);
/** Oracle max move per round: per-tile override (macro series), else ±25% for stays, ±10% dining, ±5% housing. */
export const maxMoveBps = (t: Tile) => t.max_move_bps ?? (t.kind === "stay" ? 2500 : t.id === "US-DINING" ? 1000 : 500);

// ---------- council keys (dev only; real members run their own indexer) ----------
// Keys are created ONLY by bootstrap (create = true). Anywhere else a missing key is an error: silently
// generating new ones would make every commit fail with NotMember (fix: restore the backup of KEYS_DIR,
// or rotate with oracle set_members).
export function councilKeys(create = false): Keypair[] {
  if (create) fs.mkdirSync(KEYS_DIR, { recursive: true });
  return [0, 1, 2, 3, 4].map((i) => {
    const p = path.join(KEYS_DIR, `council-${i}.json`);
    if (!fs.existsSync(p)) {
      if (!create) throw new Error(`council key missing: ${p}. Restore the ${KEYS_DIR} backup or rotate the council (set_members).`);
      fs.writeFileSync(p, JSON.stringify([...Keypair.generate().secretKey]));
    }
    return loadKeypair(p);
  });
}

export function readState(): any {
  return fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : {};
}
export function writeState(s: any) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(s, null, 2));
}
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const log = (...a: any[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

/**
 * Open at the highest leverage the market allows right now. The dynamic margin (volatility-based)
 * can cap a market below the wanted leverage; the program's "Leverage out of range" (6003) is the
 * authority, so retry one step lower until it is accepted. Returns the leverage that was used.
 */
export async function openWithin(want: number, open: (lev: number) => Promise<unknown>): Promise<number> {
  for (let lev = want; lev >= 1; lev--) {
    try { await open(lev); return lev; }
    catch (e: any) {
      const text = `${e?.message ?? ""} ${(e?.logs ?? []).join(" ")}`;
      if (!/Leverage out of range/.test(text)) throw e;
    }
  }
  throw new Error("no leverage allowed on this market right now");
}
