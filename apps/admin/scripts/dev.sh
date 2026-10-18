#!/usr/bin/env bash
#
# Bring the whole TDP stack up and down.
#
# Lives in gc-admin but drives both apps. gc-student is a separate repo; if it is
# not checked out next to gc-admin, the two services that live there are skipped
# and the rest still come up.
#
#   scripts/dev.sh start [svc...]   start everything (or just the named services)
#   scripts/dev.sh stop  [svc...]   stop everything (or just the named services)
#   scripts/dev.sh restart [svc...]
#   scripts/dev.sh status           what is up, on which port, using how much memory
#   scripts/dev.sh logs <svc> [-f]  tail a service log
#
#   services: mock  rules  admin  student
#
# Everything binds to 127.0.0.1 on purpose. Neither app has any authentication,
# and this box has a public IP with ufw disabled, so nothing here should be
# listening on 0.0.0.0. Reach the apps from your laptop over the SSH tunnel:
#
#   ssh -N -L 3000:127.0.0.1:3000 -L 3001:127.0.0.1:3001 \
#          -L 3002:127.0.0.1:3002 -L 8000:127.0.0.1:8000 user@host
#   (use 127.0.0.1, not localhost, as the forward destination -- localhost can
#    resolve to ::1 on the remote side, where nothing is listening)
#   http://localhost:3000/admin     instructor
#   http://localhost:3001           student
#
# Services start in dependency order and each one is waited on before the next,
# which also keeps peak memory down -- this box is 1 core / 1.9G / no swap.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ADMIN="$(dirname "$SCRIPT_DIR")"          # gc-admin, this repo
WORKSPACE="$(dirname "$ADMIN")"
STUDENT="$WORKSPACE/gc-student"           # separate repo, may not be checked out

RUN="$ADMIN/.dev"
LOGS="$RUN/logs"
mkdir -p "$LOGS"

export PATH="$HOME/.local/share/mise/shims:$PATH"

# gc-student is its own repo. If it is not checked out beside gc-admin, run the
# two services that live here and say so, rather than failing.
HAVE_STUDENT=0
[[ -d "$STUDENT" ]] && HAVE_STUDENT=1

SERVICES=(mock rules admin student)

port_of() {
  case "$1" in
    mock) echo 3002 ;; rules) echo 8000 ;; admin) echo 3000 ;; student) echo 3001 ;;
  esac
}

desc_of() {
  case "$1" in
    mock)    echo "mock backend      http://localhost:3002" ;;
    rules)   echo "rule engine       http://localhost:8000" ;;
    admin)   echo "instructor app    http://localhost:3000/admin" ;;
    student) echo "student app       http://localhost:3001" ;;
  esac
}

# Readiness probe per service. The CRA dev servers answer HTML; the other two JSON.
probe() {
  local p; p=$(port_of "$1")
  case "$1" in
    mock)  curl -sf --max-time 3 "http://127.0.0.1:$p/v1.1/stat?hash=x" >/dev/null ;;
    rules) curl -sf --max-time 3 "http://127.0.0.1:$p/word-info?spelling=Haus" >/dev/null ;;
    *)     curl -sf --max-time 3 -o /dev/null "http://127.0.0.1:$p/" ;;
  esac
}

pidfile() { echo "$RUN/$1.pid"; }

running() {
  local f; f=$(pidfile "$1")
  [[ -f "$f" ]] && kill -0 "$(cat "$f")" 2>/dev/null
}

launch() {
  local svc=$1 log="$LOGS/$1.log"
  case "$svc" in
    mock)
      ( cd "$ADMIN" && exec node mock-backend/server.js --host 127.0.0.1 ) >"$log" 2>&1 &
      ;;
    rules)
      if [[ ! -x "$STUDENT/rule-engine/venv/bin/uvicorn" ]]; then
        echo "  ! rule-engine venv missing — see gc-student/ARCHITECTURE.md; skipping"; return 1
      fi
      ( cd "$STUDENT/rule-engine" \
        && exec ./venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000 ) >"$log" 2>&1 &
      ;;
    admin)
      ( cd "$ADMIN" && HOST=127.0.0.1 BROWSER=none exec npm start ) >"$log" 2>&1 &
      ;;
    student)
      ( cd "$STUDENT" && HOST=127.0.0.1 BROWSER=none exec npm start ) >"$log" 2>&1 &
      ;;
  esac
  echo $! > "$(pidfile "$svc")"
}

mem_available_mb() { awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo; }

# Total RSS of a pid and every descendant. npm start -> sh -> node -> node, and
# the memory that matters lives in the last one.
tree_rss_mb() {
  ps -eo pid=,ppid=,rss= | awk -v root="$1" '
    { pid[NR]=$1; ppid[NR]=$2; rss[$1]=$3; n=NR }
    END {
      inset[root] = 1
      changed = 1
      while (changed) {
        changed = 0
        # Use "in" -- referencing inset[x] would create x and swallow the
        # whole process table.
        for (i = 1; i <= n; i++)
          if (!(pid[i] in inset) && (ppid[i] in inset)) { inset[pid[i]] = 1; changed = 1 }
      }
      for (p in inset) t += rss[p]
      printf "%d", t / 1024
    }'
}

