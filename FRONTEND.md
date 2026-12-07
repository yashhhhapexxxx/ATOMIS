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
