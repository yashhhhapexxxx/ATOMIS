#!/usr/bin/env bash
# Deploy the three programs to devnet with the dev key.
# Needs ~14 devnet SOL on the key (get it at https://faucet.solana.com).
set -euo pipefail
KEY=${ADMIN_KEYPAIR:-$HOME/.config/solana/blocks-dev.json}
cd "$(dirname "$0")/../blocks"
echo "deployer: $(solana address -k "$KEY")  balance: $(solana balance -k "$KEY" --url devnet)"
anchor build
for p in blocks_oracle blocks_perps blocks_predict blocks_game blocks_shield; do
  solana program deploy target/deploy/$p.so --program-id target/deploy/$p-keypair.json \
    --keypair "$KEY" --url devnet --with-compute-unit-price 10000
done
echo "Deployed. Next: cd keepers && RPC_URL=https://api.devnet.solana.com npm run bootstrap && npm run publish"
