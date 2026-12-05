

## 1. Money and markets basics (~2 hrs)

| Topic | What it is | Why it matters here |
|---|---|---|
| **Long vs short** | Long = you profit if the price goes up. Short = you profit if it goes down. | Every trade screen has a Long/Short toggle. |
| **Price index** | One number that tracks a whole market (like a stock index). Examples: Case-Shiller, Zillow ZHVI. | Our "MIAMI-HOME" is an index, not one house. |
| **Rental yield** | Yearly rent ÷ property price, e.g. 6%. | Longs earn this in BLOCKS, so holding pays. |
| **Hedging** | Taking a position that offsets a risk you already have. | Owner Shield: a homeowner shorts to protect their home's value. |
| **Liquidity / spread** | How easily you can trade, and the gap between the buy and sell price. | Explains why we have an LP vault. |
| **Order book vs AMM** | An order book matches buyers with sellers. An AMM is a pool that is always the other side of your trade. | We use pools (AMM / vault). |

Search for: *"long vs short explained"*, *"what is a house price index"*, *"what is hedging simple"*, *"order book vs AMM"*.

---

## 2. Crypto basics (~3 hrs)

| Topic | What it is | Design relevance |
|---|---|---|
| **Blockchain** | A shared public database nobody controls on their own. | Trades are public by default, which is why ZK matters. |
| **Wallet** (Phantom, Backpack) | An app that holds your keys and signs actions. | "Connect wallet" button, signing pop-ups. |
| **Transaction & signing** | Every action needs the user to approve it in their wallet. Approval takes time and can fail. | Design loading, success and failure states for *every* action. |
| **Gas / fees** | A small cost for each transaction. | Show the fee before the user confirms. |
| **Solana** | A fast, cheap blockchain (~0.4 s confirmations). | Interactions can feel close to instant. |
| **USDC / stablecoin** | A token worth $1. | All prices and P&L are shown in USDC/$. |
| **Smart contract / program** | Code on the chain that holds the rules and the money. | Our "blocks_perps", "blocks_predict" etc. |
| **Oracle** | Brings real-world data (house prices) onto the chain. | "Last updated" timestamps and data-source badges. |

Search for: *"how crypto wallets work"*, *"Solana for beginners"*, *"what is a blockchain oracle"*. Install **Phantom** and try one tiny swap on devnet or mainnet to *feel* the flow.

---

## 3. Perpetual futures — "perps" (~4 hrs, most important)

| Concept | Plain meaning | UI implication |
|---|---|---|
| **Perp** | A bet on a price with no expiry date. You never own the asset. | Main trade screen. |
| **Collateral / margin** | The money you put down. | Input field: "Pay $100". |
| **Leverage** (2x, 5x, 10x) | Multiplies gains *and* losses. | Slider. Show the risk clearly. |
| **Position size** | Collateral × leverage. | Shown on the order summary. |
| **Entry price / mark price** | The price you got in at vs the price now. | Position card. |
| **PnL (profit and loss)** | How much you're up or down. | Green/red numbers, the most-viewed element. |
| **Liquidation price** | The price at which you lose your collateral and get closed out. | **Critical**: always visible and in a warning color. |
| **Funding rate** | A small payment between longs and shorts every period. In BLOCKS, longs *earn rent*. | "You earn ~6.6%/yr" badge. |
| **Open interest (OI)** | The total size of all open positions. | Market stats. Long-vs-short balance bars. |
| **LP vault** | A pool of money that takes the other side of traders. LPs earn fees. | Separate "Earn" screen. |

Study: watch any **"perpetual futures explained"** video. Then open **Jupiter Perps**, **Drift** or **Hyperliquid** and screenshot their trade screens to learn the vocabulary. Also look up **Parcl**, the closest real-estate perp and the one we improve on (read `IDEA.md` §1).

---

## 4. Prediction markets (~2 hrs)

| Concept | Plain meaning | UI implication |
|---|---|---|
| **Yes/No shares** | Each share pays $1 if it's right and $0 if not. | Two big buttons: YES 62¢ / NO 38¢. |
| **Price = probability** | A 62¢ YES price means the crowd thinks it's 62% likely. | Show it as a percentage *and* a price. |
| **Resolution** | When the real data comes out and the winners get paid. | Countdown timer to the data release. Resolved state. |
| **pm-AMM** | Our pool that always quotes YES/NO prices. | Prices move as people buy. Show the "price impact". |
| **Event / print** | The scheduled data release, e.g. the monthly Zillow update. | Calendar of upcoming prints. |

Study: browse **Polymarket** and **Kalshi**. Notice how they show odds, charts, countdowns and resolved markets.

---

## 5. Fractional ownership / tokens (~1 hr)

- **Token**: a digital unit on the chain. It can represent a share of something.
- **Fractional ownership**: one property split into many parts, so you can own 0.1% of it.
- **NFT vs fungible token**: an NFT is unique (a deed). A fungible token is interchangeable (a share).

Search for: *"tokenized real estate explained"*, *"NFT vs token"*.

---

## 6. Zero-knowledge (ZK) proofs (~2 hrs, concept only)

| Concept | Plain meaning | UI implication |
|---|---|---|
| **ZK proof** | Proving something is true without revealing the details, e.g. "I have more than $10k" without showing your balance. | "Verified ✓" badges that reveal no data. |
| **Private positions** | Others can't see your trade size or direction. | Lock icons, "hidden" states, and what the *user* sees vs what the *public* sees. |
| **Proof generation time** | Making a proof can take a few seconds. | Progress states ("Generating proof…"). |

Search for: *"zero knowledge proof explained like I'm 5"* (the "Where's Waldo" and "colour-blind friend" analogies are the classic ones).

---

## 7. Gamification and trust (~1 hr)

- **Leaderboards**: ranked on *accuracy and profit*, never on volume (volume rankings get gamed).
- **Map / tiles**: each tile is a market. Its color can show price change, funding or open interest.
- **Risk communication**: leverage and liquidation must be impossible to miss. Look up the *"dark patterns in trading apps"* debates and avoid them.
- **Data provenance**: show where every number comes from (Zillow, FRED) and when it was last updated.

Look at: Robinhood (simple onboarding), Hyperliquid (dense pro UI), Polymarket (clean odds), and city-builder games (map feel).

---

## 8. Glossary cheat-sheet

| Term | One line |
|---|---|
| APR / APY | Yearly return, simple / compounded |
| Basis point (bp) | 0.01% |
| Collateral | Money locked to back a trade |
| Devnet | Test version of Solana, fake money |
| Funding | Periodic payment between longs and shorts |
| Index | One number tracking a market |
| Keeper | A bot that runs routine tasks (updating prices, liquidating) |
| Leverage | Multiplier on position size |
| Liquidation | Forced close when your losses eat your collateral |
| LP | Liquidity provider: deposits money to be the counterparty |
| Mark price | Current price used for PnL |
| Multisig | A wallet that needs several people to sign |
| OI | Open interest: total open positions |
| Oracle | Feeds real-world data onto the chain |
| PnL | Profit and loss |
| Slippage | Difference between the expected price and the price you actually get |
| ZK | Zero-knowledge: prove without revealing |


