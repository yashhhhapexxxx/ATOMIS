// Autopilot: one command that keeps every market moving with nobody at the keyboard.
//
//   npx tsx src/autopilot.ts
//       keepers loop (funding, liquidations, print markets, resolve/void, parlays, royalties), restarted on crash
//     + data watcher: re-runs the indexer, publishes any new print through the council, and re-syncs the app
//
//   npx tsx src/autopilot.ts --demo MIAMI-HOME --from 2008-01 --steps 24 --every 90
//     + also replays real historical months on a REPLAY feed, one print every N seconds, for a live demo
//
// Schedule (Zillow's monthly data update is on the 16th; see zillow.com/research/calendar):
//   from the release day until a new as_of appears: check every DATA_CHECK_FAST_MIN (default 60)
//   otherwise: check every DATA_CHECK_MIN (default 360)
// Set AUTOPILOT_NO_DATA=1 to run keepers only (no downloads).
//   npx tsx src/autopilot.ts --env ../app/.env.local    load HELIUS_RPC_URL etc. from a file (devnet only)
//
// Built to survive a laptop that sleeps: on every start it checks for data immediately, keepers resolve
// every market whose print has already arrived, and funding catches up (up to 21 missed periods).
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const KEEPERS = path.resolve(__dirname, "..");
const ROOT = path.resolve(KEEPERS, "..");
const APP = path.join(ROOT, "app");
const INDEXER = path.join(ROOT, "indexer");
const TILES = path.join(INDEXER, "out", "tiles.json");

const RELEASE_DAY = Number(process.env.ZILLOW_RELEASE_DAY ?? 16);
const SLOW_MIN = Number(process.env.DATA_CHECK_MIN ?? 360);
const FAST_MIN = Number(process.env.DATA_CHECK_FAST_MIN ?? 60);
const PYTHON = process.env.PYTHON ?? "python3";
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";

