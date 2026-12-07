# BLOCKS: Workflows

How each kind of user, and the system itself, moves through BLOCKS. Scope: housing perps and prediction markets. Numbers in the examples come from `data/SNAPSHOT.md` (real Zillow / FRED / Inside Airbnb data), and simulated tiles are labelled SIMULATED.

Status tags: **[live]** built and tested on a local validator, **[devnet]** pending the devnet deploy, **[roadmap]** not in the demo. The game layer (Guess the Price, duels, XP) is out of the current product scope; its on-chain program is kept but not shown.

---

## 1. Data → chain (runs every update) [live, devnet pending]
1. **Fetch:** the indexer downloads the source files (Zillow ZHVI/ZORI, FRED, Inside Airbnb) and stores the sha256 of each file.
2. **Compute:** for each tile it computes the index value, the change and the rental yield. *Example:* Miami yield = $2,652 × 12 ÷ $478,673 = **6.65%**. Simulated tiles (restaurant footfall, office occupancy, Airbnb) are generated from a seeded random walk and labelled SIMULATED.
3. **Commit:** each of the 5 council keys posts `hash(value ‖ salt)` to `blocks_oracle`. Each signer must have staked; the weight of a submission is stake × reputation.
4. **Reveal:** they post the value and salt. The round needs 3 reveals and enough weight. The result is a weighted median. Outliers and no-shows lose reputation; a stake slash applies to outliers.
5. **Guard checks:** if the move exceeds ±5% or the data is stale, the update is held, and trading on that tile goes to reduce-only. Each index method has a hash, and a method change takes effect only after a 7-day timelock.
6. **Fan-out:** keepers settle prediction markets for that print, apply the new yield to funding, and open the next print's markets. Markets close 2 days before the Zillow release day (configurable; default assumed 14th).
7. **Show:** each value's ⓘ in the app links to the exact source row and file hash.

## 2. Trader: first five minutes [live, devnet pending]
1. Opens the app and connects **Solflare**.
2. **Claims a tile:** long `MIAMI-HOME`, $50 at 2x. The tile sheet shows "rent yield 6.65% − cash rate 4.00% = +2.65%/yr carry to longs", plus or minus the skew premium. Leverage is capped at 5x, and the maintenance margin moves with the index's volatility.
3. Every 8h the funding shows "+$0.02 rent collected" on the position.
4. **Bets on the next print:** "Austin ZHVI Nov 2026 down again MoM?" YES at 0.71 on the pm-AMM. Sealed bets stay hidden until the reveal; a bet placed as sealed is not reflected in the price until it is revealed.
5. **Redeems** winnings on resolved markets (a voided market pays $0.50 a share).
6. **Builds a parlay:** "Austin home ↓ AND SF rent ↑ AND Lisbon Airbnb price ↑". The parlay settles automatically once every leg resolves. A leg that traded in the same slot is refused, so prices cannot be pushed within one transaction.
7. **Private position (optional):** size and entry are committed as a hash; the side, the collateral and the aggregate open interest stay public.

## 3. Property owner: Owner Shield [partial, attestor pending]
1. "I own a home in Austin." Austin values fell 4.1% over the year, which is exactly the person Shiller says needs a hedge (paper 01).
2. The owner commits a value range. The range is checked by an attestor-signed commitment today. **[roadmap]** on-chain ZK verification and zkTLS proofs are not part of the current build.
3. `blocks_shield` suggests a hedge: short `AUSTIN-HOME`, notional = range midpoint $400k × 50% hedge ratio = $200k, margin $40k at 5x. The owner can pick a smaller ratio.
4. If Austin falls another 4%, the hedge gains about $8k, offsetting half of the home's $16k drop. Shown as "protected equity".
5. **Opacity score:** more proven submissions lower the tile's opacity score, which tightens spreads and allows higher leverage on that tile. **[roadmap]** data royalties.

## 4. LP (liquidity provider) [live, UI pending]
1. Deposits USDC into the tile vault. Withdrawals are limited to what backs open positions, computed on-chain. Cooldown applies after a deposit.
2. Earns trading fees, the funding the crowded side pays, and liquidation fees.
3. Sees live risk: net exposure per tile, the cap on each side, insurance fund balance and bad debt covered.
4. The insurance fund takes a share of liquidation fees and covers bad debt before LP NAV is touched.

## 5. Liquidation [live]
1. A position below maintenance margin is liquidated in partial steps (25%).
2. Maintenance margin is dynamic: it rises when the index is more volatile.
3. Liquidation requires a usable feed; a paused or stale feed blocks it.

## 6. Council member (appraiser) [live]
1. Stakes and registers.
2. Runs the open-source indexer, which reproduces the value from the public file.
3. Commit → reveal each update.
4. Honest = reputation grows slowly; an outlier on a round, or a no-show, loses reputation and an outlier is slashed (paper 10).

## 7. Bundle arbitrage [keeper dry-run]
1. The keeper watches `HOME ≈ RENT × 12 ÷ yield` for each metro (written to `indexer/out/bundles.json`).
2. If the gap exceeds the threshold (150 bps by default), the keeper logs an opportunity marked "ARB (dry-run)".
3. With `ARB_EXECUTE=1`, the keeper opens equal-notional long and short legs on the two perps. Off by default.

## 8. Demo script (judges, 3 min)
1. Map of 6 US metros + Lisbon + Austin Airbnb + US dining, **real data, Oct 2026**; simulated tiles labelled SIMULATED.
2. Hover Austin: "−4.1% YoY, rents +1.1%." Owner Shield hedge in 3 clicks.
3. Switch to REPLAY 2006–2012 (Case-Shiller national, real). Watch the crash; hedgers win, the liquidation and the insurance fund react.
4. Bet on the next real print (Nov 2026 ZHVI, due mid-December) with the pm-AMM, including a sealed bet.
5. Council panel: 3-of-5 reveal, stake-weighted median, source hash, trust table.

## 9. Not in the demo [roadmap]
- zkTLS ownership proofs and Pedersen value-range proofs.
- On-chain ZK range-proof verifier (Noir / Groth16).
- Owner Shield attestor service.
- Phoenix LP hedge, MagicBlock ephemeral rollups.
- Bundles and parts as on-chain tradable products (today: an index and keeper signal only).
- Game layer: Guess the Price, duels, XP, seasons, Mayor badges, Blinks.
