> **Scope update (2026-12-07, after the full build):** the product is **housing perps + prediction markets**, with the Owner Shield attestor kept. The game layer (duels, Guess the Price, XP, Arena, Blinks) and all ZK / zkTLS / Noir work are **removed from scope**. The game program source now lives in `game-archive/blocks_game` (outside the build). Tests: 90 Rust tests pass (oracle 16, perps 29, predict 25, shield 19, end-to-end 1). Keepers and app type-check. Devnet deploy is still pending SOL.

Sections 3.4 (`blocks_game`), the ZK prover rows, and the Noir/Groth16 parts of the diagram describe removed scope. The trust table in section 6 was corrected on 2026-12-07: the admin cannot write feed values.

# BLOCKS: Architecture

Product idea: see `IDEA.md`. This file says **how the system is built**: every component, the data it uses, and how the parts connect.

Core principle: **every number on screen comes from a real public dataset**, replayed through our on-chain oracle. Nothing is invented. Where we speed time up for the demo, the UI says so.

---

## 1. System diagram

```
 REAL DATA SOURCES (free, public)                 OFF-CHAIN SERVICES                      SOLANA (devnet → mainnet)
 ────────────────────────────────                 ──────────────────                      ─────────────────────────
 Zillow ZHVI (home values, monthly, metro/ZIP) ─┐
 Zillow ZORI (rents, monthly)                   │   ┌────────────────────┐   signed     ┌──────────────────────────┐
 FRED: Case-Shiller national (CSUSHPINSA)       ├──▶│  Indexer (TS/Py)    │──updates──▶ │ blocks_oracle            │
 FRED: restaurant & bar sales (RSFSDP)          │   │  - fetch + cache    │  (3 of 5)   │ - Council of Appraisers  │
 Inside Airbnb (listings, price, availability)  │   │  - normalise        │             │ - commit → reveal        │
 NHB RESIDEX (India city HPI, quarterly)        │   │  - compute indices  │             │ - stake, reputation,     │
 Kastle / office occupancy (weekly, public)    ─┘   │  - rental yields    │             │   stale + max-move guard │
                                                    └─────────┬──────────┘             └───────────┬──────────────┘
                                                              │ replay clock                        │ index + yield
                                                              ▼                                     ▼
 ┌──────────────────────┐   proofs   ┌───────────────────┐        ┌──────────────────────────────────────────────┐
 │ Owner (browser)      │──────────▶ │ zk prover (client) │──────▶ │ blocks_perps     one market per index tile    │
 │ zkTLS / Pedersen     │            │ Noir/Groth16 →     │        │ - LP vault (counterparty)                    │
 │ "value in range"     │            │ verified on-chain  │        │ - rent funding + clamp                       │
 └──────────────────────┘            └───────────────────┘        │ - side OI caps, 5x max, partial liquidation   │
                                                                  ├──────────────────────────────────────────────┤
 ┌──────────────────────┐  tx / Blinks                            │ blocks_predict   pm-AMM binary markets        │
 │ Next.js app          │───────────────────────────────────────▶ │ - one market per data print, parlays          │
 │ city map, tile sheet,│                                         ├──────────────────────────────────────────────┤
 │ arena, council       │◀── websockets (Helius) ─────────────────│ blocks_game      seasons, duels, XP, Mayors   │
 └──────────────────────┘                                         │ (MagicBlock ephemeral rollup for duels)       │
         ▲  Solflare (wallet)                                     ├──────────────────────────────────────────────┤
         └────────────────────────────────────────────────────────│ blocks_shield    owner hedge + data royalties │
                                                                  └──────────────────────────────────────────────┘
 Keepers (TS bots): funding crank, liquidations, market resolution, bundle-arb watcher. Anyone can run one.
```

---

## 2. Data layer (the "actual data")

| Tile / index | Source | Frequency | What we compute | Free? |
|---|---|---|---|---|
| `{METRO}-HOME` (Miami, NYC, Austin, SF, LA, Phoenix…) | Zillow ZHVI metro CSV | monthly | index = ZHVI ÷ base month × 100 | yes |
| `{METRO}-RENT` | Zillow ZORI metro CSV | monthly | index; YoY change | yes |
| **Rental yield → funding** | ZORI × 12 ÷ ZHVI | monthly | gross yield, the "rent you earn" | yes |
| `US-HOME` | FRED CSUSHPINSA (Case-Shiller national) | monthly | index | yes |
| `US-DINING` (restaurants) | FRED RSFSDP (food services & drinking places sales) | monthly | index, YoY | yes |
| `{CITY}-STAY` (Airbnb: Lisbon, Austin, NYC, London, Bangkok) | Inside Airbnb listings | quarterly snapshots | median nightly price; share of nights booked (from availability_365) | yes (CC BY 4.0, cite it) |
| `{IN-CITY}-HOME` (Mumbai, Bengaluru, Delhi…) | NHB RESIDEX | quarterly | city HPI | yes, public |
| `{CITY}-OFFICE` | Kastle Back to Work Barometer | weekly | occupancy % | public charts; read manually |

