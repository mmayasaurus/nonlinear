#!/usr/bin/env bash
# Two builds of the app that must never compile: one for debugging that opens the everyday
# data folder, and one that opens it and takes orders from outside. Each has to fail for that
# reason and no other. Exit codes: 0 both failed as they should, 1 one didn't.
set -euo pipefail

cd "$(dirname "$0")/.."

# refuses <words that the compiler has to say> <options...>
refuses() {
  local words="$1" said
  shift
  if said="$(cargo check --package nonlinear-app --locked "$@" 2>&1)"; then
    echo "This compiled, and it never may: cargo check --package nonlinear-app $*" >&2
    exit 1
  fi
  if ! grep -qF "$words" <<<"$said"; then
    printf 'This failed for another reason: %s\n%s\n' "$*" "$said" >&2
    exit 1
  fi
}

# Without the page with the licenses the build would stop before it gets that far.
if [ ! -f crates/app/pages/licenses.html ]; then
  echo "Run scripts/build-app.sh first." >&2
  exit 1
fi
refuses "Only a release build may open the everyday data folder." --features everyday
refuses "The app that the owner uses doesn't take orders from anybody." \
  --release --features everyday,trial
