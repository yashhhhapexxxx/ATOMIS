> **Scope update (2026-12-07, after the full build):** the product is **housing perps + prediction markets**, with the Owner Shield attestor kept. The game layer (duels, Guess the Price, XP, Arena, Blinks) and all ZK / zkTLS / Noir work are **removed from scope**. The game program source now lives in `game-archive/blocks_game` (outside the build). Tests: 90 Rust tests pass (oracle 16, perps 29, predict 25, shield 19, end-to-end 1). Keepers and app type-check. Devnet deploy is still pending SOL.

Replace any `unpause` command with `admin.ts resume <TILE>`: it takes no value and only works after a feed has been paused for 24 hours. A feed paused by a large move otherwise resumes when a council round produces an in-bound value.

# Runbook: operating BLOCKS

## Local: start the chain and run every test (≈18 min)
```bash
cd ~/LARP
./scripts/localnet.sh &                 # fresh local validator with the 5 programs; funds the admin
rm -f keepers/.state.localnet.json      # fresh validator → fresh demo USDC mint
./scripts/e2e-local.sh                  # Rust tests, real data, backtest, bootstrap, publish, recovery, markets, bots, game+shield, Austin replay → "E2E OK"
```

## Devnet: deploy once
```bash
solana address -k ~/.config/solana/blocks-dev.json    # CFZphNGpZw4BGeZg2fQPEhR6bCqLMBPxcdZXzhqrVrzC: fund it with ~20 devnet SOL
solana balance CFZphNGpZw4BGeZg2fQPEhR6bCqLMBPxcdZXzhqrVrzC -u devnet
./scripts/deploy-devnet.sh                            # deploy 5 programs → bootstrap → publish → first keeper pass
SKIP_DEPLOY=1 ./scripts/deploy-devnet.sh              # if deploy is done but setup stopped: re-run setup only (idempotent)
```
For devnet keeper runs, create `.env` from `.env.example` with `CLUSTER=devnet` and `RPC_URL=https://api.devnet.solana.com` (or a Helius devnet URL).

## Devnet: keep it running
```bash
cd ~/LARP/keepers
npx tsx src/keepers.ts                  # funding, liquidations, markets (create/resolve/void/sweep), parlays; loops every 30 s
npx tsx src/bots.ts                     # optional labelled demo bots (≤3 open parlays each)
```

## Every month (new Zillow data)
```bash
cd ~/LARP/indexer && python3 -m indexer.compute --refresh    # download → 210 tiles; fails loudly if sources break
cd ~/LARP/keepers && npx tsx src/publish.ts                  # only tiles with a new Zillow month get a new round
```

## Run the autopilot
One command keeps everything moving with nobody at the keyboard: the keepers (funding, liquidations, print markets, resolve/void, parlays, payouts) restarted on crash, plus a data watcher that re-runs the indexer, publishes new prints through the council and re-syncs the app.
```bash
cd keepers && npm run autopilot                                              # localnet: keepers + data watcher
npm run autopilot -- --demo MIAMI-HOME --from 2008-01 --steps 24 --every 90  # live demo for the video
npm run autopilot -- --env ../app/.env.local                                 # devnet via Helius
```
Zillow's monthly data lands on the 16th (see zillow.com/research/calendar). If the machine was off or asleep, just start the autopilot again: it checks for data at once and the keepers resolve and pay anything already due.

## Demo (Austin 2022 crash replay, safe to rehearse and re-run)
```bash
cd ~/LARP/keepers
npx tsx src/publish.ts --replay AUSTIN-HOME --from 2022-06 --steps 1
MARKET_WINDOW_SECS=600 npx tsx src/keepers.ts --once
npx tsx src/scenario.ts open
KEEPER_TICK_SECS=3 MARKET_WINDOW_SECS=600 npx tsx src/keepers.ts &
npx tsx src/publish.ts --replay AUSTIN-HOME --from 2022-06 --steps 10 --every 4
npx tsx src/scenario.ts report
```

## When something needs a human
```bash
cd ~/LARP/keepers
npx tsx src/admin.ts status                    # paused feeds, half-finished rounds
npx tsx src/admin.ts resume SF-HOME             # after 24h paused: value unchanged; otherwise wait for a council round
npx tsx src/admin.ts abort SF-HOME             # stuck round whose salts were lost
npx tsx src/admin.ts set-members               # council keys lost or rotated
```
Back up `keepers/.keys/` (council keys + salts) and `blocks/target/deploy/*-keypair.json` (program ids). Never commit them.
