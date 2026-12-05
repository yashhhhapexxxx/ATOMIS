# BLOCKS: Workflows

How each kind of user, and the system itself, moves through BLOCKS. Numbers in the examples come from `data/SNAPSHOT.md` (real Zillow / FRED / Inside Airbnb data).

---

## 1. Data → chain (runs every update)
1. **Fetch:** the indexer downloads the source files (Zillow ZHVI/ZORI, FRED, Inside Airbnb, RESIDEX) and stores the sha256 of each file.
2. **Compute:** for each tile it computes the index value, the change and the rental yield. *Example:* Miami yield = $2,652 × 12 ÷ $478,673 = **6.65%**.
3. **Commit:** each of the 5 council keys posts `hash(value ‖ salt)` to `blocks_oracle`.
4. **Reveal:** they post the value and salt. Once 3 have revealed, the median is the new feed value. Outliers lose reputation.
5. **Guard checks:** if the move exceeds ±5% or the data is stale, the update is held, and trading on that tile goes to reduce-only.
6. **Fan-out:** keepers settle prediction markets for that print, apply the new yield to funding, and open the next print's markets.
7. **Show:** each value's ⓘ in the app links to the exact source row and file hash.

## 2. Player: first five minutes
1. Opens the link (or a Blink on X) and connects **Solflare**.
2. Registers a player profile. XP comes only from accuracy (Brier score, % error on Guess the Price, duel wins), never from volume, so extra wallets earn nothing. Demo bots are flagged by the admin (`flag_bot`) and don't rank.
3. **Daily quest, "Guess the Price":** shown a metro and month, guesses the Zillow value. *Example:* "Austin, Oct 2026?" Answer: $409,032. Earns XP for accuracy.
4. **Claims a tile:** long `MIAMI-HOME`, $50 at 2x. The tile sheet shows "rent yield 6.65% − cash rate 4.00% = +2.65%/yr carry to longs", plus or minus the skew premium.
5. **Bets on the next print:** "Austin ZHVI Nov 2026 down again MoM?" YES at 0.71 on the pm-AMM.
6. **Builds a parlay:** "Austin home ↓ AND SF rent ↑ AND Lisbon Airbnb price ↑".
7. Every 8h the flag on the tile shows "+$0.02 rent collected".
8. On release day the print resolves, XP and accuracy update, and a share card (Blink) is offered.

## 3. Property owner: Owner Shield
1. "I own a home in Austin." Austin values fell 4.1% over the year, which is exactly the person Shiller says needs a hedge (paper 01).
2. Commits the value privately and generates a **range proof** in the browser: "between $350k and $450k" (paper 07 pattern). Optional zkTLS proof from a Zillow/registry page (paper 09).
3. `blocks_shield` verifies the proof on-chain and suggests a hedge: short `AUSTIN-HOME`, notional = range midpoint $400k × 50% hedge ratio = $200k, margin $40k at 5x. The owner can pick a smaller ratio.
4. If Austin falls another 4%, the hedge gains about $8k, offsetting half of the home's $16k drop. Shown as "protected equity".
5. **Data royalties:** the owner can also submit their proven rent. Their share of tile fees accrues each epoch, and the tile's opacity score improves.

## 4. LP (liquidity provider)
1. Deposits USDC into the tile vault (or the all-tiles vault).
2. Earns trading fees, the funding the crowded side pays, and liquidation fees.
3. Sees live risk: net exposure per tile, the cap on each side, insurance fund size.
4. Withdrawals are limited only by what backs open positions (computed on-chain, never written by an admin; ZKPerp lesson, paper 13).

## 5. Duel (game loop)
1. Player A challenges B: "my `MIAMI-HOME` vs your `AUSTIN-HOME`, 24h, 10 USDC each."
2. Both stakes go into escrow. The duel runs in a **MagicBlock ephemeral rollup**: instant, free in-game actions.
3. In **REPLAY mode** the duel covers 12 real months of data in 24 hours (e.g. Austin 2022–2023, real data, labelled).
4. The higher % PnL wins. The result is settled back to Solana, and the Blink result card is shareable.

## 6. Council member (appraiser)
1. Stakes and registers.
2. Runs the open-source indexer, which reproduces the value from the public file.
3. Commit → reveal each update.
4. Honest = reputation grows slowly; outlier on a high-value round = slashed and reputation drops fast (paper 10).

## 7. Bundle arbitrage
1. The keeper watches `HOME ≈ RENT × 12 ÷ yield` for each metro.
2. If the perp prices drift more than 2% from that identity, the tile glows.
3. The first player to trade both legs and close the gap collects the gap + XP. The alert also flags possible manipulation.

## 8. Demo script (judges, 3 min)
1. Map of 6 US metros + Lisbon + Austin Airbnb + US dining, **all real data, Oct 2026**.
2. Hover Austin: "−4.1% YoY, rents +1.1%." Owner Shield hedge in 3 clicks.
3. Switch to REPLAY 2006–2012 (Case-Shiller national, real). Watch the crash; hedgers win, the leaderboard reshuffles.
4. Bet on the next real print (Nov 2026 ZHVI, due mid-December) with the pm-AMM.
5. Council panel: 3-of-5 reveal, source hash, trust table.
