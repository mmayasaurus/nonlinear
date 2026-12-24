#!/usr/bin/env bash
# Tests check-private.sh and check-names.sh on throwaway repositories with
# made-up words. It never reads the real word list.
set -euo pipefail

scripts="$(cd "$(dirname "$0")" && pwd)"
base="${TMPDIR:-/tmp}"
tmp="$(mktemp -d "${base%/}/guards.XXXXXX")"
# Only ever removes the folder made on the line above.
trap 'rm -rf "${tmp:?}"' EXIT

# Keep this computer's git settings and word list out of the tests.
unset NONLINEAR_PRIVATE_WORDS GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=agent-a GIT_AUTHOR_EMAIL=agent-a@example.test
export GIT_COMMITTER_NAME=agent-b GIT_COMMITTER_EMAIL=agent-b@example.test

# Made-up private words. None of them may ever show in the output.
composed=$'\xc3\x89clairon'     # one code point for the accented E
decomposed=$'E\xcc\x81clairon'  # E followed by a combining accent
curly=$'\xe2\x80\x99'
secrets=(zorblat qxj- "velvet ocelot" clairon quimby vornal)

failures=0
cases=0
repo=""
out=""
status=0

fail() {
  failures=$((failures + 1))
  printf 'FAIL: %s\n  exit %s, output:\n%s\n' "$1" "$status" "$out"
}

# A new repository with both guards, a made-up mockup kit and one clean commit.
new_repo() {
  cases=$((cases + 1))
  repo="$tmp/case$cases/repo"
  mkdir -p "$repo/scripts" "$repo/docs/mockups" "$repo/crates/core/src"
  cp "$scripts/check-private.sh" "$scripts/check-names.sh" "$repo/scripts/"
  cat >"$repo/docs/mockups/kit.py" <<'KIT'
AV = {
 "Wobble": ("X", "#000000", ""),
 "Snork": ("X", "#000000", ""),
 "Plum": ("X", "#000000", ""),
}
THEMES = {"Plum": "plum", "Grey Day": "grey"}
KIT
  echo "//! Clean." >"$repo/crates/core/src/lib.rs"
  git -C "$repo" init -q -b main
  commit "Start"
}

commit() {
  git -C "$repo" add -A
  git -C "$repo" commit -q --allow-empty -m "$1"
}

head_id() { git -C "$repo" rev-parse --short=7 HEAD; }

# The word list for this case, one argument per line.
words() {
  printf '%s\n' "$@" >"$tmp/case$cases/list"
  export NONLINEAR_PRIVATE_WORDS="$tmp/case$cases/list"
}

put() { printf '%s\n' "$2" >"$repo/$1"; }

run() {
  status=0
  out="$(cd "$repo" && /bin/bash "scripts/$1" "${@:2}" 2>&1)" || status=$?
}

