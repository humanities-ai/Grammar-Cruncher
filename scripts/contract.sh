#!/usr/bin/env bash
#
# Mock-backend contract check: every backend call both apps make, against a live server.
#
#   scripts/contract.sh
#
# verify.js needs a live server; start one on a scratch data file so it
# cannot disturb whatever you have authored locally.
# verify.js derives its URLs from each app's .env (or .env.example when .env is
# missing or unreadable), so it must talk to :3002 specifically.
# If the dev stack already has a server there, reuse it rather than colliding;
# otherwise start a throwaway one against a scratch data file.
#
# Used by scripts/ci.sh and as `agent-verify e2e` (E2E_CMD in .kit/verify.env).

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ADMIN="$(dirname "$SCRIPT_DIR")/apps/admin"

export PATH="$HOME/.local/share/mise/shims:$PATH"

VERIFY_PID=""
VERIFY_DATA=""
if curl -sf --max-time 2 "http://127.0.0.1:3002/v1.1/stat?hash=x" >/dev/null 2>&1; then
  echo "using the server already on :3002 (your dev dataset — read-only checks)"
else
  VERIFY_DATA="$(mktemp -d)"
  node "$ADMIN/mock-backend/server.js" --port 3002 --data "$VERIFY_DATA/data.json" --reset \
    >"$VERIFY_DATA/server.log" 2>&1 &
  VERIFY_PID=$!
  for _ in $(seq 1 50); do
    curl -sf --max-time 2 "http://127.0.0.1:3002/v1.1/stat?hash=x" >/dev/null && break
    sleep 0.2
  done
fi

node "$ADMIN/mock-backend/verify.js"
RC=$?
if [[ $RC -ne 0 && -n "$VERIFY_DATA" ]]; then tail -20 "$VERIFY_DATA/server.log"; fi

[[ -n "$VERIFY_PID" ]] && kill "$VERIFY_PID" 2>/dev/null
[[ -n "$VERIFY_DATA" ]] && rm -rf "$VERIFY_DATA"
exit $RC