const ts = () => new Date().toISOString().slice(11, 19);
const log = (tag: string, msg: string) => console.log(`${ts()} [${tag}] ${msg}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let stopping = false;

/** Runs a command to completion, prefixing its output. Resolves with the exit code. */
function run(tag: string, cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env } });
    const pipe = (s: NodeJS.ReadableStream) =>
      s.on("data", (b: Buffer) => b.toString().split("\n").filter(Boolean).forEach((l) => log(tag, l)));
    pipe(child.stdout);
    pipe(child.stderr);
    child.on("error", (e) => { log(tag, `failed to start: ${e.message}`); resolve(1); });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

/** Keeps a long-running command alive: restarts it with backoff (5 s doubling to 60 s) whenever it exits. */
async function supervise(tag: string, cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = {}) {
  let backoff = 5_000;
  while (!stopping) {
    const started = Date.now();
    const code = await run(tag, cmd, args, cwd, env);
    if (stopping) return;
    if (Date.now() - started > 120_000) backoff = 5_000; // it ran fine for a while: reset the backoff
    log(tag, `exited with ${code}; restarting in ${backoff / 1000}s`);
    await sleep(backoff);
    backoff = Math.min(backoff * 2, 60_000);
  }
}

/** Digest of what the market cares about (id, as_of, value, yield), so a re-download of the same data is a no-op. */
const sha = (f: string) => {
  try {
    const t = JSON.parse(fs.readFileSync(f, "utf8")).tiles as { id: string; as_of: string; value: number; yield_bps: number | null }[];
    return crypto.createHash("sha256").update(JSON.stringify(t.map((x) => [x.id, x.as_of, x.value, x.yield_bps]))).digest("hex");
  } catch { return ""; }
};
const latestAsOf = (): string => {
  try {
    const t = JSON.parse(fs.readFileSync(TILES, "utf8")).tiles as { kind: string; as_of: string }[];
    return t.filter((x) => x.kind === "home").map((x) => x.as_of).sort().pop() ?? "";
  } catch { return ""; }
};

/** True from the release day until the data for the previous month has landed. */
function inReleaseWindow(now: Date, asOf: string): boolean {
  if (now.getUTCDate() < RELEASE_DAY) return false;
  // On the 16th of month M, Zillow publishes data for month M-1. as_of looks like "2026-10-31".
  const want = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  return asOf.slice(0, 7) < want;
}

/** indexer → council publish → app sync. publish.ts skips tiles whose as_of was already published. */
async function dataCycle() {
  const before = sha(TILES);
  const code = await run("indexer", PYTHON, ["-m", "indexer.compute", "--refresh"], INDEXER);
  if (code !== 0) { log("data", "indexer failed; keeping the last published values"); return; }
  if (sha(TILES) === before) { log("data", `no new data (latest as_of ${latestAsOf()})`); return; }
  log("data", `new data (latest as_of ${latestAsOf()}): publishing through the council`);
  if ((await run("publish", NPX, ["tsx", "src/publish.ts"], KEEPERS)) !== 0) { log("data", "publish failed; will retry next cycle"); return; }
  if ((await run("sync", NPM, ["run", "sync"], APP)) !== 0) { log("data", "app sync failed"); return; }
  log("data", "published and synced: the app picks it up within a minute");
}

async function dataLoop() {
  while (!stopping) {
    try { await dataCycle(); } catch (e: any) { log("data", `error: ${e?.message ?? e}`); }
    const fast = inReleaseWindow(new Date(), latestAsOf());
    const mins = fast ? FAST_MIN : SLOW_MIN;
    log("data", `next check in ${mins} min${fast ? " (release window)" : ""}`);
    await sleep(mins * 60_000);
  }
}

/**
 * Loads KEY=VALUE lines from an env file into process.env (keys already set win), so the keepers see
 * HELIUS_RPC_URL etc. Values are never logged. Opt-in with --env, because a Helius URL in the env
 * switches the keepers to devnet: don't pass it for a localnet demo.
 */
function loadEnvFile(file: string) {
  const f = path.resolve(process.cwd(), file);
  if (!fs.existsSync(f)) { log("autopilot", `env file not found: ${f}`); return; }
  const keys: string[] = [];
  for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith("#")) continue;
    const v = m[2].replace(/^(['"])(.*)\1$/, "$2");
    if (process.env[m[1]] === undefined) { process.env[m[1]] = v; keys.push(m[1]); }
  }
  log("autopilot", `loaded ${keys.length} env vars from ${path.basename(f)}: ${keys.join(", ")}`);
}

async function main() {
  const a = process.argv;
  const arg = (k: string, d: string) => (a.indexOf(k) >= 0 ? a[a.indexOf(k) + 1] : d);
  if (a.includes("--env")) loadEnvFile(arg("--env", ".env"));
  log("autopilot", `root ${ROOT} · release day ${RELEASE_DAY} · data check ${SLOW_MIN}/${FAST_MIN} min`);

  const jobs: Promise<unknown>[] = [
    supervise("keepers", NPX, ["tsx", "src/keepers.ts"], KEEPERS, { ZILLOW_RELEASE_DAY: String(RELEASE_DAY) }),
  ];
  if (process.env.AUTOPILOT_NO_DATA !== "1") jobs.push(dataLoop());

  const di = a.indexOf("--demo");
  // same cluster rule as common.ts: replay feeds are localnet-only
  const rpc = process.env.HELIUS_RPC_URL || process.env.ORBITFLARE_RPC_URL || process.env.RPC_URL || "";
  const cluster = process.env.CLUSTER || (rpc === "" || /127\.0\.0\.1|localhost/.test(rpc) ? "localnet" : /devnet/i.test(rpc) ? "devnet" : /mainnet/i.test(rpc) ? "mainnet" : "custom");
  if (di >= 0 && cluster !== "localnet") log("autopilot", `--demo refused on ${cluster}: replay is localnet-only; running keepers and data only`);
  else if (di >= 0) {
    const tile = a[di + 1] ?? "MIAMI-HOME";
    const args = ["tsx", "src/publish.ts", "--replay", tile, "--from", arg("--from", "2008-01"),
      "--steps", arg("--steps", "24"), "--every", arg("--every", "90")];
    log("autopilot", `demo replay: ${tile} from ${arg("--from", "2008-01")}, a print every ${arg("--every", "90")}s`);
    jobs.push(run("replay", NPX, args, KEEPERS).then((c) => log("replay", `finished (${c})`)));
  }

  const stop = () => { stopping = true; log("autopilot", "stopping"); setTimeout(() => process.exit(0), 500); };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  await Promise.all(jobs);
}

main().catch((e) => { console.error(e); process.exit(1); });
