#!/usr/bin/env bash
# Deploy the 5 programs to devnet and set everything up.
#   ./scripts/deploy-devnet.sh            (deploy + bootstrap + first publish + first keeper pass)
#   SKIP_DEPLOY=1 ./scripts/deploy-devnet.sh   (programs already deployed: only the setup steps)
# Needs ~20 SOL on the admin wallet (≈12 program rent + ≈3 refundable buffer + ≈3.2 bootstrap + ≈1.9 markets).
set -euo pipefail
cd "$(dirname "$0")/.."
export CLUSTER=devnet
export RPC_URL="${RPC_URL:-https://api.devnet.solana.com}"
KEY="${ADMIN_KEYPAIR:-$HOME/.config/solana/blocks-dev.json}"
ADMIN=$(solana address -k "$KEY")
BAL=$(solana balance "$ADMIN" -u "$RPC_URL" | awk '{print int($1)}')
echo "admin $ADMIN on devnet: $BAL SOL"
if [ "${SKIP_DEPLOY:-0}" != "1" ]; then
  [ "$BAL" -ge 18 ] || { echo "need ≥ 18 SOL to deploy (have $BAL). Fund $ADMIN at https://faucet.solana.com"; exit 1; }
  (cd blocks && anchor build)
  for p in blocks_oracle blocks_perps blocks_predict blocks_game blocks_shield; do
    echo "deploy $p"
    # program id = target/deploy/<p>-keypair.json (back it up: losing it means a new program id)
    solana program deploy "blocks/target/deploy/$p.so" --program-id "blocks/target/deploy/$p-keypair.json" \
      -k "$KEY" -u "$RPC_URL" --with-compute-unit-price 20000 --max-sign-attempts 50 --use-rpc
  done
fi
(cd indexer && python3 -m indexer.compute)
cd keepers
npx tsx src/bootstrap.ts          # idempotent: re-run until it prints "bootstrap done"
npx tsx src/publish.ts            # 3 sources → 3 council reveals → median, all 210 tiles
MARKET_WINDOW_SECS=${MARKET_WINDOW_SECS:-2160000} npx tsx src/keepers.ts --once
echo "devnet ready. Keep 'npx tsx src/keepers.ts' running (KEEPER_TICK_SECS=30)."
echo "BACK UP: keepers/.keys/ (council + salts) and blocks/target/deploy/*-keypair.json"
