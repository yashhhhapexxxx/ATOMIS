#!/usr/bin/env bash
# Deploy the 4 programs to devnet and set everything up.
#   ./scripts/deploy-devnet.sh            (deploy + bootstrap + first publish + first keeper pass)
#   SKIP_DEPLOY=1 ./scripts/deploy-devnet.sh   (programs already deployed: only the setup steps)
#   DEPLOY_ONLY="blocks_oracle" ./scripts/deploy-devnet.sh   (build + deploy only these programs, then stop)
# Programs are built for SBPF v3 (devnet disables deployment of v0-v2, SIMD-0500), one manifest at a time:
# a workspace-wide build unifies features and the `cpi` (no-entrypoint) feature would strip oracle/perps.
# Safety: one program at a time (write-buffer, then deploy --buffer with an explicit --max-len), the admin
# balance is checked before every SOL-spending step, the script stops at the first failure, and a buffer
# it opened is closed (rent returned) if that program's deploy fails.
set -euo pipefail
cd "$(dirname "$0")/.."
export CLUSTER=devnet
export RPC_URL="${RPC_URL:-https://api.devnet.solana.com}"
case "$RPC_URL" in *127.0.0.1*|*localhost*) echo "refusing: RPC_URL is localnet ($RPC_URL)"; exit 1 ;; esac
KEY="${ADMIN_KEYPAIR:-$HOME/.config/solana/blocks-dev.json}"
ADMIN=$(solana address -k "$KEY")
PROGRAMS="${DEPLOY_ONLY:-blocks_oracle blocks_perps blocks_predict blocks_shield}"
SBPF_ARCH=v3
SBF_TOOLS="${SBF_TOOLS:-v1.57}"   # platform-tools with an sbpfv3 sysroot (v1.54 has none)
PRIO=50000            # micro-lamports per compute unit (devnet congestion)
RENT_PER_BYTE=6960    # lamports: rent-exempt minimum = (data + 45 header) × 3480 × 2 years
PROGRAM_PAD=0         # extra bytes of --max-len headroom for later upgrades (costs rent: 6960 lamports/byte)
FEE_MARGIN=0.05       # SOL kept for transaction fees
OPEN_BUFFER=""        # address of a program buffer this run created and has not yet consumed

balance() { solana balance "$ADMIN" -u "$RPC_URL" | awk '{print $1}'; }
# need_sol <SOL> <step>: stop unless the admin wallet holds at least <SOL>
need_sol() {
  local bal; bal=$(balance)
  if ! awk -v b="$bal" -v n="$1" 'BEGIN{exit !(b+0 >= n+0)}'; then
    echo "stop before $2: admin $ADMIN has $bal SOL on devnet, needs $1 SOL" >&2
    exit 1
  fi
  echo "  $2: balance $bal SOL, needs $1 SOL"
}
# on any failure, close the buffer this run opened so its rent comes back
cleanup() {
  local rc=$?
  if [ "$rc" -ne 0 ] && [ -n "$OPEN_BUFFER" ]; then
    echo "failed (exit $rc): closing buffer $OPEN_BUFFER to get its rent back" >&2
    solana program close "$OPEN_BUFFER" --buffer -k "$KEY" -u "$RPC_URL" --bypass-warning \
      || echo "could not close buffer $OPEN_BUFFER: close it by hand (solana program close $OPEN_BUFFER --buffer)" >&2
  fi
  exit "$rc"
}
trap cleanup EXIT

echo "admin $ADMIN on devnet: $(balance) SOL"

deploy_program() {
  local p=$1
  local so="blocks/target/deploy/$p.so"
  local pid="blocks/target/deploy/$p-keypair.json"   # program id: back it up, losing it means a new program id
  local bufkey="blocks/target/deploy/buffers/$p-buffer.json"
  local size maxlen buf_sol
  # refuse anything that is not an SBPF v3 ELF (e_flags at byte 48 of the ELF header)
  local eflags; eflags=$(od -An -t u4 -j 48 -N 4 "$so" | tr -d ' ')
  if [ "$eflags" != "3" ]; then
    echo "refusing $p: $so has e_flags=$eflags, devnet needs SBPF v3 (e_flags=3)" >&2
    exit 1
  fi
  size=$(stat -c %s "$so")
  maxlen=$((size + PROGRAM_PAD))
  # the buffer holds the rent for `size` bytes; deploy --buffer moves it into the program account
  buf_sol=$(awk -v s="$size" -v r="$RENT_PER_BYTE" -v m="$FEE_MARGIN" 'BEGIN{printf "%.4f", (s+45)*r/1e9 + m}')
  need_sol "$buf_sol" "$p write-buffer ($size bytes)"
  mkdir -p "$(dirname "$bufkey")"
  solana-keygen new --no-bip39-passphrase --silent --force -o "$bufkey"
  OPEN_BUFFER=$(solana address -k "$bufkey")
  solana program write-buffer "$so" --buffer "$bufkey" -k "$KEY" -u "$RPC_URL" \
    --with-compute-unit-price "$PRIO" --max-sign-attempts 100   # TPU, not --use-rpc: RPC writes stalled on devnet
  need_sol "$FEE_MARGIN" "$p deploy"
  solana program deploy --buffer "$OPEN_BUFFER" --program-id "$pid" --max-len "$maxlen" \
    -k "$KEY" -u "$RPC_URL" --with-compute-unit-price "$PRIO" --max-sign-attempts 100
  OPEN_BUFFER=""   # consumed by the deploy
}

if [ "${SKIP_DEPLOY:-0}" != "1" ]; then
  for p in $PROGRAMS; do
    echo "build $p (sbpf $SBPF_ARCH, platform-tools $SBF_TOOLS)"
    (cd blocks && cargo build-sbf --arch "$SBPF_ARCH" --tools-version "$SBF_TOOLS" \
      --manifest-path "programs/$p/Cargo.toml")
  done
  for p in $PROGRAMS; do
    echo "deploy $p"
    deploy_program "$p"
  done
  if [ -n "${DEPLOY_ONLY:-}" ]; then
    echo "DEPLOY_ONLY done ($PROGRAMS): setup steps skipped"
    exit 0
  fi
fi
(cd indexer && python3 -m indexer.compute)
cd keepers
# bootstrap: ≈1.0 SOL council funding + ≈0.9 feeds (221) + ≈2.6 perp markets (216 × market, vault, insurance, LP)
need_sol 5 "bootstrap"
npx tsx src/bootstrap.ts          # idempotent: re-run until it prints "bootstrap done"
need_sol 0.5 "first publish"
npx tsx src/publish.ts            # 3 sources → 3 council reveals → median, all live tiles
need_sol 0.5 "first keeper pass"
npx tsx src/keepers.ts --once     # next-print markets: ≈2 SOL of rent for the first print cycle
echo "devnet ready. Keep 'npx tsx src/keepers.ts' running (KEEPER_TICK_SECS=30)."
echo "BACK UP: keepers/.keys/ (council + salts) and blocks/target/deploy/*-keypair.json"