**Bundles (paper 08):** `HOUSE = LAND·STRUCTURE·RENT` is approximated as **HOME index** = **RENT index ÷ yield**. The perp on the bundle and the perps on its parts must agree, `price ≈ rent × 12 ÷ yield`; the gap is the arb mini-game.

**Replay clock:** the indexer can replay history (e.g. 2006–2012, 2020–2023) at 1 month = N seconds. Two modes:
- `LIVE`: latest real prints. Monthly markets resolve on real release dates.
- `REPLAY`: real historical series, sped up. Labelled `REPLAY · real data from <date range>`. This lets judges watch a 2008 crash or the 2021 boom happen in real data.

---

## 3. On-chain programs (Anchor, Rust)

### 3.1 `blocks_oracle`
- Accounts: `Council { members[5], threshold=3 }`, `Feed { id, value, yield_bps, ts, round }`, `Submission { member, commit_hash | value }`.
- Flow: `commit(hash(value‖salt))` → `reveal(value, salt)` → once ≥3 reveals: the **median** becomes the feed value.
- Guards: staleness window, max move per update (±5% for monthly data), source hash stored (sha256 of the CSV row) so anyone can check the value against the public file.
- Reputation (paper 10): weight = stake × reputation. Reputation drops more when a big-value market is involved and recovers slowly. Outliers are slashed.

### 3.2 `blocks_perps`
- `Market { feed, κ, ι_clamp, oi_long, oi_short, oi_cap_side, max_lev=5 }`, `Vault { usdc, lp_mint }`, `Position { owner, side, size, entry, collateral, commit_hash }`.
- Mark price = oracle index ± skew premium (vAMM-lite: premium grows with OI imbalance).
- **Funding every 8h** (papers 02, 03):
  `f = clamp-adjusted[ κ·(mark − index)/index ] − (rental_yield − usdc_rate)/1095`
  Longs **receive** the rental yield; the premium term pulls the mark back to the index.
- Liquidation: partial (25% steps), 10% maintenance margin. No insurance fund is built yet; losses beyond collateral are absorbed by LP NAV.
- Side OI caps, plus a fee rebate ("contrarian bonus") for the less popular side.

### 3.3 `blocks_predict` (pm-AMM)
- One binary market per scheduled print: e.g. "Miami ZHVI Dec 2026 ≥ +0.3% MoM?".
- Pricing: **pm-AMM** (Paradigm, Gaussian score; dynamic liquidity shrinking toward expiry). Fork or port github.com/Mattdgn/pm-amm.
- Resolution reads `blocks_oracle` at the print round. Parlays: a basket account that pays only if every leg pays.
- Sealed mode: commit the bet now, reveal after close (stops copy-trading).

### 3.4 `blocks_game`
- `Player { xp, streak, season_pnl, accuracy (Brier score), is_bot }`. Admin-only `flag_bot` keeps demo bots off leaderboards; XP comes only from accuracy, never volume.
- Duels: 24h escrow, both players pick tiles, winner = higher PnL %. Runs in a **MagicBlock ephemeral rollup**, settled back to Solana.
- Mayor of a tile = best Brier score on that tile's markets that season (NFT badge).
- Leaderboards rank **accuracy and PnL, never volume**.

### 3.5 `blocks_shield`
- Owner proves "I hold property worth V in [a, b] in city X" (ZK range proof over a Pedersen commitment, paper 07). Verified on-chain (Groth16 via `groth16-solana`).
- One-click hedge: opens a short on the city perp sized to the midpoint of the range × hedge ratio.
- Data royalties: owners who submit proven rent/value data to the index earn a share of the tile's fees.

---

## 4. Off-chain services
| Service | Stack | Job |
|---|---|---|
| Indexer | Python (pandas) + TS publisher | fetch CSVs, compute indices and yields, sign and send commit/reveal for 5 demo council keys |
| Keepers | TypeScript | funding crank, liquidations, market creation for each upcoming print, resolution, bundle-arb watcher |
| API | Next.js route handlers | tile list, history charts, source links for each value |
| Prover | Noir → Groth16 (in browser) | value-range and rent-range proofs |
| Bots (demo) | TS | simple traders (momentum, contrarian, hedger) on devnet so markets have activity, **labelled as bots** |

---

## 5. Frontend
Next.js + Tailwind + Pixi.js (isometric map). Wallet: Solflare via wallet-adapter. Realtime: Helius websockets. Every number has an ⓘ that links to its source row (CSV + date).

## 6. Trust table (shown in-app, paper 13)
| Party | Trusted for | Can't |
|---|---|---|
| Council (3 of 5) | index value. A bad value can liquidate positions and move LP NAV | move funds directly |
| Admin key (devnet: one key, not a multisig yet) | parameters, pause/unpause, and unpause with any value it sets, which can liquidate anyone | move user funds directly. Squads multisig and timelock are planned, not built |
| Keepers | liveness only | liquidate a healthy position |
| Owner range proof | nothing on-chain yet. An attestor checks the range off-chain; an on-chain ZK verifier is planned | fake a range (only if the attestor is honest) |
