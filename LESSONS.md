# Lessons from companies already in this space (researched 2026-12-04)

| Company | What happened (sources below) | Lesson | Where BLOCKS handles it |
|---|---|---|---|
| **Parcl** (Solana housing perps) | TVL fell ~40% ($185.6M → ~$112M) right after its April 2024 airdrop; ~$74M withdrawn; PRCL token fell ~99% from its peak; DefiLlama later showed ~$1M TVL | Airdrop-driven money leaves. LPs had weak reasons to stay | **New:** 7-day LP cooldown after each deposit (`LP_COOLDOWN_SECS`, blocks_perps). Rewards come from accuracy, not volume (no farmable airdrop) |
| Parcl | Analysts said its perp design did not reward LPs, who take the other side of traders | LPs need real income and protection | LPs earn trading fees, liquidation fees and funding from the crowded side. Open interest is capped at 2× LP capital, with partial liquidations and a 5% price-jump pause |
| Parcl | Fined suspected Sybil wallets after the fact, which hurt trust | Stop bots up front, don't punish later | Admin-only `flag_bot` keeps demo bots off leaderboards; XP comes only from accuracy (Brier score, % error on Guess the Price, duel wins), never volume, so Sybil wallets earn nothing (`blocks_game`) |
| Parcl | US-only price feeds raised the barrier for global users | Go beyond US homes | Tiles for Lisbon Airbnb stays, restaurants (US-DINING) and US national; more global tiles are designed |
| Parcl | Perps paid price change only, so a long never felt like owning a home | Give longs the rent | Funding pays longs the real rental yield minus the 4% cash rate (Miami 6.65% gross → +2.65%/yr net) |
| **RealT** (tokenized Detroit homes) | City of Detroit suit over 408 homes; rent payments suspended Feb 2026; liquidation July 2026; ~$140M raised, escrow ~$640k | Holding the physical buildings brings repair, legal and tenant risk, and rent can stop | BLOCKS is synthetic: no buildings are held. "Rent" is paid through funding, so no landlord or city can suspend it |
| **Lofty** (tokenized rentals) | Last US retail tokenization platform; liquidity is thin per property; one reported lawsuit over a condemned property (not confirmed) | Single-property markets are illiquid and risky | City-level indexes pool risk; the pm-AMM and the LP vault always quote a price |
| **Polymarket × Parcl** | Housing markets since Jan 2026; 100+ markets, about $45M volume (one source); data from a single provider | Demand is real, but one data source is a trust point and order books stay thin | Council oracle: 3 of 5 commit-reveal with sha256 of the source file on-chain. pm-AMM gives automatic liquidity |
| **Kalshi** | CFTC-regulated housing, mortgage and home-sales markets | Regulators treat these as derivatives | Pitch it as devnet only, no real-money launch; a regulatory path belongs in the roadmap |
| CME housing futures, HedgeStreet, London FOX (from earlier research) | No natural short side, so these markets died | Homeowners are the missing shorts | Owner Shield: one-click hedge with a short perp |

## Sources
- https://www.bitget.com/news/detail/12560603969889
- https://www.coinspeaker.com/parcl-investors-withdraw-airdrop/
- https://defillama.com/protocol/parcl
- https://mimic.substack.com/p/token-picks-parcl
- https://www.theblock.co/news/business/2026-01-05-polymarket-housing-price-indices-prediction-markets-parcl-partnership-384344
- https://kalshi.com/category/economics/housing
- https://www.valuethemarkets.com/cryptocurrency/news/realts-liquidation-lessons-from-the-largest-collapse-in-tokenized-real-estate
- https://cryptobriefing.com/realt-crypto-real-estate-collapse/
- https://realopen.com/resources/tokenized-real-estate/lofty
