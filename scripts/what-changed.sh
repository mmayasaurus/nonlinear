#!/usr/bin/env bash
# Says which of GitHub's jobs a pull request can do without, by the files that it changes.
#
#     scripts/what-changed.sh < LIST      the names of the files, each ended by a zero byte
#
# It prints a line for each check in which none of these files can change anything:
#
#     no_linux=true     only plans and notes. Nothing is built or tested
#     no_rust=true      the Rust tests, on Linux
#     no_browser=true   the browser tests, on Linux
#     no_gallery=true   pages with made-up data
#     no_extra_looks=true  the same screens in other looks
#     no_mac_rust=true  the Rust tests that go by the Mac
#     no_app_style=true Clippy for the Mac app, which only a Mac can build
#     no_app=true       the finished app: that it builds, its licenses, what it may never be built with
#     no_windows=true   what a page can reach in the app's real windows
#     no_texts=true     how long the Mac's own letters hold a page up
#
# Whatever is left out here runs on `main`: on Linux at each push, on Macs every few hours. A file that isn't known here can
# change everything, so a new kind of file is never left out by mistake.
set -euo pipefail

all=(linux rust browser mac_rust app_style app windows texts)
unset "${all[@]}" gallery extra_looks
some=
needs() { local job; for job in "$@"; do printf -v "$job" 1; done; }
while IFS= read -r -d '' file; do
  some=1
  case "$file" in
    docs/superpowers/*|docs/notes/*|docs/linear-parity.md) ;;
    docs/mockups/*) needs linux ;;
    web/guide/articles/*.md) needs linux browser ;;
    web/guide/WRITING.md) needs linux ;;
    # The guards try both of the plans' scripts, and only the night runs the other one.
    scripts/bring-plans.py|scripts/test-bring-plans.py|scripts/night.sh) needs linux ;;
    # Tests hold some of these against the program.
    *.md) needs linux rust ;;

    # What lays out a long text, and the tests of that.
    web/src/parts/markdown.*|web/src/parts/*-words.tsx|web/src/parts/share.ts|web/src/parts/in-parts.ts|web/src/parts/page/page-text.tsx|web/src/gallery/any-texts.tsx) needs linux browser texts ;;
    web/tests/texts*|web/tests/gallery.ts|web/playwright.config.ts) needs linux browser texts ;;
    web/fonts/*|web/unicode/*) needs linux browser app windows texts ;;
    web/tests/*) needs linux browser ;;
    # The random walks run at night, and their own tests with the other unit tests. Somebody starts
    # those in `proof` by hand.
    web/scripts/random/*|web/scripts/proof/*|web/scripts/*.test.ts|web/src/*.test.ts|web/src/*.test.tsx) needs linux ;;
    # The crates have the same names and addresses.
    web/src/theme/fonts.css) needs linux rust browser windows texts ;;
    web/src/theme/*|web/src/wire/*|web/src/*.txt) needs linux rust browser ;;
    # What a page can reach goes by the app and the server around it. Of the page itself only this
    # part has to do with it: how it gets its key and asks with it.
    web/src/given.ts|web/src/main.tsx|web/src/App.tsx|web/src/store/carrier*) needs linux browser windows ;;
    web/src/*) needs linux browser ;;

    # These change what a build for the everyday data folder does.
    crates/core/src/home.rs|crates/core/tests/home.rs|crates/non/src/client.rs|crates/non/tests/everyday.rs) needs linux rust browser mac_rust app windows ;;
    # Its own code is built, looked at and tried in real windows. What only the finished app can show
    # comes with the round on `main`.
    crates/app/src/*|crates/app/tests/*) needs linux mac_rust app_style windows ;;
    crates/app/*) needs linux mac_rust app_style app windows ;;
    crates/*/Cargo.toml|crates/*/build.rs) needs linux rust browser mac_rust app_style app windows ;;
    # The browser job runs it, with the page that it builds.
    crates/server/tests/pages.rs) needs linux rust browser mac_rust ;;
    crates/*/tests/*) needs linux rust mac_rust ;;
    crates/server/*) needs linux rust browser mac_rust windows ;;
    crates/core/*|crates/non/*|crates/wire/*) needs linux rust browser mac_rust ;;
    crates/*) needs linux rust mac_rust ;;

    *) needs "${all[@]}" gallery extra_looks ;;
  esac

  # A generated type is part of the page too. A change to the tests themselves
  # tries every look, including when it changes a helper shared by many screens.
  case "$file" in
    web/src/*.test.ts|web/src/*.test.tsx) ;;
    web/tests/*|web/playwright.config.ts|web/fonts/*|web/unicode/*) needs gallery extra_looks ;;
    web/src/theme/*|web/src/*font*|web/src/*theme*|web/src/*style*|web/src/screens/appearance/*) needs gallery extra_looks ;;
    web/src/*.ts|web/src/*.tsx|web/src/*.txt|web/guide/articles/*) needs gallery ;;
    web/src/*) needs gallery extra_looks ;;
  esac
done
# No names at all: something went wrong before this, so everything runs.
[ -n "$some" ] || exit 0
for job in "${all[@]}"; do
  [ -n "${!job:-}" ] || echo "no_$job=true"
done
if [ -n "${browser:-}" ]; then
  [ -n "${gallery:-}" ] || echo no_gallery=true
  [ -n "${extra_looks:-}" ] || echo no_extra_looks=true
fi
