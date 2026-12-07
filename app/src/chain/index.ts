// Chain client: program objects, PDAs (same seeds as the Rust programs) and helpers.
import { AnchorProvider, BN, Program, type Idl } from "@anchor-lang/core";
import { Connection, PublicKey, type Commitment } from "@solana/web3.js";
import { Buffer } from "buffer";
import oracleIdl from "./idl/blocks_oracle.json";
import perpsIdl from "./idl/blocks_perps.json";
import predictIdl from "./idl/blocks_predict.json";
import gameIdl from "./idl/blocks_game.json";
import shieldIdl from "./idl/blocks_shield.json";

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "http://127.0.0.1:8899";
export const CLUSTER = process.env.NEXT_PUBLIC_CLUSTER ?? "localnet";
const COMMITMENT: Commitment = "confirmed";

export const connection = new Connection(RPC_URL, COMMITMENT);

/** Minimal wallet shape Anchor needs; the wallet adapter's `useAnchorWallet()` satisfies it. */
export interface AnchorWalletLike {
  publicKey: PublicKey;
  signTransaction: AnchorProvider["wallet"]["signTransaction"];
  signAllTransactions: AnchorProvider["wallet"]["signAllTransactions"];
}

const readOnlyWallet: AnchorWalletLike = {
  publicKey: PublicKey.default,
  signTransaction: async () => { throw new Error("Connect a wallet to sign"); },
  signAllTransactions: async () => { throw new Error("Connect a wallet to sign"); },
};

