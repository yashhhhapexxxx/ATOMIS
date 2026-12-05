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
npx tsx src/admin.ts unpause SF-HOME           # a >5% move paused it: check the sources, then accept the value
npx tsx src/admin.ts abort SF-HOME             # stuck round whose salts were lost
npx tsx src/admin.ts set-members               # council keys lost or rotated
```
Back up `keepers/.keys/` (council keys + salts) and `blocks/target/deploy/*-keypair.json` (program ids). Never commit them.
