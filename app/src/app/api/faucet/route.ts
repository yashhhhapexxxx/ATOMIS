// Demo faucet (localnet/devnet only): 1,000 demo USDC + a little SOL for fees.
// Needs FAUCET_KEYPAIR_PATH (server-only) = the dev admin key that is the demo USDC mint authority.
import fs from "node:fs";
import path from "node:path";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";

const RPC = process.env.NEXT_PUBLIC_RPC_URL ?? "http://127.0.0.1:8899";
const last = new Map<string, number>();

export async function POST(req: Request) {
  if ((process.env.NEXT_PUBLIC_CLUSTER ?? "localnet") === "mainnet") return Response.json({ error: "faucet disabled on mainnet" }, { status: 403 });
  // P7: the admin key never lives on Vercel. Run the faucet on the keeper box and point the app at it.
  if (process.env.VERCEL) return Response.json({ error: "faucet runs on the keeper host, not on Vercel" }, { status: 503 });
  const keyPath = process.env.FAUCET_KEYPAIR_PATH;
  if (!keyPath) return Response.json({ error: "faucet not configured (FAUCET_KEYPAIR_PATH)" }, { status: 503 });

  let owner: PublicKey;
  try { owner = new PublicKey((await req.json()).owner); } catch { return Response.json({ error: "bad owner" }, { status: 400 }); }
  const k = owner.toBase58();
  if (Date.now() - (last.get(k) ?? 0) < 60_000) return Response.json({ error: "one faucet drip per minute" }, { status: 429 });
  last.set(k, Date.now());

  const cfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "public/data/config.json"), "utf8"));
  if (!cfg.usdcMint) return Response.json({ error: "no demo USDC mint yet (run bootstrap + npm run sync)" }, { status: 503 });
  const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(keyPath, "utf8"))));
  const conn = new Connection(RPC, "confirmed");
  try {
    if ((await conn.getBalance(owner)) < 0.05 * LAMPORTS_PER_SOL) {
      await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: owner, lamports: 0.2 * LAMPORTS_PER_SOL })), [admin]);
    }
    const ata = await getOrCreateAssociatedTokenAccount(conn, admin, new PublicKey(cfg.usdcMint), owner);
    const sig = await mintTo(conn, admin, new PublicKey(cfg.usdcMint), ata.address, admin, 1_000 * 1e6);
    return Response.json({ ok: true, sig, usdc: 1000 });
  } catch (e) {
    return Response.json({ error: String((e as Error).message ?? e).slice(0, 200) }, { status: 500 });
  }
}
