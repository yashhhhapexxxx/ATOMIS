> **Scope update (2026-12-07, after the full build):** the product is **housing perps + prediction markets**, with the Owner Shield attestor kept. The game layer (duels, Guess the Price, XP, Arena, Blinks) and all ZK / zkTLS / Noir work are **removed from scope**. The game program source now lives in `game-archive/blocks_game` (outside the build). Tests: 90 Rust tests pass (oracle 16, perps 29, predict 25, shield 19, end-to-end 1). Keepers and app type-check. Devnet deploy is still pending SOL.

## Current backend status (2026-12-07, supersedes the table below)
| Area | State |
|---|---|
| Oracle (3-of-5, commit-reveal, weighted median, stake, reputation, slashing, 7-day method timelock) | built, tested |
| Oracle trust | admin cannot write a feed value; only council rounds, `init_feed` at round 0, and `admin_resume` after 24h paused |
| Perps (rent funding, LP vault, partial liquidation, insurance fund, volatility-based margin, private positions, paused-feed checks, leverage cap read from Opacity) | built, tested |
| Predict (pm-AMM buy/sell/redeem/void, sealed bets, parlays with reference price and same-slot refusal) | built, tested |
| Royalty routing: 20% of perps taker fees routed to the shield royalty pool each epoch via a signed CPI (`route_royalties`, keeper job); tested at runtime in `royalty_route.rs` | built, tested |
| Shield (attestor-signed range commitment, one-click hedge CPI, opacity score, data royalties) | built, tested; attestor service not built |
| Non-housing index tiles (simulated, labelled SIMULATED) and bundle index | built (indexer) |
| Arbitrage keeper | built, dry-run by default; cannot execute until RENT perps exist on chain |
| Keepers | updated for the new layouts (type-checked; not yet run against a validator) |
| Devnet deploy | pending: admin wallet has 10 SOL, needs more |

**Still open:** devnet deploy; live keeper run against a validator; account migration for existing devnet accounts (layouts changed); Squads multisig; Phoenix LP hedge (roadmap); royalty fee routing from perps; on-chain enforcement of spreads (advisory only).

---

# BLOCKS: Backend, phase by phase

## ✅ Status update (2026-12-05): 200 housing perps, 3-source oracle, crash recovery, backtest
Run on a fresh local validator: `./scripts/e2e-local.sh` → **E2E OK**.

**Scale and oracle**
- **201 housing perps**: the 200 largest US metros plus the US index. Liquidity is tiered: the top 20 and US get $500k LP with a $250k cap per side; the other 180 get $100k with $50k.
- **210 feeds**, each priced by **3 sources** (Zillow ZHVI, Realtor.com, FHFA). Each council member reveals one source; the median goes on chain. All 200 metros have all 3 sources.
- New oracle instructions:
  - `abort_round`: admin recovery from a publisher crash.
  - `close_submission`: rent refund, ~1.3 SOL per monthly pass saved.
- The publisher saves salts before committing, then resumes or aborts after a crash. Reveals wait for a slot after every commit.

**Tests passed**
- Rust unit tests and LiteSVM e2e (now including `abort_round` and `close_submission`).
- `oracle-recovery-check.ts`: 3/3.
- Second publish pass: 210/210 skipped as unchanged.
- 418 print markets created.
- Bots traded.
- game-shield-check 8/8: the Shield runs its real path on SF-HOME, a $200k short via CPI.
- Austin 2022 replay: 5× long partly liquidated twice, markets resolved NO, funding cranked.

**Backtest:** `python3 -m indexer.backtest` → see `BACKTEST.md`. On real 2000–2026 data:
- A 1× long since 2015 was profitable in 200/200 cities, median +7.7%/yr.
- Owner Shield beat no hedge in 61/62 cities that fell in 2022.

**Devnet cost:** ≈3.2 SOL to bootstrap 210 feeds and 201 perps, then ≈1.9 SOL per monthly cycle for new print markets. Submission rent is now refunded.

