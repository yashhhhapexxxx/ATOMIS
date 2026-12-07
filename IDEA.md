> **Scope update (2026-12-07, after the full build):** the product is **housing perps + prediction markets**, with the Owner Shield attestor kept. The game layer (duels, Guess the Price, XP, Arena, Blinks) and all ZK / zkTLS / Noir work are **removed from scope**. The game program source now lives in `game-archive/blocks_game` (outside the build). Tests: 90 Rust tests pass (oracle 16, perps 29, predict 25, shield 19, end-to-end 1). Keepers and app type-check. Devnet deploy is still pending SOL.

**What we are building now:** Layer 1 housing perps (200 metros + US index, rent funding, LP vault, insurance fund, volatility margin, private positions) and Layer 2 prediction markets (pm-AMM on each print, sealed bets, parlays). Owner Shield stays as an attestor-signed hedge. Non-housing tiles exist as labelled simulated indexes only. Sections below on the game layer and ZK are the original idea and are **not** in scope.

# BLOCKS — "Own the street without buying the building"

A gamified market for property on Solana: housing perps as the base, prediction markets on every index release, private (ZK) positions, and one city map where **every property type** (houses, flats, restaurants, offices, Airbnbs, shops) is a tile you can go long on, short, hedge or bet on.

Every design choice below traces to a paper in `papers/summaries/` (numbers in brackets = file).

---

## 1. Why past housing derivatives failed, and what we do instead

| What failed | Evidence | BLOCKS fix |
|---|---|---|
| Slow index = bored traders; volume left after the airdrop (Parcl TVL from $33M to $0.77M) | [15] | Longs **earn rent as funding**, so holding pays even when prices are flat. Fast-moving events come from **prediction markets on every data print**, not from perp price moves |
| Everyone on one side (CBOT survey: only sellers; UK spread betting had "one-way sentiment") | [01][06] | Funding pays the less popular side; **open-interest caps per side** + a "contrarian bonus" [12] |
| No market makers, wide spreads ("empty nightclub") | [01][06] | Protocol **LP vault** is always the counterparty (Jupiter JLP style); LPs earn fees + funding |
| Contracts split across 11 cities × 4 expiries; $62,500 per contract | [06] | **One perp per index, no expiry**; positions from $1 |
| Wash trading killed London FOX | [01] | Rewards based on **accuracy and profit, never volume**; XP comes only from accuracy (Brier score, Guess the Price error, duel wins), and demo bots are flagged (`flag_bot`) and left off leaderboards |
| Median-price indices are noisy and easy to steer | [01] | Repeat-sales-style index, method frozen and published; changes only through a timelocked multisig vote |
| Single oracle can liquidate everyone | [13][10] | **"Council of Appraisers"**: k-of-n signers weighted by stake and reputation, commit-reveal submissions, staleness limit, cap on move per update [10] |
| Uninformed traders herd long on good news | [12] | Dynamic funding + Binance-style **clamp** so funding stays calm in normal times [03] |

---

## 2. The product: housing perps first, then 3 layers on top

