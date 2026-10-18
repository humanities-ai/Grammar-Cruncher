#!/usr/bin/env bash
#
# Run locally exactly what CI runs.
#
#   scripts/ci.sh            everything available
#   scripts/ci.sh --quick    skip the production builds (much faster)
#
# gc-student is a separate repo. If it is checked out beside gc-admin its checks
# run too; otherwise they are reported as skipped and the admin half still runs.
#
# Exits non-zero if any stage fails, and prints a summary of what ran.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ADMIN="$(dirname "$SCRIPT_DIR")"
STUDENT="$(dirname "$ADMIN")/gc-student"

export PATH="$HOME/.local/share/mise/shims:$PATH"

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

# ── gc-admin ─────────────────────────────────────────────────────────────────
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

# ── gc-student ───────────────────────────────────────────────────────────────
if [[ -d "$STUDENT" ]]; then
  if [[ -d "$STUDENT/node_modules" ]]; then
    stage "student lint"       "$STUDENT" npm run lint
    stage "student unit tests" "$STUDENT" npm run test:ci
  else
    skip "student checks" "node_modules missing — run npm install in gc-student"
  fi
else
  skip "student checks" "gc-student not checked out at $STUDENT"
fi

# ── builds ───────────────────────────────────────────────────────────────────
# Kept last and opt-out: they are by far the slowest stage, and on a small box
# they must not run concurrently.
if [[ $QUICK -eq 1 ]]; then
  skip "builds" "--quick"
else
  stage "admin build" "$ADMIN" env \
    NODE_OPTIONS="--openssl-legacy-provider --max-old-space-size=1400" \
    ./node_modules/.bin/react-scripts build
  if [[ -d "$STUDENT/node_modules" ]]; then
    stage "student build" "$STUDENT" env \
      NODE_OPTIONS="--openssl-legacy-provider --max-old-space-size=1400" \
      ./node_modules/.bin/react-scripts build
  fi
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
