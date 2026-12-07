> **Scope update (2026-12-07, after the full build):** the product is **housing perps + prediction markets**, with the Owner Shield attestor kept. The game layer (duels, Guess the Price, XP, Arena, Blinks) and all ZK / zkTLS / Noir work are **removed from scope**. The game program source now lives in `game-archive/blocks_game` (outside the build). Tests: 90 Rust tests pass (oracle 16, perps 29, predict 25, shield 19, end-to-end 1). Keepers and app type-check. Devnet deploy is still pending SOL.

The hackathon-day plan below (D1–D5, game, MagicBlock, Noir) is historical. The current build plan is in `BACKEND.md` (current status) and `WORKFLOW.md`.

# BLOCKS: Build plan and sponsor integrations

**Deadline:** Tue Dec 8, 4:00pm ET = **Wed Dec 9, 2:30am IST**. Today is Thu Dec 4.
**Submit:** repo + live devnet demo + 3-min video. Only work done during the hackathon counts.
Design: `IDEA.md`. System: `ARCHITECTURE.md`. User flows: `WORKFLOW.md`. Real data: `data/SNAPSHOT.md`.

---

## 1. Sponsor and partner integrations: each one does a real job

Rule: an integration goes in only if removing it would break or weaken a feature. No logo-only integrations.

| Sponsor / partner | What it does in BLOCKS | Why it's a genuine change, not decoration | Done when |
|---|---|---|---|
| **Solana Foundation (main track)** | Whole product, led by **housing perps with rent funding** (7 markets on real data), plus prediction + game on one chain | 8-hourly funding per tile, per-print markets, duels and Blinks only work at Solana's speed and fees | End-to-end flow on devnet |
| **$PREDICT pm-AMM bounty** | **Every print market is priced by pm-AMM**; the perp tile shows the pm-AMM odds as its forecast | It's the pricing engine for Layer 2. Its liquidity shrinking toward expiry fits monthly prints exactly (prices stop moving when the release is near) | Markets created, traded and resolved on devnet from real Zillow prints; on-chain tx count + unique wallets shown |
| **Phoenix (judging partner)** | Phoenix on-chain order book for the USDC↔SOL leg and for LP hedging; **v2 target:** a Phoenix order-book market for the biggest tile | Paper 12: order books give price discovery that oracle-only perps lack. LPs hedging their SOL-denominated fees on Phoenix keeps the vault solvent | LP vault rebalance tx through Phoenix on devnet (or mainnet if devnet unavailable) |
| **Solflare (judging partner)** | Default wallet; Blinks unfurl in Solflare; mobile deep link for the daily quest | Daily quest + Blink sharing is the growth loop; it needs a wallet that renders Actions | Blink trade completes inside Solflare |
| **Helius (free RPC)** | RPC, websockets for live tile updates, webhooks for keeper triggers | Live rent ticks and market resolutions push to the map without polling | Map updates under 1s after an oracle reveal |
| **OrbitFlare (free RPC, 7 days)** | Second RPC for keepers (failover) | Liquidations and funding cranks must not stop if one RPC fails | Keeper switches RPC on error |
| **MagicBlock** (not a sponsor, used for game speed) | Ephemeral rollup for duels and quests | Instant, free in-game actions; settles to Solana | One duel run end-to-end |

---

## 2. Five-day build schedule (IST)

| Day | Contracts (Rust/Anchor) | Data + keepers | Frontend | End-of-day check |
|---|---|---|---|---|
| **D1 Thu Dec 4** | `blocks_oracle` (commit-reveal, median, guards) | Indexer: Zillow/FRED/Airbnb → tile JSON + yields (done, see snapshot) | Next.js scaffold, Solflare connect, map with 9 real tiles | Oracle updates for 9 tiles land on devnet |
| **D2 Fri Dec 5** | `blocks_perps`: vault, open/close, rent funding + clamp, partial liquidation | Funding crank + liquidation keeper (Helius + OrbitFlare failover) | Tile sheet: long/short, rent APR, PnL | Long on Miami earns rent on devnet |
| **D3 Sat Dec 6** | `blocks_predict`: pm-AMM port, print markets, parlays | Market creator + resolver keeper; REPLAY clock | Events tab, parlay builder, odds on tile | Real print market created, traded, resolved |
| **D4 Sun Dec 7** | `blocks_game` (XP, Brier score, duels on MagicBlock), `blocks_shield` (range-proof verify) | Labelled demo bots; Phoenix LP hedge tx | Arena, Owner Shield, Council + trust table, Blinks | Full demo script runs start to finish |
| **D5 Mon Dec 8** | Freeze, fix bugs, tests | Run testers: invite real people to the devnet demo | Polish, source ⓘ links | Video recorded, README, submit **by 11pm IST Dec 8** (3.5h buffer before the deadline) |

**Nothing gets cut.** Every feature ships. Housing perps are the main focus, and the rest are equally important. If time runs short, use a **fallback, not a cut**:

| Feature | Fallback if short on time |
|---|---|
| MagicBlock duels | Duels run on Solana L1 (already working) |
| Phoenix LP hedge | A smaller hedge, plus the design shown in the demo |
| ZK range proof | Attestor-signed proof, clearly labelled (already working) |
| Sealed bets, bundle arb | A simple version, not removed |

Always present, at full strength: the 7 housing perps with rent funding, prediction markets on pm-AMM, parlays, the game (forecasts, Guess the Price, duels), Owner Shield, the council oracle, and real data.

---

## 3. "Actual data" rules for the pitch
1. **Every number on screen comes from a public file**, with an ⓘ link to its source and date. Real examples to lead with: Austin homes −4.1% YoY, SF rents +12.2% YoY, Miami gross yield 6.65% (Zillow, Oct 2026).
2. **REPLAY mode is real history sped up**, labelled `REPLAY · real data <dates>`.
3. **Bot trades are labelled as bots.** Traction slides show only real devnet wallets and transactions, with explorer links.
4. **No invented returns.** Show where yield comes from (rent funding, fees, the hedger premium) with real yields from the snapshot.
5. Cite every source on the last slide: Zillow Research, FRED, Inside Airbnb (CC BY 4.0), NHB RESIDEX, and the papers.

---

## 4. Out-of-the-box extras (only if time allows)
- **"Rent vs Own" duel:** a renter goes long `CITY-RENT`, a buyer goes long `CITY-HOME`; settles on real Zillow data. A real-life question as a game.
- **Neighbourhood DAOs:** holders of a tile vote on which new local index to list next (Hyperliquid HIP-3 style, paper 14).
- **AI appraiser explainer:** "Why did Austin drop?" summarises the real drivers behind each print.
- **Everlasting puts as Shield NFTs** (paper 02): tradeable home-equity insurance.

---

## 5. Repo layout
```
LARP/
├─ programs/            blocks_oracle, blocks_perps, blocks_predict, blocks_game, blocks_shield
├─ indexer/             python: fetch, compute, publish
├─ keepers/             ts: funding, liquidation, markets, arb
├─ app/                 next.js map + sheets
├─ circuits/            noir range proofs
├─ data/raw + SNAPSHOT.md
└─ papers/summaries/    research
```