// Programs are typed `any` on purpose: the IDL JSON import loses Anchor's literal types.
/* eslint-disable @typescript-eslint/no-explicit-any */
export function programs(wallet?: AnchorWalletLike | null) {
  const provider = new AnchorProvider(connection, (wallet ?? readOnlyWallet) as any, { commitment: COMMITMENT });
  return {
    provider,
    oracle: new Program(oracleIdl as Idl, provider) as any,
    perps: new Program(perpsIdl as Idl, provider) as any,
    predict: new Program(predictIdl as Idl, provider) as any,
    game: new Program(gameIdl as Idl, provider) as any,
    shield: new Program(shieldIdl as Idl, provider) as any,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export const PROGRAM_IDS = {
  oracle: new PublicKey(oracleIdl.address),
  perps: new PublicKey(perpsIdl.address),
  predict: new PublicKey(predictIdl.address),
  game: new PublicKey(gameIdl.address),
  shield: new PublicKey(shieldIdl.address),
};

// ---------- PDAs ----------
const enc = (s: string) => Buffer.from(s);
const u64le = (n: number | bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const i32le = (n: number) => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b; };
const find = (seeds: Buffer[], program: PublicKey) => PublicKey.findProgramAddressSync(seeds, program)[0];

export function feedId(tile: string): number[] {
  const b = Buffer.alloc(16);
  Buffer.from(tile).copy(b, 0, 0, 16);
  return [...b];
}
export const tileIdOf = (idBytes: number[]) => Buffer.from(idBytes).toString("utf8").replace(/\0+$/, "");

export const pda = {
  council: () => find([enc("council")], PROGRAM_IDS.oracle),
  feed: (tile: string) => find([enc("feed"), Buffer.from(feedId(tile))], PROGRAM_IDS.oracle),
  sub: (feed: PublicKey, round: number, member: PublicKey) => find([enc("sub"), feed.toBuffer(), u64le(round), member.toBuffer()], PROGRAM_IDS.oracle),
  market: (feed: PublicKey) => find([enc("market"), feed.toBuffer()], PROGRAM_IDS.perps),
  vault: (market: PublicKey) => find([enc("vault"), market.toBuffer()], PROGRAM_IDS.perps),
  lp: (market: PublicKey, owner: PublicKey) => find([enc("lp"), market.toBuffer(), owner.toBuffer()], PROGRAM_IDS.perps),
  pos: (market: PublicKey, owner: PublicKey, isLong: boolean) =>
    find([enc("pos"), market.toBuffer(), owner.toBuffer(), Buffer.from([isLong ? 1 : 0])], PROGRAM_IDS.perps),
  pm: (feed: PublicKey, round: number, strikeBps: number) => find([enc("pm"), feed.toBuffer(), u64le(round), i32le(strikeBps)], PROGRAM_IDS.predict),
  pmVault: (pm: PublicKey) => find([enc("pm_vault"), pm.toBuffer()], PROGRAM_IDS.predict),
  shares: (pm: PublicKey, owner: PublicKey) => find([enc("shares"), pm.toBuffer(), owner.toBuffer()], PROGRAM_IDS.predict),
  parlayPool: (mint: PublicKey) => find([enc("parlay_pool"), mint.toBuffer()], PROGRAM_IDS.predict),
  parlayVault: (pool: PublicKey) => find([enc("parlay_vault"), pool.toBuffer()], PROGRAM_IDS.predict),
  parlay: (owner: PublicKey, nonce: number | bigint) => find([enc("parlay"), owner.toBuffer(), u64le(nonce)], PROGRAM_IDS.predict),
};

export { BN, PublicKey, Buffer };

// ---------- fixed-point helpers ----------
export const SCALE = 1_000_000;
/** u64/i128 BN or number → JS number in "whole units" (1e6 scale). */
export const fx = (v: { toString(): string } | number | null | undefined) => (v == null ? 0 : Number(v.toString()) / SCALE);
export const num = (v: { toString(): string } | number | null | undefined) => (v == null ? 0 : Number(v.toString()));

/** Turn an Anchor error into a sentence a player understands. */
export function humanError(e: unknown): string {
  const msg = String((e as { message?: string })?.message ?? e);
  const known: [RegExp, string][] = [
    [/Leverage out of range|Leverage\b.*6003|6003/, "That leverage is too high for this market right now. Volatility limits leverage, so pick a lower multiple (the highest allowed is shown above the Boost slider)."],
    [/SideCapReached/, "This side is full. Take the other side and pay no fee (contrarian bonus)."],
    [/ZeroAmount|Amount too small/, "The amount is too small. The minimum trade is $1."],
    [/AccountNotInitialized|3012/, "Your account for this market is not set up yet. Try again in a moment."],
    [/ConstraintTokenMint|ConstraintTokenOwner|2014/, "Your wallet is on the wrong USDC account for this market. Refresh the page and try again."],
    [/BlockhashNotFound|block height exceeded|expired/i, "The network was slow and the transaction expired. Please try again."],
    [/Attempt to debit an account but found no record of a prior credit/i, "Your wallet has no SOL for network fees. Get some SOL and try again."],
    [/Transaction simulation failed/i, "The transaction could not be simulated. Check your wallet has USDC and SOL, then try again."],
    [/LpCapacity/, "Not enough LP money backs this market for a trade that big. Try a smaller size."],
    [/FeedUnusable|Stale|paused/i, "The price feed is paused or out of date. Trading waits for the next council round."],
    [/Closed/, "This market is closed: the month's number is already out."],
    [/Insolvent/, "That trade would leave the market unable to pay all winners."],
    [/CorrelatedLegs/, "Parlay legs must be on different cities."],
    [/LpCooldown/, "LP money is locked for 7 days after each deposit."],
    [/User rejected|rejected the request/i, "You cancelled the transaction in your wallet."],
    [/insufficient funds|0x1\b/i, "Not enough USDC or SOL in your wallet. Use the faucet."],
  ];
  if (/WALLET_TIMEOUT/.test(msg)) return "Your wallet did not respond. Check for the wallet popup (or unlock the wallet), then try again.";
  for (const [re, text] of known) if (re.test(msg)) return text;
  // unknown: never show raw program logs to a trader
  return "Something went wrong with that transaction. Please try again.";
}

/** Waits for a wallet + network action at most `ms`. A wallet popup that never opens, or an RPC that
 *  never answers, must not leave the button stuck on "Confirm in wallet…". */
export function withTimeout<T>(p: Promise<T>, ms = 90_000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("WALLET_TIMEOUT")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}
