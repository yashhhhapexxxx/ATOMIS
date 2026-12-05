# 200 housing perps and a 3-source oracle: can we build them, and how? (researched 2026-12-05)

## A. Many perp markets: how other perp exchanges handle liquidity

| Design | Who uses it | Upside | Downside |
|---|---|---|---|
| **One pool per market** (isolated) | GMX v2 GM pools; **BLOCKS today** | A loss in one market can't spread to others | Liquidity is split across markets. With 200 markets each one is thin |
| **One shared pool for all markets** | Jupiter (JLP backs SOL, ETH and BTC); Parcl v3 (one pool per "exchange") | Deep liquidity everywhere | One bad market can hurt every LP |
| **A vault that spreads money over isolated pools** | GMX GLV: LPs deposit once and it rebalances across GM pools by utilisation | Deep and isolated at the same time | Needs an allocator and a rebalancing keeper |
| **Anyone can launch a market** | Hyperliquid HIP-3 (500k HYPE stake, isolated margin only) | Many markets fast | Liquidity piles into a few winners. "Apart from Trade.xyz, other markets have very low liquidity." Jsquare: the oracle design doesn't fit assets that reprice in jumps |

**What this means for 200 housing perps**
1. Expect liquidity to pile into a few markets (the HIP-3 lesson), so don't give all 200 the same money.
2. Monthly housing prices jump once a month, and Jsquare's critique of HIP-3 was about exactly that kind of asset. BLOCKS handles it already:
   - funding is clamped
   - a jump over 5% pauses the feed
   - trading stops once the month's value is published
   - monthly moves are usually under 1% (measured: largest gap between sources ≤ 0.6%)

**Can we build it? Yes, at two levels**
- **Level 1, done in code, ready to test:** 200 isolated perps with tiered liquidity.
  - The 20 largest cities and the US index get $500k each.
  - The other 180 cities get $100k each.
  - Each side's cap is half the pool, and open positions can't exceed 2× the liquidity.
  - Files changed: `indexer/indexer/compute.py`, `keepers/src/bootstrap.ts`. No on-chain program change.
- **Level 2, GLV-style "Housing Vault" (about 1 day of work):**
  - One deposit spreads over the 200 market pools, weighted by open interest.
  - Needs a new allocator instruction plus a rebalance keeper.
  - The 7-day lock on LP deposits must exempt the vault itself.
  - Fits before Dec 8, but it is new code. We could instead show it as the roadmap item and present Level 1 as built.

## B. Three price sources: how real oracles combine sources

| Oracle | How it combines sources |
|---|---|
| **Pyth** | Takes the median across independent publishers, with a confidence band that widens when they disagree |
| **Switchboard On-Demand** | A feed is several "jobs", one per source. A `MedianTask` takes the median, with a minimum number of sources that must answer and a maximum allowed spread |
| **BLOCKS council (built)** | 3 of 5 signers commit then reveal a value; the median is taken on-chain; a jump over 5% pauses the feed |

**Can we build it? Yes. It is already coded, with no on-chain change.**

Each council signer publishes the value implied by one source, and the chain takes the median:

| Signer | Source | Value it publishes |
|---|---|---|
| 0 | Zillow ZHVI (seasonally adjusted, monthly) | latest Zillow level |
| 1 | Realtor.com median listing price (monthly) | last month's Zillow value × (1 + Realtor.com's yearly trend as a monthly rate) |
| 2 | FHFA house price index (quarterly) | last month's Zillow value × (1 + FHFA's yearly trend as a monthly rate) |

Results: **all 200 cities have all 3 sources**, and the median is never more than 0.6% from Zillow.

**Optional: also run it through Switchboard (a sponsor-friendly extra)**
- Possible, but our sources are large CSV files (Realtor.com is 33 MB), and Switchboard jobs expect small JSON answers.
- It would only work by having our indexer publish one small JSON per city for Switchboard to read. Our indexer would then still be the party you trust.
- Verdict: an optional extra, not more secure than the council.

**Pyth with Parcl Labs data**
- Parcl Labs' housing feed reaches Solana through Pyth (DeFiLlama, secondary sources).
- But it covers only some cities, it is the same single company our competitors rely on, and Pyth Core now requires an API key.
- Verdict: not needed.

## C. Data licences (check before any real launch; fine for a hackathon demo)
- **Zillow:** free for public use with clear attribution. Commercial use isn't clearly covered, so ask Zillow Research before a real launch.
- **Realtor.com:** credit "Realtor.com® Economic Research" and link to their data library. Their data after Oct 2022 isn't directly comparable with older data; we only use recent yearly trends, so this is fine.
- **FHFA:** US government statistics.
- The UI must show the source and attribution on every city.

## D. Honest limits to say in the pitch
- Zillow is the main source. Realtor.com uses **asking** prices, and FHFA updates **quarterly**. They act as independent cross-checks, not three equal monthly feeds.
- Rental yield still comes from Zillow alone (rents ÷ home values). A second rent source is future work.
- Devnet cost for 200 perps: roughly 20–25 SOL to set up, plus about 1 SOL a month for oracle signer accounts, which the oracle never closes yet.

## Sources
- Parcl v3 docs: https://docs.parcl.co/ · LP FAQ: https://help.parcl.co/faqs/iWZ8jGd7hVofqiZHA9LoyA/parcl-lp-faqs/wNyTEWLmddu736FS2zzcbK
- Jupiter JLP: https://docs.jup.ag/user-docs/earn/jlp/faq
- GMX v2 liquidity: https://docs.gmx.io/docs/providing-liquidity/v2 · GLV: https://gmxio.substack.com/p/gmx-introduces-gmx-liquidity-vaults
- HIP-3: https://chainstack.com/hyperliquid-hip3-builder-deployed-perpetuals-trust-boundary/ · Jsquare: https://medium.com/@Jsquare_co/jsquare-research-why-exotic-hip-3-markets-dont-work-87c268309db1 · Messari: https://messari.io/report/hyperliquid-s-hip-3-deployer-bottleneck · MEXC: https://www.mexc.com/news/200792
- Switchboard task types: https://docs.switchboard.xyz/custom-feeds/task-types · feed design: https://docs.switchboard.xyz/ai-agents-llms/switchboard-agent-skill/switchboard-feed-design
- Pyth aggregation: https://pyth.network/blog/pyth-price-aggregation-proposal · https://docs.pyth.network/price-feeds/pro/understanding-price-data
- Parcl Labs price feed: https://docs.parcllabs.com/reference/price-feed · https://defillama.com/rwa/platform/parcl
- Zillow terms: https://www.zillowgroup.com/developers/api/public-data/real-estate-metrics/ · https://housinghandbook.com/learn/zillow-datasets-guide
- Realtor.com data (via FRED): https://fred.stlouisfed.org/series/MEDLISPRIUS
