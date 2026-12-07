> **Scope update (2026-12-07, after the full build):** the product is **housing perps + prediction markets**, with the Owner Shield attestor kept. The game layer (duels, Guess the Price, XP, Arena, Blinks) and all ZK / zkTLS / Noir work are **removed from scope**. The game program source now lives in `game-archive/blocks_game` (outside the build). Tests: 90 Rust tests pass (oracle 16, perps 29, predict 25, shield 19, end-to-end 1). Keepers and app type-check. Devnet deploy is still pending SOL.

Arena, Guess the Price, duels and Blinks are **removed from the frontend scope**. Remaining frontend work: LP deposit/withdraw panel, sell button, sealed-bet toggle, tile implied-forecast line, Owner Shield flow (attestor), simulated-data labels on every page, and the perps/markets updates for the new layouts.

# BLOCKS: Frontend and integration

Goal: a frontend that feels like a **living city game**, not a trading terminal, with every number coming from the chain or a real public file.

---

## 1. Stack
| Layer | Choice |
|---|---|
| Framework | Next.js (App Router) + TypeScript |
| Styling | Tailwind + shadcn/ui; Framer Motion for animation |
| City map | **Pixi.js** (isometric 2.5D, fast); fallback react-three-fiber if we want 3D |
| Charts | lightweight-charts (TradingView) for index history; sparklines in tiles |
| Wallet | `@solana/wallet-adapter` with **Solflare** first in the list |
| Chain client | IDLs from `blocks/target/idl/` → generated typed clients in `app/src/chain/` |
| Data fetching | TanStack Query; Helius websockets for live accounts |
| Sharing | Solana Actions / Blinks routes under `app/api/actions/` |
| Sound | Howler.js (coin drop on rent, chime on resolve), muted by default |

---

