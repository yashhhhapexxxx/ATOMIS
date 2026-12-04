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
