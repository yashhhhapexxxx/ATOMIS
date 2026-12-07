// Owner Shield client helpers: PDAs (same seeds as blocks_shield) and the royalty epoch clock.
import { Buffer, PROGRAM_IDS, PublicKey } from "@/chain";

const find = (seeds: Buffer[]) => PublicKey.findProgramAddressSync(seeds, PROGRAM_IDS.shield)[0];
const u32le = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const enc = (s: string) => Buffer.from(s);

/** blocks_shield EPOCH_SECONDS: royalty epochs are 30 days. */
export const EPOCH_SECONDS = 30 * 86_400;
export const epochOf = (ts = Date.now() / 1000) => Math.floor(Math.max(0, ts) / EPOCH_SECONDS);

export const shieldPda = {
  config: () => find([enc("shield_config")]),
  proof: (owner: PublicKey, feed: PublicKey) => find([enc("owner_proof"), owner.toBuffer(), feed.toBuffer()]),
  stats: (feed: PublicKey) => find([enc("feed_stats"), feed.toBuffer()]),
  opacity: (feed: PublicKey) => find([enc("opacity"), feed.toBuffer()]),
  pool: (feed: PublicKey) => find([enc("royalty_pool"), feed.toBuffer()]),
  vault: (feed: PublicKey) => find([enc("royalty_vault"), feed.toBuffer()]),
  contributor: (feed: PublicKey, owner: PublicKey, epoch: number) => find([enc("contributor"), feed.toBuffer(), owner.toBuffer(), u32le(epoch)]),
  epochTotals: (feed: PublicKey, epoch: number) => find([enc("epoch_totals"), feed.toBuffer(), u32le(epoch)]),
};

/** sha256(address | value | salt) as 32 bytes. Only this hash goes on-chain; the inputs stay in this browser. */
export async function commitmentOf(address: string, value: number, salt: string): Promise<number[]> {
  const data = new TextEncoder().encode(`${address.trim().toLowerCase()}|${Math.round(value)}|${salt}`);
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))];
}
export const newSalt = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