# expect NAME EXIT [LINE]: the exit code, and one exact line of output.
# With no LINE, the output must be empty.
expect() {
  if [ "$status" -ne "$2" ]; then
    fail "$1 (wanted exit $2)"
  elif [ $# -lt 3 ]; then
    [ -z "$out" ] || fail "$1 (wanted no output)"
  elif ! printf '%s\n' "$out" | grep -qxF -- "$3"; then
    fail "$1 (wanted the line: $3)"
  fi
}

private() {
  run check-private.sh "$@"
  local word
  for word in "${secrets[@]}"; do
    if printf '%s' "$out" | grep -qiF -- "$word"; then
      fail "a matched word was printed"
    fi
  done
}

names() { run check-names.sh; }

# --- a clean repository

new_repo
words zorblat
private
expect "clean repository passes the private check" 0
private --commits HEAD
expect "clean history passes the private check" 0
names
expect "clean repository passes the name check" 0

# --- spelling variants

variant() { # NAME ENTRY TEXT
  new_repo
  words "$2"
  put note.txt "$3"
  private
  expect "$1" 1 "note.txt:1"
}
variant "curly entry, straight text" "quimby${curly}s" "quimby's"
variant "straight entry, curly text" "quimby's" "quimby${curly}s"
for form in '&#39;' '&#x27;' '&apos;' '&rsquo;' '&#8217;'; do
  variant "apostrophe written $form" "quimby's" "<p>quimby${form}s</p>"
done
variant "composed entry, decomposed text" "$composed" "$decomposed"
variant "decomposed entry, composed text" "$decomposed" "$composed"

# --- the index as well as the working copy

new_repo
words zorblat
put note.txt "zorblat"
git -C "$repo" add note.txt
put note.txt "clean"
private
expect "staged, then cleaned on disk" 1 "note.txt:1 (staged)"

new_repo
words zorblat
blob="$(echo zorblat | git -C "$repo" hash-object -w --stdin)"
git -C "$repo" update-index --add --cacheinfo "100644,$blob,gone.txt"
private
expect "in the index but not on disk" 1 "gone.txt:1 (staged)"

# --- file and folder names

new_repo
words zorblat
put zorblat-notes.txt "clean"
private
expect "word in a file name only" 1 "[hidden] (file name)"
put zorblat-notes.txt "zorblat"
private
expect "word in a file name and inside it" 1 "[hidden]:1"

new_repo
words zorblat
mkdir -p "$repo/docs/zorblat"
put docs/zorblat/a.txt "clean"
private
expect "word in a folder name" 1 "docs/[hidden]/a.txt (file name)"
commit "Add a page"
private --commits HEAD
expect "word in a committed path" 1 "$(head_id):docs/[hidden]/a.txt"

new_repo
words zorblat
put zorblat.txt "clean"
chmod 000 "$repo/zorblat.txt"
if [ ! -r "$repo/zorblat.txt" ]; then # root can read anything
  private
  expect "unreadable file with the word in its name" 2 "Cannot read [hidden]"
fi

# --- the commits being pushed

new_repo
words zorblat
put note.txt "zorblat"
commit "Add a note"
added="$(head_id)"
put note.txt "clean"
commit "Clean the note"
private
expect "the working copy is clean again" 0
private --commits HEAD
expect "a line that was added and later removed" 1 "$added:note.txt"
private --commits HEAD~1..HEAD
expect "a commit outside the range is not scanned" 0

new_repo
words zorblat
git -C "$repo" checkout -q --orphan fresh
put note.txt "zorblat"
commit "First"
private --commits fresh
expect "word in a first commit" 1 "$(head_id):note.txt"

new_repo
words zorblat
commit "Mention zorblat"
private --commits HEAD~1..HEAD
expect "word in a commit message" 1 "$(head_id):message"

new_repo
words zorblat
GIT_AUTHOR_NAME=Zorblat git -C "$repo" commit -q --allow-empty -m "Note"
private --commits HEAD
expect "word in an author line" 1 "$(head_id):message"

new_repo
words zorblat
GIT_COMMITTER_EMAIL=zorblat@example.test git -C "$repo" commit -q --allow-empty -m "Note"
private --commits HEAD
expect "word in a committer line" 1 "$(head_id):message"

new_repo
words zorblat
git -C "$repo" checkout -q -b side
put side.txt "clean"
commit "Side work"
git -C "$repo" checkout -q main
git -C "$repo" merge -q --no-ff --no-commit side >/dev/null 2>&1
put side.txt "zorblat"
commit "Merge side"
private --commits HEAD
expect "a line added by a merge itself" 1 "$(head_id):side.txt"

new_repo
words zorblat
private --commits no-such-branch..HEAD
expect "a range git cannot read" 2 "Git could not read what was asked for."
private --commits
expect "no range given" 2 "Usage: check-private.sh [--strict] [--commits RANGE]"

# --- a missing list

new_repo
export NONLINEAR_PRIVATE_WORDS="$tmp/no-such-list"
private
expect "variable set, file missing" 2 "NONLINEAR_PRIVATE_WORDS is set, but there is no file there."
export NONLINEAR_PRIVATE_WORDS=""
private
expect "variable set but empty" 2 "NONLINEAR_PRIVATE_WORDS is set, but there is no file there."
unset NONLINEAR_PRIVATE_WORDS
private
expect "no default list" 0 "No private word list here, skipped."
private --strict
expect "no default list, strict" 2 "No private word list here."
mkdir -p "$tmp/case$cases/nonlinear-private"
echo zorblat >"$tmp/case$cases/nonlinear-private/private-words.txt"
put note.txt "zorblat"
private --strict
expect "the default list is found" 1 "note.txt:1"

# --- the list itself

new_repo
printf '\r\n  \r\nzorblat\r\n\r\nvelvet ocelot\r\n' >"$tmp/case$cases/list"
export NONLINEAR_PRIVATE_WORDS="$tmp/case$cases/list"
private
expect "Windows line endings and blank lines, clean repository" 0
put note.txt "a zorblat here"
private
expect "Windows line endings and blank lines, a hit" 1 "note.txt:1"

new_repo
words "" ""
private
expect "a list with no words" 2 "The private word list is empty."

# --- matching rules

new_repo
words zorblat "QXJ-" "velvet ocelot" "$composed"
printf '%s\n' ZORBLAT zorblats qxj-12 xqxj-1 "Velvet Ocelot" $'\xc3\xa9clairon' prezorblatted \
  zorblat_id >"$repo/note.txt"
private
expect "capitals, prefix, phrase, accent, underscore" 1 "note.txt:1"
got="$(printf '%s\n' "$out" | tr '\n' ' ')"
[ "$got" = "note.txt:1 note.txt:3 note.txt:5 note.txt:6 note.txt:8 " ] ||
  fail "matching rules hit the wrong lines"
status=0
out="$(cd "$repo/docs" && /bin/bash ../scripts/check-private.sh 2>&1)" || status=$?
expect "run from a subfolder" 1 "note.txt:1"

new_repo
words vornal
put note.txt "agentvornal vornalish prevornalness vornal9"
private
expect "a listed word inside a longer word is not a hit" 0

# --- sample names

name_in_text() { # NAME TEXT
  new_repo
  put crates/core/src/a.rs "$2"
  names
  expect "$1" 1 "crates/core/src/a.rs:1:$2"
}
name_in_text "name as written" "// Wobble"
name_in_text "name in small letters" "let wobble = 1;"
name_in_text "name in capitals" "const WOBBLE: u8 = 1;"
name_in_text "name in snake case" "fn test_snork_claims() {}"

new_repo
put crates/core/src/wobble_test.rs "// clean"
names
expect "name in a file name" 1 "crates/core/src/wobble_test.rs"

new_repo
mkdir -p "$repo/crates/Snork"
names
expect "name in a folder name" 1 "crates/Snork"

new_repo
put crates/core/src/a.rs "// plum wobbles"
names
expect "a theme name and a longer word are fine" 0

if [ "$failures" -ne 0 ]; then
  echo "$failures guard test(s) failed."
  exit 1
fi
echo "All guard tests passed."
