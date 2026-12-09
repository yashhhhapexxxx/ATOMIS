# The pm-AMM in Atomis

Atomis prices every housing print market with a **pm-AMM**: an automated market maker built for outcome
tokens. This document explains why that matters, how the mechanism works, and how Atomis uses it on Solana.

Code: [`blocks/programs/blocks_predict/src/pmamm.rs`](../blocks/programs/blocks_predict/src/pmamm.rs) (the
curve) and [`blocks/programs/blocks_predict/src/lib.rs`](../blocks/programs/blocks_predict/src/lib.rs) (markets,
trades, resolution, parlays). Program on devnet:
[`2ERnunrk3mkB2Mpds5aM3KTZLtesQSASHNddE6KEmiwi`](https://explorer.solana.com/address/2ERnunrk3mkB2Mpds5aM3KTZLtesQSASHNddE6KEmiwi?cluster=devnet).

---

## 1. Why the pm-AMM matters

An outcome token is worth exactly $1 or $0 when its question resolves. Before that, its price is a
probability. That makes it unlike any token a generic AMM was designed for:

- **Its price lives between 0 and 1** and moves fastest when the outcome is most uncertain (near 50%).
- **It has a deadline.** As the resolution date approaches, the price is pulled toward 0 or 1.
- **Its liquidity providers face a known end.** At expiry the pool holds a pile of losing tokens.

Generic designs handle this badly:

| Design | Problem for outcome tokens |
| --- | --- |
| **Order book** | Needs active market makers in every market. A long tail of monthly city markets would sit empty. |
| **Constant-product AMM** | LPs lose value unevenly across prices and are close to wiped out at expiry. |
| **LMSR** | Liquidity is fixed for the market's whole life, so it is mismatched to how prices move near the deadline. |
| **Parimutuel pool** | No live price and no exit: you are locked in until resolution. |

The pm-AMM is shaped around how outcome prices actually behave. Its LPs lose value at a **uniform rate
whatever the price**, and in its **dynamic** form whatever the time left, because liquidity is withdrawn
gradually as the deadline approaches. The market always quotes a price, anyone can enter or exit until trading
closes, and one pool serves every trader with no market makers needed.

This fits Atomis especially well. A monthly home-value index behaves much like a random walk with a known
volatility, and every print arrives on a known date. That is exactly the setting the pm-AMM is built for.

---

## 2. How the mechanism works

### State

Each market stores a single score **d**: the NO reserve minus the YES reserve. The pool's depth is set by an
**effective liquidity** that shrinks as the print approaches:

```
Leff = L · sqrt(days until trading closes)      (floored at 5% of L, so it never reaches zero)
```

### The curve

With Φ the standard normal CDF and φ its density, the reserves implied by the invariant are:

```
y(d) = d · Φ(d / Leff) + Leff · φ(d / Leff)        NO reserve
x(d) = y(d) − d                                    YES reserve
```

and the **price of YES** is:

```
P(YES) = Φ(d / Leff)
```

So the price is a smooth probability. It responds most around 50% and flattens near 0 and 1.

### Trades

Trades work by minting or burning complete YES+NO sets against the curve (c = USDC in, k = shares):

| Trade | Rule |
| --- | --- |
| Buy YES with c | solve `y(d′) = y(d) + c`, receive `d′ − d` YES shares |
| Buy NO with c | solve `x(d′) = x(d) + c`, receive `d − d′` NO shares |
| Sell k YES | `d′ = d − k`, receive `y(d) − y(d′)` USDC |
| Sell k NO | `d′ = d + k`, receive `x(d) − x(d′)` USDC |

The program solves each trade on-chain by bisection (60 steps), which fits inside Solana's compute budget.
Every buy carries a minimum-shares guard and every sell a minimum-USDC guard, so a trade never fills worse than
the user accepted.

### Time

Because **Leff** shrinks with `sqrt(T − t)`, the same trade moves the price more as the print gets closer.
Early in the month the market is deep and prices are stable. Near the close, prices converge toward what the
data is about to show. Liquidity is released along the way instead of being lost at expiry.

---

## 3. How Atomis uses it

### Markets on every print

For every data series in Atomis (201 metro home values, rents, and US prices such as gas, eggs and airfares),
the keepers open markets on the **next print**:

- **"Up at all?"**: will the next value be ≥ the current one?
- **"Up at least 0.3%?"**: a second strike for a sharper call.

Each market is a pm-AMM pool with its own USDC vault and seed liquidity.

### The calendar

| Event | When | Where it comes from |
| --- | --- | --- |
| Trading closes | the **14th** of the month | the market's on-chain `expiry_ts` |
| Zillow publishes | the **16th** of the month | the release calendar |
| Market resolves | after the council publishes the print | the `blocks_oracle` feed round |

Trading stops two days before the release so nobody can trade on data that is already public. The app shows
both dates on every market page, in the user's local time.

### Resolution by oracle

A market resolves from the **Atomis oracle**, not by hand. A council of appraisers commits and then reveals
values from three independent sources (Zillow, Realtor.com and FHFA), and the program stores the median with a
hash of the source data. The market's `resolve` instruction reads that on-chain round and settles YES or NO.
If a print can never arrive, the market is **voided** 45 days after its close and every YES or NO share pays $0.50.

### What the pm-AMM makes possible here

- **One pool per question, no market makers.** Hundreds of city-level markets can trade from day one.
- **A live probability for every print.** "Will Miami home values rise next month?" always has a price, so the
  market itself becomes a forecast of the data.
- **Parlays priced from the curve.** A parlay combines up to four markets. Its odds come from the legs' pm-AMM
  prices, with a cap on the payout multiple and a minimum leg probability.
- **Sealed bets.** A trader can commit to a bet first and reveal it later. On reveal it fills against the curve
  and must get at least 98% of the quoted shares.
- **Fees to the pool.** A 0.2% fee on each trade goes to the market's creator and liquidity.

### Lifecycle on-chain

```
create_market ─► buy / sell (pm-AMM curve) ─► trading closes (expiry_ts, 14th)
                                                      │
               oracle council publishes print (16th) ◄┘
                                                      │
                            resolve ─► redeem (winning shares pay $1 each)
                                     └► sweep (unused seed liquidity returns)
```

---

## 4. Live on devnet today

| | |
| --- | --- |
| Prediction markets | **438** next-print markets |
| Oracle feeds | **221**, each published by the council |
| Trading close / resolution | 14th / Zillow's release on the 16th |
| Program | [`2ERnunrk3mkB2Mpds5aM3KTZLtesQSASHNddE6KEmiwi`](https://explorer.solana.com/address/2ERnunrk3mkB2Mpds5aM3KTZLtesQSASHNddE6KEmiwi?cluster=devnet) |
| App | [https://atomis-gray.vercel.app/predict](https://atomis-gray.vercel.app/predict) |
