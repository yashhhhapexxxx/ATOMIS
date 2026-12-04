#!/usr/bin/env bash
# Full backend check against a running local validator (start it with ./scripts/localnet.sh).
set -euo pipefail
cd "$(dirname "$0")/.."
(cd blocks && cargo test -p blocks_perps -p blocks_predict)          # unit + LiteSVM e2e
(cd indexer && python3 -m indexer.compute)                            # real data → tiles
cd keepers
# fresh validator? also: rm -f .state.json (the demo USDC mint is tied to the markets)
npm run bootstrap                                                     # council, 16 feeds, 6 perps, parlay pool
npm run publish                                                       # 3-of-5 commit/reveal for all tiles
MARKET_WINDOW_SECS=3600 npx tsx src/keepers.ts --once                 # print markets
npx tsx src/bots.ts --once                                            # labelled bot trades + parlay
npx tsx src/game-shield-check.ts                                      # game + shield (8 checks)
npx tsx src/publish.ts --replay AUSTIN-HOME --from 2022-06 --steps 1
MARKET_WINDOW_SECS=600 npx tsx src/keepers.ts --once
npx tsx src/scenario.ts open
KEEPER_TICK_SECS=3 MARKET_WINDOW_SECS=600 timeout 120 npx tsx src/keepers.ts & 
npx tsx src/publish.ts --replay AUSTIN-HOME --from 2022-06 --steps 10 --every 4
sleep 8; npx tsx src/scenario.ts report
echo "E2E OK"
