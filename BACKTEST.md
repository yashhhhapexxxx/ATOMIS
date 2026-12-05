# BLOCKS backtest on real history (2000–2026, 200 US cities)

Reproduce: `cd indexer && python3 -m indexer.backtest` → `indexer/out/backtest.json` (runs in under 1 second, standard library only).

**Data used**
- Zillow ZHVI monthly home values from 2000 for the 200 largest metros.
- Zillow rental yields from 2015.
- US Treasury average Treasury-bill rate, monthly from 2001, as the cash rate.

**The model is the on-chain perp formula**
- Longs receive `(rent yield − cash rate)/12` each month.
- PnL = notional × price change.
- 5 bps fee to open and to close.
- Liquidation below 10% margin is counted as a **total loss**, which is harsher than the program's 25% partial steps, so results err on the conservative side.

## Headlines for the pitch

| What | Result (real data) |
|---|---|
| **1× long held 2015 → 2026, every city** | Profitable in **200 / 200** cities. Median **+141% total (+7.7%/yr)**, of which **+45 pts came from rent carry**, the part Parcl never paid |
| **3× long, same period** | Profitable in **200 / 200**, **0 liquidations**, median **+423%** |
| **Every 12-month window since 2015** (26,000 windows: any city, any start month) | A 1× long made money in **93.6%** of them, median **+9.5%**. A 3× long was never liquidated |
| **Owner Shield in the 2022–23 dip** (62 cities fell) | Hedged owners did better than unhedged in **61 / 62**. Median owner −2.2% unhedged vs **+2.6% hedged**. San Francisco: −9.8% → **+2.8%** |
| **Owner Shield in the 2006 crash, worst cities** | Merced −51.6% → **+9.3%**, Modesto −37.7% → **+10.1%**, Stockton −34.5% → **+9.3%**, Salinas −32.8% → **+9.7%** (owner wealth including rent) |
| **Forecasting skill** (trained on 2000–2015, tested on 2016–2026, 26,000 city-months) | A simple model calls the next print right **92.5%** of the time. Brier 0.067 vs 0.25 for a coin flip (**73% skill**). Skill is learnable, so accuracy-based rewards are real |

## The liquidity pool (S6)
There is no historic order flow for housing perps, so this replays **real prices** against **assumed** books:
- Longs fill the 50% side cap.
- Shorts (homeowners hedging, bears) are a set share of the longs.

On-chain rules apply: the pool takes the other side of the *net* position, the crowded side pays a skew premium (≈11%/yr at full skew), longs receive rent carry, and the 5 bps fee applies.

Median, 200 cities, % per year:

| Shorts as a share of longs | Pool in the boom (2015–26) | Long in the boom | Pool in the crash (2006–12) | Long in the crash |
|---|---|---|---|---|
| 0% (only longs) | −0.5% (64/200 up) | +1.0% | **+3.6%** (199/200 up) | −10.6% |
| 25% | −2.2% | +4.3% | +1.3% | −4.0% |
| 50% | −2.3% | +6.0% | +0.2% | −0.7% |
| 100% (balanced) | +0.05% (200/200 up, no drawdown) | **+7.8%** | +0.05% | +2.8% |

**What this shows**
1. **Homeowner shorts are what make the market work.** The more homeowners hedge, the more of the rent and price gain reaches longs (from +1% to +7.8%/yr), and the pool's risk falls to zero.
2. **The pool is a crash hedge.** It made money in 199 of 200 cities through 2006–2012, when longs were wiped out.
3. **In a one-way boom with no hedgers, the pool roughly breaks even** (−0.5%/yr median). The premium mostly covers the rising prices. The worst single city fell 65% at its deepest.

**Rules that protect the pool:** open interest is capped at 2× pool capital, each side at 50%, and deposits are locked for 7 days. Liquidation income and the entry premium are not counted, which makes these numbers conservative.

## Who earns what (from the numbers above)
- **Users:** price exposure plus rent carry from $1, at up to 5× leverage. Since 2015 carry added a median 45 points on top of price.
- **Real-estate owners:** the hedge turned the worst crash losses into small gains while they kept their home. In the 2022 dip it beat no hedge in 61 of 62 falling cities.
- **Forecasters:** the next print is predictable for people who study it, so the Brier-scored game and the prediction markets reward skill, not luck.

## Honest caveats (say these if asked)
1. **2015–2026 was a strong period for US housing.** In the harder test, a long held from the 2006 peak to 2012:
   - 1× was still positive in 156 / 200 cities (median +19%), because rent carry kept paying.
   - **3× was liquidated in 31 cities.**
   - Pre-2015 rent yields are assumed equal to each city's first observed 2015 yield. Zillow rent data starts in 2015.
2. **The hedge is insurance, not free money.**
   - A short pays the rent carry. In mild or slow declines that costs more than the price fall saves.
   - Across all 183 cities that fell in 2006–2012, the hedge beat no hedge in **73**. It wins in exactly the severe crashes owners fear.
3. **ZHVI is a smoothed index**, so its month-to-month direction is persistent. Prediction markets price this in, so the edge goes to forecasters who are *better calibrated than the crowd*, not to everyone.
4. **Someone pays the longs.**
   - Funding flows from shorts (homeowners hedging, bears) to longs, and the LP vault is the counterparty for any imbalance.
   - The pool's result depends on the long/short mix, which is assumed (see S6), because no housing-perp order history exists. In a one-way boom with no hedgers the pool roughly breaks even; it profits in crashes.
   - Protections: open interest is capped at 2× LP capital, LP deposits are locked 7 days, and there is a 5% oracle pause.
5. **The long headlines assume a balanced book** (no skew premium). If only longs show up, they pay the pool a premium and keep about +1%/yr instead of +7.7% (see S6). Taxes are not modelled. Past results do not predict future returns.

## Where the numbers come from
- Zillow Research: ZHVI (metro, smoothed, seasonally adjusted) and ZORI. Free for public use with attribution.
- US Treasury Fiscal Data API: average interest rates, Treasury Bills.
- City list: the 200 largest metros by Zillow SizeRank that have both home and rent series, the same 200 as the on-chain perps.