# Every pid in a service's tree, deepest-last. npm start nests four levels deep
# (subshell -> npm -> sh -> node -> node) and the process holding the port is the
# last one, so killing only direct children leaves the port bound.
tree_pids() {
  ps -eo pid=,ppid= | awk -v root="$1" '
    { pid[NR]=$1; ppid[NR]=$2; n=NR }
    END {
      inset[root] = 1
      changed = 1
      while (changed) {
        changed = 0
        for (i = 1; i <= n; i++)
          if (!(pid[i] in inset) && (ppid[i] in inset)) { inset[pid[i]] = 1; changed = 1 }
      }
      for (p in inset) printf "%s ", p
    }'
}

start_one() {
  local svc=$1
  if [[ $HAVE_STUDENT -eq 0 && ( "$svc" == rules || "$svc" == student ) ]]; then
    echo "  · skipping $svc — gc-student not checked out at $STUDENT"
    return 0
  fi
  if running "$svc" || probe "$svc"; then
    echo "  = $svc already up"; return 0
  fi

  # A CRA dev server needs real headroom; warn rather than invite the OOM killer.
  if [[ "$svc" == admin || "$svc" == student ]]; then
    local avail; avail=$(mem_available_mb)
    if (( avail < 350 )); then
      echo "  ! ${avail}MB available; a dev server needs ~250MB. Tight but usually OK."
      echo "    If it gets OOM-killed, free room with: ./dev.sh stop rules   (spaCy holds ~600MB)"
    fi
  fi

  printf "  + starting %s" "$svc"
  launch "$svc" || return 1
  local waited=0 limit=120
  while (( waited < limit )); do
    if probe "$svc"; then echo " — up (${waited}s)"; return 0; fi
    if ! running "$svc"; then
      echo " — DIED. Last lines:"; tail -n 12 "$LOGS/$svc.log" | sed 's/^/      /'; return 1
    fi
    sleep 2; waited=$((waited + 2)); printf "."
  done
  echo " — timed out after ${limit}s. Last lines:"
  tail -n 12 "$LOGS/$svc.log" | sed 's/^/      /'
  return 1
}

stop_one() {
  local svc=$1 f; f=$(pidfile "$svc")
  if [[ ! -f "$f" ]]; then
    echo "  = $svc not tracked"; return 0
  fi
  local pid; pid=$(cat "$f")
  if kill -0 "$pid" 2>/dev/null; then
    # Snapshot the whole tree before killing anything -- it vanishes as we go.
    local pids; pids=$(tree_pids "$pid")
    kill $pids 2>/dev/null
    for _ in $(seq 1 12); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 0.5
    done
    kill -9 $pids 2>/dev/null
    echo "  - stopped $svc"
  else
    echo "  = $svc not running"
  fi
  rm -f "$f"
}

resolve() { [[ $# -gt 0 ]] && echo "$@" || echo "${SERVICES[@]}"; }

case "${1:-status}" in
  start)
    shift; echo "Starting (binding to 127.0.0.1):"
    for s in $(resolve "$@"); do start_one "$s"; done
    echo; "$0" status
    ;;
  stop)
    shift; echo "Stopping:"
    # Reverse order so the apps go before what they depend on.
    for s in $(resolve "$@" | tr ' ' '\n' | tac); do stop_one "$s"; done
    ;;
  restart)
    shift; "$0" stop "$@"; sleep 2; "$0" start "$@"
    ;;
  status)
    printf "%-9s %-6s %-48s %s\n" SERVICE STATE DESCRIPTION MEM
    for s in "${SERVICES[@]}"; do
      state="down"; mem="-"
      if [[ $HAVE_STUDENT -eq 0 && ( "$s" == rules || "$s" == student ) ]]; then state="n/a"; fi
      if probe "$s"; then
        state="up"
        if [[ -f "$(pidfile "$s")" ]]; then
          mb=$(tree_rss_mb "$(cat "$(pidfile "$s")")")
          [[ -n "$mb" && "$mb" != "0" ]] && mem="${mb}MB"
        fi
      fi
      printf "%-9s %-6s %-48s %s\n" "$s" "$state" "$(desc_of "$s")" "$mem"
    done
    echo
    echo "memory available: $(mem_available_mb)MB of $(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)MB"
    echo "on a headless box, forward these ports over SSH (see the header of this script)"
    ;;
  logs)
    svc="${2:-}"; [[ -z "$svc" ]] && { echo "usage: ./dev.sh logs <mock|rules|admin|student> [-f]"; exit 1; }
    if [[ "${3:-}" == "-f" ]]; then tail -f "$LOGS/$svc.log"; else tail -n 40 "$LOGS/$svc.log"; fi
    ;;
  *)
    sed -n '3,25p' "$0" | sed 's|^# \?||'
    ;;
esac
