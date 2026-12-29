#!/usr/bin/env bash
# Fails if a sample name from the mockups or a *.workers.dev address appears under
# crates/, web/ or online/, in a file or in the name of a file or folder.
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

for folder in crates web online; do
  if [ ! -d "$folder" ]; then
    echo "Could not search $folder/." >&2
    exit 2
  fi
done

# Everything of ours. That leaves out the packages and what the tools make, as .gitignore
# does. The page with the licenses names everybody who made a package.
places=()
shopt -s dotglob nullglob
for place in crates/* crates/app/* crates/app/pages/* web/* online/*; do
  case "$place" in
    crates/app | crates/app/pages) ;; # what is in them comes one by one
    crates/app/gen | crates/app/binaries | crates/app/pages/licenses.html) ;;
    web/node_modules | web/dist | web/dist-phone | web/test-results | web/playwright-report) ;;
    online/node_modules | online/.wrangler) ;;
    *) places+=("$place") ;;
  esac
done

# A name counts in any capitals. A word ends at anything that is not a letter or
# digit, so "_" ends one too.
alternatives="$(printf '%s\n' "$names" | sed 's/[][\.*^$+?(){}|]/\\&/g' | paste -sd '|' -)"
pattern="(^|[^[:alnum:]])($alternatives)([^[:alnum:]]|\$)"
workers_pattern='[[:alnum:]-]+\.workers\.dev'

# Search what the files say, then what files and folders are called.
# grep exits 0 for a match, 1 for none, and higher when it fails.
could_not_search=0
in_files=0
grep -rniE "$pattern" "${places[@]}" || in_files=$?
[ "$in_files" -le 1 ] || could_not_search=1
paths="$(find "${places[@]}")" || could_not_search=1
in_paths=0
printf '%s\n' "$paths" | grep -iE "$pattern" || in_paths=$?
[ "$in_paths" -le 1 ] || could_not_search=1

workers_in_files=0
grep -rniE "$workers_pattern" "${places[@]}" || workers_in_files=$?
[ "$workers_in_files" -le 1 ] || could_not_search=1
workers_in_paths=0
printf '%s\n' "$paths" | grep -iE "$workers_pattern" || workers_in_paths=$?
[ "$workers_in_paths" -le 1 ] || could_not_search=1

if [ "$could_not_search" -eq 1 ]; then
  echo "Could not search crates/, web/ and online/." >&2
  exit 2
fi
if [ "$in_files" -eq 0 ] || [ "$in_paths" -eq 0 ]; then
  echo "A sample name appears under crates/, web/ or online/." >&2
  exit 1
fi
if [ "$workers_in_files" -eq 0 ] || [ "$workers_in_paths" -eq 0 ]; then
  echo "A workers.dev address appears under crates/, web/ or online/." >&2
  exit 1
fi
