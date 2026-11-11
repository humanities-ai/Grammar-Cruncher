#!/usr/bin/env bash
#
# Mock-backend contract check: every backend call both apps make, against a live server.
#
#   scripts/contract.sh                run against the mock backend
#   scripts/contract.sh --target api   run against gc-api on MySQL (needs DATABASE_URL; scripts/test-db.sh
#                                      provides one, and runs this). Any other argument: exit 2.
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

if [[ $# -ne 0 && ! ( $# -eq 2 && "$1" == "--target" && "$2" == "api" ) ]]; then
  echo "contract.sh: usage: scripts/contract.sh [--target api]" >&2
  exit 2
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ADMIN="$(dirname "$SCRIPT_DIR")/apps/admin"

export PATH="$HOME/.local/share/mise/shims:$PATH"

if [[ $# -eq 2 ]]; then
  # --target api. The port comes first: whatever answers on :3002 is never reused or queried.
  if (exec 3<>/dev/tcp/127.0.0.1/3002) 2>/dev/null; then
    echo "contract.sh --target api: something is already listening on 127.0.0.1:3002." >&2
    echo "Stop it (scripts/dev.sh stop mock) and run again; it is left running and was sent nothing." >&2
    exit 1
  fi
  if [[ -z "${DATABASE_URL:-}" ]]; then
    echo "contract.sh --target api: DATABASE_URL is not set. Run scripts/test-db.sh, which starts a throwaway MySQL and runs this." >&2
    exit 2
  fi
  ROOT="$(dirname "$SCRIPT_DIR")"
  cd "$ROOT" || exit 1
  API_PID=""
  API_TMP="$(mktemp -d)"
  cleanup_api() {
    [[ -z "$API_PID" ]] || { kill "$API_PID" 2>/dev/null; wait "$API_PID" 2>/dev/null; }
    rm -rf "$API_TMP"
  }
  trap cleanup_api EXIT
  trap 'exit 143' INT TERM HUP

  npm run seed -w gc-api || exit 1
  PORT=3002 HOST=127.0.0.1 AUTH_MODE=none node apps/api/src/server.js >"$API_TMP/api.log" 2>&1 &
  API_PID=$!
  up=0
  for _ in $(seq 1 240); do
    kill -0 "$API_PID" 2>/dev/null || break
    if [[ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 http://127.0.0.1:3002/healthz)" == "200" ]]; then up=1; break; fi
    sleep 0.25
  done
  if [[ $up -ne 1 ]]; then
    echo "contract.sh --target api: gc-api did not answer /healthz with 200 within 60 s. Its log:" >&2
    tail -20 "$API_TMP/api.log" >&2
    exit 1
  fi

  # Templates only: a real .env, readable outside the sandbox, would otherwise win in verify.js.
  mkdir -p "$API_TMP/apps/admin" "$API_TMP/apps/student"
  cp "$ROOT/apps/admin/.env.example" "$API_TMP/apps/admin/.env.example"
  cp "$ROOT/apps/student/.env.example" "$API_TMP/apps/student/.env.example"
  node "$ADMIN/mock-backend/verify.js" --apps-dir "$API_TMP/apps"
  RC=$?
  if [[ $RC -ne 0 ]]; then tail -20 "$API_TMP/api.log"; fi
  exit $RC
fi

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
