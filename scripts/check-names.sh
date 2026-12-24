#!/usr/bin/env bash
# Fails if a sample name from the mockups appears as a whole word under crates/,
# in a file or in the name of a file or folder.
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

if [ ! -d crates ]; then
  echo "Could not search crates/." >&2
  exit 2
fi

# A name counts in any capitals. A word ends at anything that is not a letter or
# digit, so "_" ends one too.
alternatives="$(printf '%s\n' "$names" | sed 's/[][\.*^$+?(){}|]/\\&/g' | paste -sd '|' -)"
pattern="(^|[^[:alnum:]])($alternatives)([^[:alnum:]]|\$)"

# Search what the files say, then what files and folders are called.
in_files=0
grep -rniE "$pattern" crates || in_files=$?
paths="$(find crates)" || in_files=2
in_paths=0
printf '%s\n' "$paths" | grep -iE "$pattern" || in_paths=$?

if [ "$in_files" -gt 1 ] || [ "$in_paths" -gt 1 ]; then
  echo "Could not search crates/." >&2
  exit 2
fi
if [ "$in_files" -eq 0 ] || [ "$in_paths" -eq 0 ]; then
  echo "A sample name appears under crates/." >&2
  exit 1
fi
