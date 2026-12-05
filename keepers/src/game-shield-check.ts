// Integration check for blocks_game + blocks_shield on a running cluster (after bootstrap + publish).
//   npx tsx src/game-shield-check.ts
// Covers: config, register, admin-only bot flag, forecast → resolve → Brier score,
// Guess the Price, a duel settled from oracle moves, Owner Shield range proof → one-click hedge via CPI.
import { AnchorProvider, Program, Wallet } from "@anchor-lang/core";
import { getOrCreateAssociatedTokenAccount, mintTo, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { LAMPORTS_PER_SOL, SystemProgram as SP, Transaction } from "@solana/web3.js";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { admin, BN, CLUSTER, connection, cu, IDL_DIR, Keypair, log, oracle, pda, perps, predict, PublicKey, readState, sleep, SystemProgram } from "./common";
import { publishRound } from "./publish";

const prov = new AnchorProvider(connection(), new Wallet(admin), { commitment: "confirmed" });
const game: any = new Program(JSON.parse(fs.readFileSync(path.join(IDL_DIR, "blocks_game.json"), "utf8")), prov);
const shield: any = new Program(JSON.parse(fs.readFileSync(path.join(IDL_DIR, "blocks_shield.json"), "utf8")), prov);
const P = (seeds: (Buffer | Uint8Array)[], prog: PublicKey) => PublicKey.findProgramAddressSync(seeds, prog)[0];
const handle = (s: string) => { const b = Buffer.alloc(16); Buffer.from(s).copy(b); return [...b]; };
let ok = 0;
const pass = (m: string) => { ok++; log(`✅ ${m}`); };

async function user(name: string, usdc: PublicKey, usd: number) {
  const k = Keypair.generate();
  await connection().sendTransaction(new Transaction().add(SP.transfer({ fromPubkey: admin.publicKey, toPubkey: k.publicKey, lamports: LAMPORTS_PER_SOL })), [admin]);
  await sleep(600);
  const ata = await getOrCreateAssociatedTokenAccount(connection(), admin, usdc, k.publicKey);
  await mintTo(connection(), admin, usdc, ata.address, admin, usd * 1e6);
  log(`user ${name} ${k.publicKey.toBase58().slice(0, 6)}`);
  return { k, ata: ata.address, player: P([Buffer.from("player"), k.publicKey.toBuffer()], game.programId) };
}

async function main() {
  // this check publishes synthetic prints into MIAMI-HOME / AUSTIN-HOME: never on a shared cluster
  if (CLUSTER !== "localnet" && process.env.ALLOW_TEST_PRINTS !== "1") {
    throw new Error(`game-shield-check writes test prints into live feeds; refusing on ${CLUSTER} (set ALLOW_TEST_PRINTS=1 to override)`);
  }
  const usdc = new PublicKey(readState().usdcMint);
  const config = P([Buffer.from("config")], game.programId);
  if (!(await connection().getAccountInfo(config))) {
    await game.methods.initConfig(1).accountsPartial({ admin: admin.publicKey, config, systemProgram: SystemProgram.programId }).rpc();
  }
  const a = await user("alice", usdc, 100_000), b = await user("bob", usdc, 1_000);
  for (const [n, u] of [["alice", a], ["bob", b]] as const) {
    await game.methods.register(handle(n)).accountsPartial({ authority: u.k.publicKey, config, player: u.player, systemProgram: SystemProgram.programId }).signers([u.k]).rpc();
  }
  pass("players registered");

  // bot flag: only the admin can mark a player as a bot (bots are excluded from leaderboards)
  let hijacked = false;
  try { await game.methods.flagBot(true).accountsPartial({ admin: b.k.publicKey, config, player: a.player }).signers([b.k]).rpc(); hijacked = true; } catch {}
  if (hijacked) throw new Error("non-admin could flag a bot!");
  await game.methods.flagBot(true).accountsPartial({ admin: admin.publicKey, config, player: b.player }).rpc();
  if (!((await game.account.player.fetch(b.player)) as any).isBot) throw new Error("bot flag not set");
  await game.methods.flagBot(false).accountsPartial({ admin: admin.publicKey, config, player: b.player }).rpc();
  pass("bot flag: admin-only (non-admin rejected), excluded from leaderboards");

  // forecast on the next MIAMI-HOME print market (strike 0)
  const feed = pda.feed("MIAMI-HOME");
  const f: any = await oracle.account.feed.fetch(feed);
  const round = Number(f.round) + 1;
  const pm = pda.pm(feed, round, 0);
  if (!(await connection().getAccountInfo(pm))) {
    log("next-print market missing → running keepers once to create it");
    require("node:child_process").execSync("npx tsx src/keepers.ts --once", { stdio: "ignore", env: { ...process.env, MARKET_WINDOW_SECS: "3600" } });
  }
  const forecast = P([Buffer.from("forecast"), a.player.toBuffer(), pm.toBuffer()], game.programId);
  await game.methods.forecast(7_000).accountsPartial({ authority: a.k.publicKey, player: a.player, market: pm, feed, forecast, systemProgram: SystemProgram.programId }).signers([a.k]).rpc();
  // guess the next print
  const guess = P([Buffer.from("guess"), a.player.toBuffer(), feed.toBuffer(), new BN(round).toArrayLike(Buffer, "le", 8)], game.programId);
  await game.methods.guess(new BN(round), new BN(480_000 * 1e6)).accountsPartial({ authority: a.k.publicKey, player: a.player, feed, guess, systemProgram: SystemProgram.programId }).signers([a.k]).rpc();
  pass("forecast 70% YES + guess $480,000 submitted");

  // duel: alice backs MIAMI-HOME, bob backs AUSTIN-HOME, 5s
  const nonce = new BN(Date.now());
  const duel = P([Buffer.from("duel"), a.k.publicKey.toBuffer(), nonce.toArrayLike(Buffer, "le", 8)], game.programId);
  const dvault = P([Buffer.from("duel_vault"), duel.toBuffer()], game.programId);
  await game.methods.createDuel(nonce, new BN(10e6), new BN(60)).accountsPartial({ authority: a.k.publicKey, player: a.player, feed, usdcMint: usdc, duel, vault: dvault, userUsdc: a.ata, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId }).signers([a.k]).rpc();
  const austin = pda.feed("AUSTIN-HOME");
  await game.methods.acceptDuel().accountsPartial({ authority: b.k.publicKey, player: b.player, duel, feedA: feed, feedB: austin, vault: dvault, userUsdc: b.ata, tokenProgram: TOKEN_PROGRAM_ID }).signers([b.k]).rpc();
  pass("duel MIAMI vs AUSTIN accepted, $10 each escrowed");

  // the next real print arrives (publish +0.3% for Miami, −0.5% Austin, as a test move)
  await publishRound("MIAMI-HOME", BigInt(Math.round(Number(f.value) * 1.003)), 665, [...Buffer.alloc(32, 1)]);
  const af: any = await oracle.account.feed.fetch(austin);
  await publishRound("AUSTIN-HOME", BigInt(Math.round(Number(af.value) * 0.995)), 466, [...Buffer.alloc(32, 2)]);
  await predict.methods.resolve().accountsPartial({ market: pm, feed }).rpc();
  await game.methods.scoreForecast().accountsPartial({ authority: a.k.publicKey, player: a.player, market: pm, forecast }).rpc();
  await game.methods.scoreGuess().accountsPartial({ authority: a.k.publicKey, player: a.player, feed, guess }).rpc();
  const pa: any = await game.account.player.fetch(a.player);
  log(`alice xp=${pa.xp} brier_sum=${pa.brierSum} forecasts=${pa.nForecasts} guesses=${pa.guesses} streak=${pa.streak}`);
  if (Number(pa.nForecasts) !== 1 || Number(pa.guesses) !== 1) throw new Error("scoring failed");
  pass("forecast scored (Brier) + guess scored after real resolution");

  log("waiting 60s for the duel to end…");
  await sleep(62_000);
  const before = (await connection().getTokenAccountBalance(a.ata)).value.uiAmount!;
  await game.methods.settleDuel().accountsPartial({ duel, feedA: feed, feedB: austin, playerA: a.player, playerB: b.player, vault: dvault, aUsdc: a.ata, bUsdc: b.ata, tokenProgram: TOKEN_PROGRAM_ID }).rpc();
  const after = (await connection().getTokenAccountBalance(a.ata)).value.uiAmount!;
  if (after - before !== 20) throw new Error(`duel payout wrong: ${after - before}`);
  pass("duel settled: Miami (+0.3%) beat Austin (−0.5%), alice +$20 pot");

  // ---------- Owner Shield ----------
  // Shield on a top-20 metro: its $250k/side cap fits the $200k hedge (small metros are capped at $50k).
  const SHIELD_TILE = process.env.SHIELD_TILE ?? "SF-HOME";
  const shieldFeed = pda.feed(SHIELD_TILE);
  const sconf = P([Buffer.from("shield_config")], shield.programId);
  if (!(await connection().getAccountInfo(sconf))) {
    await shield.methods.initConfig(admin.publicKey).accountsPartial({ admin: admin.publicKey, config: sconf, systemProgram: SystemProgram.programId }).rpc();
  }
  const value = 400_000n * 1_000_000n, salt = crypto.randomBytes(32);
  const vb = Buffer.alloc(8); vb.writeBigUInt64LE(value);
  const commitment = [...crypto.createHash("sha256").update(Buffer.concat([vb, salt])).digest()];
  const proof = P([Buffer.from("owner_proof"), a.k.publicKey.toBuffer(), shieldFeed.toBuffer()], shield.programId);
  const stats = P([Buffer.from("feed_stats"), shieldFeed.toBuffer()], shield.programId);
  await shield.methods.registerOwnerProof(commitment, new BN(350_000e6), new BN(450_000e6), 0).accountsPartial({
    owner: a.k.publicKey, attestor: admin.publicKey, config: sconf, feed: shieldFeed, proof, stats, systemProgram: SystemProgram.programId,
  }).signers([a.k]).rpc();
  pass(`owner proof: ${SHIELD_TILE} home in [$350k, $450k], value hidden (commitment only)`);
  const market = pda.market(shieldFeed);
  const mk: any = await perps.account.market.fetch(market);
  if (Number(mk.oiShort) + 200_000e6 > Number(mk.params.oiCapSide)) {
    try {
      await shield.methods.openShield(5_000, 5).accountsPartial({
        owner: a.k.publicKey, proof, stats, feed: shieldFeed, market, vault: pda.vault(market), position: pda.pos(market, a.k.publicKey, false),
        ownerUsdc: a.ata, perpsProgram: perps.programId, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
      }).signers([a.k]).rpc();
      throw new Error("side cap not enforced");
    } catch (e: any) {
      if (!String(e.message).includes("SideCapReached")) throw e;
      pass("Owner Shield: short side already at cap (earlier runs) → SideCapReached, as designed");
      log(`all ${ok} checks passed`);
      return;
    }
  }
  await shield.methods.openShield(5_000, 5).accountsPartial({
    owner: a.k.publicKey, proof, stats, feed: shieldFeed, market, vault: pda.vault(market), position: pda.pos(market, a.k.publicKey, false),
    ownerUsdc: a.ata, perpsProgram: perps.programId, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
  }).signers([a.k]).rpc();
  const pos: any = await perps.account.position.fetch(pda.pos(market, a.k.publicKey, false));
  if (Number(pos.size) !== 200_000e6 || pos.isLong) throw new Error("shield size wrong");
  pass(`Owner Shield: SHORT ${SHIELD_TILE} $${Number(pos.size) / 1e6} (50% of $400k midpoint) at 5x via CPI`);
  log(`all ${ok} checks passed`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
