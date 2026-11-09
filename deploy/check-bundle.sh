#!/usr/bin/env bash
# Scan built bundles for URLs that must never be compiled in (vm-deploy R3).
#   deploy/check-bundle.sh <dir>...
# Exit 0 and "check-bundle: ok files=<n>" when clean; exit 1 with one
# "check-bundle: <file>: <string>" line per hit; exit 2 on bad arguments.
set -u
export LC_ALL=C

ORIGIN='grammarcruncher.languages.ufl.edu'
STRINGS=("$ORIGIN/api" "$ORIGIN/submission" "localhost:3002" "localhost:8000")

if [ "$#" -eq 0 ]; then
  echo "check-bundle: usage: check-bundle.sh <dir>..." >&2
  exit 2
fi

# Validate every argument before scanning anything: a wrong path must never pass.
for dir in "$@"; do
  if [ ! -d "$dir" ]; then
    echo "check-bundle: not a directory: $dir" >&2
    exit 2
  fi
  if [ ! -f "$dir/index.html" ]; then
    echo "check-bundle: no index.html at the top of $dir" >&2
    exit 2
  fi
done

files=0
hits=0
for dir in "$@"; do
  while IFS= read -r -d '' file; do
    files=$((files + 1))
    for s in "${STRINGS[@]}"; do
      if grep -aqF -- "$s" "$file"; then
        echo "check-bundle: $file: $s"
        hits=$((hits + 1))
      fi
    done
  done < <(find "$dir" -type f -print0)
done

if [ "$hits" -gt 0 ]; then
  exit 1
fi
echo "check-bundle: ok files=$files"
