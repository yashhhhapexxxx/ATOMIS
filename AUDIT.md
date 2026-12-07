> **Scope update (2026-12-07, after the full build):** the product is **housing perps + prediction markets**, with the Owner Shield attestor kept. The game layer (duels, Guess the Price, XP, Arena, Blinks) and all ZK / zkTLS / Noir work are **removed from scope**. The game program source now lives in `game-archive/blocks_game` (outside the build). Tests: 90 Rust tests pass (oracle 16, perps 29, predict 25, shield 19, end-to-end 1). Keepers and app type-check. Devnet deploy is still pending SOL.

Round 4 (2026-12-07) fixed the review findings: paused-feed checks on close and LP ops, paused rounds are not voidable, parlay same-slot and reference-price rules, Redeem button, release-day expiry, the admin no longer writes feed values (`unpause` removed), faucet and content writes disabled on Vercel. Game findings (G1–G3, T1 for game-shield-check) are archived with the game code. The replay reset (E2) no longer works, because `unpause` with a value was removed; use a fresh `REPLAY_TAG` feed id.

# BLOCKS: self-audit (2026-12-04)

Scope: `blocks/programs/*` (oracle, perps, predict, game, shield), `keepers/src/*`, `indexer/`.
Method: line-by-line review against the idea (real data, honest markets, rewards for accuracy not volume, LPs safe), plus attack scenarios.
Severity: **H** = funds or market integrity at risk · **M** = game/economics can be gamed · **L** = robustness.

| # | Sev | Where | Finding | Attack / failure | Fix |
|---|---|---|---|---|---|
| O1 | H | oracle `commit` | A member can still commit **after** others have revealed | Late member copies revealed values; commit-reveal stops protecting independence (paper 10) | Feed tracks round phase: commits close at the first reveal; reveals need `threshold` commits |
| O2 | H | oracle `Feed` | Only the latest value is stored | Markets and guesses resolved late read a *later* month's value → wrong outcome | Ring buffer of the last 16 `(round, value)`; `value_at(round)` |
| M1 | H | predict `buy/sell` | Trading allowed until `expiry_ts` even if the print already landed | Oracle publishes Oct data, market still open → buy the known winner risk-free, drain the creator | Trades require `feed.round < round_target` (feed passed in) |
| M2 | H | predict vault | No solvency check; redeem pays `min(win, vault)` | Dynamic-liquidity drift can leave the last winners unpaid | After every buy/sell: `vault ≥ max(yes_out, no_out)` or revert |
| M3 | H | predict `resolve` | Used `feed.value` at resolve time (see O2) | Wrong outcome if resolved late | Resolve on `value_at(round_target)` |
| M4 | H | predict parlays | Legs on the **same feed** are correlated but odds multiply as if independent | "Miami ≥0% AND Miami ≥0.3%" priced at ~4x, true ~2x → pool drained | Legs must be on distinct feeds; payout ≤ 25× stake; leg price floored at 5% |
| P1 | M | perps fee waiver | Waiver if `side_oi < other_oi` *before* the trade | One huge order on the small side flips the skew and still trades free | Waive only if the side is still ≤ the other side **after** the trade |
| P2 | H | perps `open_position` | OI capped only by a fixed number, not by LP capital | LPs withdraw/lose capital → traders' winnings exceed the vault | Side OI also ≤ 2 × LP NAV |
| P3 | H | perps `liquidate` | No oracle freshness check | Keeper liquidates on a paused/stale price | Require `feed.is_usable` |
| G1 | M | game `forecast` | Same as M1 | Forecast after the print → free perfect Brier scores and XP | Require `feed.round < market.round_target` |
| G2 | M | game `score_guess` | Same as O2 | Late scoring compares to a later month | Score on `value_at(round_target)` |
| G3 | L | game duels | No cancel | Unaccepted duel locks the stake forever | `cancel_duel` by creator before acceptance |
| K1 | H | keepers `publish` live | Republishing identical data creates a **new round** | "Next print" markets resolve on a non-new print → wrong outcomes, fake activity | Skip a tile if its source sha256 and value equal what's on-chain |
| S1 | L | shield | Range proof is attestor-checked, not on-chain ZK | Trust in the attestor | Documented in the trust table; unchanged |
| D1 | L | indexer | `*-RENT` tiles carried the home yield | Confusing number in UI | RENT tiles get `yield_bps = null` |

