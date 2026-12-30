#!/usr/bin/env bash
# Says which of GitHub's jobs a pull request can do without, by the files that it changes.
#
#     scripts/what-changed.sh < LIST      the names of the files, each ended by a zero byte
#
# It prints a line for each job in which none of these files can change anything:
#
#     no_linux=true     only plans and notes. Nothing is built or tested
#     no_rust=true      the Rust tests, on Linux
#     no_browser=true   the browser tests, on Linux
#     no_mac=true       the Rust tests that go by the Mac
#     no_app=true       the finished app: that it builds, its licenses, what it may never be built with
#     no_page=true      what a page can reach in the app's real windows
#     no_texts=true     how long the Mac's own letters hold a page up
#     no_themes=true    no color changes: the browser tests take two themes for all of them
#
# Whatever is left out here runs on `main`: on Linux at each push, on Macs every few hours. A file that isn't known here can
# change everything, so a new kind of file is never left out by mistake.
set -euo pipefail

all=(linux rust browser mac app page texts themes)
unset "${all[@]}"
some=
needs() { local job; for job in "$@"; do printf -v "$job" 1; done; }
while IFS= read -r -d '' file; do
  some=1
  # What gives anything a color.
  case "$file" in
    web/src/theme/*|web/src/icons/*|web/src/*.css|web/tests/look.spec.ts|web/tests/gallery.ts) needs themes ;;
  esac
  case "$file" in
    docs/superpowers/*|docs/notes/*|docs/linear-parity.md) ;;
    docs/mockups/*) needs linux ;;
    # Tests hold some of these against the program.
    *.md) needs linux rust ;;

    # What lays out a long text, and the tests of that.
    web/src/parts/markdown.*|web/src/parts/*-words.tsx|web/src/parts/share.ts|web/src/parts/in-parts.ts|web/src/parts/page/page-text.tsx|web/src/gallery/any-texts.tsx) needs linux browser page texts ;;
    web/tests/texts*|web/tests/gallery.ts|web/playwright.config.ts) needs linux browser texts ;;
    web/fonts/*|web/unicode/*) needs linux browser app page texts ;;
    web/tests/*) needs linux browser ;;
    web/scripts/*.test.ts|web/src/*.test.ts|web/src/*.test.tsx) needs linux ;;
    # The crates have the same names and addresses.
    web/src/theme/fonts.css) needs linux rust browser page texts ;;
    web/src/theme/*|web/src/wire/*|web/src/*.txt) needs linux rust browser page ;;
    web/src/*) needs linux browser page ;;

    # These change what a build for the everyday data folder does.
    crates/core/src/home.rs|crates/core/tests/home.rs|crates/non/src/client.rs|crates/non/tests/everyday.rs) needs linux rust browser mac app page ;;
    crates/app/*) needs linux mac app page ;;
    crates/*/Cargo.toml|crates/*/build.rs) needs linux rust browser mac app page ;;
    # The browser job runs it, with the page that it builds.
    crates/server/tests/pages.rs) needs linux rust browser mac ;;
    crates/*/tests/*) needs linux rust mac ;;
    crates/core/*|crates/non/*|crates/server/*|crates/wire/*) needs linux rust browser mac page ;;
    crates/*) needs linux rust mac ;;

    *) needs "${all[@]}" ;;
  esac
done
# No names at all: something went wrong before this, so everything runs.
[ -n "$some" ] || exit 0
for job in "${all[@]}"; do
  [ -n "${!job:-}" ] || echo "no_$job=true"
done
