# 15 - Web Research: Property Perps + Prediction Markets on Solana

Researched 2026-12-03. Items marked (bg) are from general background knowledge, not checked on the web in this pass. Check them before quoting.

## 0. The hackathon (read first)
Source: https://hackathons.solana.com/hackathons/perps-and-prediction-markets
- **Organizer:** Solana Foundation. Judging partners: World, Phoenix, Solflare.
- **Deadline:** submissions close **Tue Dec 8, 2026, 4:00pm ET** (5 days from today). Judging runs to Dec 15.
- **Prizes:** $51k total. Main track $50k: 1st $9,900 / 2nd $9,000 / 3rd $8,500 / 4th $8,000 / 5th $7,500 / 6th $7,100.
- **Focus areas (one main track):** Perpetuals (DEX, risk engine, liquidations, keepers), Prediction markets (new designs, AMMs, resolution/oracles, creation tools), Trading (terminals, bots, agents, mobile), Infrastructure (price feeds, data, risk dashboards), Consumer (social/copy trading, markets inside apps). The page says: "Pick one wedge and make it excellent."
- **Judging question:** "Could this be a real product people will actually use?" Judges want a real user and problem, a working end-to-end demo, a clear reason it needs Solana, and good execution. Only work built during the hackathon counts.
- **Bounties:**
  - $PREDICT pm-AMM ($1k investment plus Spark support to raise up to $25k on Backable). The pm-AMM must be core to the product. **On-chain traction carries the most weight.** If no entry meets the bar, no winner is picked. See predict-pm-amm.dev.
  - Free RPC from Helius (1 month Developer plan) and OrbitFlare (7 days).
- **Submit:** a GitHub repo, a live demo or a video (at least one). One entry per team. Open-source parts must be disclosed.
- **What this means for us:** a property index wedge fits both "Prediction markets" and "Infrastructure". Plugging Parcl-style index markets into the pm-AMM could also win the bounty. Scope must be ruthless: 5 days.

## 1. Prior art

### Parcl (Solana real-estate perps)
- **What it does:** perps on city-level home price indices (price per sq ft) for cities like NYC, Miami and LA, plus a US national index. No expiry, up to about 10x leverage, settled in USDC. Liquidity comes from LPs who take the other side of trades (a pool model). Funding rates and skew fees push open interest toward balance.
- **Oracle:** Parcl Labs computes daily indices from transaction and listing data. These were streamed on-chain through Pyth.
- **Trajectory:** TVL fell from about $33M (end 2024) to about $5M (end 2025) to about $0.77M (Oct 2026). Fees went from $5.7M/month in Jan 2025 to near zero by May 2026 (DefiLlama). V4 launched Oct 2026 on its own "Parcl Chain" as an invite-only alpha with 8 US markets (Solana Compass, unverified).
- **What worked:** a clean product, a novel asset, and its data business. In Jan 2026 Polymarket began settling its housing markets on Parcl indices.
- **What went wrong (our reading):** housing indices move slowly, which is boring for leveraged degens. Volume was driven by points farming and the PRCL airdrop and left after the token launched. LP pools were thin. There is one oracle source. Trust in daily index methodology is a hard sell. Lesson: low volatility kills perps, while binary/prediction framing and game loops fit slow assets better.
- Sources: https://defillama.com/protocol/parcl , https://solanacompass.com/projects/parcl , https://wublock.substack.com/p/inside-parcl-trade-real-estate-like , https://www.theblock.co/post/384344/polymarket-housing-price-indices-prediction-markets-parcl-partnership

### Polymarket and Kalshi housing markets
- **Polymarket:** launched real-estate markets on 5 Jan 2026 with Parcl. Templates ask "city index up or down over a month, quarter or year?" with threshold outcomes, settled on daily Parcl indices. https://cointelegraph.com/news/polymarket-housing-markets-parcl-data-partnership
- **Kalshi:** has a housing category covering home prices (Case-Shiller, FHFA, Zillow ZHVI per a CFTC filing), housing starts and existing home sales. Example market: https://kalshi.com/markets/kxcahpiyoy ; filing: https://www.cftc.gov/filings/ptc/ptc0611266017.pdf
- **Coverage and critiques:** https://therealdeal.com/national/2026/07/10/the-housing-always-wins/ , https://www.floridarealtors.org/news-media/news-articles/2026/01/can-betting-markets-forecast-home-prices , https://sccgmanagement.com/sccg-articles/2026/06/06/real-estate-prediction-markets-the-worlds-largest-asset-class-meets-its-first-real-trading-instrument/

