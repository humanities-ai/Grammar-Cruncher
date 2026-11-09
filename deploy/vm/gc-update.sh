#!/usr/bin/env bash
# gc-update: poll the registry and move the gc stack to new image digests.
# Contract: docs/specs/vm-deploy/plan.md ("The updater's contract"). Runs as root from a systemd timer.
#
# Implemented: lock, config, recovery re-apply, the check path, update, rollback and prune.
set -euo pipefail
umask 077

SELF_DIR=$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")
LOCK_FILE=${GC_LOCK_FILE:-/run/gc-update.lock}
STATE_DIR=${GC_STATE_DIR:-/var/lib/gc}
ENV_DIR=${GC_ENV_DIR:-/etc/gc}
COMPOSE_FILE=${GC_COMPOSE_FILE:-/opt/gc/deploy/compose.yml}
REGISTRY=${GC_REGISTRY:-ghcr.io/humanities-ai}
BACKUP_CMD=${GC_BACKUP_CMD:-$SELF_DIR/gc-backup.sh}
HEALTH_TIMEOUT=${GC_HEALTH_TIMEOUT:-120}
HEALTH_POLL=${GC_HEALTH_POLL:-5}
SERVICES=(web api rules)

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

# --- Helpers shared by the update, the rollback and the re-apply recovery ---------------------
REV_RE='^[0-9a-f]{7,64}$'

# write_atomic <file> <content>: temp file in the same directory, sync, then mv.
# Callers use it as `write_atomic ... || ...`, where bash ignores set -e inside the function, so
# every step checks itself. Any failure removes the temp file and returns 1; mv is never reached
# after a failed write.
write_atomic() {
  local file=$1 content=$2 tmp
  mkdir -p -m 0700 "$STATE_DIR" 2>/dev/null || return 1
  tmp=$(mktemp "$STATE_DIR/.tmp.XXXXXX" 2>/dev/null) || return 1
  if ! printf '%s\n' "$content" >"$tmp" 2>/dev/null ||
    ! sync "$tmp" 2>/dev/null ||
    ! mv -f "$tmp" "$file" 2>/dev/null; then
    rm -f "$tmp" 2>/dev/null || true
    return 1
  fi
}

# digests_text <array name>: the three "svc sha256:..." lines, without a trailing newline.
digests_text() {
  local -n _d=$1
  printf '%s\n%s\n%s' "web ${_d[web]}" "api ${_d[api]}" "rules ${_d[rules]}"
}

# write_override <array name of digests>: digests.override.yml, replacing only each service's image.
write_override() {
  local -n _o=$1
  local svc text='services:' nl=$'\n'
  for svc in "${SERVICES[@]}"; do
    text+="${nl}  ${svc}:${nl}    image: \"$(repo_of "$svc")@${_o[$svc]}\""
  done
  write_atomic "$STATE_DIR/digests.override.yml" "$text"
}

# write_rollback_file <array name of digests>: digests.rollback.yml, same text as the override.
write_rollback_file() {
  local -n _r=$1
  local svc text='services:' nl=$'\n'
  for svc in "${SERVICES[@]}"; do
    text+="${nl}  ${svc}:${nl}    image: \"$(repo_of "$svc")@${_r[$svc]}\""
  done
  write_atomic "$STATE_DIR/digests.rollback.yml" "$text"
}

# compose_up discards both streams: compose echoes malformed env_file values on stderr, secrets
# included, and the journal would keep them.
compose_up() {
  local rc=0
  docker compose -p gc -f "$COMPOSE_FILE" -f "$STATE_DIR/digests.override.yml" up -d web api rules \
    >/dev/null 2>&1 || rc=$?
  ((rc != 0)) || return 0
  log compose-up-failed exit="$rc"
  return 1
}

# service_healthy <svc> <expected ref>: exactly one container, on that image, with status healthy.
service_healthy() {
  local svc=$1 ref=$2 ids image status
  ids=$(docker ps --filter label=com.docker.compose.project=gc \
    --filter "label=com.docker.compose.service=$svc" --format '{{.ID}}' 2>/dev/null) || return 1
  [[ -n $ids && $ids != *$'\n'* ]] || return 1
  image=$(docker inspect --format '{{.Config.Image}}' "$ids" 2>/dev/null) || return 1
  [[ $image == "$ref" ]] || return 1
  status=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$ids" 2>/dev/null) || return 1
  [[ $status == healthy ]]
}

now_ms() {
  local n
  n=$(date +%s%N)
  printf '%s' "$((n / 1000000))"
}

# wait_healthy <array name of digests>: polls until every service is healthy or the deadline.
wait_healthy() {
  local -n _w=$1
  local deadline svc ok left nap
  deadline=$(($(now_ms) + $(awk -v s="$HEALTH_TIMEOUT" 'BEGIN { printf "%d", s * 1000 }')))
  while :; do
    ok=1
    for svc in "${SERVICES[@]}"; do
      service_healthy "$svc" "$(repo_of "$svc")@${_w[$svc]}" || ok=0
    done
    ((ok == 0)) || return 0
    left=$((deadline - $(now_ms)))
    ((left > 0)) || return 1
    nap=$(awk -v ms="$left" -v p="$HEALTH_POLL" 'BEGIN { s = ms / 1000; if (p + 0 < s) s = p + 0; printf "%.3f", s }')
    sleep "$nap"
  done
}

