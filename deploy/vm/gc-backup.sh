#!/bin/bash
# gc-backup.sh: MySQL dump of the GC database (R16, plan.md Decisions 2 and 3).
#   gc-backup.sh --daily
#   gc-backup.sh --pre-update <revision>     revision: [0-9a-f]{7,64}
# Success: exit 0 and one stdout line. Dump failure: exit 1, one stderr line. Bad usage: exit 2.
# The credentials file is only ever passed by path to the client container; this script never
# reads, parses or sources it.
set -euo pipefail
export LC_ALL=C
umask 077

backup_dir=${GC_BACKUP_DIR:-/var/backups/gc}
env_dir=${GC_ENV_DIR:-/etc/gc}
network=${GC_DB_NETWORK:-tdp-db}
db_name=${GC_DB_NAME:-gc}
keep_pre=${GC_PREUPDATE_KEEP:-5}
case $keep_pre in '' | *[!0-9]* | ??????*?) keep_pre=5 ;; esac
if [ "$((10#$keep_pre))" -eq 0 ]; then keep_pre=5; else keep_pre=$((10#$keep_pre)); fi
keep_daily=14
cnf="$env_dir/backup.cnf"
tmp=
errfile=

usage() {
  echo "usage: gc-backup.sh --daily | --pre-update <revision: 7 to 64 lowercase hex characters>" >&2
  exit 2
}

fail() {
  echo "gc-backup: $*" >&2
  exit 1
}

cleanup() {
  if [ -n "$tmp" ]; then rm -f -- "$tmp" || true; fi
  if [ -n "$errfile" ]; then rm -f -- "$errfile" || true; fi
}
trap cleanup EXIT

# dump_reason: one fixed label, never stderr text (mysqldump echoes secrets from backup.cnf).
dump_reason() {
  [ -r "$errfile" ] || { echo unrecognised; return 0; }
  if grep -q 'Access denied' "$errfile" 2>/dev/null; then echo access-denied
  elif grep -q -e "Can't connect" -e 'Unknown MySQL server host' "$errfile" 2>/dev/null; then echo cannot-connect
  elif grep -q 'Unknown database' "$errfile" 2>/dev/null; then echo unknown-database
  elif grep -q -e 'unknown option' -e 'unknown variable' "$errfile" 2>/dev/null; then echo bad-credentials-file
  elif grep -q -e 'No such image' -e 'Unable to find image' "$errfile" 2>/dev/null; then echo image-missing
  elif grep -q 'network.*not found' "$errfile" 2>/dev/null; then echo network-missing
  else echo unrecognised
  fi
}

kind=
revision=
case ${1-} in
  --daily)
    [ $# -eq 1 ] || usage
    kind=daily
    ;;
  --pre-update)
    [ $# -eq 2 ] || usage
    revision=$2
    case $revision in '' | *[!0-9a-f]*) usage ;; esac
    { [ ${#revision} -ge 7 ] && [ ${#revision} -le 64 ]; } || usage
    kind=pre-update
    ;;
  *) usage ;;
esac

# Refuse an unsafe credentials file before any docker call.
[ -f "$cnf" ] || fail "credentials file missing: $cnf"
[ -O "$cnf" ] || fail "credentials file not owned by the current user: $cnf"
case $(stat -c %a -- "$cnf") in
  600 | 400) ;;
  *) fail "credentials file must have mode 600 or 400: $cnf" ;;
esac

mkdir -p -m 700 -- "$backup_dir" || fail "cannot create $backup_dir"
chmod 700 -- "$backup_dir" || fail "cannot set mode on $backup_dir"

# Leftovers of this script's own killed runs: .tmp.* files older than a day. A dump never takes
# that long, so none of these can belong to a live run.
find "$backup_dir" -maxdepth 1 -type f -name '.tmp.*' -mmin +1440 -delete ||
  echo "gc-backup: warning: could not clean old temp files in $backup_dir" >&2

if [ -n "${GC_DB_CLIENT_IMAGE-}" ]; then
  image=$GC_DB_CLIENT_IMAGE
else
  found=$(docker ps \
    --filter label=com.docker.compose.project=tdp-db \
    --filter label=com.docker.compose.service=mysql \
    --filter status=running \
    --format '{{.Image}}' 2>/dev/null) || fail "docker ps failed"
  count=$(printf '%s\n' "$found" | grep -c . || true)
  [ "$count" -eq 1 ] || fail "expected exactly one running mysql container, found $count"
  image=$(printf '%s\n' "$found" | grep .)
fi

if [ "$kind" = daily ]; then
  final="gc-daily-${GC_BACKUP_DATE:-$(date -u +%Y-%m-%d)}.sql.gz"
else
  final="gc-preupdate-$(date -u +%Y%m%dT%H%M%SZ)-$revision.sql.gz"
fi

tmp=$(mktemp -p "$backup_dir" .tmp.XXXXXX) || fail "cannot create a temp file in $backup_dir"
errfile=$(mktemp -p "$backup_dir" .tmp.XXXXXX) || fail "cannot create a temp file in $backup_dir"

status=0
docker run --rm --pull never --log-driver none --network "$network" \
  --mount "type=bind,src=$cnf,dst=/run/gc/backup.cnf,readonly" \
  --entrypoint mysqldump "$image" \
  --defaults-extra-file=/run/gc/backup.cnf --single-transaction --quick --no-tablespaces \
  --set-gtid-purged=OFF --default-character-set=utf8mb4 "$db_name" \
  2>"$errfile" | gzip >"$tmp" || status=$?
if [ "$status" -ne 0 ]; then
  fail "dump failed (exit $status): $(dump_reason)"
fi

last=$(gzip -dc -- "$tmp" | tail -n 1) || fail "dump is not valid gzip"
case $last in
  '-- Dump completed'*) ;;
  *) fail "dump is truncated: no completion trailer" ;;
esac

mv -f -- "$tmp" "$backup_dir/$final" || fail "cannot move the dump into place"
tmp=
bytes=$(stat -c %s -- "$backup_dir/$final")

# Retention: by count, newest by name, one strict pattern per class. Nothing else is touched.
# This run's file is always kept, plus the newest keep-1 others.
retain() {
  local re=$1 keep=$2 f total i=0
  local -a files=()
  for f in "$backup_dir"/gc-*.sql.gz; do
    [ -e "$f" ] || continue
    [ "$f" = "$backup_dir/$final" ] && continue
    [[ $(basename -- "$f") =~ $re ]] && files+=("$f")
  done
  total=${#files[@]}
  while [ $((total - i)) -gt $((keep - 1)) ]; do
    rm -f -- "${files[$i]}" || echo "gc-backup: warning: could not delete ${files[$i]}" >&2
    i=$((i + 1))
  done
}

if [ "$kind" = daily ]; then
  retain '^gc-daily-[0-9]{4}-[0-9]{2}-[0-9]{2}\.sql\.gz$' "$keep_daily"
else
  retain '^gc-preupdate-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{7,64}\.sql\.gz$' "$keep_pre"
fi

echo "gc-backup: ok kind=$kind file=$backup_dir/$final bytes=$bytes"
