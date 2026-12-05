#!/usr/bin/env bash
# Local validator with the three BLOCKS programs preloaded at their declared IDs.
set -euo pipefail
cd "$(dirname "$0")/../blocks"
anchor build
LEDGER=${LEDGER:-/tmp/blocks-ledger}
solana-test-validator --reset --ledger "$LEDGER" --quiet \
  --bpf-program EPyZ7LUvrT1vJoNGpYUTfyEFKBLpBSj7L4YhU1zMehDZ target/deploy/blocks_oracle.so \
  --bpf-program CeCXAMhvKfZy7wnc5A3spUSvbwPko7p5Hmy2dur9SxZA target/deploy/blocks_perps.so \
  --bpf-program 2ERnunrk3mkB2Mpds5aM3KTZLtesQSASHNddE6KEmiwi target/deploy/blocks_predict.so \
  --bpf-program 2QLzaaG5HztcaEN6a3VfeLt7hKq4mgE6USVqFdgoFiN6 target/deploy/blocks_game.so \
  --bpf-program 2cvz6moMvi3si5mkQ8TfD4hQHaJiBduL7kc9WLXVkeLu target/deploy/blocks_shield.so &
# wait for the RPC (first start on a fresh ledger can take a minute), then fund the admin
for _ in $(seq 1 60); do
  solana airdrop 100 "$(solana address -k ${ADMIN_KEYPAIR:-$HOME/.config/solana/blocks-dev.json})" --url http://127.0.0.1:8899 && break
  sleep 3
done
wait
