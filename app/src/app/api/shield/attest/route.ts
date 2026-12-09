// Dev attestor for Owner Shield (localnet/devnet only).
// blocks_shield.register_owner_proof needs the owner AND the configured attestor to sign. This route plays
// the attestor: it builds the transaction (owner pays fees), signs as attestor, and returns it for the
// owner's wallet to sign and send. It does NOT check that the wallet owns the property: it only enforces the
// program's own rules (range ≤ 2× wide). A production attestor would verify title or tax records first.
// Needs ATTESTOR_SECRET_KEY (hosted) or ATTESTOR_KEYPAIR_PATH, falling back to FAUCET_KEYPAIR_PATH (the dev admin
// key is the bootstrap attestor). Without one it answers 503 before any transaction exists, so no wallet prompt.
import fs from "node:fs";
import { Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { BN } from "@anchor-lang/core";
import { connection, pda, programs } from "@/chain";
import { shieldPda } from "@/lib/shield";

const last = new Map<string, number>();

// Key from ATTESTOR_SECRET_KEY (JSON byte array, for hosted deploys such as Vercel) or from a keypair file.
function loadAttestor(): Keypair | null {
  try {
    const raw = process.env.ATTESTOR_SECRET_KEY?.trim()
      || (() => { const p = process.env.ATTESTOR_KEYPAIR_PATH ?? process.env.FAUCET_KEYPAIR_PATH; return p ? fs.readFileSync(p, "utf8") : ""; })();
    return raw ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw))) : null;
  } catch { return null; }
}

export async function POST(req: Request) {
  if ((process.env.NEXT_PUBLIC_CLUSTER ?? "localnet") === "mainnet") return Response.json({ error: "dev attestor disabled on mainnet" }, { status: 403 });
  const attestor = loadAttestor();
  if (!attestor) return Response.json({ error: "Attestor not configured on this server: set ATTESTOR_SECRET_KEY (or ATTESTOR_KEYPAIR_PATH)." }, { status: 503 });

  let owner: PublicKey, tile: string, lo: number, hi: number, commitment: number[], kind: number;
  try {
    const b = await req.json();
    owner = new PublicKey(b.owner); tile = String(b.tile);
    lo = Math.round(Number(b.lo) * 1e6); hi = Math.round(Number(b.hi) * 1e6);
    commitment = (b.commitment as number[]).map(Number); kind = Number(b.kind ?? 0);
    if (!/^[A-Z0-9-]{2,16}$/.test(tile) || commitment.length !== 32 || commitment.some((x) => !(x >= 0 && x <= 255))) throw new Error();
  } catch { return Response.json({ error: "bad request" }, { status: 400 }); }
  if (!(lo > 0 && hi >= lo && hi <= lo * 2)) return Response.json({ error: "range must be positive and at most 2× wide" }, { status: 400 });
  const k = owner.toBase58();
  if (Date.now() - (last.get(k) ?? 0) < 20_000) return Response.json({ error: "one attestation per 20 seconds" }, { status: 429 });
  last.set(k, Date.now());

  try {
    const feed = pda.feed(tile);
    const ix = await programs().shield.methods
      .registerOwnerProof(commitment, new BN(lo), new BN(hi), kind)
      .accountsPartial({ owner, attestor: attestor.publicKey, config: shieldPda.config(), feed, proof: shieldPda.proof(owner, feed), stats: shieldPda.stats(feed), systemProgram: SystemProgram.programId })
      .instruction();
    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    const tx = new Transaction({ feePayer: owner, recentBlockhash: blockhash }).add(ix);
    tx.partialSign(attestor);
    return Response.json({ ok: true, tx: tx.serialize({ requireAllSignatures: false }).toString("base64") });
  } catch (e) {
    return Response.json({ error: String((e as Error).message ?? e).slice(0, 200) }, { status: 500 });
  }
}