## ✅ Status (2026-12-04, built and tested on a local validator)
| Phase | State | Proof |
|---|---|---|
| 0 Workspace + IDE | done | `.vscode/settings.json`, `.vscode/tasks.json`, `.gitignore`, `.env.example`, `scripts/*.sh` |
| 1 Indexer (real data) | done | `indexer/` → 16 tiles from Zillow ZHVI/ZORI, FRED, Inside Airbnb; `python3 -m indexer.compute` |
| 2 `blocks_oracle` | done | 3-of-5 commit→reveal→median, max-move pause, source sha256 |
| 3 `blocks_perps` | done | LP vault, rent funding + clamp, side caps, contrarian fee waiver, partial liquidation |
| 4 `blocks_predict` | done | pm-AMM (dynamic), buy/sell/resolve/redeem/sweep, fixed-odds parlays |
| 5 `blocks_game` | done | players, admin `flag_bot` for demo bots, Brier-scored forecasts, Guess the Price, oracle-settled duels |
| 6 `blocks_shield` | done* | owner range commitment → one-click short via CPI into perps; data points → opacity score |
| 7 Keepers | done | funding, liquidations, market create/resolve, RPC failover, labelled bots, REPLAY |
| 8 E2E | done | `./scripts/e2e-local.sh` → 8 Rust unit tests, LiteSVM e2e, 8 game/shield checks, Austin 2022–23 replay → **E2E OK** |

**Not done yet / honest gaps**
- **Devnet deploy:** needs about 14 devnet SOL on `~/.config/solana/blocks-dev.json` (`CFZphNGpZw4BGeZg2fQPEhR6bCqLMBPxcdZXzhqrVrzC`), and airdrops were rate-limited. Get SOL at faucet.solana.com, then run `./scripts/deploy-devnet.sh`.
- **ZK (*):** the owner range is checked off-chain by an `attestor` co-signer, not yet by an on-chain Groth16 verifier. This is shown in the trust table. Noir isn't installed.
- **MagicBlock:** duels run on Solana L1 for now (60s minimum); ephemeral-rollup delegation isn't wired in yet.
- **Phoenix LP hedge:** this belongs to the frontend API and is listed in FRONTEND.md and PLAN.md.

**How to run everything**
```bash
./scripts/localnet.sh            # terminal 1: validator with all 5 programs
./scripts/e2e-local.sh           # terminal 2: full check (fresh validator: rm keepers/.state.json first)
cd keepers && npm run keepers    # long-running keepers;  npm run bots  (labelled demo bots)
npm run replay -- AUSTIN-HOME --from 2022-06 --steps 12 --every 10   # REPLAY real history
```
Program IDs: oracle `EPyZ7LUvrT1vJoNGpYUTfyEFKBLpBSj7L4YhU1zMehDZ` · perps `CeCXAMhvKfZy7wnc5A3spUSvbwPko7p5Hmy2dur9SxZA` · predict `2ERnunrk3mkB2Mpds5aM3KTZLtesQSASHNddE6KEmiwi` · game `2QLzaaG5HztcaEN6a3VfeLt7hKq4mgE6USVqFdgoFiN6` · shield `2cvz6moMvi3si5mkQ8TfD4hQHaJiBduL7kc9WLXVkeLu`.
IDLs + TS types for the frontend: `app/src/idl/`.

---

The backend is the on-chain programs, the data indexer and the keeper bots. Work through the phases in order. Each phase ends with an **acceptance check**; don't start the next phase until it passes.