Status: all H/M items fixed below and re-tested (see bottom).

## Re-test after fixes (2026-12-04)
- `anchor build`: all 5 programs build. Feed/Market/token accounts are now boxed, because the larger Feed overflowed the stack.
- Rust: 8 unit tests pass. The LiteSVM e2e test also passes and now checks that:
  - a late commit after a reveal fails (O1)
  - history keeps rounds 2 and 3 (O2)
  - buying after the print fails (M1)
  - a same-feed parlay fails (M4)
- `npx tsc --noEmit` passes. The bots only build parlays with legs on different tiles.
- `./scripts/e2e-local.sh` on a fresh validator prints **E2E OK**, including all 8 game and shield checks and the Austin 2022 replay.
- Note: the funding crank logging "TooEarly" is expected. It simply waits for the next funding interval.

## Housing-perps emphasis (2026-12-04)
- Found while doing this: the K1 "skip unchanged" check ignored `yield_bps`, so a yield change was never published (the US-HOME feed sat at 0%). It now compares the yield too.
- US-HOME now has a perp. Its yield is 6.30%, computed from Zillow's "United States" ZORI and ZHVI rows. That makes **7 housing perps live**, all with real rent funding.

## Round 2 (2026-12-05): 200 perps, 3-source oracle, crash recovery