### CME Case-Shiller futures (bg)
- Listed in 2006 for 10 metros plus a composite, settled on S&P CoreLogic Case-Shiller. Volume has been chronically tiny. One 2026 piece notes zero open interest in the May 2026 contract.
- Why they failed: the index lags 2 months by publication and 5-7 months in its economics. Hedgers (homeowners) don't trade futures. There is no natural short side.
- Lesson: index products need retail UX and a reason to trade often.

### Others
- **Hedgeye housing / Ventum (bg, unverified):** we found no reliable current info. Treat both as unconfirmed.
- **RealT** (Ethereum/Gnosis, since 2019) and **Lofty** (Algorand) tokenize single-family rentals as fractional LLC shares. Lofty starts around $50 with daily stablecoin rent. Both are illiquid, and Lofty's exit route is the tZERO ATS. This is ownership, not price exposure. Sources: https://www.dextools.io/news/what-is-lofty-ai-real-estate-tokenization-algorand-guide-2026 , https://beincrypto.com/top-picks/tokenized-real-estate
- **Index data sources:**
  - Zillow ZHVI (home values) and ZORI (observed rents) are free monthly CSVs at zillow.com/research/data (bg). The API is restricted to approved use.
  - Redfin Data Center publishes free weekly and monthly metro data (bg).
  - FHFA HPI is free (bg).
  - Case-Shiller is monthly with a lag (bg).
  - Apartment List and CoStar/Apartments.com rent reports. CoStar commercial data is paid, enterprise-only and hard to redistribute (bg).
  - AirDNA (short-term rental occupancy and ADR): a paid API at https://docs.airdna.co/ and https://www.airdna.co/for-business
  - Placer.ai foot traffic: refreshed daily, API and Snowflake feeds, only venues with more than 50 devices, the Placer 100 Retail Index. https://placer.ai/products/api , https://www.placer.ai/restaurants
  - Yelp Fusion API (ratings and review counts) and OpenTable "State of the Industry" seated-diner data (bg). OpenTable stopped publishing that data publicly in 2023, so check whether it still exists.
- **Licensing warning:** almost all of these forbid redistributing derived prices on-chain without a commercial licence. For a hackathon demo, use free public CSVs (Zillow, Redfin, FHFA) or a self-built index, and disclose this.

## 2. Solana building blocks
- **Pyth:** pull oracle. Price updates are posted on demand, and anyone can publish to Pythnet, which is how Parcl published its feeds (bg). Custom feeds can't be self-served quickly. For a 5-day build, a custom signer (our own oracle program with an ed25519-signed update) is simpler.
- **Switchboard On-Demand:** lets you define custom feeds from any HTTP/JSON source (for example a Zillow CSV or an API) and run them via TEE oracles. This is the best fit for DIY indices (bg). https://docs.switchboard.xyz
- **Drift v2:** open-source perps, spot and prediction markets ("BET", binary markets) with a vAMM plus a JIT/DLOB keeper model (bg). It could be forked for mechanics. It had a major exploit/incident history (bg, check). https://github.com/drift-labs/protocol-v2
- **Jupiter Perps:** a JLP pool model where LPs are the counterparty. It is a simple pattern to copy for low-liquidity assets (bg). Jupiter also launched prediction markets in 2025 (bg).
- **Phoenix:** an on-chain CLOB and judging partner (bg). Phoenix perps exist (bg, check).
- **pm-AMM (Paradigm, Nov 2024):** a uniform-LVR AMM for binary outcome tokens, modelled with Gaussian score dynamics. The dynamic variant reduces liquidity as expiry approaches. A Solana implementation exists (Mattdgn/pm-amm, devnet, built for an earlier $PREDICT hackathon). It suits "Will the Austin index be above X on date T?" style markets. https://paradigm.xyz/2024/11/pm-amm , https://github.com/Mattdgn/pm-amm , https://arxiv.org/pdf/2510.15612v3
- **MagicBlock Ephemeral Rollups:** delegate accounts to a fast rollup (about 10-50ms, free in-rollup transactions) and commit back to Solana. Validator v1.0 shipped in Oct 2026 with a 0.003 SOL session fee. Flash Trade V2 uses it for sub-50ms execution. "Perps Rider" (perps as an arcade racer) was runner-up at Blitz v6. MagicBlock also offers VRF for randomness (loot and mystery boxes). https://solanacompass.com/news/flash-trade-v2-launches-out-of-beta-with-sub-50ms-execution-via-magicblock , https://solanacompass.com/news/magicblock-solana-blitz-v6-41-mobile-apps-three-winners-one-weekend
- **Blinks/Actions:** a shareable URL that unfurls into a transaction card on X, Discord and wallets. Fits "bet on your neighbourhood" shares and consumer distribution (bg). https://solana.com/docs/advanced/actions
- **Squads:** multisig and smart accounts for treasury, oracle admin keys and program upgrade authority (bg). https://squads.so
- **World (judging partner):** World ID proof-of-personhood could provide sybil-resistant leaderboards and points (bg).