# --- 3. Recovery check (R13): is what is running exactly current.digests? --------------------
# A failing docker call is docker-unavailable, never "no containers".
running_matches_current() {
  local svc ids id image matches=0
  for svc in "${SERVICES[@]}"; do
    ids=$(docker ps --filter label=com.docker.compose.project=gc \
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
    # Re-apply current: never dumps, never changes current, previous or bad.revision. New digests
    # wait for the next tick, so this run ends here, before any registry call.
    log reapplying-current
    write_override CURRENT || die 1 reapply-failed reason=state-write
    if compose_up && wait_healthy CURRENT; then
      die 0 reapplied
    fi
    die 1 reapply-failed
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

# prune_images (Decision 4): after a successful update only, remove digests of our own three
# repositories that are in neither current.digests nor previous.digests. Never -f, never
# `docker image prune`. A failure here is a warning: it never changes the exit code or the state.
prune_images() {
  local keep=" " file line svc repo rows repository digest
  for file in "$STATE_DIR/current.digests" "$STATE_DIR/previous.digests"; do
    [[ -f $file ]] || continue
    while IFS= read -r line || [[ -n $line ]]; do
      [[ $line =~ (sha256:[0-9a-f]{64})$ ]] && keep+="${BASH_REMATCH[1]} "
    done <"$file"
  done
  for svc in "${SERVICES[@]}"; do
    repo=$(repo_of "$svc")
    if ! rows=$(docker image ls --digests --format '{{.Repository}} {{.Digest}}' "$repo" 2>/dev/null); then
      log prune-warning reason=list-failed service="$svc"
      continue
    fi
    while read -r repository digest; do
      [[ $repository == "$repo" && $digest =~ $DIGEST_RE ]] || continue
      [[ $keep != *" $digest "* ]] || continue
      if ! docker image rm "$repo@$digest" >/dev/null 2>&1; then
        log prune-warning reason=rm-failed service="$svc"
      fi
    done <<<"$rows"
  done
  return 0
}

# --- 6. Pull by digest (R10.1) ----------------------------------------------------------------
pull_failed=0
for svc in "${SERVICES[@]}"; do
  docker pull -q "$(repo_of "$svc")@${REMOTE[$svc]}" >/dev/null 2>&1 || pull_failed=1
done
((pull_failed == 0)) || die 0 pull-failed tag="$TAG"

# --- 7. Revision labels (R10.2). A label is untrusted: only a whole-value match passes. -------
REVISION=
label_ok=1
for svc in "${SERVICES[@]}"; do
  label=$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' \
    "$(repo_of "$svc")@${REMOTE[$svc]}" 2>/dev/null) || label=
  if [[ $label =~ $REV_RE ]] && { [[ -z $REVISION ]] || [[ $label == "$REVISION" ]]; }; then
    REVISION=$label
  else
    label_ok=0
  fi
done
((label_ok)) || die 0 label-mismatch tag="$TAG"

# --- 8. Known-bad revision (R11) --------------------------------------------------------------
if [[ -f $STATE_DIR/bad.revision ]]; then
  bad=
  read -r bad <"$STATE_DIR/bad.revision" || true
  [[ $bad != "$REVISION" ]] || die 0 skip-bad-revision revision="$REVISION" note="delete-bad.revision-to-retry"
fi

# --- 9. Pre-update dump (R10.3) ---------------------------------------------------------------
"$BACKUP_CMD" --pre-update "$REVISION" >/dev/null || die 1 dump-failed revision="$REVISION"

# --- 10. Rollback point (R10.4), before any container is touched ------------------------------
HAVE_ROLLBACK_POINT=0
if ((HAVE_CURRENT)); then
  write_atomic "$STATE_DIR/previous.digests" "$(digests_text CURRENT)" ||
    die 1 state-write-failed step=previous
  write_rollback_file CURRENT || die 1 state-write-failed step=rollback-override
  HAVE_ROLLBACK_POINT=1
fi

# --- 11. Deploy and wait (R10.5, R10.6) -------------------------------------------------------
write_override REMOTE || die 1 state-write-failed step=override
healthy=0
if compose_up && wait_healthy REMOTE; then
  healthy=1
fi

# --- 12. Healthy ------------------------------------------------------------------------------
if ((healthy)); then
  write_atomic "$STATE_DIR/current.digests" "$(digests_text REMOTE)" ||
    die 1 state-write-failed step=current
  rm -f "$STATE_DIR/digests.rollback.yml" 2>/dev/null || log state-cleanup-warning file=digests.rollback.yml
  log updated revision="$REVISION" tag="$TAG"
  prune_images || log prune-warning reason=prune-failed
  exit 0
fi

# --- 13. Not healthy: bad.revision first, then roll back to current (never restore a dump) ----
write_atomic "$STATE_DIR/bad.revision" "$REVISION" || log state-write-failed step=bad-revision
((HAVE_ROLLBACK_POINT)) || die 1 no-rollback-point revision="$REVISION"
mv -f "$STATE_DIR/digests.rollback.yml" "$STATE_DIR/digests.override.yml" 2>/dev/null ||
  die 1 rollback-failed revision="$REVISION"
if compose_up && wait_healthy CURRENT; then
  die 1 rolled-back revision="$REVISION"
fi
die 1 rollback-failed revision="$REVISION"