## 2. Visual direction ("fancy" but readable)
- **Theme: "Neon Real Estate at Night."** Deep navy background (#0B1020), tiles lit from within. Green glow = index up, coral = down; brightness = size of the move.
- **Tile height** = open interest. Tiles grow as more people trade them.
- **Weather layer:** a storm cloud over cities where the pm-AMM odds say a fall is likely; sunshine where a rise is likely. It's the forecast made visible.
- **Rent animation:** every funding tick, tiny gold coins float from the tile to your avatar flag.
- **Opacity fog:** tiles with few proven data points sit in light fog; each owner proof clears some of it.
- **Typography:** Inter for UI, JetBrains Mono for numbers; all numbers tabular, with a ⓘ source chip.
- **Motion rules:** 150–250ms, ease-out. Respect `prefers-reduced-motion`.
- **Accessibility:** never use colour alone (arrows ▲▼ too); contrast ≥ 4.5:1; keyboard navigation of tiles.

---

## 3. Screens
| Route | Screen | Key components |
|---|---|---|
| `/perps` | **Housing Perps desk (main focus, first in the nav; every other screen is equally complete)** | all 7 housing perps in one table: index, 24h mark, rent yield, funding/8h, long/short OI bars, LP NAV; one-click long/short; "Rent you've earned" counter |
| `/` | **City Map** | `<CityCanvas>` (Pixi), `<TileTooltip>`, top bar: wallet, XP, streak, REPLAY/LIVE toggle |
| `/tile/[id]` (sheet over map) | **Tile Sheet** (opens on the **Perp** tab by default) | price chart with source ⓘ, `<TradePanel>` (long/short slider, $1–$1000, 1–5x), "Rent you'd earn", implied forecast, next print odds, bundle check |
| `/events` | **Prints this week** | cards per data release with countdown, pm-AMM odds, `<ParlayBuilder>`, sealed 🔒 toggle |
| `/shield` | **Owner Shield** | 3-step wizard: pick city → prove value range (in-browser prover with progress bar) → one-click hedge |
| `/arena` | **Arena** | duel lobby, live duel view, season leaderboard (bots flagged by `flag_bot` excluded), Mayor badges |
| `/council` | **Council** | live commit → reveal timeline, member stake/reputation, source hashes, trust table |
| `/quest` | **Guess the Price** | metro + month card, slider guess, reveal real Zillow value with a flip animation |

---

## 4. Integration with the backend

### 4.1 Program clients
```
app/src/chain/
├─ idl/                 copied from blocks/target/idl after each anchor build (script: npm run sync-idl)
├─ programs.ts          Program objects for oracle, perps, predict, game, shield (program IDs from env)
├─ pdas.ts              all PDA derivations in one place (same seeds as Rust)
├─ actions/*.ts         openPosition, closePosition, buyYes, createParlay, openShield, createDuel …
└─ decode.ts            fixed-point → number (1e6 scale), bps → %
```
`npm run sync-idl` = `cp ../blocks/target/idl/*.json src/chain/idl/` + regenerate types. Add it as a VS Code task after `anchor build`.

### 4.2 Reading data
| What | From | How |
|---|---|---|
| Tile value, yield, as_of | `Feed` accounts | `getMultipleAccountsInfo` on load, then Helius `accountSubscribe` |
| Source file + sha256 | indexer `out/tiles.json` (served by `/api/tiles`) | shown in the ⓘ chip, links to the original CSV |
| History chart | `/api/history/[tile]` → indexer's computed series | static JSON, cached |
| OI, funding, mark | `Market` accounts | websocket |
| Odds | `PrintMarket` pool state → pm-AMM price function (same math as Rust, in `pmamm.ts`) | websocket |
| Positions, XP | `getProgramAccounts` filtered by owner | TanStack Query, refetch on tx confirm |

### 4.3 Writing (transactions)
1. Build the instruction from `actions/*.ts`.
2. Add a priority fee (Helius `getPriorityFeeEstimate`).
3. Simulate first; show a human message for known errors (e.g. `SideCapReached` → "Too many people are long Miami — go short and earn the contrarian bonus?").
4. Send with Solflare, show an optimistic UI state, confirm, then invalidate queries.

### 4.4 Off-chain API routes (Next.js)
| Route | Job |
|---|---|
| `GET /api/tiles` | tiles.json + source links |
| `GET /api/history/[tile]` | time series |
| `GET/POST /api/actions/trade/[tile]` | Blink: "Bet on Miami" card → returns a transaction |
| `GET/POST /api/actions/duel/[id]` | Blink: "Accept my duel" |

### 4.5 Environment
```
NEXT_PUBLIC_RPC_URL=            # Helius
NEXT_PUBLIC_WS_URL=
NEXT_PUBLIC_PROGRAM_ORACLE=  …PERPS= …PREDICT= …GAME= …SHIELD=
WORLD_APP_ID=  WORLD_ACTION=blocks-player
BACKEND_AUTHORITY_KEYPAIR=      # server only, never NEXT_PUBLIC
```

---

## 5. Build order (matches PLAN.md days)
1. **D1:** scaffold, wallet, `/api/tiles`, City Map with real tiles (static data is fine at first).
2. **D2:** Tile Sheet + trading against devnet perps; rent coin animation.
3. **D3:** Events + parlay builder on pm-AMM; weather layer from odds.
4. **D4:** Arena, Shield wizard, Council, Blinks.
5. **D5:** polish, reduced-motion, empty/error states, record video.

## 6. Done means
- Fresh browser → connect Solflare → see 9 real tiles → long Miami → rent coins arrive → bet on a print → share a Blink → it opens and trades inside Solflare.
- Every number has a source chip. Bots and REPLAY are labelled.

---

## 7. Progress log (homepage, Dec 2026)
- **Rebrand (frontend only):** BLOCKS → **Atomis Markets** in titles, nav, copy, wordmark. On-chain/program names unchanged.
- **Homepage flow (`app/src/app/page.tsx`):** Skyline hero (Impact font) → gold 3D coin-ring scroll section (Three.js, 3 taglines) → yield bars (5.87% vs Treasuries 3.3% vs savings 0.6%) → engine diagram (+7.7%/yr backtest) → full-bleed gold NeuroNoise band → mechanics stats + pm-AMM credit → how it works → transparency (oracle chart, devnet link) → golden skyline CTA → footer → giant ATOMIS wordmark.
- **Theme:** gold / peach, no blue. All numbers come from our backend, backtest and cited research; simulated data is labelled.
- **ZK:** highlighted in How it works, Transparency and the CTA as "private by design · ZK range proof". Today an attestor checks the proof; an on-chain verifier is next (see /shield).
- **Verification:** tsc + eslint on new components (no Playwright).

---

## 8. Perp page design (planned, no code yet)

### What we offer (product types, from the backend)
1. **Housing perps (core):** one perpetual per tile. 201 markets: the 200 largest US metros plus the US index. Long or short, up to 5×, no expiry.
   - Price = home-value index (Zillow ZHVI) with a skew premium from open-interest imbalance.
   - **Rent funding every 8h:** the rent yield (ZORI×12 ÷ ZHVI) pays longs, so holding a long earns carry. Funding is clamped.
   - Liquidity tiers: top 20 and US get $500k LP, the rest $100k. Open interest is capped at 2× pool capital per side.
   - Contrarian trades on the smaller side get the fee waived (5 bps otherwise).
2. **Owner hedge (Shield):** one click opens a short on the owner's city perp, sized to their home's value range. Only the range is proven (ZK range proof), never the price.
3. **Print markets (not perps):** binary pm-AMM markets on each data release, for example "Miami ZHVI ≥ +0.3% MoM?". These are prediction markets, shown separately from the perps page.

### Startup-grade hero for /perps (proposed)
- **Headline:** "Trade where people live." Subline: "Housing perps that pay you rent, settled on Solana."
- **Live ticker strip:** top 6 metros by open interest with mark price, 24h change, funding rate (annualised) and rent yield. All values from the indexer and devnet, with source chips.
- **Hero stat row (3 cards):** Median rent yield 5.87% · 201 markets · 93.6% of 12-month windows profitable (backtest, labelled).
- **Primary CTA:** "Open a long on Miami" (pre-selects the market). Secondary: "Hedge my home" (goes to /shield).
- **Visual:** the gold skyline (same hero asset), with a sparkline of the selected market's index.

### Page layout (top to bottom)
1. Hero + ticker (above).
2. **Market picker:** searchable grid of metros, sortable by yield, OI and funding; source chip on each card.
3. **Trade panel (sticky right):** long/short toggle, leverage slider (1–5×), collateral, liquidation price, fees, funding preview. Devnet badge on it.
4. **Chart:** mark vs index, with the skew premium visible.
5. **Funding and carry explainer:** "Longs earn rent, shorts pay it" in one picture.
6. **Positions and history** (wallet-connected only).
7. **Risk box:** max leverage, liquidation rule, 3-source oracle. Honest copy, no yield promises.

### Rules for the page
- Every number has a source chip; simulated or bot activity is labelled.
- Gold theme, no blue. Reuse the homepage's type and CTA styles.
- No Playwright tests; verify with tsc, eslint and build.
- Open decision for the user: keep print markets on the perps page, or move them to /events.

---

## 9. Perps: list page plus one page per market (planned, no code yet)

### Structure
- **`/perps`**: the directory of all 201 housing perps (200 metros + US index). Hero, search, filters, and a table or card grid. Each row links to its own market page.
- **`/perps/[tile]`** (e.g. `/perps/miami-home`): one page per market. 201 pages generated from `tiles.json`, each with its own liquidity graph and trade buttons.

### List page (`/perps`)
- Hero and ticker as in section 8.
- Controls: search by metro, sort by rent yield / open interest / funding / 24h change, filter by tier (Top 20 + US, or the rest), and "Only my holdings" when a wallet is connected.
- Each row: metro name, mark price, 24h change, funding (annualised), rent yield, open interest, and a sparkline. Source chip on each row.
- Clicking a row opens `/perps/[tile]`.

### Market page (`/perps/[tile]`)
1. **Header:** metro name, mark, index, 24h change, rent yield, funding rate, source chip, and a "Devnet" badge.
2. **Liquidity graph (this market only):**
   - Depth chart: long and short open interest against the 2× pool-capital cap, with the cap drawn as a line.
   - Pool liquidity: the LP vault size for this tier ($500k or $100k) and how much is in use.
   - Skew indicator: the current imbalance and the premium it adds to the mark.
3. **Price chart:** mark vs index over time. Shows the skew premium as a shaded gap.
4. **Trade panel (sticky):** Long / Short buttons, leverage slider 1–5×, collateral input, liquidation price, fee (5 bps, waived for the smaller side), funding preview, and a "Hedge my home" shortcut for owners in this metro.
5. **Funding and carry:** the rent yield for this metro, the funding paid to longs, and a line on what longs earn at zero skew.
6. **Your position** (wallet-connected only): size, entry, PnL, liquidation price, close button.
7. **Market facts:** source link to Zillow ZHVI and ZORI, last update time, and oracle feed address (devnet explorer link).
8. **Risk box:** max 5×, liquidation rule, partial liquidations, 3-source oracle. Honest copy, no yield promises.

### Build rules
- One template for all 201 pages; data comes from the same API as the list page, so there is no per-metro hand-coding.
- Static generation for the page shell, with live numbers fetched on the client.
- Pages for markets with no recent data show a "stale oracle" state, not a blank.
- Gold theme; reuse the homepage components.
- Verify with tsc, eslint and build; no Playwright.

### Open decisions for the user
- Do we open all 201 pages at once, or start with the top 20 + US and add the rest later?
- Show the liquidity graph as depth (cumulative) or as a per-price bar chart?
