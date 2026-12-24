#!/usr/bin/env bash
# Fails if a sample name from the mockups appears as a whole word under crates/.
# The names are the AV keys in docs/mockups/kit.py, without the theme names.
# Exit codes: 0 no hits, 1 hits, 2 the check could not run.
set -euo pipefail

cd "$(dirname "$0")/.."
kit=docs/mockups/kit.py

# Print the keys of one top-level dictionary, one per line.
keys() {
  awk -v name="$1" '
    $0 ~ "^" name " *= *\\{" { inside = 1; sub(/^[^{]*\{/, "") }
    inside { print }
    inside && /\} *$/ { exit }
  ' "$kit" | if [ "$1" = AV ]; then
    # One entry per line: the key starts the line.
    sed -n 's/^ *"\([^"]*\)" *:.*/\1/p'
  else
    # Several entries may share a line.
    { grep -o '"[^"]*" *:' || true; } | sed 's/^"\([^"]*\)".*/\1/'
  fi
}

themes="$(keys THEMES)"
names="$(keys AV | { grep -vxF "$themes" || true; })"
if [ -z "$themes" ] || [ -z "$names" ]; then
  echo "Could not read the sample names from $kit." >&2
  exit 2
fi

status=0
grep -rnwF "$names" crates || status=$?
case $status in
  0) echo "A sample name appears under crates/." >&2; exit 1 ;;
  1) exit 0 ;;
  *) echo "Could not search crates/." >&2; exit 2 ;;
esac
