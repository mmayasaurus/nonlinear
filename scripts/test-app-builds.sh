#!/usr/bin/env bash
# Builds of the app that must never compile. Each of them would open the everyday data folder:
# one for debugging, one that takes orders from outside, one with a web inspector in its windows,
# and an app that is made without the command `non` inside. Each has to fail for that reason and
# no other. Exit codes: 0 all failed as they should, 1 one didn't.
set -euo pipefail

cd "$(dirname "$0")/.."
# With the first one, `build.rs` takes every build for an app: see below.
unset MACOSX_DEPLOYMENT_TARGET TAURI_CONFIG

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
refuses "NoInspectorInTheOwnersApp" --release --features everyday,tauri/devtools
# Tauri's own program sets this for every app that it makes, and here nobody named the settings
# with `non` in them.
export MACOSX_DEPLOYMENT_TARGET=14.0
refuses "The command \`non\` is missing." --release --features everyday
