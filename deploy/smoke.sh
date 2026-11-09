#!/usr/bin/env bash
# Checks a booted GC stack (vm-deploy R6, R7a, R14). It runs every check K1 to K15 rather than
# stopping at the first failure.
#   GC_TAG=<tag> deploy/smoke.sh        SMOKE_BASE_URL defaults to http://127.0.0.1:8088
# Needs curl, docker, jq and grep. The stack is reached through the dev proxy (CI and local smoke only).
# Prints "smoke: ok <id>" or "smoke: FAIL <id> <reason>", then "smoke: passed=<n> failed=<m>".
# Exit 0 when all pass, 1 when any failed, 2 when GC_TAG is missing. Response bodies and command
# output are never printed: a failure names the check and a fixed reason only.
set -uo pipefail

if [ -z "${GC_TAG:-}" ]; then
  echo "smoke: GC_TAG is not set: pass the image tag the stack was started with" >&2
  exit 2
fi

BASE=${SMOKE_BASE_URL:-http://127.0.0.1:8088}
BASE=${BASE%/}
REPO_PREFIX=ghcr.io/humanities-ai/gc-
here=${BASH_SOURCE[0]%/*}
[[ ${BASH_SOURCE[0]} == */* ]] || here=.

work=$(mktemp -d) || { echo "smoke: cannot create a temp directory" >&2; exit 2; }
trap 'rm -rf "$work"' EXIT

passed=0
failed=0
REASON=''

image() { printf '%s%s:%s' "$REPO_PREFIX" "$1" "$GC_TAG"; }

# Container id of a compose service in project gc, found as the updater does. Empty output with
# status 0 means none; a failed docker ps returns non-zero.
cid() {
  docker ps --filter label=com.docker.compose.project=gc \
    --filter "label=com.docker.compose.service=$1" --format '{{.ID}}' 2>/dev/null
}

# GET through the proxy. Sets F_RC (curl's exit), F_CODE, F_TYPE; the body lands in $F_BODY.
fetch() {
  F_BODY="$work/body"
  : > "$F_BODY"
  F_OUT=$(curl -s -o "$F_BODY" -w '%{http_code} %{content_type}' --max-time 20 "$BASE$1" 2>/dev/null)
  F_RC=$?
  F_CODE=${F_OUT%% *}
  F_TYPE=${F_OUT#* }
}

fetch_200() {
  fetch "$1"
  if [ "$F_RC" -ne 0 ] || [ "$F_CODE" != 200 ]; then
    REASON="$1 did not answer 200"
    return 1
  fi
}

check() {
  local id=$1
  REASON=''
  if "$2"; then
    echo "smoke: ok $id"
    passed=$((passed + 1))
  else
    echo "smoke: FAIL $id ${REASON:-check failed}"
    failed=$((failed + 1))
  fi
}

k1() {
  fetch_200 /admin/ || return 1
  cp "$F_BODY" "$work/admin.html"
  grep -q 'id="root"' "$F_BODY" || { REASON='/admin/ has no id="root"'; return 1; }
}

k2() {
  local chunk
  chunk=$(grep -oE '/admin/static/js/[^"'"'"' <>]+' "$work/admin.html" 2>/dev/null | head -n 1)
  [ -n "$chunk" ] || { REASON='no /admin/static/js chunk in the admin HTML'; return 1; }
  fetch_200 "$chunk" || return 1
  case ${F_TYPE,,} in
    *text/html*) REASON='the admin chunk came back as HTML'; return 1 ;;
  esac
}

k3() {
  fetch_200 / || return 1
  grep -q 'id="root"' "$F_BODY" || { REASON='/ has no id="root"'; return 1; }
}

k4() {
  fetch_200 /api/v1.2/assignment-student/201 || return 1
  jq -e 'type == "array" and length > 0' "$F_BODY" > /dev/null 2>&1 || { REASON='not a non-empty JSON array'; return 1; }
}

k5() {
  fetch_200 /rules/healthz || return 1
  jq -e 'type == "object" and .ok == true' "$F_BODY" > /dev/null 2>&1 || { REASON='.ok is not true'; return 1; }
}

k6() {
  fetch_200 '/rules/word-info?spelling=Kind'
}

k7() {
  fetch_200 '/rules/translate?text=Hallo' || return 1
  jq -e 'type == "object" and .error == "no_key"' "$F_BODY" > /dev/null 2>&1 || { REASON='.error is not no_key'; return 1; }
}

