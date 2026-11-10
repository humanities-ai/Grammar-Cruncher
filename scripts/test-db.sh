#!/usr/bin/env bash
#
# Run gc-api's database tests against a throwaway MySQL, then remove it. Takes no arguments.
# Spec: docs/specs/gc-api/plan.md, task A3; decisions D-3 and D-7.
#
# This script has Docker socket access, which is root-equivalent, so it is kept short enough to read:
#   - Apart from `info` and one read-only `ps`, every docker call names $RUN, which this script creates.
#   - It never prunes, never removes by filter or from a list, and uses no bind mount, --privileged,
#     --network host or socket mount. The port is published on 127.0.0.1 only.
#   - Passwords are made here, kept in shell variables, and reach docker through its environment or
#     stdin, never a command line. They reach the tests inside DATABASE_URL and TEST_DB_ADMIN_URL.
#   - There is no skip path: a skipped database suite would read as green. It reads no env file.
#
# Exit: 0 all steps green and nothing left behind; 2 an argument; 3 Docker isn't available; else failed.
# Don't run it beside a production build, the dev stack or e2e: MySQL adds about 400 MB.

set -uo pipefail # Not -e: each failure is handled where it happens, and cleanup always runs.
trap '' PIPE     # A closed stdout must not kill this script before cleanup, so only SIGKILL can.

if [ "$#" -ne 0 ]; then
  echo "test-db: takes no arguments. Usage: scripts/test-db.sh"
  exit 2
fi

cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1
command -v node >/dev/null 2>&1 || PATH="${HOME:-}/.local/share/mise/shims:$PATH"

if ! docker_error="$(timeout -k 5 30 docker info 2>&1 >/dev/null)"; then
  echo "test-db: FAIL: Docker isn't available. Nothing was tested."
  printf '%s\n' "$docker_error" | head -n 1
  exit 3
fi

hex() { od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }

RUN="gc-test-db-$$-$(hex 4)" # The container and the volume share this one name.
ROOT_PW="$(hex 16)"
API_PW="$(hex 16)"
if [ "${#RUN}" -lt 20 ] || [ "${#ROOT_PW}" -ne 32 ] || [ "${#API_PW}" -ne 32 ]; then
  echo "test-db: FAIL: couldn't read /dev/urandom. Nothing was tested."
  exit 1
fi

# design.md, "Production actions": exactly what production's gc_api gets, so least privilege is tested.
GRANTS="SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES"
LOGS=".agent/logs/test-db-*.log"
VERDICT="test-db: FAIL interrupted (logs: $LOGS)" # The last line printed, unless replaced below.
GREEN=0 CHILD="" TAILER="" PASSED="" FAILED=""

# Read-only: an earlier run's leftovers are reported, never removed. They may be a run still going.
leftovers="$(docker ps -a --filter label=gc.test-db=1 2>/dev/null | tail -n +2)"
if [ -n "$leftovers" ]; then
  echo "test-db: warning: other test-db containers exist. Not touching them:"
  printf '%s\n' "$leftovers"
fi

# Removed, or never created (the failed step may have been the one creating it), both count as gone.
gone() {
  local out
  out="$(docker "$@" 2>&1)" && return 0
  case "$out" in *[Nn]"o such"*) return 0 ;; esac
  printf '%s\n' "$out" | head -n 1
  return 1
}

# Idempotent: it runs once, for whichever of exit or a signal comes first. Signals are ignored while it runs.
cleanup() {
  local rc=$? left=""
  trap '' INT TERM HUP
  trap - EXIT
  [ -z "$CHILD" ] || kill -TERM "$CHILD" 2>/dev/null
  gone rm -f -v "$RUN" || left="container $RUN"
  gone volume rm "$RUN" || left="${left:+$left, }volume $RUN"
  [ -z "$CHILD" ] || wait "$CHILD" 2>/dev/null
  [ -z "$TAILER" ] || { kill "$TAILER" 2>/dev/null; wait "$TAILER" 2>/dev/null; }
  if [ -n "$left" ]; then
    echo "test-db: cleanup failed. Still there: $left"
    VERDICT="test-db: FAIL cleanup (left: $left)"
    rc=1
  fi
  echo "$VERDICT"
  [ "$rc" -ne 0 ] || [ "$GREEN" = 1 ] || rc=1 # Reached by a signal: never report success.
  exit "$rc"
}
trap cleanup EXIT INT TERM HUP # Installed before anything is created.

stop() {
  VERDICT="test-db: FAIL $1 (logs: $LOGS)"
  exit 1
}

# Bash holds a trap until a foreground command returns, but `wait` hands over at once. So anything that
# can take a while runs in the background, or a SIGTERM would wait for it and SIGKILL could arrive first.
waitable() {
  local rc
  "$@" &
  CHILD=$!
  wait "$CHILD"
  rc=$?
  CHILD=""
  return "$rc"
}