## 3. Gamification patterns
- **Points programs (Hyperliquid, Blast, Parcl, Drift):** points for volume, open interest and referrals, followed by a token airdrop. The Hyperliquid airdrop in Nov 2024 was a mega-success (bg). The risk is mercenary volume that leaves after the drop, which is exactly what happened to Parcl.
- **Fomo / Pump.fun:**
  - Pump.fun uses bonding-curve launches, instant market creation, and livestream/meme culture (bg).
  - Fomo makes social trading frictionless via a mobile app and social follows (bg).
  - Lesson: market creation by users plus a viral share loop.
- **PvP / battle royale trading:** The Arena (2nd place at Radar), Quantro (PvP ETF game, 5th at Radar) and BananaZone (4th at Breakout) show that judges reward this pattern. Format: entry fee, a fixed timer, and the best PnL wins the pot, with elimination rounds. https://solana.com/news/solana-radar-winners , https://solana.com/news/solana-breakout-winners
- **Parlays and combos:** Kalshi launched multi-leg "combos" in 2025 (bg). A property version could be "Miami up AND Austin down AND SF rent up".
- **Fantasy leagues:** draft a "portfolio of cities or neighbourhoods", run weekly or monthly seasons, and score on index moves. This suits slow assets well because the game unit is a season, not a tick.
- **Other hooks:**
  - streaks and daily "guess the price" quests (GeoGuessr-style: guess this listing's price)
  - leaderboards
  - VRF mystery boxes
  - NFT badges for "mayor of a neighbourhood"
  - copy-trading top forecasters

## 4. Novel index ideas (ranked by hackathon feasibility)
1. **Hyper-local / ZIP-level home-value markets.** The data is free (Zillow ZHVI by ZIP, Redfin). Monthly resolution fits prediction markets better than perps. Hook: "bet on your own ZIP".
2. **Rent perps / rent-yield markets (ZORI, Apartment List).** Renters can hedge rent hikes, which gives the product a real user and a real problem. That is the strongest story for the "real product" judging question.
3. **Airbnb occupancy and ADR markets (AirDNA, paid).** Seasonal and event-driven (Super Bowl city occupancy), so they are volatile and fun. The data licence is the blocker.
4. **Restaurant foot-traffic markets (Placer.ai, paid; Yelp review velocity, free-ish).** Examples: "Will Chipotle visits be up y/y?" or "a neighbourhood dining index". The data is novel but hard to get and easy to manipulate at single-venue level. Use chain or neighbourhood aggregates.
5. **Commercial real estate (CoStar).** Office vacancy is a huge narrative. Proxies include public REIT prices through Pyth equity feeds and Kastle Systems office occupancy (published weekly, bg).
6. **Construction cost index.** Sources are the PPI for construction inputs (BLS, free) and lumber futures. Builders have a real hedging use, but it is a niche audience.
- **Design tip:** pair slow indices with binary or range prediction markets (pm-AMM) plus game seasons. Reserve perps for faster proxies like REIT baskets or a nowcast index. Fight oracle manipulation by aggregating many sources, using medians and time-weighted values, and never settling on a single venue.

## 5. Suggested wedge for 5 days
"Property Fantasy League + ZIP/rent prediction markets on Solana":
- Markets are binary, created from monthly free CSV indices through a Switchboard or custom signed oracle, and priced with the $PREDICT pm-AMM (bounty eligible).
- Seasonal leagues and PvP brackets.
- Blinks for sharing.
- A small perp only on the national index if time allows.
- Ship a devnet end-to-end demo and a video, and say clearly what was built during the hackathon.