| # | Sev | Where | Finding | Fix |
|---|---|---|---|---|
| O3 | H | oracle | A publisher crash between commit and reveal (salts lost) bricked the feed for good: `commit` uses `init`, and there was no way to abort a round. This happened to CINCINNOH-HOME in testing | New admin `abort_round(round)`: closes that round's submissions and resets the counters. The publisher writes salts to `keepers/.keys/salts/` **before** committing, then resumes (reveal only) if they exist, or calls `abort_round` and recommits if they don't |
| O4 | M | oracle | Submission accounts were never closed: ~0.0061 SOL per tile per round, ≈1.3 SOL per monthly pass across 210 feeds | New `close_submission` (member, after finalize). The publisher closes all 3 in one transaction right after finalize. Member top-up dropped from a full pass of rent to a 20-round buffer |
| K2 | M | publish.ts | Single-transaction batching sent reveals in the commit's slot (`RevealTooEarly`) | The publisher waits until the confirmed slot passes the commit's slot (test agent's fix) |
| K3 | M | publish.ts | One failing tile aborted the whole run | Failures are caught and reported per tile; the exit code is still 1 (test agent's fix) |
| K4 | L | keepers.ts | ~420 single `getAccountInfo` calls per tick, plus one feed fetch per market, would hit devnet RPC limits | Batched `getMultipleAccountsInfo` (100 per call) and one `feed.all()` per tick |
| T1 | L | game-shield-check | With tiered caps, the Austin ($50k cap) Shield test silently took its "cap reached" fallback | The Shield test now uses SF-HOME (top-20, $250k cap), so the real CPI hedge path runs |
| D2 | M | docs | Docs said "longs earn 6.65%"; on chain longs earn **rent yield − cash rate** (Miami +2.65%/yr net) | IDEA, WORKFLOW and LESSONS corrected. 12 of 200 cities have negative carry |

Tests added:
- LiteSVM e2e: `abort_round` (a non-admin is rejected, the submissions are closed, the round re-commits) and `close_submission` (accounts gone, rent back to the member).
- `keepers/src/oracle-recovery-check.ts`: on-chain lost-salts → abort and recommit; saved-salts → resume; and checks that submissions are closed and the salt file deleted.
- `scripts/e2e-local.sh` now runs the backtest, the recovery check and a second publish pass (all tiles must be skipped).

## Round 3 (2026-12-05): execution gaps (devnet and future months)
Goal: nothing that breaks a devnet run, a rehearsal, a restart or next month's data. No product change.

| # | Sev | Gap (what would have happened) | Fix |
|---|---|---|---|
| E1 | C | Bots opened a parlay every minute and nothing settled them. That cost ≈3 SOL/day in rent, and the $200k parlay pool would have been full in ~10 days | Keepers settle parlays once all legs resolve. `settle_parlay` now **closes** the account (rent back to the bettor, pool reserve freed). Each bot holds at most 3 open parlays |
| E2 | C | Re-running the Austin replay (rehearsal, then the live demo) jumped +14% from the last run's value, which paused the feed and froze the demo. `scenario open` also failed on leftover positions | The replay feed is reset to its start month (`unpause`) on every run. `scenario open` closes or reaps old positions first |
| E3 | H | Prediction markets whose print can never come (fell out of the 16-round history, feed stalled, metro delisted) would lock user USDC forever | New permissionless `void_market`: after expiry (lost print) or expiry + 45 days (stalled feed), every YES/NO share redeems at $0.50. The vault always covers this. A parlay with a voided leg refunds its stake. Keepers void automatically |
| E4 | H | Reveals and finalize were separate transactions, so revealed values were readable on chain and tradable for seconds (or a day if finalize failed) | Reveals + finalize go in **one** transaction. `buy`, `sell` and `forecast` also refuse while `feed.commits > 0` (print mid-publish) |
| E5 | H | Publishing into a paused feed burned a round on every run, leaving markets on those rounds unresolvable | The publisher skips paused feeds, flags them and exits 1, for the admin to check and `unpause` |
| E6 | H | A Realtor- or FHFA-only refresh changed the median, so a "new print" was published with no new Zillow month | A new round needs a newer Zillow month (`published[tile]` in the cluster state file) |
| E7 | H | Lost council keys were silently regenerated, so every commit failed (`NotMember`) and nothing could rotate them, leaving the oracle bricked | Keys are only created by bootstrap; elsewhere a missing key is a clear error. New admin `set_members` instruction rotates the council (tested) |
| E8 | H | Keepers never loaded `.env`, and RPC failover could jump from devnet to a local validator. `.state.json` mixed clusters, so a localnet mint was reused on devnet | `.env` is loaded. Failover stays inside one cluster (`CLUSTER`). The state file is per cluster (`.state.<cluster>.json`). Bootstrap replaces a saved mint that doesn't exist on this cluster |
| E9 | H | Bootstrap died between `init_market` and `deposit_lp`, and the re-run skipped the market, so it had no LP and every trade failed. The parlay pool had the same pattern | Init and deposit are checked separately, and the pool is seeded whenever its vault is empty |
| E10 | H | Zillow ranking shifts between months would swap boundary metros in and out, orphaning their feeds and markets | `indexer/registry.json`: metro ids are append-only. A delisted metro is skipped with a warning (its markets void) |
| E11 | H | Indexer: one failed download stopped all tiles, a partial download could be reused, and column renames silently dropped sources | Downloads go to a temp file then rename, keeping the last good file on failure. Zillow and Realtor headers are checked. Compute fails loudly if fewer than 90% of metros have 3 sources |
| E12 | M | After keeper downtime funding charged every missed period at today's skew, so a day down on the 60 s replay market wiped all positions | `crank_funding` applies at most 21 missed periods (one week at 8 h) |
| E13 | M | Funding premium: κ=1 with 8 h periods charged the crowded side 55–490%/yr | κ=0.02, γ=0: ≈11%/yr at full skew (live and replay markets) |
| E14 | M | No priority fees, and an expired blockhash failed the transaction (devnet congestion) | Every Anchor transaction and publisher transaction carries a priority fee (default 20k µlamports off localnet) and is re-sent up to 3× on an expired blockhash |
| E15 | M | `game-shield-check` writes synthetic prints into MIAMI/AUSTIN feeds | It refuses to run off localnet unless `ALLOW_TEST_PRINTS=1` |
| E16 | M | Prediction-market seed USDC was never returned (~$1.7M demo USDC per month) | Keepers `sweep` each admin market right after it resolves (winners stay fully covered) |
| E17 | M | Keepers fetched every prediction market ever made, every tick | Keepers fetch only unresolved markets (memcmp on `resolved`). Default tick is 30 s. A stray rejected promise no longer kills the loop |
| E18 | L | No devnet entries in Anchor.toml and no deploy script | `[programs.devnet]` added, plus `scripts/deploy-devnet.sh` (balance check, exact-size deploy, priority fee, then bootstrap, publish and keepers) |

Known, not changed (product rules): the Owner Shield hedge is 50% of the range midpoint, so one $200k hedge uses 80% of a top-20 metro's $250k short cap (caps are bootstrap settings). The app's copied IDLs are stale until the frontend runs `npm run sync`.