mkdir -p .agent/logs || stop logs

docker volume create --label gc.test-db=1 --label "gc.test-db.run=$RUN" "$RUN" >/dev/null || stop volume

MYSQL_ROOT_PASSWORD="$ROOT_PW" waitable timeout -k 10 90 docker run -d --name "$RUN" \
  --label gc.test-db=1 --label "gc.test-db.run=$RUN" \
  -p 127.0.0.1::3306 --memory=1g \
  --mount "type=volume,src=$RUN,dst=/var/lib/mysql" \
  -e MYSQL_ROOT_PASSWORD -e MYSQL_DATABASE=gc \
  mysql:8.4 --performance-schema=OFF --skip-log-bin >/dev/null || stop container

# Over TCP: the image's temporary init server is socket-only, and docker's proxy accepts before MySQL does.
deadline=$(($(date +%s) + 180))
until MYSQL_PWD="$ROOT_PW" waitable timeout -k 5 10 docker exec -e MYSQL_PWD "$RUN" \
  mysqladmin --protocol=tcp -h127.0.0.1 -uroot ping >/dev/null 2>&1; do
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "test-db: MySQL wasn't ready within 180 s. Its last log lines:"
    docker logs --tail 20 "$RUN" 2>&1
    stop boot
  fi
  waitable sleep 2
done

PORT="$(docker port "$RUN" | sed -n 's/^3306\/tcp -> 127\.0\.0\.1:\([0-9][0-9]*\)$/\1/p' | head -n 1)"
if [ -z "$PORT" ]; then
  echo "test-db: MySQL isn't published on 127.0.0.1."
  stop port
fi

# printf is a builtin and the SQL goes on stdin, so the password is on no command line.
printf "CREATE USER 'gc_api'@'%%' IDENTIFIED BY '%s';\nGRANT %s ON gc.* TO 'gc_api'@'%%';\n" "$API_PW" "$GRANTS" |
  MYSQL_PWD="$ROOT_PW" timeout -k 5 30 docker exec -i -e MYSQL_PWD "$RUN" \
    mysql --protocol=tcp -h127.0.0.1 -uroot || stop grants

export DATABASE_URL="mysql://gc_api:$API_PW@127.0.0.1:$PORT/gc"
export TEST_DB_ADMIN_URL="mysql://root:$ROOT_PW@127.0.0.1:$PORT/gc"
export TEST_DB_CONTAINER="$RUN"

# True when every summary line for this count says 0, and there is at least one such line.
all_zero() { [ "$(grep -E "^# $2 [0-9]+\$" "$1" | sort -u)" = "# $2 0" ]; }

# run_step <name> <seconds> <command...>: output goes to the log and to stdout, as tee would. It isn't a
# `| tee` pipeline, because `wait` needs the command's own pid, and the log must be complete when read.
# Green needs exit 0 and evidence: an empty test directory gives exit 0 and `# pass 0`.
run_step() {
  local name="$1" limit="$2" log=".agent/logs/test-db-$1.log" rc pass
  shift 2
  : >"$log"
  timeout -k 10 "$limit" "$@" >"$log" 2>&1 &
  CHILD=$!
  tail -n +1 -f --pid="$CHILD" "$log" &
  TAILER=$!
  wait "$CHILD"
  rc=$?
  CHILD=""
  wait "$TAILER"
  TAILER=""
  if [ "$name" = contract ]; then
    # verify.js's own summary line, whole and exact: 14 calls, none failed.
    if [ "$rc" -eq 0 ] && grep -qx '14 passed, 0 failed' "$log"; then
      PASSED="$PASSED contract=14"
    else
      echo "test-db: step contract failed: exit $rc, need exit 0 and the line '14 passed, 0 failed'."
      FAILED="${FAILED:+$FAILED,}$name"
    fi
    return
  fi
  pass="$(sed -n 's/^# pass \([0-9][0-9]*\)$/\1/p' "$log" | tail -n 1)"
  if [ "$rc" -eq 0 ] && [ "${pass:-0}" -gt 0 ] && all_zero "$log" fail && all_zero "$log" cancelled &&
    all_zero "$log" skipped && all_zero "$log" todo; then
    PASSED="$PASSED $name=$pass"
  else
    echo "test-db: step $name failed: exit $rc, need # pass above 0 and # fail, cancelled, skipped, todo all 0."
    FAILED="${FAILED:+$FAILED,}$name"
  fi
}

# Every step runs, even after one fails.
run_step db 300 npm run test:db -w gc-api
run_step differential 240 npm run test:differential -w gc-api
run_step contract 120 scripts/contract.sh --target api

if [ -n "$FAILED" ]; then
  VERDICT="test-db: FAIL $FAILED (logs: $LOGS)"
  exit 1
fi
VERDICT="test-db: PASS$PASSED"
GREEN=1
exit 0