Tooling on this machine (checked 2026-12-04): anchor-cli 1.1.2, solana-cli 4.1.2 (Agave), rustc 1.98, node 24.10, python 3.12. `nargo` (Noir) is **not installed**; Phase 6 installs it.
Anchor 1.x changed some APIs from 0.3x. When a snippet here disagrees with the installed version, **the docs for the installed version win** (`anchor --help`, https://www.anchor-lang.com/docs).

---

## Phase 0: Workspace and IDE (≈1h)

### 0.1 Create the workspace
```bash
cd ~/LARP
anchor init blocks --no-git          # creates programs/, tests/, Anchor.toml
cd blocks
for p in blocks_perps blocks_predict blocks_game blocks_shield; do anchor new $p; done
mv programs/blocks programs/blocks_oracle    # then rename in Cargo.toml + lib.rs + Anchor.toml
solana config set --url devnet
solana-keygen new -o ~/.config/solana/blocks-dev.json --no-bip39-passphrase   # dev-only key
solana config set --keypair ~/.config/solana/blocks-dev.json
solana airdrop 5     # use faucet.solana.com if rate-limited
```
Set `[provider] cluster = "devnet"`, `wallet = "~/.config/solana/blocks-dev.json"` in `Anchor.toml`.

### 0.2 VS Code setup
- Extensions: **rust-analyzer**, **Even Better TOML**, **ESLint**, **Prettier**, **Python**, **Tailwind CSS IntelliSense**, **Noir Language Support** (Phase 6).
- `.vscode/settings.json`:
```json
{
  "rust-analyzer.linkedProjects": ["blocks/Cargo.toml"],
  "rust-analyzer.cargo.features": "all",
  "rust-analyzer.check.command": "clippy",
  "editor.formatOnSave": true,
  "[rust]": { "editor.defaultFormatter": "rust-lang.rust-analyzer" },
  "python.defaultInterpreterPath": "${workspaceFolder}/indexer/.venv/bin/python"
}
```
- `.vscode/tasks.json`: one task per command so everything runs from **Ctrl+Shift+B**:
```json
{
  "version": "2.0.0",
  "tasks": [
    { "label": "anchor build", "type": "shell", "command": "anchor build", "options": { "cwd": "blocks" }, "group": "build", "problemMatcher": ["$rustc"] },
    { "label": "anchor test (local)", "type": "shell", "command": "anchor test", "options": { "cwd": "blocks" }, "group": "test" },
    { "label": "deploy devnet", "type": "shell", "command": "anchor deploy --provider.cluster devnet", "options": { "cwd": "blocks" } },
    { "label": "indexer: snapshot", "type": "shell", "command": ".venv/bin/python -m indexer.compute", "options": { "cwd": "indexer" } },
    { "label": "keepers: run", "type": "shell", "command": "npm run keepers", "options": { "cwd": "keepers" } }
  ]
}
```
- Debugging: use `msg!()` logs + `solana logs <PROGRAM_ID>` in a second terminal. For TS tests, add a VS Code "Node: Mocha" launch config pointing at `blocks/tests`.

### 0.3 Repo hygiene
- `.gitignore`: `target/`, `node_modules/`, `.env*`, `*.json` keypairs, `data/raw/*.gz`.
- `.env.example`: `HELIUS_RPC_URL=`, `ORBITFLARE_RPC_URL=`, `WORLD_APP_ID=`, `COUNCIL_KEYS_DIR=`. Keep real keys out of git.

**✅ Accept:** `anchor build` compiles all 5 programs; rust-analyzer shows no errors; `solana balance` > 2 SOL.

---

## Phase 1: Indexer with real data (≈3h)

`indexer/` (Python 3.12, venv):
```bash
cd ~/LARP && mkdir indexer && cd indexer
python3 -m venv .venv && .venv/bin/pip install pandas requests pydantic
```
Modules:
| File | Job |
|---|---|
| `sources.py` | URL list: Zillow ZHVI/ZORI metro CSVs, FRED `CSUSHPINSA` + `RSFSDP`, Inside Airbnb Lisbon/Austin |
| `fetch.py` | download → `data/raw/`, store `sha256` + fetch time in `data/manifest.json` |
| `compute.py` | per tile: `value`, `mom`, `yoy`, `yield_bps = rent*12/value*1e4`; Airbnb: median nightly price, demand proxy |
| `replay.py` | yields the historical series in order, at `--speed 1month=10s` |
| `out/tiles.json` | `[{id:"MIAMI-HOME", value, yield_bps, as_of, source_url, sha256}]` |

Tile IDs (start with these 9): `MIAMI-HOME, NYC-HOME, AUSTIN-HOME, SF-HOME, LA-HOME, PHX-HOME, SF-RENT, US-DINING, LISBON-STAY`.

**✅ Accept:** `tiles.json` matches `data/SNAPSHOT.md` (Miami yield 665 bps, Austin YoY −4.1%).

---

## Phase 2: `blocks_oracle` (≈4h)

Accounts:
```rust
#[account] pub struct Council { pub members: [Pubkey; 5], pub threshold: u8, pub admin: Pubkey }
#[account] pub struct Feed { pub id: [u8; 16], pub value: u64 /*1e6*/, pub yield_bps: u32,
                             pub as_of: i64, pub round: u64, pub source_sha: [u8; 32], pub max_move_bps: u16 }
#[account] pub struct Submission { pub feed: Pubkey, pub round: u64, pub member: Pubkey,
                                   pub commit: [u8; 32], pub revealed: Option<(u64, u32)> }
```
Instructions: `init_council`, `init_feed`, `commit(round, hash)`, `reveal(round, value, yield_bps, salt)`, `finalize(round)`.
- `hash = sha256(value ‖ yield_bps ‖ salt ‖ member)`.
- `finalize` needs ≥ threshold reveals → **median** → rejects if |Δ| > `max_move_bps` (sets `paused = true` instead).
- Staleness: `Feed::is_fresh(now, max_age)` helper used by every other program.

Off-chain `indexer/publish.ts`: loads 5 dev council keypairs, commits, waits 1 slot, reveals, finalizes.

Tests (`tests/oracle.ts`): happy path; only 2 reveals → finalize fails; wrong salt → reveal fails; +20% move → paused.

**✅ Accept:** 9 feeds on devnet hold real values; `solana account <feed>` decodes to the `tiles.json` numbers.

---

## Phase 3: `blocks_perps` (≈8h, the biggest)

Accounts: `Market`, `Vault` (USDC token account + LP mint), `Position`. (`InsuranceFund` is planned, not built.)
Instructions:
| Ix | Notes |
|---|---|
| `init_market(feed, κ, clamp_bps, oi_cap_side, max_lev=5)` | one per tile |
| `deposit_lp / withdraw_lp` | withdrawal limited by `free = vault − reserved(OI)`; **computed on-chain only** |
| `open_position(side, collateral, lev)` | checks feed fresh, side cap, leverage; stores `commit_hash = sha256(params)` |
| `close_position` | PnL = size × (mark − entry)/entry ± accrued funding |
| `crank_funding` | permissionless, every 8h |
| `liquidate(position)` | permissionless; 25% partial steps; 10% maintenance; 1% fee to liquidator. No insurance fund yet (planned) |

Math (fixed-point, `i128`, 1e6 scale):
```
skew      = (oi_long − oi_short) / max(oi_long + oi_short, 1)
mark      = index × (1 + skew × 0.5%)                         // vAMM-lite premium
premium   = (mark − index) / index
f_premium = premium + clamp(ι − premium, −γ, +γ)             // Binance-style clamp, paper 03
f_carry   = (yield_bps − usdc_rate_bps) / 1e4 / 1095          // per 8h, paper 02: longs earn rent
funding   = f_premium − f_carry                                // >0: longs pay shorts
```
Write the math in a pure `math.rs` module with **unit tests in Rust** (`cargo test`) before wiring it into instructions.

**✅ Accept:** `cargo test` (math) and `anchor test` pass. On devnet, a long on `MIAMI-HOME` with zero skew **receives** funding ≈ (6.65% − USDC rate)/1095 per period.

---

## Phase 4: `blocks_predict` with pm-AMM (≈6h)

1. Study github.com/Mattdgn/pm-amm (Solana pm-AMM) and Paradigm's pm-AMM paper. Port the core invariant into `pm_amm.rs` (fixed-point normal CDF/PDF, so implement a rational approximation and unit-test it against Python `scipy` values).
2. Accounts: `PrintMarket { feed, round_target, strike_bps, expiry, yes_mint, no_mint, pool, liquidity_L, resolved }`, `Parlay { owner, legs[≤4], stake }`.
3. Ixs: `create_market` (keeper), `buy/sell(yes|no)`, `resolve` (reads the oracle feed for `round_target`), `redeem`, `create_parlay`, `settle_parlay`.
4. Dynamic liquidity: `L_t = L_0 × sqrt((expiry − t)/(expiry − start))`.
5. Sealed mode (optional): `commit_bet(hash)` then `reveal_bet` after close.

**✅ Accept:** keeper creates "MIAMI-HOME next print ≥ +0.3% MoM"; two wallets trade; feed updates; market resolves; winner redeems 1 USDC per share.

---

## Phase 5: `blocks_game` + MagicBlock (≈4h)

- `Player { is_bot, xp, streak, brier_sum, n_forecasts, guesses, duel_wins }`. Admin-only `flag_bot` marks demo bots so leaderboards skip them. XP comes only from accuracy (Brier, Guess the Price % error, duel wins), never volume, so farming wallets earn nothing.
- `record_forecast` (called from predict CPI or keeper): Brier = (p − outcome)².
- `Duel { a, b, tile_a, tile_b, stake, start, end }`: `create`, `accept`, `settle`. Delegate the Duel account to a MagicBlock ephemeral rollup (follow MagicBlock's `ephemeral-rollups-sdk` docs for the installed version), commit back on `settle`.

**✅ Accept:** a duel runs and settles; leaderboard query excludes players flagged `is_bot`.

---

## Phase 6: `blocks_shield` + ZK (≈5h)

```bash
curl -L https://raw.githubusercontent.com/noir-lang/noirup/main/install | bash && noirup
```
(Read the install script before running it.)
- Circuit `circuits/value_range/src/main.nr`: private `value, salt`; public `commitment, lo, hi`; asserts `pedersen([value, salt]) == commitment` and `lo ≤ value ≤ hi`.
- Prove in the browser (`@noir-lang/noir_js` + a Groth16-compatible backend), verify on-chain with `groth16-solana`. If the backend toolchain fights you, fall back to a **labelled mock verifier**; don't burn more than 3h here.
- Ixs: `register_owner_proof`, `open_shield(hedge_ratio)` (CPI into `blocks_perps` open short), `submit_rent_proof`, `claim_royalties`.

**✅ Accept:** owner proves $350k–$450k for Austin, the shield opens a $200k short (50% of the midpoint).

---

## Phase 7: Keepers (≈3h, runs alongside phases 3–6)

`keepers/` (TypeScript, `@coral-xyz/anchor` or the client generated by Anchor 1.x, `@solana/web3.js`):
| Bot | Trigger |
|---|---|
| `funding.ts` | every 8h (REPLAY: every 10s) |
| `liquidator.ts` | Helius websocket on Position accounts; health < maintenance |
| `markets.ts` | after each feed finalize: resolve that round, create next round's markets |
| `arb-watch.ts` | HOME vs RENT×12/yield gap > 2% → emit event for the UI |
| `bots.ts` | demo traders (momentum, contrarian, hedger) — **flagged `is_bot` in their Player account** |
- RPC: Helius primary, OrbitFlare fallback (`rpc.ts` retries on error/timeout).

**✅ Accept:** kill Helius URL in `.env` → keepers keep running on OrbitFlare.

---

## Phase 8: End-to-end and hardening (≈3h)
- One script, `scripts/e2e.ts`: oracle update → open long → crank funding → print market → resolve → duel → shield. Runs green on devnet.
- `cargo clippy -- -D warnings`, `anchor test`, check for unchecked arithmetic (use `checked_*`), every account constraint has `has_one`/`seeds`.
- Export IDLs to `app/src/idl/` for the frontend (see `FRONTEND.md`).
- Generate the program ID table for the README.

**✅ Accept:** `e2e.ts` green twice in a row on devnet; IDLs committed.
