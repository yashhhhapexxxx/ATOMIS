# Atomis: usage and setup guide

Everything needed to use Atomis on devnet, run it on your own machine, test it, deploy it and keep it running.
Atomis runs on **Solana devnet** with **demo USDC**: no real money is involved anywhere.

| | |
| --- | --- |
| Live app | [https://atomis-gray.vercel.app](https://atomis-gray.vercel.app) |
| Cluster | Solana devnet |
| Demo USDC mint | `6hiCojxB5vQYbHwmQy9QKmjT6cQ8xqKjUqgYnFVNRzZ` |
| Programs | oracle `EPyZ7LUv…MehDZ`, perps `CeCXAMhv…r9SxZA`, predict `2ERnunrk…Emiwi`, shield `2cvz6moM…VkeLu` (full IDs in the [README](../README.md)) |

Contents:
1. [Use the live app](#1-use-the-live-app)
2. [Run everything on your machine (localnet)](#2-run-everything-on-your-machine-localnet)
3. [Run the app on your machine against devnet](#3-run-the-app-on-your-machine-against-devnet)
4. [Tests](#4-tests)
5. [Deploy to devnet](#5-deploy-to-devnet)
6. [Keepers and bots](#6-keepers-and-bots)
7. [Monthly oracle publishing](#7-monthly-oracle-publishing)
8. [Keys and safety](#8-keys-and-safety)
9. [Troubleshooting](#9-troubleshooting)

---

## 1. Use the live app

### 1.1 Set up a wallet

1. Install **Phantom**, **Solflare** or **Backpack**.
2. Switch the wallet to **devnet**:
   - Phantom: Settings → Developer settings → Testnet mode → **Solana Devnet**.
   - Solflare: Settings → Network → **Devnet**.
   - Backpack: Settings → Solana → RPC → **Devnet**.
3. Open [https://atomis-gray.vercel.app](https://atomis-gray.vercel.app), click **Launch app**, then **Connect wallet**.

If your wallet stays on mainnet, it will connect but show no demo USDC, and transactions will be simulated
against the wrong network.

### 1.2 Fund the wallet with SOL (fees)

You need a little devnet SOL for transaction fees and account rent (0.2 SOL is plenty to start).

- Web faucet: [https://faucet.solana.com](https://faucet.solana.com), choose **Devnet**, paste your address.
- Or from a terminal with the Solana CLI:

  ```bash
  solana airdrop 1 <YOUR_ADDRESS> -u devnet
  ```

### 1.3 Fund the wallet with demo USDC

Demo USDC is minted by the Atomis admin key, which never goes to Vercel. The **Faucet** button therefore
works only where the faucet server runs (an operator's machine, see [section 3](#3-run-the-app-on-your-machine-against-devnet)).
On the live site:

- **Ask the Atomis team** for demo USDC and send your wallet address. They run the faucet, which sends
  **1,000 demo USDC** per request (one request per minute per wallet) and tops up SOL to 0.2 if you have
  less than 0.05.
- **Operators** can send it directly from the machine that holds the admin key:

  ```bash
  # through a locally running app (section 3)
  curl -X POST http://localhost:3100/api/faucet -H 'content-type: application/json' \
       --data '{"owner":"<YOUR_ADDRESS>"}'

  # or mint any amount with the admin key (the mint authority)
  spl-token mint 6hiCojxB5vQYbHwmQy9QKmjT6cQ8xqKjUqgYnFVNRzZ 5000 --recipient-owner <YOUR_ADDRESS> \
       --mint-authority ~/.config/solana/blocks-dev.json --fee-payer ~/.config/solana/blocks-dev.json -u devnet
  ```

Check a balance:

```bash
spl-token balance 6hiCojxB5vQYbHwmQy9QKmjT6cQ8xqKjUqgYnFVNRzZ --owner <YOUR_ADDRESS> -u devnet
```

### 1.4 What to do in the app

| Page | What you can do |
| --- | --- |
| **Markets** | Pick a city or series, go long ("goes up") or short ("goes down") with up to 5× Boost. The order card shows the liquidation move and a what-if. Perps trade 24/7. |
| **Predict** | Buy YES or NO on the next monthly print ("up at all?", "up at least 0.3%?"). Trading closes on the **14th**; markets resolve on Zillow's **16th** release. Combine up to 4 legs into a parlay. |
| **Earn** | Deposit demo USDC into a market's LP vault and earn trading fees and funding. |
| **Shield** | Homeowners attest an address and value range, then open a one-click hedge (a short sized to the home). |
| **Portfolio** | Positions, LP, bets, parlays, proofs, royalties and transaction history. |
| **Oracle / Council** | Every published value with its three sources and the hash of the source data. |

Every market page shows a one-line banner with the next Zillow print, and on prediction markets the trading
close, in your local time.

Bot wallets (labelled in the app) trade so markets show activity. They are demo bots, not users.

---

## 2. Run everything on your machine (localnet)

A full copy of Atomis on a local validator: programs, oracle, markets, keepers and app.

### 2.1 Prerequisites

| Tool | Version used |
| --- | --- |
| Solana CLI (Agave) | 4.1.x (`solana --version`) |
| cargo-build-sbf | 4.1.x, with platform-tools **v1.57** installed (needed for SBPF v3 devnet builds) |
| Anchor CLI | 1.1.x or newer (`anchor --version`) |
| Rust | 1.89 (pinned in `blocks/Cargo.toml`) |
| Node.js | 24.x, with npm |
| Python | 3.11+ (indexer) |
| tmux | for the devnet keeper loop (section 6) |

Install the JS dependencies once:

```bash
(cd keepers && npm install)
(cd app && npm install)
```

Create a local admin key (it funds everything on localnet and is the demo USDC mint authority):

```bash
solana-keygen new -o ~/.config/solana/blocks-dev.json
```

### 2.2 Start the chain

```bash
./scripts/localnet.sh
```

This runs `anchor build`, starts `solana-test-validator` with the four programs preloaded at their declared IDs,
and airdrops 100 SOL to the admin key. Leave it running in its own terminal.

### 2.3 Build the data, the oracle and the markets

```bash
(cd indexer && python3 -m indexer.compute)     # real series → indexer/out/tiles.json
cd keepers
npx tsx src/bootstrap.ts      # demo USDC mint, council, 221 feeds, 216 perp markets + LP, parlay pool, shield
npx tsx src/publish.ts        # council commits → reveals → median, one round per tile
npx tsx src/keepers.ts --once # next-print prediction markets, funding, liquidations
npx tsx src/bots.ts --once    # optional: labelled demo trades
cd ..
```

`bootstrap.ts` is idempotent: re-run it until it prints `bootstrap done`. `BOOTSTRAP_ONLY=oracle` stops after the
oracle step (mint, council, feeds).

### 2.4 Start the app

```bash
cd app
npm run sync      # copies IDLs, indexer output and the demo USDC mint into the app
npm run dev       # http://localhost:3000
```

On localnet, connect your wallet with a custom RPC of `http://127.0.0.1:8899`, then use the **Faucet** button for
SOL and 1,000 demo USDC.

---

## 3. Run the app on your machine against devnet

Use this to run the faucet for others, or to test a change against live devnet state.

`app/.env.local` (never committed) holds:

| Variable | Meaning |
| --- | --- |
| `NEXT_PUBLIC_CLUSTER` | `localnet` or `devnet` |
| `NEXT_PUBLIC_RPC_URL` | RPC for the browser (public devnet: `https://api.devnet.solana.com`) |
| `DEVNET_RPC_HELIUS_URL` | private devnet RPC (keep it out of anything public) |
| `FAUCET_KEYPAIR_PATH` | path to the admin key (server-side faucet only) |
| `ATTESTOR_KEYPAIR_PATH` | path to the Shield dev attestor key (server-side only) |

Build and start against devnet without editing `.env.local` (process variables override it):

```bash
cd app
CLUSTER=devnet npm run sync
NEXT_PUBLIC_CLUSTER=devnet NEXT_PUBLIC_RPC_URL=https://api.devnet.solana.com npx next build
NEXT_PUBLIC_CLUSTER=devnet NEXT_PUBLIC_RPC_URL=https://api.devnet.solana.com npx next start -p 3100
```

Open `http://localhost:3100`. The faucet works here because the server can read `FAUCET_KEYPAIR_PATH`.

---

## 4. Tests

### 4.1 Rust programs

```bash
cd blocks
cargo test --lib          # 94 unit tests, native, no .so needed
```

The 7 LiteSVM integration tests in `programs/blocks_predict/tests/` load the built `.so` files. They pass on
SBPF v0 builds (`anchor build`, as `localnet.sh` does):

```bash
anchor build && cargo test      # 101 tests
```

They do not yet load SBPF v3 builds: LiteSVM 0.10 expects a different ELF machine type than platform-tools
v1.57/v1.58 produce. Devnet accepts and runs the v3 builds; the LiteSVM upgrade is a pending task.

### 4.2 App

```bash
cd app
npx tsc --noEmit -p .
npx eslint src
npx next build
```

### 4.3 Full backend check on localnet

With `./scripts/localnet.sh` running:

```bash
./scripts/e2e-local.sh
```

It runs the program tests, bootstraps, publishes, runs keepers and bots, checks oracle crash recovery, and
replays a real Austin 2022–23 scenario (a 5× long liquidated, a 1× hedge in profit, a print market resolving NO).

---

## 5. Deploy to devnet

Devnet no longer accepts SBPF v0–v2 programs (SIMD-0500), so programs are built for **SBPF v3**.
`scripts/deploy-devnet.sh` does this per program (`cargo build-sbf --arch v3 --tools-version v1.57`) and refuses
any `.so` whose ELF `e_flags` is not 3.

```bash
./scripts/deploy-devnet.sh                              # build + deploy all 4, then bootstrap, publish, first keeper pass
DEPLOY_ONLY=blocks_oracle ./scripts/deploy-devnet.sh    # build + deploy only the named programs, then stop
SKIP_DEPLOY=1 ./scripts/deploy-devnet.sh                # programs already deployed: setup steps only
```

- Each program is written to a buffer, then deployed from it at its **exact size**. If an upgrade later needs
  more room: `solana program extend <PROGRAM_ID> <BYTES> -u devnet`.
- The admin balance is checked before every SOL-spending step, and a buffer the script opened is closed (rent
  returned) if that program's deploy fails.
- Program ID keypairs are in `blocks/target/deploy/*-keypair.json`. **Back them up**: losing one means a new
  program ID.
- Check the ELF version of a build: `readelf -h blocks/target/deploy/blocks_oracle.so | grep Flags` (expect `0x3`).

The app deploys to Vercel from GitHub pushes to `main` (root directory `app`). Vercel only has two variables,
both public: `NEXT_PUBLIC_CLUSTER=devnet` and `NEXT_PUBLIC_RPC_URL=https://api.devnet.solana.com`.

---

## 6. Keepers and bots

**Keepers** (`keepers/src/keepers.ts`) keep the protocol moving every 30 s: funding, liquidations, next-print
prediction markets, resolution, parlay settlement, royalties and leverage caps.
**Bots** (`keepers/src/bots.ts`) are labelled demo traders (momentum, contrarian, hedger) that trade every 60 s so
the markets show activity.

On devnet they run in one tmux session, `atomis-devnet`:

```bash
./scripts/devnet-keepers.sh start    # start keepers (30 s) and bots (60 s); each restarts itself after a crash
./scripts/devnet-keepers.sh status   # running or not, last log lines, admin balance
./scripts/devnet-keepers.sh logs     # follow both logs
./scripts/devnet-keepers.sh stop     # stop both
```

Logs: `keepers/devnet.log`, `keepers/bots-devnet.log` (git-ignored). Attach to the session with
`tmux attach -t atomis-devnet` (detach with `Ctrl-b d`).

Useful settings:

| Variable | Default | Meaning |
| --- | --- | --- |
| `KEEPER_TICK_SECS` | 30 | keeper loop interval |
| `BOT_TICK_SECS` | 60 | bot loop interval |
| `ZILLOW_RELEASE_DAY` | 16 | day Zillow publishes each month |
| `RELEASE_BUFFER_DAYS` | 2 | trading closes this many days before the release (→ the 14th) |
| `FUNDING_INTERVAL_SECS` | 28800 | perp funding interval used at bootstrap (8 h) |

Keepers and bots spend a little devnet SOL from the admin wallet (fees, new accounts, bot top-ups). Check
`status` now and then and top the admin wallet up from the devnet faucet if needed.

---

## 7. Monthly oracle publishing

When Zillow publishes (the 16th):

```bash
(cd indexer && python3 -m indexer.compute)   # fetch the new month, hash every source file
cd keepers && CLUSTER=devnet npx tsx src/publish.ts   # council publishes the new round for every tile with new data
```

`publish.ts` skips tiles with no new Zillow month and resumes any round interrupted mid-way (salts are saved
before committing). The running keepers then resolve the prediction markets for that print and open the next
month's markets. Afterwards, refresh the app's data: `cd app && CLUSTER=devnet npm run sync`, commit, push.

---

## 8. Keys and safety

- Keys never go in git: `keepers/.keys/`, `blocks/target/deploy/*-keypair.json` and `.env*` are ignored.
- The admin key (demo USDC mint authority, faucet, keepers) stays on the operator's machine. **It never goes to
  Vercel.**
- Back up `keepers/.keys/` (council keys and oracle salts) and `blocks/target/deploy/*-keypair.json`.
- Keep private RPC URLs out of logs, commits and screenshots. The scripts mask URLs in their output.
- `keepers/.state.devnet.json` records the devnet demo USDC mint. Do not delete it: a new mint would not match
  the on-chain markets.

---

## 9. Troubleshooting

| Problem | Fix |
| --- | --- |
| Wallet connects but shows no USDC | Switch the wallet to **devnet** (section 1.1). |
| Faucet says "faucet runs on the keeper host" | Expected on Vercel. Ask the team, or run the app locally (section 3). |
| Faucet says "one faucet drip per minute" | Wait a minute and try again. |
| Deploy fails with `invalid account data` | The `.so` is not SBPF v3. Rebuild with the deploy script (section 5). |
| `can't find crate for core` with `--arch v3` | Platform-tools without a v3 sysroot. Use `--tools-version v1.57`. |
| `write-buffer` stalls on devnet | The script sends directly to validators (no `--use-rpc`). Re-run it; it resumes the same buffer. |
| `/markets` stays on "Loading markets…" | The RPC is rate-limited or unreachable. Refresh, or set a private RPC for local runs. |
| A prediction market will not resolve | Its print has not been published yet (`publish.ts`). After 45 days without a print it is voided and pays $0.50 per share. |
