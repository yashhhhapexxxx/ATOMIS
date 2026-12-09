**Live app (Solana devnet):** [https://atomis-gray.vercel.app](https://atomis-gray.vercel.app) · **Demo video (3 min):** [https://www.youtube.com/watch?v=WmmqzA8KIvU](https://www.youtube.com/watch?v=WmmqzA8KIvU) · **Pitch video:** [https://youtu.be/mtFkzCAvtGM](https://youtu.be/mtFkzCAvtGM) · **Technical video:** [https://youtu.be/7ah1E23S4Zs](https://youtu.be/7ah1E23S4Zs) · **Usage & Setup Guide:** [docs/GUIDE.md](docs/GUIDE.md) · **Repository:** [https://github.com/yashhhhapexxxx/ATOMIS](https://github.com/yashhhhapexxxx/ATOMIS)

<div align="center">

<img src="docs/assets/atomis-cover.svg" alt="Atomis Markets: trade the housing market like a stock, get paid rent while you hold it" width="100%" />

### Perpetual Futures on 201 US Housing Markets, with Rent Paid as Funding

*Go long or short any US city with up to 5× leverage, earn its rental yield while you hold, bet on every monthly housing print, and let homeowners hedge the house they live in. Built on Solana.*

[![License: MIT](https://img.shields.io/badge/License-MIT-af8e5b?style=flat-square)](LICENSE)
[![Solana](https://img.shields.io/badge/Solana-Anchor_1.x-9945FF?style=flat-square&logo=solana&logoColor=white)](https://www.anchor-lang.com/)
[![Rust](https://img.shields.io/badge/Rust-4_programs-B7410E?style=flat-square&logo=rust&logoColor=white)](blocks/programs)
[![Next.js](https://img.shields.io/badge/Next.js_16-React_19-2b2118?style=flat-square&logo=nextdotjs&logoColor=white)](app)
[![pm-AMM](https://img.shields.io/badge/Paradigm-pm--AMM-e8aab6?style=flat-square)](https://www.paradigm.xyz/2024/11/pm-amm)
[![Tests](https://img.shields.io/badge/Rust_tests-101_passing-34D399?style=flat-square)](#-technology-stack)
[![Demo](https://img.shields.io/badge/Demo-local_validator-e0b45c?style=flat-square)](#-demo--programs)
[![Watch the demo](https://img.shields.io/badge/Watch-3--min_demo-d6a27c?style=flat-square&logo=youtube&logoColor=white)](https://www.youtube.com/watch?v=WmmqzA8KIvU)

</div>

---

## 📋 Table of Contents

1. [Description](#-description)
2. [Overview](#-overview)
3. [Demo & Programs](#-demo--programs)
4. [Progress During the Hackathon](#️-progress-during-the-hackathon)
5. [Architecture](#️-architecture)
6. [The Mathematics: Carry, Funding and the pm-AMM](#-the-mathematics-carry-funding-and-the-pm-amm)
7. [The LP Vault: How Liquidity Works](#-the-lp-vault-how-liquidity-works)
8. [Why a Vault, Not an Order Book](#️-why-a-vault-not-an-order-book)
9. [How Atomis Is Decentralized](#-how-atomis-is-decentralized)
10. [The Data: 26 Years, 200 Cities](#-the-data-26-years-200-cities)
11. [Program Interactions](#-program-interactions)
12. [Technology Stack](#-technology-stack)
13. [Local Development & Deployment](#️-local-development--deployment)
14. [Repository Structure](#-repository-structure)
15. [License](#-license)
16. [Usage & Setup Guide](docs/GUIDE.md): wallet, SOL and demo USDC, local setup, tests, deploy, keepers
17. [The pm-AMM in Atomis](docs/PM-AMM.md)

---

## 📝 Description

Atomis is a housing derivatives exchange on Solana: perpetual futures on 201 US housing markets that pay rent as funding, prediction markets on every monthly housing print, and a one-click hedge for homeowners.

### The Problem

US residential real estate is the largest asset class most households own, and the least tradable one. Nobody can go long Miami with $10, short San Francisco when they think it's overpriced, or protect the house they live in from a local downturn. A family with most of its net worth in one house in one city has nothing to sell when that city turns. REITs don't help: they are mostly commercial property and move with the stock market. Zillow, FHFA and Case-Shiller publish city-level numbers every month, and nothing turns them into a market.

Every attempt to fix this has failed the same way. CME's 2006 housing futures needed about $62,500 a contract, split liquidity across 11 cities and 4 expiries, and faded because a monthly index gives traders nothing to do between prints. London FOX rewarded volume and died of wash trading. Parcl brought housing perps to Solana, but users farmed points and left when the rewards stopped, because a flat index paid nobody to hold. The pattern is three missing pieces: **a reason to hold, someone to take the other side, and a price nobody has to trust a single party for.**

### The Solution

Atomis turns every city into a **perpetual future that never expires**, open from $1. Traders go **long or short with 1–5× leverage** and profit from price moves in either direction, like a crypto perp. **On top of that trading profit, positions earn yield.** Funding pays longs the city's **gross rental yield minus the 3.80% cash rate** every 8 hours. Miami rents for **6.65%** of its home value a year, so a Miami long earns **+2.85% a year on its notional even if prices go nowhere**, which is **≈ 8.55% a year on margin at 3×**. New York pays **+1.87%**, the US index **+2.50%**, and **193 of 201** markets pay longs to hold (median gross yield **5.87%**, up to **9.73%** in Binghamton). When one side gets crowded, a **skew premium flips funding to the other side**: in an all-long Miami book, longs pay a **≈ 10.95% a year** premium, so shorts collect **≈ 8.1% a year** net of the rent carry and earn yield too. Price profit plus yield is the reason to hold.

An **LP vault** is the counterparty to every trade, so no market is ever empty, and open interest can never outgrow the capital behind it. Every monthly print becomes **Yes/No prediction markets** priced by Paradigm's pm-AMM, with parlays across cities. Homeowners can **attest their home's value and short their own city in one transaction**, which makes them the natural short side the market needs. And a **staked council of five appraisers** writes every number on-chain with the hash of its source file, so no single party sets a price.

### How It Works

1. **Data.** A Python indexer downloads Zillow ZHVI and ZORI, Realtor.com, FHFA and Case-Shiller, hashes every file with sha256, and computes a value and a gross rental yield for 200 metros plus the US: **61,774 city-months since 2000**.
2. **Truth.** Five staked council members commit a hash of the value, then reveal. `blocks_oracle` writes the stake-and-reputation-weighted median with the source file's hash. A move larger than 5% pauses the feed, and the admin cannot write a price.
3. **Perps.** `blocks_perps` reads the feed. The mark is the index nudged by skew; funding is a premium term minus rent carry, settled into a cumulative index every 8 hours by any keeper. Margin scales with each city's volatility, so leverage is capped at 2× until a market has history.
4. **Liquidity.** Each market's LP vault takes the other side of every trade. LPs earn fees, the skew premium and trader losses; open interest can never exceed 2× the vault's NAV, and an insurance fund absorbs bad debt before LPs do.
5. **Predictions.** For each feed and print, `blocks_predict` opens Yes/No markets on a pm-AMM whose liquidity shrinks as √(days left), so prices converge on the print. They resolve from the council's round, or void at $0.50 a share if the print never comes.
6. **Hedging.** `blocks_shield` stores an attested value range (only the range and a hash go on-chain) and opens the owner's short by CPI into `blocks_perps`, sized to the house.

**Why it's different:** carry gives holders a reason to hold a slow index, skew funding pays people to take the unpopular side, the vault means no market ever has an empty book, and the council replaces a single trusted feed. Housing is the core, and the same engine already runs 15 more perps on rents and real-world prices.

<div align="center">
<img src="docs/assets/readme/overview.svg" alt="Traders, forecasters and homeowners all trade against Atomis on Solana; an LP vault is the counterparty and public housing data feeds the oracle" width="100%"/>
<br/>
<sub><i>One engine, three kinds of users. Traders take a view, forecasters bet on the print, homeowners hedge, and the LP vault is the house.</i></sub>
</div>

---

## 🌟 Overview

**Atomis** lists **216 perpetual markets** on one on-chain oracle, each with two prediction markets per monthly print. **201 are housing**: 200 metros plus the US national index. Next to them sit **6 rent perps** (Zillow ZORI, funding from skew only) and a **Real-World Perps** tab with **9 macro perps**: US restaurant & bar sales (+7.05% YoY), eating out (+4.0%), gasoline (+37.5%), eggs (−33.5%), used cars (−3.3%), airfares (+22.9%), hotels (+5.1%), electricity (+1.1%) and housing starts (+2.8%). Housing is the core because it is the largest asset class and the only one that pays a natural yield: rent. It addresses three problems that have kept housing off every trading screen.

### 1. **No Way to Get In or Out**
REITs are mostly commercial property and move with the stock market. A CME housing contract was about $62,500 and expired quarterly. **Atomis opens a position in any of 201 cities from $1, long or short, with no expiry**, and an LP vault fills every market order instantly, so a market is never empty.

### 2. **Nothing to Do Between Prints**
Housing indexes update once a month and move a few percent a year. A future on a slow index with no carry is dead money, which is why open interest bled out of every earlier attempt. **Atomis pays rent as funding**: longs earn *rental yield − cash rate* every 8 hours, so 193 of 201 markets pay you to hold, and a crowded side pays the other through the skew premium.

### 3. **No Hedge for the People Who Need One Most**
A family with 80% of its net worth in one house in one city has nothing to sell when that city turns. **Owner Shield lets a homeowner attest a value range and short their own city in one transaction**, sized to the house. In our backtest of the 2022–23 dip, hedged owners did better in **61 of 62** falling cities.

---

### 🪦 Why Every Earlier Housing Market Failed

| Attempt | What happened | Root cause | Atomis fix |
| --- | --- | --- | --- |
| **CME housing futures (2006)** | OI peaked near $109M in 2007, then faded | Slow monthly index, no carry, nothing to do between prints | **Rent funding** pays holders every period |
| **CME contract design** | 11 cities × 4 expiries, ~$62,500 a contract | Liquidity split 44 ways, large minimum size | **One perpetual per city**, $1 minimum |
| **London FOX** | Wash trading; died when the volume was exposed | Volume was rewarded, not accuracy | **Rewards scored on accuracy (Brier score)**, never volume |
| **Parcl (Solana)** | TVL fell from ~$33M to ~$0.77M after the airdrop | Users farmed points; flat prices, no reason to hold | **Carry is the reason to hold**; no points |
| **One-way sentiment** | Everyone wanted the same side | No one was paid to take the other side | **Skew premium + fee waiver** for the smaller side |
| **No market makers** | Empty books, wide spreads | Order books need makers | **LP vault** is always the counterparty |
| **Single-feed oracles** | One feed is one point of failure | Trust | **3-of-5 commit-reveal council**, weighted median, move guards |

### 🧭 How Atomis Differs From What Exists Today

| | REITs / housing ETFs | Order-book perp DEXs | Prediction markets | **Atomis** |
| --- | --- | --- | --- | --- |
| **Exposure** | Commercial property, stock-correlated | Crypto and equities | One-off binary events | **201 US housing markets + 6 rent + 9 real-world perps** |
| **Long and short** | Long (shorting is costly) | ✅ | Yes/No only | ✅ **1–5×** |
| **Pays you to hold** | Dividend | Funding from premium only | ❌ | ✅ **Rent carry as funding** |
| **Liquidity** | Exchange market makers | Needs a maker per market | Per-market AMM or book | **LP vault per market, always fills** |
| **Bets on the data release** | ❌ | ❌ | Some, no link to a perp | ✅ **Every print, same oracle as the perps** |
| **Hedge for a homeowner** | ❌ | ❌ | ❌ | ✅ **Owner Shield** |
| **Minimum** | One share | Exchange minimum | Cents | **$1** |

---

### 🎯 Key Innovations

- **Rent as funding.** Funding = premium − carry, where carry is the city's gross rental yield minus a 3.80% cash rate. Longs in Miami earn ≈ +2.85%/yr on notional before any price move.
- **Two-sided by design.** The mark drifts up to 0.5% from the index with skew. A fully one-sided long book makes longs pay ≈ **10.95%/yr** to the vault and shorts, which overwhelms any city's carry and pulls traders onto the other side.
- **Long and short with leverage.** 1–5×, market orders against the vault, 5 bps taker fee **waived** when your trade leaves you on the smaller side.
- **Volatility-scaled margin.** Maintenance = 10% base + a term in each city's annualised volatility, clamped to 5–25%. Initial margin is 2× maintenance, so a brand-new market with no history caps itself at **2×** instead of advertising 5×.
- **Partial liquidation.** An underwater position loses 25% per keeper call, not everything; half the 1% liquidation fee feeds an insurance fund that sits ahead of LP capital.
- **pm-AMM print markets.** Paradigm's prediction-market AMM with liquidity that shrinks as `L·√(days left)`, so prices converge on the print as release day nears.
- **Parlays and sealed bets.** 2–4 legs on different cities (correlated legs refused), priced at the *less favourable* of the live and reference price. Sealed bets commit a hash, then reveal at ≥ 98% of the reference fill.
- **Hands-free settlement.** When a print lands, every market on that round resolves and every winner is paid to their wallet by a permissionless `redeem_for`; nobody clicks Redeem.
- **Owner Shield.** An attested home-value range (hi ≤ 2·lo) opens a short on the owner's city by CPI into the perps program, in one transaction.
- **A council, not a feed.** Five staked appraisers commit `hash(value‖yield‖source‖salt)`, then reveal; the stake-and-reputation-weighted median is written with the sha256 of the source file. A move larger than 5% pauses the feed. The admin **cannot** write a price.

---

### 🧰 Every Trading Option

| Product | Action | What it does |
| --- | --- | --- |
| **Perps** | **Long** | Profit when a city's index rises; receive rent carry |
| | **Short** | Profit when a city's index falls; receive funding when longs crowd |
| | **Leverage 1–5×** | Volatility-based margin; 2× cap until a market has price history |
| | **Close / take profit** | Close any time at the mark; PnL and funding settle to your wallet |
| | **Market orders** | Fill instantly at the mark against the LP vault |
| | **Contrarian fee waiver** | 0 fee if your trade keeps you on the smaller side |
| | **What-if + liquidation preview** | PnL at ±5/10/20% moves and your liquidation price before you sign |
| | **Partial liquidation** | 25% per step, not a wipe-out |
| **Predict** | **Buy YES / NO** | Bet that the next print rises, or clears a strike |
| | **Sell before expiry** | Exit any time at the pm-AMM price |
| | **Automatic payout** | Winners are paid $1 per share straight to their wallet when the print lands, no click; $0.50 per share if the print never arrives (void) |
| | **Parlays** | 2–4 legs on different cities, up to 25× payout |
| | **Sealed bets** | Commit hidden, reveal later at a fair fill |
| **Earn** | **Deposit / withdraw LP** | Be the counterparty; earn fees, funding and the skew premium |
| **Shield** | **Attest + hedge** | Prove a home-value range, then short your city sized to it |
| | **Data royalties** | Owners who submit attested data share a royalty pool each 30-day epoch |
| **Portfolio** | **One dashboard** | Account value, PnL, rent earned, health, allocation, every holding, history |
| **Oracle** | **Verify any number** | Every price links to its source file, sha256, council round and signers |

### 🌍 Beyond Housing

The engine knows nothing about houses: it needs a public monthly index and, optionally, a carry. Beside the housing markets, Atomis already lists **6 rent perps** and **9 real-world perps** (US restaurant & bar sales, eating out, gasoline, eggs, used cars, airfares, hotels, electricity, housing starts from Census, BLS and FRED series). They have no natural yield, so their funding comes from skew alone, and each has its own oracle move limit. Every one also gets print markets. Housing is the beachhead because it is the largest asset class and the only one with a natural carry: rent.

### ⚡ Why Solana

Funding is cranked every 8 hours across 200+ markets, positions start at $1, and every print opens two new market accounts per feed. That costs cents on Solana and would cost thousands of dollars a month on a chain with gas auctions. Perps, prediction markets, the oracle and Shield compose in single transactions: Shield opens a perp by CPI.

---

## 🌐 Demo & Programs

### **See Atomis Run**

> **Live on Solana devnet (SBPF v3).** All four programs are deployed and running on devnet, with the oracle council publishing and the keepers running.

| Program | Devnet program ID |
| --- | --- |
| **blocks_oracle** | [`EPyZ7LUvrT1vJoNGpYUTfyEFKBLpBSj7L4YhU1zMehDZ`](https://explorer.solana.com/address/EPyZ7LUvrT1vJoNGpYUTfyEFKBLpBSj7L4YhU1zMehDZ?cluster=devnet) |
| **blocks_perps** | [`CeCXAMhvKfZy7wnc5A3spUSvbwPko7p5Hmy2dur9SxZA`](https://explorer.solana.com/address/CeCXAMhvKfZy7wnc5A3spUSvbwPko7p5Hmy2dur9SxZA?cluster=devnet) |
| **blocks_predict** | [`2ERnunrk3mkB2Mpds5aM3KTZLtesQSASHNddE6KEmiwi`](https://explorer.solana.com/address/2ERnunrk3mkB2Mpds5aM3KTZLtesQSASHNddE6KEmiwi?cluster=devnet) |
| **blocks_shield** | [`2cvz6moMvi3si5mkQ8TfD4hQHaJiBduL7kc9WLXVkeLu`](https://explorer.solana.com/address/2cvz6moMvi3si5mkQ8TfD4hQHaJiBduL7kc9WLXVkeLu?cluster=devnet) |
| **Demo USDC mint** | [`6hiCojxB5vQYbHwmQy9QKmjT6cQ8xqKjUqgYnFVNRzZ`](https://explorer.solana.com/address/6hiCojxB5vQYbHwmQy9QKmjT6cQ8xqKjUqgYnFVNRzZ?cluster=devnet) |

On devnet: **221** oracle feeds, **216** perp markets (each seeded with $100k of LP), **438** prediction markets.

### **Quick Start Guide**

1. **Start the chain:** `./scripts/localnet.sh` runs a local validator with all four programs.
2. **Bootstrap markets:** `cd keepers && npx tsx src/bootstrap.ts && npx tsx src/publish.ts` creates the council, the feeds, 216 perp markets with LP capital and the demo USDC mint.
3. **Open the app:** `cd app && npm run sync && npm run dev`, then go to `http://localhost:3000` and click **Launch app**.
4. **Connect a wallet:** Phantom or Solflare with a custom RPC of `http://127.0.0.1:8899`.
5. **Get funds:** the **Faucet** button sends SOL for fees and 1,000 demo USDC.
6. **Trade a city:** **Markets → Miami → "Miami goes up"**, pick an amount and a Boost (leverage), check the liquidation sentence and "What if Miami moves?", then confirm.
7. **Bet on the print:** **Predict**, pick YES or NO on the next Miami print, or add legs from different cities to a parlay.
8. **Be the house:** **Earn**, deposit USDC into a market's vault.
9. **Hedge a home:** **Shield**, attest an address and value range, pick a hedge ratio and open the short.
10. **See everything:** **Portfolio** shows positions, LP, bets, parlays, proofs, royalties and transaction history.

---

### **Programs**

| Program | Purpose | Program ID | Status |
| --- | --- | --- | --- |
| **blocks_oracle** | Council of Appraisers: commit-reveal, weighted median, pauses, timelocks | [`EPyZ7LUvrT1vJoNGpYUTfyEFKBLpBSj7L4YhU1zMehDZ`](https://explorer.solana.com/address/EPyZ7LUvrT1vJoNGpYUTfyEFKBLpBSj7L4YhU1zMehDZ?cluster=devnet) | Live on Solana devnet (SBPF v3) |
| **blocks_perps** | Housing perps, LP vault, funding, liquidations, insurance fund | [`CeCXAMhvKfZy7wnc5A3spUSvbwPko7p5Hmy2dur9SxZA`](https://explorer.solana.com/address/CeCXAMhvKfZy7wnc5A3spUSvbwPko7p5Hmy2dur9SxZA?cluster=devnet) | Live on Solana devnet (SBPF v3) |
| **blocks_predict** | pm-AMM print markets, sealed bets, parlays | [`2ERnunrk3mkB2Mpds5aM3KTZLtesQSASHNddE6KEmiwi`](https://explorer.solana.com/address/2ERnunrk3mkB2Mpds5aM3KTZLtesQSASHNddE6KEmiwi?cluster=devnet) | Live on Solana devnet (SBPF v3) |
| **blocks_shield** | Owner proofs, one-click hedge, opacity score, data royalties | [`2cvz6moMvi3si5mkQ8TfD4hQHaJiBduL7kc9WLXVkeLu`](https://explorer.solana.com/address/2cvz6moMvi3si5mkQ8TfD4hQHaJiBduL7kc9WLXVkeLu?cluster=devnet) | Live on Solana devnet (SBPF v3) |

<details>
<summary><b>Market parameters at bootstrap</b></summary>
<br/>

- **Council:** 5 members, 3-of-5 count quorum plus a stake-weight quorum; max move 5% per round for price feeds before the feed pauses; feeds go stale after 120 days.
- **Perp markets:** κ = 0.02, skew premium 0.5%, cash rate 3.80%, max leverage 5×, funding every 8 hours (`FUNDING_INTERVAL_SECS`).
- **LP capital (liquidity tiers):** the top-20 metros and the US index get $500k each; every other metro gets $100k. Per-side OI cap is half the LP deposit.
- **Prediction markets:** two per feed per print ("up at all" and "up ≥ strike"), closing before the release; 0.2% trade fee; $0.10 minimum.
- **Parlay pool:** 3% edge, 2–4 legs, 25× payout cap, each leg priced at ≥ 5% probability.
- **Admin:** a single key today; `keepers/src/handover.ts` moves it to a Squads v4 multisig with `set_admin` before any public deployment.

</details>
<details>
<summary><b>Test evidence (8 Dec 2026, logs in <code>validation/</code>)</b></summary>
<br/>

- **Rust suite:** 101 tests pass across oracle (16), perps (32), predict (27), shield (19), automatic payout (5), royalty routing (1) and end-to-end (1).
- **Full end-to-end script:** `scripts/e2e-local.sh` replays real Austin months through the council. Each print resolved both markets for that round within 2–5 s, opened the next round's markets, and finished `E2E OK`. A 2× long ($99.90 collateral) and a homeowner hedge ($200 at 1×) opened against the vault.
- **Automatic payout, no click:** two wallets each staked $20, one on YES and one on NO, on the same Miami print market. When the print landed, the keeper resolved it and logged `paid 2 holder(s)`, and the shares accounts closed.
- **Winning parlay:** a $5 two-leg parlay (Miami NO + New York NO, both −2.2% / −0.8% that month) settled about 30 s after the print and paid **$19.40** straight to the wallet (990.00 → 1,004.40 USDC).
- **Laptop-off test:** a $10 NO bet was placed, then all keepers were stopped for 185 s while the print was published by hand. The market stayed unresolved. On restart it **resolved in 2 s and paid 19.93 USDC in 4 s** (1,000.06 → 1,009.98).
- **Data watcher:** the autopilot re-ran the indexer across 221 series, found no new data (latest Zillow as-of 31 Oct 2026), skipped the council round, and scheduled the next check. From the 16th it checks hourly.

</details>

---

## 🛠️ Progress During the Hackathon

We started from one question: why has no one ever made housing tradable, when the data is public and the asset is worth tens of trillions? Reading the post-mortems of CME's 2006 contracts, London FOX and Parcl gave the same answer each time: a slow index with no carry, no counterparty, and a single trusted feed. Everything we built is an answer to one of those three.

We did the economics first, because it was the risky part. The Python indexer downloads Zillow ZHVI and ZORI, Realtor.com, FHFA and Case-Shiller, hashes every file with sha256, and builds a value and a gross rental yield for 200 metros plus the US. Then we backtested the on-chain funding formula over **26 years of real history**: would a 1× long have made money? Would 3× have been liquidated in 2008? Does Shield actually protect an owner? The answers (below) told us the carry was real and that 3× survives normal history but not 2006–12, which is why margin scales with volatility.

On top of the data we wrote four Anchor programs. `blocks_oracle` is a staked council that commits and reveals values and stores the weighted median with the source hash. `blocks_perps` prices the mark from skew, charges funding as premium minus carry, holds an LP vault and an insurance fund, and liquidates in 25% steps. `blocks_predict` runs Paradigm's pm-AMM with time-decaying liquidity, sealed bets and parlays. `blocks_shield` registers attested value ranges and opens the owner's hedge by CPI. TypeScript keepers crank funding, liquidate, open and resolve print markets, settle parlays and route royalties, and an autopilot keeps them running: it watches for Zillow's monthly release on the 16th, publishes the print through the council, resolves every market and pays every winner straight to their wallet. If the machine was off, it catches up the moment it restarts.

The app is a full trading terminal: a ranked market list with Miami, San Francisco and New York pinned first, a candle chart and an order card ("Miami goes up / goes down", Boost, liquidation sentence, what-if), Kalshi-style print markets with a parlay slip, an Earn vault page, Shield, a Portfolio dashboard and an Oracle page where every number links to its source.

Before submission we ran a line-by-line review of our own programs, and it found real bugs. A parlay could push a leg's price and lock it in within the same slot; a paused feed still let traders exit at a stale price; the admin could write any price and so liquidate anyone; and the new royalty route could drain the LP reserve. We proved each with failing tests, then fixed them: same-slot refusal plus a time-weighted reference price, a usable-feed check on every path, council-only price writes, and a reserve check on royalties.

A few things are deliberately rough, and we'd rather say so. The programs are live on devnet only, not mainnet. The Shield attestor is a development key that signs any range within the program's 2× limit and doesn't check title records. Only market orders exist. Funding is paid through the vault, so LPs carry one-sided-book risk (quantified below). The code has not had a professional audit.

---

## 🏗️ Architecture

Atomis separates **data** (an off-chain pipeline that anyone can re-run), **truth** (an on-chain council that writes values), and **markets** (three programs that only read the oracle), with keepers doing all the periodic work permissionlessly.

---

### 5.1 System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                           FRONTEND                              │
│   Next.js 16 • React 19 • Tailwind 4 • wallet-adapter           │
│   Markets · Predict · Earn · Shield · Portfolio · Oracle        │
└──────────────┬───────────────────────────────┬──────────────────┘
               │ reads (RPC, react-query)      │ writes (wallet)
               ▼                               ▼
┌─────────────────────────────────────────────────────────────────┐
│                     SOLANA (devnet)                  │
│                                                                 │
│   ┌──────────────┐   reads feed   ┌──────────────────────────┐  │
│   │ blocks_oracle│ ─────────────► │ blocks_perps             │  │
│   │  council     │                │  markets · LP vault      │  │
│   │  feeds (201+)│ ──────┐        │  funding · liquidation   │  │
│   └──────────────┘       │        │  insurance fund          │  │
│                          │        └────────────▲─────────────┘  │
│                          │                     │ CPI open short │
│                          ▼                     │                │
│   ┌─────────────────────────────┐   ┌──────────┴─────────────┐  │
│   │ blocks_predict              │   │ blocks_shield          │  │
│   │  pm-AMM · sealed · parlays  │   │  owner proofs · hedge  │  │
│   └─────────────────────────────┘   │  opacity · royalties   │  │
│                                     └────────────────────────┘  │
└───────────────▲─────────────────────────────────▲───────────────┘
                │ commit / reveal / finalize      │ crank · liquidate · resolve
┌───────────────┴──────────────┐   ┌──────────────┴───────────────┐
│ indexer (Python)             │   │ keepers (TypeScript, tsx)    │
│ Zillow · FHFA · Realtor.com  │   │ funding · liquidations       │
│ Case-Shiller · FRED          │   │ open / resolve print markets │
│ sha256 every source file     │   │ parlays · royalties · caps   │
└──────────────────────────────┘   └──────────────────────────────┘
```

---

### 5.2 Program Stack

- **`blocks_oracle`** (Anchor): the Council of Appraisers. Members stake, commit `sha256(value‖yield‖source_sha‖salt‖member)`, reveal, and `finalize` writes the weighted median. Large moves pause a feed; methodology changes are timelocked 7 days; the admin can resume a paused feed only after 24 hours and only with the value unchanged.
- **`blocks_perps`** (Anchor): one `Market` per feed. Mark from skew, funding from premium − carry, per-side and LP-capacity OI caps, volatility-scaled margin from a 30-print ring buffer, partial liquidation, insurance fund, royalty routing, and a leverage cap synced from Shield's opacity score.
- **`blocks_predict`** (Anchor): `PmMarket` per feed and target round. pm-AMM buy/sell, sealed commit-reveal bets, resolution from the oracle's target round, void after a 45-day grace, and a shared parlay pool.
- **`blocks_shield`** (Anchor): `OwnerProof` per (owner, feed) with a committed value range, `open_shield` CPI into `blocks_perps::open_position` as a short, per-feed opacity score (fewer proven submissions → lower leverage cap), and a 30-day-epoch royalty pool for data contributors.
- **Keepers** (`keepers/src`): `bootstrap`, `publish` (council rounds), `keepers` (funding, liquidations, market lifecycle), `bots` and `arbitrage` (demo flow), `handover` (Squads v4 admin).
- **Indexer** (`indexer/indexer`): `compute.py` builds `tiles.json`; `backtest.py` builds `backtest.json`.

**Safety rails in `blocks_perps`:**

```text
open      feed usable (not paused, not stale)       · leverage ≤ min(5, 1/IM, opacity cap)
          side OI + size ≤ oi_cap_side               · side OI + size ≤ 2 × LP NAV
          collateral ≥ $1                            · fee waived if still the smaller side
lp        withdrawals keep ≥ 20% of max side OI in the vault · 7-day LP cooldown
liquidate equity < size × maint → close 25%, 1% fee, half to the insurance fund
          shortfall → insurance fund first, then LP NAV (recorded as bad debt)
```

---

### 5.3 Core Workflows

#### **5.3.1 Trading a Housing Perp**

```mermaid
sequenceDiagram
    autonumber
    actor T as Trader
    participant App as Atomis app
    participant P as blocks_perps
    participant O as blocks_oracle feed
    participant V as LP vault
    T->>App: "Miami goes up", $100, 3×
    App->>P: open_position(is_long, 100 USDC, 3)
    P->>O: feed usable? value, yield
    P->>P: leverage ≤ cap · OI ≤ caps · mark = index·(1 + skew·0.5%)
    P->>V: transfer collateral (fee to vault, or 0 if smaller side)
    loop every 8 hours (keeper)
        P->>P: crank_funding: cum += premium − (yield − 3.80%)/N
    end
    T->>P: close_position
    P->>V: pay collateral + PnL − funding owed
```

**Key insight:** the counterparty is the vault, not another trader, so a Miami order fills at the mark even if no one else is trading Miami today. Funding accrues into a cumulative index, so a position settles exactly what it owes whenever it closes.

#### **5.3.2 Betting on the Next Print**

```mermaid
sequenceDiagram
    autonumber
    actor B as Forecaster
    participant K as Keeper
    participant PM as blocks_predict
    participant O as blocks_oracle
    K->>PM: create_market(round_target, strike, expiry, L, p0)
    B->>PM: buy(YES, $20, min_shares)
    PM->>PM: pm-AMM: solve y(d') = y(d) + c, shares = d' − d
    O-->>O: council finalizes target round
    K->>PM: resolve (or void after 45 days)
    K->>PM: redeem_for(every holder) → $1 per winning share to their wallet ($0.50 if void)
```

**Parlays:** each leg is priced at the higher of its live and reference probability (the lower odds), legs on the same feed are refused, and the pool reserves every potential payout before it accepts a stake.

#### **5.3.3 Hedging a Home with Owner Shield**

```mermaid
sequenceDiagram
    autonumber
    actor H as Homeowner
    participant A as Attestor route
    participant S as blocks_shield
    participant P as blocks_perps
    H->>A: address, value, band (±10/20/33%)
    A-->>H: partial-signed register_owner_proof(commitment, lo, hi)
    H->>S: sign + send (range must satisfy hi ≤ 2·lo)
    H->>S: open_shield(hedge_ratio, leverage)
    S->>P: CPI open_position(short, notional = mid × ratio)
```

**Only the range goes on-chain:** the address and exact value stay in the browser, and the chain stores `sha256(address‖value‖salt)` with the range.

---

## 🔢 The Mathematics: Carry, Funding and the pm-AMM

Every formula below is the one the programs run (`blocks_perps/src/math.rs`, `blocks_predict/src/pmamm.rs`). Prices and rates are fixed-point (`1.0 = 1_000_000`); the pm-AMM uses software `f64` with 60-step bisection.

---

### 6.1 Mark Price and Skew

With long and short open interest $OI_L, OI_S$, the skew is $s = \frac{OI_L - OI_S}{OI_L + OI_S} \in [-1, 1]$, and the mark sits a little above or below the oracle index $I$:

```math
P_{\text{mark}} = I \,\bigl(1 + s \cdot \pi\bigr), \qquad \pi = 0.5\%
```

An all-long book marks 0.5% above the index; a balanced book marks exactly at it.

---

### 6.2 Funding: Premium Minus Carry

Funding per period is a Binance-style premium term minus the rent carry, with $N$ periods a year ($N = 1095$ for 8-hour periods). Positive means longs pay shorts.

```math
p = \kappa \,\frac{P_{\text{mark}} - I}{I}, \qquad f_{\text{prem}} = p + \operatorname{clamp}(\iota - p,\, -\gamma,\, +\gamma), \qquad f_{\text{carry}} = \frac{y_{\text{rent}} - r_{\text{cash}}}{N}
```

```math
f = f_{\text{prem}} - f_{\text{carry}}
```

**Worked example, Miami.** Gross rental yield $y = 6.65\%$, cash rate $r = 3.80\%$, so carry to longs is $2.85\%$ a year, or $\$8.55$ on $\$300$ of notional. Now let every trader pile in long ($s = 1$): with $\kappa = 0.02$ the premium is $0.02 \times 0.5\% = 0.01\%$ per period, $\approx 10.95\%$ a year. Longs then pay a net $\approx 8.1\%$ a year, so shorts get paid to step in. **Carry rewards holding; skew rewards balance.**

---

### 6.3 PnL, Equity, Margin and Liquidation

For notional $S$ opened at $P_0$, with cumulative funding index $C$:

```math
\text{PnL} = \pm S\,\frac{P - P_0}{P_0}, \qquad F = \pm S\,(C_t - C_0), \qquad E = M + \text{PnL} - F
```

Maintenance margin scales with the city's annualised volatility $\sigma$ from the last 30 monthly prints (close-to-close log returns, $\times\sqrt{12}$):

```math
m = \operatorname{clamp}\bigl(10\% + 0.1\,\sigma,\; 5\%,\; 25\%\bigr), \qquad \text{IM} = 2m, \qquad L_{\max} = \min\!\Bigl(5,\; \Bigl\lfloor \tfrac{1}{2m} \Bigr\rfloor\Bigr)
```

With fewer than three prints, $\sigma$ is unknown and $m$ falls back to 25%, so $L_{\max} = 2$. A position is liquidatable when $E < S \cdot m$. Ignoring funding, a long at leverage $L$ is liquidated at

```math
\frac{P_{\text{liq}}}{P_0} = 1 - \frac{1}{L} + m
```

At the base $m = 10\%$: **3× long liquidates at −23.3%, 5× at −10%**. Each keeper call closes 25% of the position, charges 1% of the closed notional, and sends half of that to the insurance fund.

---

### 6.4 The pm-AMM

Each print market is Paradigm's [pm-AMM](https://www.paradigm.xyz/2024/11/pm-amm) in its dynamic form. The state is a score $d = y - x$ (NO reserve minus YES reserve), and liquidity shrinks toward expiry:

```math
L_{\text{eff}} = \max\!\bigl(L\sqrt{\text{days left}},\; 0.05\,L\bigr), \qquad y(d) = d\,\Phi\!\Bigl(\tfrac{d}{L_{\text{eff}}}\Bigr) + L_{\text{eff}}\,\phi\!\Bigl(\tfrac{d}{L_{\text{eff}}}\Bigr), \qquad x(d) = y(d) - d
```

```math
P_{\text{YES}} = \Phi\!\Bigl(\frac{d}{L_{\text{eff}}}\Bigr)
```

Trades mint or burn complete sets: **buy YES** with $c$ USDC solves $y(d') = y(d) + c$ and pays $d' - d$ shares; **buy NO** solves $x(d') = x(d) + c$; **sell** moves $d$ back and pays the reserve difference. A 0.2% fee is taken on the way in. Because $L_{\text{eff}}$ shrinks as $\sqrt{t}$, the same $20 moves the price more on release day than a month out, so prices converge on what the council will print.

---

### 6.5 Parlays and Sealed Bets

```math
\text{payout} = \min\!\Bigl(\text{stake} \cdot \prod_{i=1}^{k} \frac{1}{\max(p_i^{\text{ref}},\, p_i^{\text{live}})} \cdot (1 - 3\%),\;\; 25 \cdot \text{stake}\Bigr), \qquad 2 \le k \le 4
```

Two coin-flip legs pay $4 \times 0.97 = 3.88\times$. Taking the *higher* of the hourly reference and live probability means neither a stale reference nor a same-window push can inflate the odds. A sealed bet commits $\text{sha256}(\text{side}\,\|\,\text{amount}\,\|\,\text{min\_shares}\,\|\,\text{salt}\,\|\,\text{owner})$ and, on reveal, must fill at ≥ 98% of what the same order would get at the reference price.

---

### 6.6 The Council Median

Each member's weight is $w_j = \text{stake}_j \cdot \text{rep}_j / 1000$. `finalize` needs at least 3 of 5 reveals **and** the weight quorum, then writes the weighted median $v^\ast$. If $|v^\ast - v_{\text{last}}| / v_{\text{last}}$ exceeds the feed's max move (5% for prices), the feed pauses and no market can trade or settle on it. Outliers lose 200 reputation points and can be slashed; no-shows lose 100; reputation recovers 10 per good round.

---

### 6.7 Fixed-Point Implementation

- **Scale:** prices, rates and the funding index are `i128` with `1.0 = 1_000_000`; USDC has 6 decimals.
- **Volatility:** `ln(1+x)` by an 8-term `atanh` series and an integer square root, so σ is computed on-chain without floats.
- **pm-AMM:** $\Phi$ via Abramowitz–Stegun 7.1.26 ($|\varepsilon| < 1.5 \times 10^{-7}$); 60-step bisection fits in the compute budget.
- **Funding catch-up:** a late crank applies at most 21 missed periods, so a stalled keeper can't dump months of funding at once.
- **Rounding:** fees round toward the vault, share outputs round down, and payouts never exceed the vault's free balance (sealed deposits are excluded).

---

## 🏦 The LP Vault: How Liquidity Works

Every perp market has its own USDC vault. LPs deposit into it and receive shares; the vault is the counterparty to every long and every short in that city. It is the same family of design as Jupiter's JLP and GMX, adapted to a slow, oracle-priced index with rent carry.

---

### 7.1 What an LP Owns

An LP owns a share of the vault's **net asset value**: everything in the vault, minus what traders deposited, minus what traders are currently owed.

```math
\text{NAV} = V - C_{\text{traders}} - \sum_{\text{positions}} \bigl(\text{PnL}_i - F_i\bigr), \qquad \text{shares minted} = a \cdot \frac{S_{\text{total}}}{\text{NAV}}
```

$V$ is the vault balance, $C_{\text{traders}}$ the traders' collateral, and $F_i$ the funding each position owes. Unrealised trader profit lowers NAV immediately and unrealised trader loss raises it, so a new LP never buys in at a stale price.

### 7.2 Where LP Returns Come From

| LPs earn | LPs pay |
| --- | --- |
| 5 bps taker fee on every trade that grows the crowded side | Trader profits when the market moves their way |
| The **skew premium**: a crowded side pays up to ≈ 10.95%/yr | **Rent carry** to longs, net of what shorts pay |
| Trader losses, including collateral left after liquidations | Bad debt not covered by the insurance fund |

A share of fees (20% by default) is routed to the homeowner data-royalty pool, and only from capital above the vault's reserve.

### 7.3 How LPs Are Protected

```text
capacity     side OI + size ≤ 2 × NAV                 a market can never outgrow its capital
side cap     side OI ≤ oi_cap_side                    half the LP deposit at bootstrap
reserve      NAV − withdrawal ≥ 20% × max(OI_L, OI_S) LPs can't leave positions unbacked
cooldown     7 days from the last deposit             no deposit-before-a-print, withdraw-after games
feed gate    no LP deposit or withdrawal on a paused or stale feed (NAV would be wrong)
waterfall    loss beyond a position's collateral → insurance fund → LP NAV (recorded as bad debt)
```

### 7.4 The Risk, Stated Plainly

The vault is short whatever the traders are net long. In a one-way boom where nobody shorts, LPs pay both the price move and the rent carry; our 26-year backtest puts that at about **−0.5%/yr** in 2015–26, while the same vault made **+3.6%/yr** through the 2006–12 crash (see [10.5](#105-who-earns-what-the-lp-vault-under-different-order-flows)). That is why skew funding and Owner Shield exist: every homeowner who hedges is a short that takes risk off the vault, and with a balanced book the vault runs flat with no drawdown while longs keep ≈ +7.8%/yr.

---

## ⚖️ Why a Vault, Not an Order Book

Order books are the right tool when price discovery happens on the exchange: crypto trades every second and makers compete to find the price. Housing is the opposite. The price is discovered off-chain, once a month, by the data itself, and the oracle writes it. A book on top of that would only show makers quoting index ± spread, and Atomis would need **201 separate market makers** willing to sit in Binghamton or Merced all month. That is exactly how CME's housing books ended up empty.

| | Central limit order book | **Atomis LP vault** |
| --- | --- | --- |
| **Who takes the other side** | Another trader or a market maker | The vault, always |
| **Fill in a quiet city** | Only if a maker is quoting | Instant, at the mark |
| **Price** | Last trade, can be pushed in a thin book | Oracle index × (1 + skew × 0.5%), deterministic |
| **Spread and price impact** | Bid-ask spread plus book depth | No spread; the skew premium is the price impact |
| **Liquidity across 201 markets** | Fragmented: each book needs its own makers | Each market has a sized vault; top-20 metros get 5× the capital |
| **Manipulating liquidations** | Push a thin book to trigger stops | Mark moves only with the council's print and real OI skew |
| **Fit for a monthly index** | Poor: nothing to discover between prints | Good: price comes from data, carry comes from funding |
| **What we give up** | | LPs take directional risk; size is capped by vault capital; no limit orders yet |

The tradeoff we accept is that LPs carry one-sided risk and capacity is finite. We think that's the right price for a market that always fills, can't be painted, and works on day one in 201 cities.

---

## 🌐 How Atomis Is Decentralized

No single party sets a price, holds user funds, or has to stay online for the system to work. Where that isn't true yet, the table says so.

| Component | Who can act | What stops abuse | Still centralized today |
| --- | --- | --- | --- |
| **Prices** | 5 staked council members | Commit-reveal, 3-of-5 plus a stake-weight quorum, weighted median, source sha256 on-chain, 5% move guard pauses the feed, outliers slashed | The demo bootstrap generates all 5 council keys locally |
| **Admin** | One admin key | **Cannot write a price.** Can tune market parameters (fees, caps, cash rate) and council membership; methodology changes wait 7 days; a paused feed resumes only after 24 hours with the value unchanged, with a loud `AdminResumed` event | Single key today; `handover.ts` moves it to a Squads v4 multisig |
| **Funds** | Program-owned PDA vaults | No instruction lets the admin withdraw trader collateral, LP capital or bettor funds. The only outflows are trader payouts, LP withdrawals, the reserve-checked royalty share of fees, and a print-market creator's surplus after every winner is owed | |
| **Funding, liquidation** | **Anyone** | `crank_funding` and `liquidate` are permissionless; liquidators keep half the 1% fee | We run the default keeper |
| **Print markets** | **Anyone** | `create_market` is permissionless: the creator seeds the pm-AMM and earns its fees; `resolve`, `settle_parlay` and `redeem_for` need no signer, and `redeem_for` can only pay the holder's own account | Our keeper opens the default markets |
| **Data** | Anyone | The indexer is open source and every source file is hashed, so anyone can recompute a print and compare | |
| **Owner Shield attestor** | One dev key | Program enforces hi ≤ 2·lo and an owner signature | Dev key, no title check; multiple attestors or a range proof is roadmap |
| **Frontend** | Anyone | Open source, reads the chain directly; any host can serve it | |

---

## 📊 The Data: 26 Years, 200 Cities

All figures come from real public files processed by the indexer (`indexer/out/tiles.json`, `backtest.json`), data as of **31 Oct 2026**. Reproduce them with `python3 -m indexer.compute` and `python3 -m indexer.backtest`.

### 10.1 Headline Markets

| Market | Home value (ZHVI) | 1Y change | Gross rental yield | Carry to longs* |
| --- | --- | --- | --- | --- |
| **Miami** | $478,673 | +0.75% | 6.65% | **+2.85%/yr** |
| **San Francisco** | $1,119,834 | +3.56% | 3.66% | −0.14%/yr |
| **New York** | $730,098 | +4.73% | 5.67% | **+1.87%/yr** |
| Los Angeles | $948,170 | +1.10% | 3.68% | −0.12%/yr |
| Austin | $408,203 | **−4.09%** | 4.65% | +0.85%/yr |
| US national (Case-Shiller) | index 336 | +2.09% | 6.30% | +2.50%/yr |

\*Gross yield − 3.80% cash rate (12-month average T-bill), before the skew premium. SF and LA are price plays; Miami and New York pay you to wait. That spread is the trade.

### 10.2 Across All 200 Metros

| Metric | Value |
| --- | --- |
| Markets | **216** perps: 201 housing (200 metros + US), 6 rent, 9 real-world; 2 print markets per feed per round |
| Rising / falling over the last year | **154 / 46** |
| Median gross rental yield | **5.87%** (range 2.99% to 9.73%) |
| Positive carry at 3.80% | **193 / 201** |
| Top yield | Binghamton NY 9.73%, Charleston WV 9.23%, Brownsville TX 8.84% |
| Top 1Y risers | Rockford IL +8.17%, Norwich CT +7.15%, Binghamton NY +6.91% |
| Top 1Y fallers | Austin TX −4.09%, Asheville NC −3.35%, Savannah GA −2.96% |
| History indexed | **61,774** city-months since 2000 |
| Metros that once fell > 30% | **52** (median worst drawdown −18.2%; Merced CA −69.9% in 2006–09) |
| Oracle cross-check | 3 independent sources for all 200 cities; consensus median within **0.6%** of Zillow |

```mermaid
pie showData
    title Gross rental yield across 200 metros
    "0–4%" : 12
    "4–5%" : 38
    "5–6%" : 61
    "6–7%" : 55
    "7–8%" : 26
    "8%+" : 8
```

### 10.3 What a Trade Looks Like

$100 margin, 3× on Miami, held 12 months (illustrative, not a forecast):

| Scenario | Price PnL | Carry (2.85% × $300) | Fee (5 bps) | Net |
| --- | --- | --- | --- | --- |
| Long, Miami +5% | +$15.00 | +$8.55 | −$0.15 | **+$23.40** |
| Long, Miami flat | $0.00 | +$8.55 | −$0.15 | **+$8.40** |
| Long, Miami −5% | −$15.00 | +$8.55 | −$0.15 | **−$6.60** |
| **Short**, Miami −5% | +$15.00 | −$8.55 | −$0.15 | **+$6.30** |

### 10.4 Backtest on Real History (2000–2026, 200 Cities)

The model is the on-chain formula: monthly carry, 5 bps in and out, and liquidation counted as a *total* loss (harsher than the program's 25% steps).

| Test | Result |
| --- | --- |
| 1× long, 2015 → 2026, every city | Profitable in **200 / 200**; median **+141% (+7.7%/yr)**, of which **+45 points was rent carry** |
| 3× long, same period | Profitable in **200 / 200**, **0 liquidations**, median **+423%** |
| Every 12-month window since 2015 (~26,000) | 1× long made money in **93.6%**, median **+9.5%** |
| Long from the 2006 peak to 2012 (crash test) | 1× still positive in **156 / 200** (median +19%) thanks to carry; **3× liquidated in 31 cities** |
| Owner Shield, 2022–23 dip (62 cities fell) | Hedged owners did better in **61 / 62**; median −2.2% → **+2.6%**; San Francisco −9.8% → **+2.8%** |
| Owner Shield, 2006 crash | Merced −51.6% → **+9.3%**, Modesto −37.7% → **+10.1%**, Stockton −34.5% → **+9.3%** |
| Forecasting the next print (trained 2000–15, tested 2016–26) | Right **92.5%** of the time; Brier **0.067** vs 0.25 for a coin flip (**73% skill**) |

### 10.5 Who Earns What: the LP Vault Under Different Order Flows

| Shorts as a share of longs | LP in the boom (2015–26) | Long in the boom | LP in the crash (2006–12) | Long in the crash |
| --- | --- | --- | --- | --- |
| 0% (longs only) | −0.5%/yr | +1.0%/yr | **+3.6%/yr** (199/200 up) | −10.6%/yr |
| 50% | −2.3%/yr | +6.0%/yr | +0.2%/yr | −0.7%/yr |
| 100% (balanced) | +0.05%/yr, no drawdown | **+7.8%/yr** | +0.05%/yr | +2.8%/yr |

**What this means:** homeowners hedging with Shield are the natural short side that makes the market work. The more of them, the more of the rent and price gain reaches longs, and the less risk the LP carries. The vault is a crash hedge and roughly breaks even in a one-way boom.

**Caveats:** 2015–26 was a strong period for US housing. The long headlines assume a balanced book; longs-only keeps about +1%/yr. Pre-2015 rent yields are back-filled from each city's first observation. Backtest, not live. Full method in `BACKTEST.md`.

---

## 🔗 Program Interactions

### 11.1 blocks_perps

```rust
// ── Liquidity ──────────────────────────────────────────────────────
// Deposit USDC into a market's vault for LP shares (NAV-priced).
pub fn deposit_lp(ctx: Context<LpCtx>, amount: u64) -> Result<()>;
// Burn shares; refused if it would breach the 20% reserve or the 7-day cooldown.
pub fn withdraw_lp(ctx: Context<LpCtx>, shares: u128) -> Result<()>;

// ── Trading ────────────────────────────────────────────────────────
// Long or short; size = collateral × leverage; fee 5 bps or 0 if on the smaller side.
pub fn open_position(ctx: Context<OpenPosition>, is_long: bool, collateral: u64, leverage: u8) -> Result<()>;
// Settle collateral + PnL − funding owed at the current mark.
pub fn close_position(ctx: Context<ClosePosition>) -> Result<()>;

// ── Keepers (permissionless) ───────────────────────────────────────
pub fn crank_funding(ctx: Context<Crank>) -> Result<()>;          // apply all whole periods (≤ 21)
pub fn liquidate(ctx: Context<Liquidate>) -> Result<()>;          // close 25% of an unhealthy position
pub fn sync_leverage_cap(ctx: Context<SyncLeverageCap>) -> Result<()>; // read Shield's opacity cap
pub fn route_royalties(ctx: Context<RouteRoyalties>) -> Result<()>;   // fees → owner royalty pool

// ── Admin ──────────────────────────────────────────────────────────
pub fn init_market(ctx: Context<InitMarket>, params: MarketParams) -> Result<()>;
pub fn set_params(ctx: Context<AdminMarket>, params: MarketParams) -> Result<()>;
pub fn set_admin(ctx: Context<AdminMarket>, new_admin: Pubkey) -> Result<()>;
```

### 11.2 blocks_predict

```rust
pub fn create_market(ctx: Context<CreateMarket>, round_target: u64, strike_bps: i32,
                     expiry_ts: i64, liquidity_l: u64, p0_bps: u16) -> Result<()>;
pub fn buy(ctx: Context<Trade>, yes: bool, amount: u64, min_shares: u64) -> Result<()>;
pub fn sell(ctx: Context<Trade>, yes: bool, shares: u64, min_usdc: u64) -> Result<()>;
pub fn commit_bet(ctx: Context<CommitBet>, nonce: u64, commit_hash: [u8; 32], deposit: u64) -> Result<()>;
pub fn reveal_bet(ctx: Context<RevealBet>, /* side, amount, min_shares, salt */) -> Result<()>;
pub fn resolve(ctx: Context<Resolve>) -> Result<()>;      // from the oracle's target round
pub fn void_market(ctx: Context<Resolve>) -> Result<()>;  // print never arrived (45-day grace)
pub fn redeem(ctx: Context<Redeem>) -> Result<()>;        // $1 per winning share, $0.50 if void
pub fn redeem_for(ctx: Context<RedeemFor>) -> Result<()>; // permissionless: keeper pays the owner's own USDC account
pub fn create_parlay(ctx: Context<CreateParlay>, nonce: u64, picks: Vec<bool>, stake: u64) -> Result<()>;
pub fn settle_parlay(ctx: Context<SettleParlay>) -> Result<()>;
```

### 11.3 blocks_shield and blocks_oracle

```rust
// Shield
pub fn register_owner_proof(ctx: Context<RegisterProof>, commitment: [u8; 32], lo: u64, hi: u64, kind: u8) -> Result<()>;
pub fn open_shield(ctx: Context<OpenShield>, hedge_ratio_bps: u16, leverage: u8) -> Result<()>; // CPI short
pub fn claim_royalties(ctx: Context<ClaimRoyalties>, epoch: u32) -> Result<()>;

// Oracle
pub fn commit(ctx: Context<Commit>, round: u64, commitment: [u8; 32]) -> Result<()>;
pub fn reveal(ctx: Context<Reveal>, /* value, yield_bps, source_sha, salt */) -> Result<()>;
pub fn finalize(ctx: Context<Finalize>, round: u64) -> Result<()>;  // weighted median, move guard
```

### 11.4 Calling from TypeScript

```ts
// 3× long Miami with $100 (USDC has 6 decimals)
await perps.methods
  .openPosition(true, new BN(100_000_000), 3)
  .accountsPartial({ owner, market, feed, vault, position, ownerUsdc, tokenProgram, systemProgram })
  .rpc();

// $20 on YES for the next Miami print, with a slippage floor
await predict.methods
  .buy(true, new BN(20_000_000), new BN(minShares))
  .accountsPartial({ /* market, vault, shares, user, userUsdc, feed, ... */ })
  .rpc();
```

**Units:** USDC amounts are base units (`1_000_000` = $1); index values are fixed-point (`1_000_000` = 1.0); rates are bps unless named otherwise. Account seeds: `market`, `vault`, `lp`, `pos`, `pm`, `pm_vault`, `shares`, `parlay`, `owner_proof`, `feed`.

---

## 🚀 Technology Stack

**On-chain programs**
- Rust and Anchor 1.x; SPL Token for USDC vaults
- 4 programs: `blocks_oracle`, `blocks_perps`, `blocks_predict`, `blocks_shield` (CPI from Shield into Perps)
- Pure math modules (`math.rs`, `pmamm.rs`) unit-tested off-chain

**Frontend**
- Next.js 16, React 19 (with the React Compiler), TypeScript, Tailwind CSS 4
- `@solana/web3.js`, wallet-adapter (Phantom, Solflare), `@coral-xyz`-style Anchor client, TanStack Query
- framer-motion and React Bits components; a gold, white and rose design system

**Keepers & data**
- TypeScript keepers run with `tsx` (`@anchor-lang/core`)
- Python indexer: download, sha256, value and yield per metro, backtest

**Verification**
- **101** Rust tests (oracle 16, perps 32, predict 27, shield 19, automatic payout 5, royalty routing 1, end-to-end 1)
- Test runs of the autopilot: winning parlay paid with no click, and a 3-minute keeper outage that caught up and paid the winner 2 s after restart
- End-to-end localnet script (`scripts/e2e-local.sh`) driving every flow through the real programs
- Keepers and app type-check; every data file is sha256-hashed; simulated feeds are labelled in the app and data

**Data sources**
- Zillow Research (ZHVI, ZORI) · Realtor.com Economic Research · FHFA HPI · S&P CoreLogic Case-Shiller via FRED · FRED retail series · Inside Airbnb (CC BY 4.0)

**Infrastructure**
- Devnet via Helius / OrbitFlare RPC; app on Vercel (faucet and attestor routes are dev-only and disabled there)

---

## 🛠️ Local Development & Deployment

> **Full step-by-step guide:** [docs/GUIDE.md](docs/GUIDE.md) covers using the live app (wallet on devnet, funding with SOL and demo USDC), running everything locally, tests, devnet deployment, and running the keepers and bots.

### 13.1 Prerequisites

- **Rust** + **Solana CLI** + **Anchor 1.x**
- **Node.js** 22+
- **Python** 3.11+

### 13.2 Installation

```bash
git clone https://github.com/<you>/<repo>.git
cd <repo>
```

### 13.3 Running the Programs and Tests

```bash
cd blocks && cargo test         # 101 Rust tests
./scripts/e2e-local.sh          # end-to-end on a local validator
```

### 13.4 Running the Full Stack Locally

```bash
./scripts/localnet.sh                                         # validator + programs
cd keepers && npm install
npx tsx src/bootstrap.ts && npx tsx src/publish.ts            # council, feeds, markets, demo USDC
npx tsx src/keepers.ts &                                      # funding, liquidations, market lifecycle
cd ../app && npm install && npm run sync && npm run dev       # http://localhost:3000
```

Use the **Faucet** button in the app for SOL and 1,000 demo USDC.

### 13.5 Rebuilding the Data

```bash
python3 -m indexer.compute     # → indexer/out/tiles.json
python3 -m indexer.backtest    # → indexer/out/backtest.json
```

### 13.6 Deploying to Devnet

```bash
./scripts/deploy-devnet.sh                   # needs a funded deployer key; never commit keys
DEPLOY_ONLY=blocks_oracle ./scripts/deploy-devnet.sh   # build + deploy only the named programs, then stop
SKIP_DEPLOY=1 ./scripts/deploy-devnet.sh     # programs already deployed: bootstrap, publish, first keeper pass
```

Devnet no longer accepts SBPF v0–v2 deployments (SIMD-0500), so the script builds each program for SBPF v3
(`cargo build-sbf --arch v3 --tools-version v1.57`, one manifest at a time) and refuses any `.so` whose ELF
`e_flags` is not 3. Programs are deployed at their exact size; use `solana program extend` if an upgrade needs room.

Keys never go in git: `keepers/.keys/`, `*-keypair.json` and `.env*` are ignored. The admin key never goes to Vercel.

---

## 📁 Repository Structure

```
blocks/              Anchor workspace
  programs/
    blocks_oracle/   council, feeds, commit-reveal, timelocks
    blocks_perps/    markets, LP vault, funding, liquidation (math.rs)
    blocks_predict/  pm-AMM print markets, sealed bets, parlays (pmamm.rs)
    blocks_shield/   owner proofs, hedge CPI, opacity, royalties
keepers/src/         bootstrap, publish, keepers, bots, arbitrage, handover
indexer/             compute.py, backtest.py, out/ (tiles.json, backtest.json)
app/                 Next.js app: Markets, Predict, Earn, Shield, Portfolio, Oracle
scripts/             localnet.sh, e2e-local.sh, deploy-devnet.sh
papers/              research; IDEA.md, BACKTEST.md, RESEARCH_PERPS_ORACLES.md
```

---

## 📄 License

This project is licensed under the **MIT License**. See [LICENSE](LICENSE).

---

## Acknowledgments

- **Ciamac Moallemi and Dan Robinson (Paradigm)** for the [pm-AMM](https://www.paradigm.xyz/2024/11/pm-amm) design our print markets implement
- **Robert Shiller** for the case for housing derivatives and rent-based funding
- **Zillow Research, FHFA, Realtor.com and FRED** for publishing the data openly
- **Helius and OrbitFlare** for RPC
- **React Bits** for UI components ([MIT + Commons Clause](https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md))

---

## 🔗 Resources

- **pm-AMM paper:** [https://www.paradigm.xyz/2024/11/pm-amm](https://www.paradigm.xyz/2024/11/pm-amm)
- **Anchor docs:** [https://www.anchor-lang.com](https://www.anchor-lang.com)
- **Zillow Research data:** [https://www.zillow.com/research/data/](https://www.zillow.com/research/data/)
- **Demo video:** [https://www.youtube.com/watch?v=WmmqzA8KIvU](https://www.youtube.com/watch?v=WmmqzA8KIvU)
- **Pitch video:** [https://youtu.be/mtFkzCAvtGM](https://youtu.be/mtFkzCAvtGM)
- **Technical video:** [https://youtu.be/7ah1E23S4Zs](https://youtu.be/7ah1E23S4Zs)
- **Repository:** [https://github.com/yashhhhapexxxx/ATOMIS](https://github.com/yashhhhapexxxx/ATOMIS)
- **Backtest method:** [BACKTEST.md](BACKTEST.md)

---

**Experimental software. Not professionally audited. Not investment advice.**
