#!/usr/bin/env bash
#
# Run locally exactly what CI runs.
#
#   scripts/ci.sh            everything available
#   scripts/ci.sh --quick    skip the production builds (much faster)
#
# Runs both apps' checks from the monorepo root. Needs `npm ci` at the root first.
# An app with no .env gets one copied from its .env.example, since .env files
# are not committed and the unit tests and contract check read them.
#
# Exits non-zero if any stage fails, and prints a summary of what ran.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$SCRIPT_DIR")"
ADMIN="$ROOT/apps/admin"
STUDENT="$ROOT/apps/student"

export PATH="$HOME/.local/share/mise/shims:$PATH"

if [[ ! -d "$ROOT/node_modules" ]]; then
  echo "node_modules missing — run npm ci at the repo root ($ROOT) first" >&2
  exit 1
fi

for app in "$ADMIN" "$STUDENT"; do
  if [[ ! -f "$app/.env" ]]; then
    cp "$app/.env.example" "$app/.env" && echo "created ${app#$ROOT/}/.env from .env.example"
  fi
done

QUICK=0
[[ "${1:-}" == "--quick" ]] && QUICK=1

FAILED=()
PASSED=()
SKIPPED=()

bold() { printf "\n\033[1m== %s\033[0m\n" "$1"; }

stage() {
  local name=$1 dir=$2
  shift 2
  bold "$name"
  if ( cd "$dir" && "$@" ); then
    PASSED+=("$name")
  else
    FAILED+=("$name")
  fi
}

skip() {
  SKIPPED+=("$1")
  printf "\n\033[2m== %s — skipped (%s)\033[0m\n" "$1" "$2"
}

# ── apps/admin ───────────────────────────────────────────────────────────────
stage "admin lint"        "$ADMIN" npm run lint
stage "admin unit tests"  "$ADMIN" npm run test:ci
stage "mock backend tests" "$ADMIN" npm run test:mock

# verify.js needs a live server; start one on a scratch port and data file so it
# cannot disturb whatever you have authored locally.
# verify.js derives its URLs from .env, so it must talk to :3002 specifically.
# If the dev stack already has a server there, reuse it rather than colliding;
# otherwise start a throwaway one against a scratch data file.
bold "mock backend contract (verify.js)"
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

if node "$ADMIN/mock-backend/verify.js"; then
  PASSED+=("mock backend contract")
else
  FAILED+=("mock backend contract")
  [[ -n "$VERIFY_DATA" ]] && tail -20 "$VERIFY_DATA/server.log"
fi

[[ -n "$VERIFY_PID" ]] && kill "$VERIFY_PID" 2>/dev/null
[[ -n "$VERIFY_DATA" ]] && rm -rf "$VERIFY_DATA"

# ── apps/student ─────────────────────────────────────────────────────────────
stage "student lint"       "$STUDENT" npm run lint
stage "student unit tests" "$STUDENT" npm run test:ci

# ── builds ───────────────────────────────────────────────────────────────────
# Kept last and opt-out: they are by far the slowest stage, and on a small box
# they must not run concurrently.
if [[ $QUICK -eq 1 ]]; then
  skip "builds" "--quick"
else
  stage "admin build" "$ADMIN" env \
    NODE_OPTIONS="--openssl-legacy-provider --max-old-space-size=1400" \
    ./node_modules/.bin/react-scripts build
  stage "student build" "$STUDENT" env \
    NODE_OPTIONS="--openssl-legacy-provider --max-old-space-size=1400" \
    ./node_modules/.bin/react-scripts build
fi

# ── summary ──────────────────────────────────────────────────────────────────
printf "\n\033[1m== summary\033[0m\n"
for s in "${PASSED[@]:-}";  do [[ -n "$s" ]] && printf "  \033[32mPASS\033[0m  %s\n" "$s"; done
for s in "${SKIPPED[@]:-}"; do [[ -n "$s" ]] && printf "  \033[2mSKIP\033[0m  %s\n" "$s"; done
for s in "${FAILED[@]:-}";  do [[ -n "$s" ]] && printf "  \033[31mFAIL\033[0m  %s\n" "$s"; done

if [[ ${#FAILED[@]} -gt 0 ]]; then
  printf "\n%d stage(s) failed\n" "${#FAILED[@]}"
  exit 1
fi
printf "\nall green\n"
