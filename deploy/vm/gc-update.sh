#!/usr/bin/env bash
# gc-update: poll the registry and move the gc stack to new image digests.
# Contract: docs/specs/vm-deploy/plan.md ("The updater's contract"). Runs as root from a systemd timer.
#
# Implemented here (D1.2): lock, config, running-digest reading, the check path.
# Not yet (replaced by D1.4 and D1.6): the update and rollback path, and the re-apply recovery.
set -euo pipefail
umask 077

SELF_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
LOCK_FILE=${GC_LOCK_FILE:-/run/gc-update.lock}
STATE_DIR=${GC_STATE_DIR:-/var/lib/gc}
ENV_DIR=${GC_ENV_DIR:-/etc/gc}
COMPOSE_FILE=${GC_COMPOSE_FILE:-/opt/gc/deploy/compose.yml}
REGISTRY=${GC_REGISTRY:-ghcr.io/humanities-ai}
BACKUP_CMD=${GC_BACKUP_CMD:-$SELF_DIR/gc-backup.sh}
HEALTH_TIMEOUT=${GC_HEALTH_TIMEOUT:-120}
HEALTH_POLL=${GC_HEALTH_POLL:-5}
SERVICES=(web api rules)

# Used by D1.4 and D1.6.
: "$COMPOSE_FILE" "$BACKUP_CMD" "$HEALTH_TIMEOUT" "$HEALTH_POLL"

DIGEST_RE='^sha256:[0-9a-f]{64}$'
TAG_RE='^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$'

# Every line starts "gc-update: <event>", then key=value pairs. Only trusted values go in pairs.
log() {
  local event=$1
  shift
  if (($#)); then
    printf 'gc-update: %s %s\n' "$event" "$*"
  else
    printf 'gc-update: %s\n' "$event"
  fi
}

die() { # die <exit code> <event> [key=value ...]
  local code=$1
  shift
  log "$@"
  exit "$code"
}

repo_of() { printf '%s/gc-%s' "$REGISTRY" "$1"; }

# --- 1. Lock ----------------------------------------------------------------------------------
exec 9>"$LOCK_FILE"
flock -n 9 || die 0 locked

# --- 2. Config --------------------------------------------------------------------------------
# tag.env is parsed, never sourced. Anything but one GC_TAG=<tag> (plus blank lines and comments)
# is bad-config. A missing or empty file means main; an ambient GC_TAG is never read.
TAG=main
parse_pin() {
  local file="$ENV_DIR/tag.env" line value seen=0
  [[ -e $file ]] || return 0
  while IFS= read -r line || [[ -n $line ]]; do
    if [[ $line =~ ^[[:space:]]*$ || $line =~ ^[[:space:]]*# ]]; then
      continue
    fi
    if [[ $line =~ ^GC_TAG=(.*)$ ]]; then
      value=${BASH_REMATCH[1]}
    else
      die 1 bad-config reason=tag-file-line
    fi
    ((seen == 0)) || die 1 bad-config reason=tag-file-repeated
    [[ $value =~ $TAG_RE ]] || die 1 bad-config reason=tag-value
    seen=1
    TAG=$value
  done <"$file"
}
parse_pin

# current.digests: exactly three lines, "web sha256:…", "api …", "rules …", in that order.
declare -A CURRENT=()
HAVE_CURRENT=0
load_current() {
  local file="$STATE_DIR/current.digests" lines=() i
  [[ -e $file ]] || return 0
  mapfile -t lines <"$file"
  ((${#lines[@]} == 3)) || die 1 bad-config reason=current-digests
  for i in 0 1 2; do
    [[ ${lines[i]} =~ ^${SERVICES[i]}\ (sha256:[0-9a-f]{64})$ ]] || die 1 bad-config reason=current-digests
    CURRENT[${SERVICES[i]}]=${BASH_REMATCH[1]}
  done
  HAVE_CURRENT=1
}
load_current

# --- 3. Recovery check (R13): is what is running exactly current.digests? --------------------
# A failing docker call is docker-unavailable, never "no containers".
running_matches_current() {
  local svc ids id image matches=0
  for svc in "${SERVICES[@]}"; do
    ids=$(docker ps -a --filter label=com.docker.compose.project=gc \
      --filter "label=com.docker.compose.service=$svc" --format '{{.ID}}' 2>/dev/null) ||
      die 1 docker-unavailable step=ps service="$svc"
    if [[ -z $ids || $ids == *$'\n'* ]]; then
      matches=1 # none, or more than one: not what current says
      continue
    fi
    id=$ids
    image=$(docker inspect --format '{{.Config.Image}}' "$id" 2>/dev/null) ||
      die 1 docker-unavailable step=inspect service="$svc"
    [[ $image == "$(repo_of "$svc")@${CURRENT[$svc]}" ]] || matches=1
  done
  return "$matches"
}

if ((HAVE_CURRENT)); then
  if ! running_matches_current; then
    # D1.6: write the override from current, up, wait for health, then reapplied / reapply-failed.
    die 1 not-implemented step=reapply-current
  fi
fi

# --- 4. Remote digests for $TAG (Decision 5) --------------------------------------------------
declare -A REMOTE=()
read_remote() {
  local svc out failed=0
  for svc in "${SERVICES[@]}"; do
    if out=$(docker buildx imagetools inspect "$(repo_of "$svc"):$TAG" --format '{{.Manifest.Digest}}' 2>/dev/null) &&
      [[ $out =~ $DIGEST_RE ]]; then
      REMOTE[$svc]=$out
    else
      failed=1
    fi
  done
  if ((failed)); then
    # A missing buildx plugin is a configuration fault, not an outage.
    docker buildx version >/dev/null 2>&1 || die 1 bad-config reason=buildx-missing
    die 0 registry-unreachable tag="$TAG"
  fi
}
read_remote

# --- 5. No-op (R9) ----------------------------------------------------------------------------
if ((HAVE_CURRENT)); then
  same=1
  for svc in "${SERVICES[@]}"; do
    [[ ${REMOTE[$svc]} == "${CURRENT[$svc]}" ]] || same=0
  done
  ((same == 0)) || die 0 noop tag="$TAG"
fi

# --- 6 to 13. Update, health, rollback --------------------------------------------------------
# D1.4 replaces this: pull, labels, bad.revision, dump, previous.digests, override, up, health,
# current.digests, rollback. D1.6 adds the prune.
die 1 not-implemented step=update tag="$TAG"