# Nothing may answer on a published port, and no container may have a port binding.
k8() {
  local port rc svc id bindings bad=0
  for port in 3002 8000 8080; do
    curl -s -o /dev/null --max-time 5 "http://127.0.0.1:$port/" > /dev/null 2>&1
    rc=$?
    if [ "$rc" -ne 7 ]; then
      bad=1
      REASON="127.0.0.1:$port was not refused"
    fi
  done
  for svc in web api rules; do
    id=$(cid "$svc") || { bad=1; REASON="cannot list the $svc container"; continue; }
    if [ -z "$id" ] || [ "$(printf '%s\n' "$id" | grep -c .)" -ne 1 ]; then
      bad=1
      REASON="no single $svc container"
      continue
    fi
    bindings=$(docker container inspect --format '{{json .HostConfig.PortBindings}}' "$id" 2>/dev/null) || {
      bad=1
      REASON="cannot inspect the $svc container"
      continue
    }
    case $bindings in
      '{}' | null) ;;
      *) bad=1; REASON="$svc has port bindings" ;;
    esac
  done
  return "$bad"
}

k9() {
  local out
  out=$(cid mysql) || { REASON='cannot list the mysql service'; return 1; }
  [ -z "$out" ] || { REASON='a mysql container is in project gc'; return 1; }
}

# Without identity headers, api must answer 401: AUTH_MODE=header took effect.
k10() {
  local id out
  id=$(cid web) || { REASON='cannot list the web container'; return 1; }
  [ -n "$id" ] || { REASON='no web container'; return 1; }
  out=$(docker exec "$id" wget -S -O /dev/null http://api:3002/course 2>&1)
  printf '%s\n' "$out" | grep -Eq '^[[:space:]]*HTTP/[0-9.]+ 401([[:space:]]|$)' || { REASON='api did not answer 401 without headers'; return 1; }
}

k11() {
  local svc user bad=0
  for svc in web api rules; do
    user=$(docker image inspect --format '{{.Config.User}}' "$(image "$svc")" 2>/dev/null) || { bad=1; REASON="cannot inspect the $svc image"; continue; }
    case ${user%%:*} in
      '' | root | 0) bad=1; REASON="the $svc image runs as root or has no USER" ;;
    esac
  done
  return "$bad"
}

k12() {
  local id top count
  id=$(cid rules) || { REASON='cannot list the rules container'; return 1; }
  [ -n "$id" ] || { REASON='no rules container'; return 1; }
  top=$(docker top "$id" 2>/dev/null) || { REASON='docker top failed'; return 1; }
  count=$(printf '%s\n' "$top" | grep -c uvicorn)
  [ "$count" = 1 ] || { REASON='rules is not running exactly one uvicorn'; return 1; }
}

k13() {
  local svc bad=0
  for svc in api rules; do
    timeout 120 docker run --rm --entrypoint sh "$(image "$svc")" -c 'test ! -e .env' > /dev/null 2>&1 || {
      bad=1
      REASON="the $svc image has a .env, or could not be checked"
    }
  done
  return "$bad"
}

# Production without CORS_ORIGINS must refuse to start. Any exit that says docker or the
# timeout stopped it, rather than the service refusing, does not count.
k14() {
  local rc
  timeout 120 docker run --rm -e RULES_ENV=production "$(image rules)" > /dev/null 2>&1
  rc=$?
  case $rc in
    0 | 124 | 125 | 127 | 137) REASON="rules did not refuse to start (exit $rc)"; return 1 ;;
  esac
}

k15() {
  local cid_web dest rc=0
  cid_web=$(docker create "$(image web)" 2>/dev/null) || { REASON='cannot create the web container'; return 1; }
  dest="$work/site"
  mkdir -p "$dest"
  if docker cp "$cid_web:/usr/share/nginx/html/." "$dest" > /dev/null 2>&1; then
    "$here/check-bundle.sh" "$dest" "$dest/admin" > /dev/null 2>&1 || { REASON='check-bundle.sh failed on the shipped bundle'; rc=1; }
  else
    REASON='cannot copy the bundle out of the web image'
    rc=1
  fi
  docker rm -f "$cid_web" > /dev/null 2>&1
  return "$rc"
}

for n in $(seq 1 15); do
  check "K$n" "k$n"
done

echo "smoke: passed=$passed failed=$failed"
[ "$failed" -eq 0 ]
