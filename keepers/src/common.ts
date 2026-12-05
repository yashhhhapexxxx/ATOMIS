// Shared setup: RPC (with failover), wallet, programs, PDAs, tile data.
import { AnchorProvider, BN, Program, Wallet } from "@anchor-lang/core";
import { Connection, Keypair, PublicKey, SystemProgram, ComputeBudgetProgram } from "@solana/web3.js";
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
  if (!urls.length) return ["http://127.0.0.1:8899"];
  const want = process.env.CLUSTER ?? clusterOf(urls[0]);
  const same = urls.filter((u) => clusterOf(u) === want || clusterOf(u) === "custom");
  return same.length ? same : [urls[0]];
}
export const CLUSTER = process.env.CLUSTER ?? clusterOf(rpcUrls()[0]);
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
};

// ---------- tile data from the indexer ----------
export interface Tile {
  id: string; name: string; kind: string; unit: string; as_of: string; level: number; value: number;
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
export const PERP_TILES = (tiles: Tile[]) => tiles.filter((t) => t.yield_bps && t.kind === "home");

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
