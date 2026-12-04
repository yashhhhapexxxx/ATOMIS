// Shared setup: RPC (with failover), wallet, programs, PDAs, tile data.
import { AnchorProvider, BN, Program, Wallet } from "@anchor-lang/core";
import { Connection, Keypair, PublicKey, SystemProgram, ComputeBudgetProgram } from "@solana/web3.js";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

export const ROOT = path.resolve(__dirname, "../..");
export const IDL_DIR = path.join(ROOT, "blocks/target/idl");
export const TILES = path.join(ROOT, "indexer/out/tiles.json");
export const HISTORY_DIR = path.join(ROOT, "indexer/out/history");
export const KEYS_DIR = process.env.COUNCIL_KEYS_DIR ?? path.join(ROOT, "keepers/.keys");
export const STATE_FILE = path.join(ROOT, "keepers/.state.json"); // usdc mint etc. written by bootstrap

// ---------- RPC with failover (Helius primary, OrbitFlare fallback, then public) ----------
export function rpcUrls(): string[] {
  const urls = [process.env.HELIUS_RPC_URL, process.env.ORBITFLARE_RPC_URL, process.env.RPC_URL]
    .filter((u): u is string => !!u && u.length > 0);
  return urls.length ? urls : ["http://127.0.0.1:8899"];
}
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
export function rebuild() {
  provider = new AnchorProvider(connection(), new Wallet(admin), { commitment: "confirmed" });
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
export function councilKeys(): Keypair[] {
  fs.mkdirSync(KEYS_DIR, { recursive: true });
  return [0, 1, 2, 3, 4].map((i) => {
    const p = path.join(KEYS_DIR, `council-${i}.json`);
    if (!fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify([...Keypair.generate().secretKey]));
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
