#!/usr/bin/env bash
# Keepers + demo bots against devnet, in one tmux session ("atomis-devnet").
#   ./scripts/devnet-keepers.sh start     start keepers.ts (every 30 s) and bots.ts (every 60 s)
#   ./scripts/devnet-keepers.sh stop      stop both
#   ./scripts/devnet-keepers.sh status    running or not, last lines of each log, admin balance
#   ./scripts/devnet-keepers.sh logs      follow both logs
# Logs: keepers/devnet.log and keepers/bots-devnet.log (git-ignored). The RPC URL comes from
# scripts/deploy-devnet.sh (or RPC_URL in the environment) and is never printed.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)
SESSION=atomis-devnet
KLOG="$ROOT/keepers/devnet.log"
BLOG="$ROOT/keepers/bots-devnet.log"
KEY="${ADMIN_KEYPAIR:-$HOME/.config/solana/blocks-dev.json}"

running() { tmux has-session -t "$SESSION" 2>/dev/null; }
mask() { sed -E 's#https?://[^ "]+#<url>#g'; }

case "${1:-status}" in
  start)
    if running; then echo "already running (tmux session $SESSION)"; exit 0; fi
    [ -n "${RPC_URL:-}" ] || eval "$(grep '^export RPC_URL=' scripts/deploy-devnet.sh)"
    case "$RPC_URL" in *127.0.0.1*|*localhost*) echo "refusing: RPC_URL is localnet"; exit 1 ;; esac
    ENV="export CLUSTER=devnet RPC_URL='$RPC_URL'; cd '$ROOT/keepers'"
    # each loop restarts itself after a crash, 10 s later
    tmux new-session -d -s "$SESSION" -n keepers \
      "bash -c \"$ENV; while true; do npx tsx src/keepers.ts >> '$KLOG' 2>&1; echo \\\"\$(date -u +%FT%TZ) keepers exited \$?, restarting in 10s\\\" >> '$KLOG'; sleep 10; done\""
    tmux new-window -t "$SESSION" -n bots \
      "bash -c \"$ENV; while true; do npx tsx src/bots.ts >> '$BLOG' 2>&1; echo \\\"\$(date -u +%FT%TZ) bots exited \$?, restarting in 10s\\\" >> '$BLOG'; sleep 10; done\""
    echo "started tmux session $SESSION (windows: keepers, bots)"
    ;;
  stop)
    if running; then tmux kill-session -t "$SESSION"; echo "stopped"; else echo "not running"; fi
    ;;
  status)
    if running; then echo "RUNNING: tmux session $SESSION ($(tmux list-windows -t "$SESSION" -F '#W' | tr '\n' ' '))"; else echo "STOPPED"; fi
    echo "--- keepers (last 5) ---"; [ -f "$KLOG" ] && tail -5 "$KLOG" | mask || echo "(no log yet)"
    echo "--- bots (last 5) ---";    [ -f "$BLOG" ] && tail -5 "$BLOG" | mask || echo "(no log yet)"
    echo "--- admin balance ---";     solana balance -k "$KEY" -u devnet 2>/dev/null || echo "(unavailable)"
    ;;
  logs)
    tail -F "$KLOG" "$BLOG" | mask
    ;;
  *) echo "usage: $0 start|stop|status|logs"; exit 1 ;;
esac