> **Housing perps are the main focus and the opening of the pitch, and every other layer is just as important.** Prediction markets, parts, ZK and Owner Shield, and the game are full products that each stand on their own and **all ship**. They also connect to the perps: forecasts sharpen the perp price, the Shield hedges with a perp short, and the game brings in players.
> **200 metro housing perps + the US index** on real data (Zillow top-200 metros), each priced by a 3-source oracle
> (Zillow · Realtor.com · FHFA, median on chain). Funding pays longs **rent yield − USDC cash rate (4%)** every period, i.e. the
> excess return of owning the home with only margin down (Shiller's design). 188 of 200 cities have positive carry; the median gross yield is 5.87%.
> Headline examples:
>
> | Perp | Index (real) | Gross rent yield (net carry to longs = yield − 4%) |
> |---|---|---|
> | MIAMI-HOME | $478,673 (ZHVI Oct 2026) | 6.65% |
> | US-HOME | Case-Shiller 335.75 (Sep 2026) | 6.30% (US ZORI/ZHVI) |
> | NYC-HOME | $730,098 | 5.67% |
> | PHX-HOME | $438,867 | 4.70% |
> | AUSTIN-HOME | $409,032 | 4.65% |
> | LA-HOME | $948,751 | 3.68% |
> | SF-HOME | $1,125,840 | 3.66% |
>
> Each value is the indexer's output with the source file's sha256 stored on-chain. Funding = clamped premium − (rent yield − USDC rate), so a long behaves like owning the home: price change plus rent, with no mortgage.

### Layer 1 — Housing perps (main focus; the layers below carry equal weight)
- One perp per index: `NYC-HOME`, `MIA-CONDO`, `AUSTIN-RENT`, `LA-RESTAURANT` (foot-traffic index), `NYC-OFFICE` (office occupancy), `LISBON-AIRBNB` (occupancy × nightly rate), `MUMBAI-2BHK`.
- **Funding formula** (from Shiller 1993 via [02]):
  `funding = κ·(mark − index) + (USDC rate − rental yield)·index`, with the clamp from [03].
  In plain words: **a long receives the property's rental yield, minus the cash rate it does not have to put up.** Miami: 6.65% − 4% = **+2.65%/yr** to longs
  on top of price moves. That is the hook Parcl never had: a long behaves like a financed home that collects rent, with no mortgage paperwork.
  In cities where yield < 4% (12 of 200, e.g. SF 3.66%), longs pay a small carry instead, which is honest economics, not a bug.
- Small κ (30–90 days) makes the perp price a forecast: the UI shows "the market expects the Miami index at X in about 60 days" [02].
- Max 5x leverage, partial liquidations, insurance fund [12]. Dynamic margin from Garman-Klass volatility [12].

### Layer 2 — Prediction markets on every print (pm-AMM, eligible for the $PREDICT bounty)
- Each index release becomes an event: "Will Austin rent rise more than 0.5% this month?", "Will LA restaurant footfall beat last year?"
- Priced with the **pm-AMM** [15]. Prices from these markets feed the perp UI as a sentiment signal [12].
- **Parlays across property types:** "Miami condos up AND SF offices down AND Lisbon Airbnb above 80% occupancy."
- Replaces the slow-index problem: something resolves **every week** somewhere on the map.

### Layer 3 — Split a property into parts (Element Tokens [08])
- Each property tile = a **bundle**: `HOUSE = LAND + STRUCTURE + RENT`, `RESTAURANT = FOOTFALL + TICKET SIZE + LEASE`, `AIRBNB = OCCUPANCY × NIGHTLY RATE`.
- Trade a part alone ("I only want Mumbai rent exposure") or the whole bundle.
- **Arbitrage mini-game:** when bundle ≠ sum of parts, the gap glows on the map; first to close it wins the spread + XP. This also works as a manipulation alarm.

### Layer 4 — ZK layer (privacy + proof)
- **Private positions:** size and entry hidden (Arcium MPC / Light Protocol on Solana). Odds and open interest stay public, as [13] says they must ("a price nobody can read isn't a price"). Payouts checked against a hash stored when the position opens. **We publish a trust table** in the app [13].
- **Sealed bets:** prediction bets revealed only at resolution, so nobody can copy-trade the top forecasters until the event ends.
- **zkTLS proofs (DECO [09]) for real-estate holders:**
  - *Proof of Ownership/Rent:* a landlord or restaurant owner proves "I own a flat in ZIP 33139" or "my rent is $2,400" from a normal website login, without revealing identity → unlocks the **Owner Shield** (below) and earns **data royalties** for feeding the index.
  - **Proof of Value (paper 07):** owners commit their property value and rent with Pedersen commitments and prove range facts ("value between ₹80L and ₹1Cr, rent ≥ ₹25k") without revealing the exact numbers. Many proofs then form a **private-input index** for markets where nobody trusts the official price. In India, 20–40% of a deal is undeclared cash and mortgages are only 11–12% of GDP [07].
  - **Opacity score per city tile:** more proven submissions → lower score → tighter spreads and higher allowed leverage on that tile. Players can see that proofs make the market better.

---

## 3. Who earns money (the three-sided pitch)

| Who | How they earn | Paper |
|---|---|---|
| **Traders / players** | Rent yield as funding on longs; contrarian funding; prediction-market wins; arbitrage between bundle and parts; season prize pools | [02][06][08] |
| **Real-estate holders** (homeowners, landlords, restaurant owners) | **Owner Shield:** one click → short their local index sized to their property value = home-equity insurance [01][05]. **Data royalties:** a share of fees for submitting ZK-proved rents/sales/footfall to the index | [01][05][09][10] |
| **LPs** | Trading fees + funding + the risk premium speculators collect (longs earned about 2.28% a year on CME housing futures even while the index fell, because hedgers pay speculators) | [06] |

Uluc [05]: futures can halve house-price swings, **but only if speculators are informed**. So the game rewards **being right**, not being busy. That's the one-line social-good argument for judges.

Honesty note: "very high profit to users" can't be promised — profits come from someone's losses or from fees. Pitch the **sources of yield** above; never quote returns.

---

## 4. The gamified experience (what the user actually sees)

**Home screen = a living isometric city map.** Each tile is a property (house, flat, restaurant, office, Airbnb). Tiles pulse green/red with the index; height = open interest; a fire icon = a print resolving soon.

- **Claim a block:** go long on a tile → your avatar's flag goes on it; holding a tile pays rent (funding) every 8h with a "rent collected" animation.
- **Mayor of the street:** the most accurate forecaster per neighbourhood over a season gets the Mayor badge (NFT) and a fee share.
- **Seasons & fantasy leagues:** draft 5 properties across types, score on index moves + forecast accuracy; city-vs-city brackets.
- **Raid / PvP:** 24h head-to-head duels — "my Miami condos vs your Austin rents" — winner takes the pot.
- **Daily quest — "Guess the Price":** GeoGuessr-style; see a listing photo, guess the price → XP + streaks; it also onboards people.
- **Shield mode** for owners: one big button, "Protect my home".
- **Blinks:** share "Bet on my neighbourhood" as a tweet card that is itself a trade.
- **Council of Appraisers:** stake to become an oracle signer, build reputation, get slashed for lying [10].
- MagicBlock ephemeral rollups for instant game actions (duels, quests); settles back to Solana.

---

## 5. What we build in 5 days (deadline Tue Dec 8, 4pm ET)

**Must have (demo path):**
1. Anchor program: a perp market with the rent-funding formula + clamp, LP vault, liquidation (devnet).
2. pm-AMM binary markets on index prints (bounty) + 1 parlay.
3. Our own oracle program: 3-of-5 signed index updates with commit-reveal (simulated Council).
4. Next.js city-map UI: tiles, claim/long/short, rent-collected animation, Owner Shield button, leaderboard, Blink.

**Nice to have:** element/bundle arbitrage on one tile; sealed bets; a mocked zkTLS "prove rent" flow.

**Cut:** real private positions (show the trust table + design only), real paid data feeds.

### The data we fake for the pitch ("LARP data"), and how to do it safely
- **Base data:** real free CSVs where possible (Zillow ZHVI/ZORI, Redfin, FHFA) for houses and rents.
- **Simulated feeds** for restaurants (footfall), offices (occupancy) and Airbnb (occupancy × nightly rate): generated with a seeded random walk plus seasonality, replayed through our oracle at 1 day = 10 seconds so the demo moves.
- **Bot traders** on devnet to show order flow, funding and liquidations working.
- **Label it** in the UI and video: "Simulated data — devnet demo." Don't present fake numbers as real traction or real users: the judges and the bounty weigh on-chain traction, and a discovered fake gets you disqualified. Real devnet transactions from real testers are fine to show.

---

## 6. Pitch outline (3 minutes)

1. **Hook (15s):** "Property is the world's largest asset, ~$20T in US homes alone [01]. Every attempt to trade it failed: CME housing futures, London FOX, HedgeStreet, and now Parcl's TVL is down about 98%."
2. **Why (30s):** the failure table, five lines.
3. **Demo (90s):** open city map → **go long MIAMI-HOME 3x and watch rent carry (6.65% yield − 4% cash = +2.65%/yr) tick in as funding (the core product)** → Austin 2022 REPLAY: a 5x long gets partly liquidated while a homeowner's short hedge holds → bet on Austin rent print (pm-AMM) → build a parlay → homeowner hits "Protect my home" → bundle-arb gap glows and someone closes it → leaderboard and Mayor badge → share a Blink.
4. **Why Solana (15s):** sub-second fills for game actions, cheap per-8h funding, Blinks, Pyth/Switchboard, MagicBlock.
5. **Who earns (15s):** traders, owners, LPs (table).
6. **Ask (15s):** next steps — real data partners, the Council of Appraisers mainnet, Owner Shield pilot.

---

## 7. Screen-by-screen UI (what we show in the demo)
1. **City Map:** an isometric grid of Mumbai, Miami and Lisbon. Tiles: 🏠 homes, 🏢 flats, 🍜 restaurants, 🏬 offices, 🛏 Airbnbs. Each tile shows its index, 24h change, funding APR ("rent you earn") and opacity score.
2. **Tile sheet** (tap a tile): Long / Short slider ($1–$1000, up to 5x), "Rent you'd earn: 4.1%/yr", the implied forecast ("market expects +2.3% in 60 days"), and the next print countdown with YES/NO odds.
3. **Events tab:** this week's prints across all property types, a parlay builder, and sealed-bet toggle 🔒.
4. **Owner Shield:** "I own a 2BHK in Bandra" → prove ownership/value with ZK → one-click hedge sized to the property → shield badge on the tile.
5. **Arena:** 24h duels, season leaderboard, Mayor badges, the daily "Guess the Price" quest.
6. **Council:** oracle signers, their stake and reputation, last update, trust table.

## 8. Open items
- Paper 11 (IACR 2025/251) was read from the abstract only, and the Ghent & LaPoint paper wasn't found. Dropped from scope at the user's request.
- Check the "(bg)" facts in `15-web-research.md` before quoting them on a slide.
