#!/usr/bin/env bash
# Tests check-private.sh, check-names.sh and rust-part.sh on throwaway
# repositories with made-up words. It never reads the real word list.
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
  mkdir -p "$repo/scripts" "$repo/docs/mockups" "$repo/crates/core/src" "$repo/web/src"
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
  echo "// Clean." >"$repo/web/src/main.tsx"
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
  # Not through a pipe: `grep -q` ends at the first hit, `printf` can then die of the
  # closed pipe, and under `pipefail` a line that was found counts as missing.
  elif ! grep -qxF -- "$3" <<<"$out"; then
    fail "$1 (wanted the line: $3)"
  fi
}

private() {
  run check-private.sh "$@"
  local word
  for word in "${secrets[@]}"; do
    if grep -qiF -- "$word" <<<"$out"; then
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
put note.txt "zorblat"
commit "Note"
git -C "$repo" checkout -q -b side
put note.txt $'zorblat\nzorblat'
commit "One more copy"
git -C "$repo" checkout -q main
git -C "$repo" merge -q --no-ff -m "Merge side" side
private --commits HEAD^..HEAD
expect "the second copy came from the side" 1 "$(git -C "$repo" rev-parse --short=7 side):note.txt"
private --commits "HEAD ^main^ ^side"
expect "a merge that only brings a parent's lines" 0

new_repo
words zorblat
printf zorblat >"$repo/"$'a\nb'
cp "$repo/"$'a\nb' "$repo/"$'b\tc'
: >"$repo/empty"
printf '\0zorblat\0\n' >"$repo/binary"
dd if=/dev/zero bs=1048576 count=20 2>/dev/null >"$repo/large"
printf '\nzorblat' >>"$repo/large"
commit "Odd files"
private --commits HEAD~1..HEAD
id="$(head_id)"
expected="$(printf '%s:a\nb\n%s:b\tc\n%s:binary\n%s:large' "$id" "$id" "$id" "$id")"
[ "$status" = 1 ] && [ "$out" = "$expected" ] || fail "file boundaries, odd names and repeated content"
private
[ "$status" = 1 ] && [ "$out" = $'a\nb:1\nb\tc:1\nbinary:1\nlarge:2' ] || fail "the same files in the index and on disk"

new_repo
words zorblat
commit "Mention zorblat"
put middle.txt "Lost"
commit "Middle"
blob="$(git -C "$repo" rev-parse HEAD:middle.txt)"
put last.txt "Last"
commit "Last"
mv "$repo/.git/objects/${blob:0:2}/${blob:2}" "$tmp/lost"
private --commits HEAD
expect "a missing object after a hit" 2 "Git could not read what was asked for."
[ "$out" = "Git could not read what was asked for." ] || fail "a broken range printed more than the error"

# Make a long history without starting Git hundreds of times in the test itself.
new_repo
words zorblat
for ((i = 1; i <= 200; i++)); do
  printf 'commit refs/heads/long\ncommitter agent-a <agent-a@example.test> %d +0000\n' "$i"
  printf 'data 4\nNote\nM 100644 inline one\ndata <<END\nrepeated line\n%d\nEND\nC one two\n\n' "$i"
done | git -C "$repo" fast-import --quiet
mkdir "$tmp/bin"
real_git="$(command -v git)"
export real_git calls="$tmp/calls" requests="$tmp/requests"
cat >"$tmp/bin/git" <<'GIT'
#!/usr/bin/env bash
set -eo pipefail
echo "$2" >>"$calls"
if [ "$2" = cat-file ] && [ "$3" = --batch ]; then
  if [ -n "${broken:-}" ]; then
    read -r id
    echo zorblat >&2
    printf '%s %b' "$id" "$broken"
    exit 0
  fi
  tee "$requests" | "$real_git" "$@"
else
  exec "$real_git" "$@"
fi
GIT
chmod +x "$tmp/bin/git"
PATH="$tmp/bin:$PATH" private --commits long
expect "two hundred commits" 0
[ "$(grep -c '^cat-file$' "$calls")" -eq 1 ] || fail "more than one reader for objects"
[ "$(grep -c '^diff-tree$' "$calls")" -eq 1 ] || fail "more than one reader for changes"
[ "$(wc -l <"$calls")" -le 5 ] || fail "too many Git programs"
[ -f "$requests" ] && [ "$(wc -l <"$requests")" -eq 400 ] || fail "each commit and each file content is read once"
for reply in 'blob 0\n\n' 'commit 5\ncut' 'commit 0\n'; do
  broken="$reply" PATH="$tmp/bin:$PATH" private --commits long~1..long
  expect "wrong type or short answer from Git" 2 "Git could not read what was asked for."
done

# Git never makes an empty folder by itself, but it pushes one made by hand.
new_repo
words zorblat
tree="$(git -C "$repo" mktree </dev/null)"
tree="$(printf '040000 tree %s\tzorblat\n' "$tree" | git -C "$repo" mktree)"
made="$(git -C "$repo" commit-tree -m "Folder" "$tree")"
private --commits "$made"
expect "word in the name of an empty folder" 1 "${made:0:7}:[hidden]"

# The commit in HEAD again, with a signature holding one given line.
signed() { # LINE
  made="$({
    git -C "$repo" cat-file commit HEAD | sed -n '1,/^committer /p'
    printf '%s\n' "gpgsig -----BEGIN PGP SIGNATURE-----" " $1" " -----END PGP SIGNATURE-----" "" "Note"
  } | git -C "$repo" hash-object -t commit -w --stdin)"
  private --commits "$made"
}
new_repo
words zorblat
signed "Comment: zorblat"
expect "word in a comment inside a signature" 1 "${made:0:7}:message"
signed "zorblat"
expect "the encoded part of a signature is not read as words" 0

new_repo
words zorblat
private --commits no-such-branch..HEAD
expect "a range git cannot read" 2 "Git could not read what was asked for."
private --commits
expect "no range given" 2 "Usage: check-private.sh [--strict] [--commits RANGE]"

# --- accepted commits

# The file beside this case's word list, one argument per line.
accept() { printf '%s\n' "$@" >"$tmp/case$cases/accepted-commits.txt"; }
full_id() { git -C "$repo" rev-parse HEAD; }

new_repo
words zorblat
commit "Mention zorblat"
private --commits HEAD
expect "no file of accepted commits" 1 "$(head_id):message"
accept "$(full_id)"
private --commits HEAD
expect "an accepted commit is skipped" 0
accept "# seen" "" "  " "$(printf '%064d' 0)" "$(full_id)"
private --commits HEAD
expect "comments, blank lines and a long id are fine" 0
printf '%s\r\n' "$(full_id)" >"$tmp/case$cases/accepted-commits.txt"
private --commits HEAD
expect "Windows line endings in the accepted commits" 0

not_an_id="The accepted commits file has a line that is not a full commit id."
for line in "$(head_id)" zorblat "$(full_id) zorblat" "$(full_id | tr 'a-f' 'A-F')"; do
  accept "$(full_id)" "$line"
  private --commits HEAD
  expect "a line that is not a full id" 2 "$not_an_id"
  [ "$out" = "$not_an_id" ] || fail "more than the message was printed"
done

new_repo
words zorblat
commit "Parent zorblat"
parent_id="$(head_id)"
put note.txt "zorblat"
commit "Accepted zorblat"
accept "$(full_id)"
accepted_id="$(head_id)"
commit "Child zorblat"
private --commits HEAD
expect "the parent of an accepted commit is checked" 1 "$parent_id:message"
expect "the child of an accepted commit is checked" 1 "$(head_id):message"
case "$out" in *"$accepted_id"*) fail "the accepted commit was reported" ;; esac
private
expect "a word still in a file is found there" 1 "note.txt:1"

cannot_accept="Cannot read the accepted commits file."

new_repo
words zorblat
mkdir "$tmp/case$cases/accepted-commits.txt"
private --commits HEAD
expect "a folder where the accepted commits should be" 2 "$cannot_accept"

new_repo
words zorblat
ln -s "$tmp/nowhere" "$tmp/case$cases/accepted-commits.txt"
private --commits HEAD
expect "a broken link where the accepted commits should be" 2 "$cannot_accept"

new_repo
words zorblat
accept "$(full_id)"
chmod 000 "$tmp/case$cases/accepted-commits.txt"
if [ ! -r "$tmp/case$cases/accepted-commits.txt" ]; then # root can read anything
  private --commits HEAD
  expect "accepted commits that cannot be opened" 2 "$cannot_accept"
fi

# The default list is used from a linked worktree, and so is the file beside it.
new_repo
unset NONLINEAR_PRIVATE_WORDS
mkdir -p "$tmp/case$cases/nonlinear-private"
echo zorblat >"$tmp/case$cases/nonlinear-private/private-words.txt"
commit "Mention zorblat"
git -C "$repo" worktree add -q -b linked "$tmp/case$cases/trees/linked"
repo="$tmp/case$cases/trees/linked"
private --commits HEAD
expect "a linked worktree without accepted commits" 1 "$(head_id):message"
full_id >"$tmp/case$cases/nonlinear-private/accepted-commits.txt"
private --commits HEAD
expect "a linked worktree finds the accepted commits" 0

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
expect "no default list, strict" 3 "No private word list here."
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

new_repo
put web/src/a.tsx "// Wobble"
names
expect "name in the window" 1 "web/src/a.tsx:1:// Wobble"

new_repo
put web/.settings "wobble=1"
names
expect "name in a hidden file of the window" 1 "web/.settings:1:wobble=1"

new_repo
put web/src/snork.tsx "// clean"
names
expect "name in a file name of the window" 1 "web/src/snork.tsx"

new_repo
for folder in node_modules dist test-results playwright-report; do
  mkdir -p "$repo/web/$folder/snork"
  put "web/$folder/snork/a.js" "// Wobble"
done
names
expect "packages and what the tools make are not ours" 0
mkdir -p "$repo/web/src/dist"
put web/src/dist/a.ts "// Wobble"
names
expect "a folder of ours with such a name is searched" 1 "web/src/dist/a.ts:1:// Wobble"

new_repo
mkdir -p "$repo/crates/app/pages" "$repo/crates/app/gen/snork" "$repo/crates/app/binaries"
put crates/app/pages/licenses.html "Copyright Wobble"
put crates/app/gen/snork/a.json "wobble"
put crates/app/binaries/snork "wobble"
names
expect "what building the app makes is not ours" 0
put crates/app/pages/problem.html "Wobble"
names
expect "a page of ours beside it is searched" 1 "crates/app/pages/problem.html:1:Wobble"
new_repo
mkdir -p "$repo/crates/app/src/gen" "$repo/crates/app/snork"
put crates/app/src/gen/a.rs "// Wobble"
names
expect "a folder of ours in the app is searched" 1 "crates/app/src/gen/a.rs:1:// Wobble"
expect "and so is what it is called" 1 "crates/app/snork"

for folder in crates web; do
  new_repo
  mv "$repo/$folder" "$repo/elsewhere"
  names
  expect "without $folder/ it can't say that all is well" 2 "Could not search $folder/."
done

# --- the pre-push hook

refused="Push refused: the private word check found a match or could not run."
remote=""

# A new repository holding the hook, and an empty bare remote. The hook is off
# until hook_on, so that a test can first put history on the remote.
new_push_repo() {
  new_repo
  words zorblat
  mkdir -p "$repo/.githooks"
  cp "$scripts/../.githooks/pre-push" "$repo/.githooks/"
  commit "Add the hook"
  remote="$tmp/case$cases/remote.git"
  git init -q --bare -b main "$remote"
  git -C "$repo" remote add origin "$remote"
}

hook_on() { git -C "$repo" config core.hooksPath .githooks; }

push() {
  status=0
  out="$(git -C "$repo" push -q "$@" 2>&1)" || status=$?
  local word
  for word in "${secrets[@]}"; do
    if grep -qiF -- "$word" <<<"$out"; then
      fail "a matched word was printed by a push"
    fi
  done
}

# arrived REF / absent REF: whether the remote's ref matches the local one.
arrived() {
  [ "$(git -C "$remote" rev-parse -q --verify "$1")" = "$(git -C "$repo" rev-parse "$1")" ] ||
    fail "$1 did not reach the remote"
}
absent() {
  if git -C "$remote" rev-parse -q --verify "$1" >/dev/null; then
    fail "$1 is on the remote"
  fi
}

# Nothing at all reached the remote: no ref and no object.
received_nothing() {
  [ -z "$(git -C "$remote" for-each-ref)" ] &&
    [ -z "$(find "$remote/objects" -type f)" ] ||
    fail "the remote received something"
}

new_push_repo
hook_on
push origin main
expect "a clean push passes" 0
arrived refs/heads/main

new_push_repo
hook_on
put note.txt "zorblat"
commit "Add a note"
push origin main
expect "a push with a listed word is refused" 1 "$(head_id):note.txt"
grep -qxF -- "$refused" <<<"$out" || fail "no refusal message"
received_nothing

new_push_repo
hook_on
put note.txt "zorblat"
commit "Add a note"
added="$(head_id)"
put note.txt "clean"
commit "Clean the note"
push origin main
expect "added then removed is still refused" 1 "$added:note.txt"
received_nothing

new_push_repo
hook_on
push origin main
git -C "$repo" checkout -q -b topic
put topic.txt "clean"
commit "Topic"
push origin topic
expect "a new branch passes" 0
arrived refs/heads/topic
git -C "$repo" checkout -q -b bad
put bad.txt "zorblat"
commit "Bad"
push origin bad
expect "a new branch with a listed word is refused" 1 "$(head_id):bad.txt"
absent refs/heads/bad
git -C "$repo" tag marked
push origin marked
expect "a tag with a listed word is refused" 1 "$(head_id):bad.txt"
absent refs/tags/marked

# The word is already on the remote. An update checks only what is new there. A
# new branch is checked with its whole history.
new_push_repo
put old.txt "zorblat"
commit "Old"
word_id="$(head_id)"
push origin main
hook_on
put new.txt "clean"
commit "New"
push origin main
expect "an update does not rescan what the remote has" 0
arrived refs/heads/main
git -C "$repo" checkout -q -b topic
put topic.txt "clean"
commit "Topic"
push origin topic
expect "a listed word already on the remote refuses a new branch" 1 "$word_id:old.txt"
absent refs/heads/topic

# An accepted commit stays in the history of every later branch.
new_push_repo
words zorblat vornal
commit "Mention zorblat"
accept "$(full_id)"
hook_on
push origin main
expect "a new branch holding an accepted commit passes" 0
arrived refs/heads/main
git -C "$repo" checkout -q -b topic
commit "Mention vornal"
push origin topic
expect "another listed word beside an accepted commit is refused" 1 "$(head_id):message"
absent refs/heads/topic

# A forced push over a commit this repository has never seen.
new_push_repo
hook_on
push origin main
git clone -q "$remote" "$tmp/case$cases/other"
git -C "$tmp/case$cases/other" commit -q --allow-empty -m "Theirs"
git -C "$tmp/case$cases/other" push -q origin main
put mine.txt "clean"
commit "Mine"
push -f origin main
expect "a forced push over an unknown commit is checked and passes" 0
arrived refs/heads/main

new_push_repo
git -C "$repo" branch side
push origin main side
hook_on
export NONLINEAR_PRIVATE_WORDS="$tmp/no-such-list"
push origin :side
expect "deleting a branch checks nothing" 0
absent refs/heads/side

new_push_repo
hook_on
export NONLINEAR_PRIVATE_WORDS="$tmp/no-such-list"
push origin main
expect "a check that cannot run refuses the push" 1 \
  "NONLINEAR_PRIVATE_WORDS is set, but there is no file there."
received_nothing

new_push_repo
hook_on
unset NONLINEAR_PRIVATE_WORDS
push origin main
expect "no list lets the push through" 0 \
  "No private word list here, so this push was not checked."
[ "$(printf '%s\n' "$out" | wc -l)" -eq 1 ] || fail "wanted one line about the missing list"
arrived refs/heads/main

# Git starts the hook from a linked worktree too, and the default list still
# sits beside the main checkout.
new_push_repo
hook_on
push origin main
git -C "$repo" worktree add -q -b linked "$tmp/case$cases/trees/linked"
main_repo="$repo"
repo="$tmp/case$cases/trees/linked"
put clean.txt "clean"
commit "Clean"
push origin linked
expect "a clean push from a linked worktree passes" 0
arrived refs/heads/linked
git -C "$repo" checkout -q -b linked-bad
put bad.txt "zorblat"
commit "Bad"
push origin linked-bad
expect "a listed word is refused from a linked worktree" 1 "$(head_id):bad.txt"
absent refs/heads/linked-bad
unset NONLINEAR_PRIVATE_WORDS
mkdir -p "$tmp/case$cases/nonlinear-private"
echo zorblat >"$tmp/case$cases/nonlinear-private/private-words.txt"
push origin linked-bad
expect "a linked worktree finds the default list" 1 "$(head_id):bad.txt"
absent refs/heads/linked-bad
repo="$main_repo"

# --- only the history of the same ref on the destination is left out

# The remote no longer has the branch, but a tracking ref still names it.
new_push_repo
git -C "$repo" checkout -q -b old
put note.txt "zorblat"
commit "Old"
word_id="$(head_id)"
push origin main old
git -C "$remote" update-ref -d refs/heads/old
git -C "$repo" rev-parse -q --verify refs/remotes/origin/old >/dev/null ||
  fail "the stale tracking ref is missing"
hook_on
git -C "$repo" checkout -q -b again
put more.txt "clean"
commit "More"
push origin again
expect "a stale tracking ref hides nothing" 1 "$word_id:note.txt"
absent refs/heads/again

# The remote's name now points somewhere empty.
new_push_repo
put note.txt "zorblat"
commit "Old"
word_id="$(head_id)"
push origin main
remote="$tmp/case$cases/empty.git"
git init -q --bare -b main "$remote"
git -C "$repo" remote set-url origin "$remote"
hook_on
git -C "$repo" checkout -q -b topic
put more.txt "clean"
commit "More"
push origin topic
expect "a re-pointed remote name hides nothing" 1 "$word_id:note.txt"
received_nothing

# Git rewrites the address it gives the hook. Asking that address would rewrite
# it again and reach another repository, one that has the word already.
new_push_repo
other="$tmp/case$cases/other.git"
git init -q --bare -b main "$other"
put note.txt "zorblat"
commit "Old"
word_id="$(head_id)"
push "$other" main
git -C "$repo" config "url.$other.insteadOf" "$remote"
git -C "$repo" config "url.$remote.pushInsteadOf" "$remote"
hook_on
put more.txt "clean"
commit "More"
push origin main
expect "a rewritten address hides nothing" 1 "$word_id:note.txt"
received_nothing

# --- what Git writes for the hook to read

# The first field is the source as it was typed. Here its second word is the
# name of a clean branch.
new_push_repo
hook_on
git -C "$repo" checkout -q -b side
put note.txt "zorblat"
commit "has main word"
word_id="$(head_id)"
git -C "$repo" checkout -q main
push origin ':/has main word:refs/heads/x'
expect "a source written with spaces is checked" 1 "$word_id:note.txt"
received_nothing

no_ids="Push refused: could not read what Git is about to push."

new_push_repo
hook_on
git -C "$repo" checkout -q -b side
put note.txt "zorblat"
commit $'has\n\nmain word'
git -C "$repo" checkout -q main
push origin $':/has\n\nmain word:refs/heads/x'
expect "a source written with line breaks is refused" 1 "$no_ids"
received_nothing

# The hook run by hand, for input that a push does not easily produce.
ask_hook() { # INPUT
  status=0
  out="$(cd "$repo" && printf '%s' "$1" | .githooks/pre-push origin "$remote" 2>&1)" || status=$?
  local word
  for word in "${secrets[@]}"; do
    if grep -qiF -- "$word" <<<"$out"; then
      fail "a matched word was printed by the hook"
    fi
  done
}

new_push_repo
put note.txt "zorblat"
commit "Old"
word_id="$(head_id)"
fields="$(git -C "$repo" rev-parse HEAD) refs/heads/x $(printf '%040d' 0)"
for first in "" " " $'a\tb' $'a \001' $'a \177' $'a \351 b'; do
  ask_hook "$first $fields"$'\n'
  expect "first field $(printf '%q' "$first") is checked" 1 "$word_id:note.txt"
done
ask_hook "refs/heads/x $fields"
expect "a last line with no line break is checked" 1 "$word_id:note.txt"
ask_hook $'\n'
expect "an empty line is refused" 1 "$no_ids"
for short in "${fields%% *}" "refs/heads/x ${fields%% *}" "$fields"; do
  ask_hook "$short"$'\n'
  expect "a line with a field missing is refused" 1 "$no_ids"
done
ask_hook "refs/heads/x HEAD refs/heads/x HEAD"$'\n'
expect "a name where an id belongs is refused" 1 "$no_ids"

# --- objects that Git shows differently here

# `git replace` shows a clean commit in place of this one, but a push sends the
# real one.
new_push_repo
hook_on
put note.txt "zorblat"
commit "Old"
word_id="$(head_id)"
git -C "$repo" replace HEAD HEAD~1
push origin main
expect "a replaced commit hides nothing" 1 "$word_id:note.txt"
received_nothing
# A stand-in for the check that asks Git without any option of its own.
put scripts/check-private.sh $'#!/usr/bin/env bash\ngit log -1 --format=%s\nexit 1'
push origin main
expect "every Git command under the hook sees the real commit" 1 "Old"
received_nothing

# --- refs that do not lead to a commit

no_commit="Push refused: a ref that does not lead to a commit cannot be checked."

new_push_repo
push origin main
hook_on
git -C "$repo" tag blob-tag "$(echo zorblat | git -C "$repo" hash-object -w --stdin)"
push origin blob-tag
expect "a tag on a file's content is refused" 1 "$no_commit"
absent refs/tags/blob-tag

new_push_repo
push origin main
hook_on
put tree.txt "zorblat"
git -C "$repo" add tree.txt
git -C "$repo" tag tree-tag "$(git -C "$repo" write-tree)"
push origin tree-tag
expect "a tag on a folder is refused" 1 "$no_commit"
absent refs/tags/tree-tag

# Such a tag is already on the destination.
new_push_repo
git -C "$repo" tag blob-tag "$(echo clean | git -C "$repo" hash-object -w --stdin)"
push origin blob-tag
hook_on
push origin main
expect "a clean push beside a tag on a file's content says nothing" 0
arrived refs/heads/main
push -f origin main:refs/tags/blob-tag
expect "moving that tag to a clean commit says nothing" 0

new_push_repo
hook_on
git -C "$repo" tag -a -m "Note" noted
push origin main noted
expect "an annotated tag on a clean commit passes" 0
arrived refs/tags/noted

# --- more ways to push

new_push_repo
hook_on
git -C "$repo" branch a-clean
git -C "$repo" checkout -q -b b-bad
put bad.txt "zorblat"
commit "Bad"
push origin a-clean b-bad
expect "a bad second ref refuses the whole push" 1 "$(head_id):bad.txt"
received_nothing

new_push_repo
hook_on
push "$remote" main
expect "a clean push to an address passes" 0
arrived refs/heads/main
put bad.txt "zorblat"
commit "Bad"
before="$(git -C "$remote" rev-parse refs/heads/main)"
push "$remote" main
expect "a listed word is refused for an address" 1 "$(head_id):bad.txt"
[ "$(git -C "$remote" rev-parse refs/heads/main)" = "$before" ] ||
  fail "the address push moved the remote"

new_push_repo
hook_on
put note.txt "clean"
commit "Theirs"
push origin main
before="$(git -C "$remote" rev-parse refs/heads/main)"
git -C "$repo" reset -q --hard HEAD~1
put bad.txt "zorblat"
commit "Bad"
push -f origin main
expect "a forced push with a listed word is refused" 1 "$(head_id):bad.txt"
[ "$(git -C "$remote" rev-parse refs/heads/main)" = "$before" ] ||
  fail "the refused forced push moved the remote"

# --- a default list that is there but cannot be read

cannot_read="Cannot read the private word list."

# The default list's folder for this case, with no list variable set.
default_folder() {
  unset NONLINEAR_PRIVATE_WORDS
  list_folder="$tmp/case$cases/nonlinear-private"
}

unreadable() { # NAME
  private
  expect "$1" 2 "$cannot_read"
  private --strict
  expect "$1, strict" 2 "$cannot_read"
}

new_repo
default_folder
mkdir -p "$list_folder"
ln -s "$tmp/nowhere" "$list_folder/private-words.txt"
unreadable "a broken link where the list should be"

new_repo
default_folder
mkdir -p "$list_folder/private-words.txt"
unreadable "a folder where the list should be"

new_repo
default_folder
ln -s "$tmp/nowhere" "$list_folder"
unreadable "a broken link where the list's folder should be"

new_repo
default_folder
mkdir -p "$list_folder"
echo zorblat >"$list_folder/private-words.txt"
chmod 000 "$list_folder"
if [ ! -r "$list_folder" ]; then # root can read anything
  unreadable "a list in a folder that cannot be opened"
fi
chmod 755 "$list_folder"

new_push_repo
hook_on
default_folder
mkdir -p "$list_folder"
ln -s "$tmp/nowhere" "$list_folder/private-words.txt"
put note.txt "zorblat"
commit "Note"
push origin main
expect "a broken default list refuses the push" 1 "$cannot_read"
received_nothing

# --- rust-part.sh and workflow guards

# A throwaway repository with the workspace crate layout and both workflows.
new_parts_repo() {
  cases=$((cases + 1))
  repo="$tmp/case$cases/repo"
  mkdir -p "$repo/scripts" "$repo/.github/workflows"
  if [ -f "$scripts/rust-part.sh" ]; then
    cp "$scripts/rust-part.sh" "$repo/scripts/"
  fi
  local crate
  for crate in app carrier carry-kit core linear non proof server wire; do
    mkdir -p "$repo/crates/$crate"
    printf '[package]\nname = "%s"\n' "$crate" >"$repo/crates/$crate/Cargo.toml"
  done
  mkdir -p \
    "$repo/crates/app/tests" \
    "$repo/crates/carry-kit/tests" \
    "$repo/crates/core/tests" \
    "$repo/crates/linear/tests" \
    "$repo/crates/non/tests" \
    "$repo/crates/proof/tests" \
    "$repo/crates/server/tests" \
    "$repo/crates/wire/tests"
  : >"$repo/crates/app/tests/rules.rs"
  : >"$repo/crates/carry-kit/tests/kit.rs"
  : >"$repo/crates/core/tests/alpha.rs"
  : >"$repo/crates/core/tests/beta.rs"
  : >"$repo/crates/core/tests/gamma.rs"
  : >"$repo/crates/linear/tests/ask.rs"
  : >"$repo/crates/non/tests/cli.rs"
  : >"$repo/crates/proof/tests/crash.rs"
  : >"$repo/crates/server/tests/alpha.rs"
  : >"$repo/crates/server/tests/beta.rs"
  : >"$repo/crates/wire/tests/json.rs"
  local matrix='        part: [core-1, core-2, server-1, server-2, non, proof, rest]'
  printf '%s\n' "$matrix" >"$repo/.github/workflows/ci.yml"
  printf '%s\n' "$matrix" >"$repo/.github/workflows/try.yml"
}

parts_check() {
  status=0
  out="$(cd "$repo" && /bin/bash scripts/rust-part.sh "$@" 2>&1)" || status=$?
}

new_parts_repo
parts_check --check
expect "rust-part.sh --check passes on a matching layout" 0

# Adding new integration tests lands them in a part without changing any list.
: >"$repo/crates/core/tests/delta.rs"
: >"$repo/crates/server/tests/gamma.rs"
mkdir -p "$repo/crates/carrier/tests"
: >"$repo/crates/carrier/tests/one.rs"
parts_check --check
expect "new test files are picked up automatically" 0

# A part split that duplicates and drops test files is refused.
new_parts_repo
sed 's/core-2)   half_files crates\/core\/tests 1/core-2)   half_files crates\/core\/tests 0/' \
  "$repo/scripts/rust-part.sh" >"$repo/scripts/rust-part.sh.tmp"
mv "$repo/scripts/rust-part.sh.tmp" "$repo/scripts/rust-part.sh"
parts_check --check
[ "$status" -eq 1 ] || fail "duplicated or dropped test files must fail (wanted exit 1)"

# A brand-new crate that is not in any part is refused.
new_parts_repo
mkdir -p "$repo/crates/extra/tests"
printf '[package]\nname = "extra"\n' >"$repo/crates/extra/Cargo.toml"
: >"$repo/crates/extra/tests/one.rs"
parts_check --check
[ "$status" -eq 1 ] || fail "a crate outside the seven parts must fail (wanted exit 1)"

# A workflow that drops a part from its matrix is refused.
new_parts_repo
printf '        part: [core-1, core-2, server-1, non, proof, rest]\n' >"$repo/.github/workflows/ci.yml"
parts_check --check
[ "$status" -eq 1 ] || fail "ci.yml missing a part must fail (wanted exit 1)"

new_parts_repo
printf '        part: [core-1, core-2, server-1, server-2, non, rest]\n' >"$repo/.github/workflows/try.yml"
parts_check --check
[ "$status" -eq 1 ] || fail "try.yml missing a part must fail (wanted exit 1)"

# An unknown part name exits 2.
new_parts_repo
parts_check bogus
[ "$status" -eq 2 ] || fail "an unknown part name must fail (wanted exit 2)"

# Check the real repository's workflows and seven Rust parts.
root="$(cd "$scripts/.." && pwd)"
status=0
out="$(cd "$root" && /bin/bash scripts/rust-part.sh --check 2>&1)" || status=$?
expect "real repository passes rust-part.sh --check" 0

for wf in "$root/.github/workflows/ci.yml" "$root/.github/workflows/try.yml"; do
  if ! grep -qF 'scripts/rust-part.sh "${{ matrix.part }}"' "$wf"; then
    status=1; out="$wf"
    fail "$wf must call scripts/rust-part.sh"
  fi
  bad_uses="$(grep -E '^[[:space:]]*-?[[:space:]]*uses:' "$wf" | grep -vE '@[0-9a-f]{40}([[:space:]]|#|$)' || true)"
  if [ -n "$bad_uses" ]; then
    status=1; out="$bad_uses"
    fail "$wf must pin every action to a 40-hex commit SHA"
  fi
done

ci="$root/.github/workflows/ci.yml"
if ! grep -qF "always() && (needs.guards.result != 'success' || needs.guards.outputs.papers != 'true')" "$ci" ||
   ! grep -qF "if: needs.guards.result != 'success'" "$ci"; then
  status=1; out="licenses guard missing"
  fail "ci.yml must fail licenses when guards fails"
fi
if ! grep -qF "cancel-in-progress: true" "$ci"; then
  status=1; out="cancel-in-progress not true"
  fail "ci.yml must cancel older runs on both pull requests and main"
fi
if ! grep -qF "scripts/rust-part.sh --check" "$ci"; then
  status=1; out="rust-part.sh --check missing"
  fail "ci.yml must run scripts/rust-part.sh --check in guards"
fi

# --- install-webkit.sh

for wf in "$root/.github/workflows/ci.yml" "$root/.github/workflows/try.yml"; do
  if ! grep -qF '../scripts/install-webkit.sh' "$wf"; then
    status=1; out="$wf"
    fail "$wf must call ../scripts/install-webkit.sh"
  fi
  if grep -qF 'npx playwright install' "$wf"; then
    status=1; out="$wf"
    fail "$wf must not duplicate npx playwright install"
  fi
done

if [ ! -x "$scripts/install-webkit.sh" ]; then
  status=1; out="missing"
  fail "scripts/install-webkit.sh must exist and be executable"
else
  webkit_dir="$tmp/webkit"
  mkdir -p "$webkit_dir"

  # Succeeds on the first try.
  cat >"$webkit_dir/ok.sh" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >"$WEBKIT_ARGS"
EOF
  chmod +x "$webkit_dir/ok.sh"
  status=0
  out="$(WEBKIT_ARGS="$webkit_dir/args" INSTALL_WEBKIT_CMD="$webkit_dir/ok.sh" \
    INSTALL_WEBKIT_SECONDS=30 INSTALL_WEBKIT_WAIT=0 RUNNER_OS=Linux \
    /bin/bash "$scripts/install-webkit.sh" 2>&1)" || status=$?
  expect "install-webkit.sh succeeds on try 1" 0
  [ "$(cat "$webkit_dir/args")" = "install --with-deps webkit" ] ||
    fail "install-webkit.sh on Linux must pass --with-deps"

  # On macOS it omits --with-deps and works without GNU timeout on PATH.
  status=0
  out="$(PATH=/usr/bin:/bin WEBKIT_ARGS="$webkit_dir/args-mac" INSTALL_WEBKIT_CMD="$webkit_dir/ok.sh" \
    INSTALL_WEBKIT_SECONDS=30 INSTALL_WEBKIT_WAIT=0 RUNNER_OS=macOS \
    /bin/bash "$scripts/install-webkit.sh" 2>&1)" || status=$?
  expect "install-webkit.sh succeeds on macOS without timeout" 0
  [ "$(cat "$webkit_dir/args-mac")" = "install webkit" ] ||
    fail "install-webkit.sh on macOS must omit --with-deps"

  # Succeeds on try 2 after try 1 hangs past the per-try limit (fallback timer path).
  cat >"$webkit_dir/flaky.sh" <<'EOF'
#!/usr/bin/env bash
n=0
[ -f "$WEBKIT_COUNT" ] && n="$(cat "$WEBKIT_COUNT")"
n=$((n + 1))
printf '%s\n' "$n" >"$WEBKIT_COUNT"
if [ "$n" -eq 1 ]; then
  sleep 30
fi
EOF
  chmod +x "$webkit_dir/flaky.sh"
  rm -f "$webkit_dir/count"
  began=$SECONDS
  status=0
  out="$(PATH=/usr/bin:/bin WEBKIT_COUNT="$webkit_dir/count" INSTALL_WEBKIT_CMD="$webkit_dir/flaky.sh" \
    INSTALL_WEBKIT_SECONDS=2 INSTALL_WEBKIT_GRACE=1 INSTALL_WEBKIT_WAIT=0 RUNNER_OS=macOS \
    /bin/bash "$scripts/install-webkit.sh" 2>&1)" || status=$?
  [ "$status" -eq 0 ] || fail "install-webkit.sh must retry after a timeout and succeed"
  [ "$(cat "$webkit_dir/count")" = "2" ] || fail "install-webkit.sh should have succeeded on try 2"
  # What the first try had started ends with it, or its `sleep` would keep the output open.
  [ $((SECONDS - began)) -lt 20 ] || fail "install-webkit.sh must end everything that a try started"

  # After 3 failing tries it fails with a plain sentence blaming the download.
  cat >"$webkit_dir/fail.sh" <<'EOF'
#!/usr/bin/env bash
n=0
[ -f "$WEBKIT_COUNT" ] && n="$(cat "$WEBKIT_COUNT")"
n=$((n + 1))
printf '%s\n' "$n" >"$WEBKIT_COUNT"
exit 1
EOF
  chmod +x "$webkit_dir/fail.sh"
  rm -f "$webkit_dir/count-fail"
  status=0
  out="$(WEBKIT_COUNT="$webkit_dir/count-fail" INSTALL_WEBKIT_CMD="$webkit_dir/fail.sh" \
    INSTALL_WEBKIT_SECONDS=30 INSTALL_WEBKIT_WAIT=0 RUNNER_OS=Linux \
    /bin/bash "$scripts/install-webkit.sh" 2>&1)" || status=$?
  [ "$status" -eq 1 ] || fail "install-webkit.sh must exit 1 after 3 failed tries"
  [ "$(cat "$webkit_dir/count-fail")" = "3" ] || fail "install-webkit.sh must try 3 times"
  grep -qF "download failed" <<<"$out" ||
    fail "install-webkit.sh must say in plain words that the download failed"
fi

# --- night.sh and night.yml

if [ ! -x "$scripts/night.sh" ]; then
  status=1; out="missing"
  fail "scripts/night.sh must exist and be executable"
else
  # Real repository passes night.sh --check.
  status=0
  out="$(cd "$root" && /bin/bash scripts/night.sh --check 2>&1)" || status=$?
  expect "real repository passes night.sh --check" 0

  # Build a throwaway repository matching every crate, test file, test fn, and workflow in night.sh.
  new_night_repo() {
    cases=$((cases + 1))
    repo="$tmp/case$cases/repo"
    mkdir -p "$repo/scripts" "$repo/.github/workflows" "$repo/web/scripts/random"
    cp "$scripts/night.sh" "$repo/scripts/"
    cp "$root/.github/workflows/night.yml" "$repo/.github/workflows/"
    cp "$root/.github/workflows/ci.yml" "$repo/.github/workflows/"
    : >"$repo/web/scripts/random/run.ts"
    local part pkg target_spec ign_spec tests kind target dir t bare
    while IFS=$'\t' read -r part pkg target_spec ign_spec tests; do
      [ "$pkg" = "web" ] && continue
      kind="${target_spec%%:*}"
      target="${target_spec#*:}"
      dir="${pkg#nonlinear-}"
      mkdir -p "$repo/crates/$dir"
      printf '[package]\nname = "%s"\n' "$pkg" >"$repo/crates/$dir/Cargo.toml"
      if [ "$kind" = "test" ]; then
        mkdir -p "$repo/crates/$dir/tests"
        touch "$repo/crates/$dir/tests/$target.rs"
        if [ "$tests" != "*" ]; then
          for t in $tests; do
            bare="${t##*::}"
            if [ "$t" != "$bare" ]; then
              local prefix="${t%::*}" mod_part old_ifs="$IFS"
              IFS=':'
              for mod_part in $prefix; do
                [ -n "$mod_part" ] || continue
                printf 'mod %s;\n' "$mod_part" >>"$repo/crates/$dir/tests/$target.rs"
              done
              IFS="$old_ifs"
            fi
            {
              echo '#[test]'
              [ "$ign_spec" = "ignored=yes" ] && echo '#[ignore = "slow"]'
              printf 'fn %s() {}\n' "$bare"
            } >>"$repo/crates/$dir/tests/$target.rs"
          done
        fi
      else
        mkdir -p "$repo/crates/$dir/src"
        touch "$repo/crates/$dir/src/lib.rs"
        for t in $tests; do
          bare="${t##*::}"
          if [ "$t" != "$bare" ]; then
            local prefix="${t%::*}" mod_part old_ifs="$IFS"
            IFS=':'
            for mod_part in $prefix; do
              [ -n "$mod_part" ] || continue
              printf 'mod %s;\n' "$mod_part" >>"$repo/crates/$dir/src/lib.rs"
            done
            IFS="$old_ifs"
          fi
          {
            echo '#[test]'
            [ "$ign_spec" = "ignored=yes" ] && echo '#[ignore = "slow"]'
            printf 'fn %s() {}\n' "$bare"
          } >>"$repo/crates/$dir/src/lib.rs"
        done
      fi
    done < <(cd "$root" && /bin/bash scripts/night.sh --list)
  }

  night_check() {
    status=0
    out="$(cd "$repo" && /bin/bash scripts/night.sh "$@" 2>&1)" || status=$?
  }

  new_night_repo
  night_check --check
  expect "night.sh --check passes on a matching layout" 0

  # Renaming a named test function must fail --check.
  new_night_repo
  sed 's/undo_brings_back_what_was_there/undo_renamed/' \
    "$repo/crates/core/tests/undo.rs" >"$repo/crates/core/tests/undo.rs.tmp"
  mv "$repo/crates/core/tests/undo.rs.tmp" "$repo/crates/core/tests/undo.rs"
  night_check --check
  [ "$status" -eq 1 ] || fail "renamed test function must fail night.sh --check (wanted exit 1)"

  # Renaming a module in a qualified test path must fail --check.
  new_night_repo
  sed 's/mod breaks;/mod faults;/' \
    "$repo/crates/carry-kit/tests/kit.rs" >"$repo/crates/carry-kit/tests/kit.rs.tmp"
  mv "$repo/crates/carry-kit/tests/kit.rs.tmp" "$repo/crates/carry-kit/tests/kit.rs"
  night_check --check
  [ "$status" -eq 1 ] || fail "renamed test module must fail night.sh --check (wanted exit 1)"

  # Removing #[ignore] from a test run with --ignored must fail --check.
  new_night_repo
  grep -v '#\[ignore' "$repo/crates/linear/tests/ask.rs" >"$repo/crates/linear/tests/ask.rs.tmp"
  mv "$repo/crates/linear/tests/ask.rs.tmp" "$repo/crates/linear/tests/ask.rs"
  night_check --check
  [ "$status" -eq 1 ] || fail "un-ignored test under --ignored must fail night.sh --check (wanted exit 1)"

  # Adding #[ignore] to a test run without --ignored must fail --check.
  new_night_repo
  awk '/#\[test\]/ { print; print "#[ignore]"; next } { print }' \
    "$repo/crates/core/tests/undo.rs" >"$repo/crates/core/tests/undo.rs.tmp"
  mv "$repo/crates/core/tests/undo.rs.tmp" "$repo/crates/core/tests/undo.rs"
  night_check --check
  [ "$status" -eq 1 ] || fail "ignored test without --ignored must fail night.sh --check (wanted exit 1)"

  # Deleting an integration test file must fail --check.
  new_night_repo
  rm -f "$repo/crates/core/tests/undo_walk.rs"
  night_check --check
  [ "$status" -eq 1 ] || fail "missing integration test file must fail night.sh --check (wanted exit 1)"

  # Dropping a part from night.yml must fail --check.
  new_night_repo
  grep -v 'scripts/night.sh chats' "$repo/.github/workflows/night.yml" \
    >"$repo/.github/workflows/night.yml.tmp"
  mv "$repo/.github/workflows/night.yml.tmp" "$repo/.github/workflows/night.yml"
  night_check --check
  [ "$status" -eq 1 ] || fail "night.yml missing a part must fail night.sh --check (wanted exit 1)"

  # Unpinned uses: in night.yml must fail --check.
  new_night_repo
  sed 's/@3d3c42e5aac5ba805825da76410c181273ba90b1/@v7/' \
    "$repo/.github/workflows/night.yml" >"$repo/.github/workflows/night.yml.tmp"
  mv "$repo/.github/workflows/night.yml.tmp" "$repo/.github/workflows/night.yml"
  night_check --check
  [ "$status" -eq 1 ] || fail "unpinned action in night.yml must fail night.sh --check (wanted exit 1)"

  # Removing the repository guard from one job must fail --check.
  new_night_repo
  awk '!done && /github\.repository == / { done = 1; next } { print }' \
    "$repo/.github/workflows/night.yml" >"$repo/.github/workflows/night.yml.tmp"
  mv "$repo/.github/workflows/night.yml.tmp" "$repo/.github/workflows/night.yml"
  night_check --check
  [ "$status" -eq 1 ] || fail "missing repository guard on a job must fail night.sh --check (wanted exit 1)"

  # Removing timeout-minutes from one job must fail --check.
  new_night_repo
  awk '!done && /timeout-minutes:/ { done = 1; next } { print }' \
    "$repo/.github/workflows/night.yml" >"$repo/.github/workflows/night.yml.tmp"
  mv "$repo/.github/workflows/night.yml.tmp" "$repo/.github/workflows/night.yml"
  night_check --check
  [ "$status" -eq 1 ] || fail "missing timeout-minutes on a job must fail night.sh --check (wanted exit 1)"

  # Granting issues: write at top level must fail --check.
  new_night_repo
  awk '
    /^permissions:/ { print; getline; print; print "  issues: write"; next }
    { print }
  ' "$repo/.github/workflows/night.yml" >"$repo/.github/workflows/night.yml.tmp"
  mv "$repo/.github/workflows/night.yml.tmp" "$repo/.github/workflows/night.yml"
  night_check --check
  [ "$status" -eq 1 ] || fail "top-level issues: write must fail night.sh --check (wanted exit 1)"

  # Using an action not pinned in ci.yml must fail --check.
  new_night_repo
  sed 's|actions/cache/save@55cc8345863c7cc4c66a329aec7e433d2d1c52a9|actions/upload-artifact@0000000000000000000000000000000000000000|' \
    "$repo/.github/workflows/night.yml" >"$repo/.github/workflows/night.yml.tmp"
  mv "$repo/.github/workflows/night.yml.tmp" "$repo/.github/workflows/night.yml"
  night_check --check
  [ "$status" -eq 1 ] || fail "action not in ci.yml must fail night.sh --check (wanted exit 1)"

  # Bad part or bad count exits 2.
  new_night_repo
  night_check bogus 10
  [ "$status" -eq 2 ] || fail "unknown night part must exit 2"
  night_check walks 0
  [ "$status" -eq 2 ] || fail "zero night count must exit 2"

  # Runtime guard: cargo returning 0 with 0 tests run must fail.
  new_night_repo
  night_bin="$tmp/case$cases/bin"
  mkdir -p "$night_bin"
  cat >"$night_bin/cargo-zero" <<'EOF'
#!/usr/bin/env bash
echo "running 0 tests"
echo "test result: ok. 0 passed; 0 failed; 0 ignored; 0 measured; 5 filtered out; finished in 0.00s"
EOF
  chmod +x "$night_bin/cargo-zero"
  status=0
  out="$(cd "$repo" && NIGHT_CARGO="$night_bin/cargo-zero" NIGHT_OUT="$tmp/case$cases/out-zero" \
    /bin/bash scripts/night.sh chats 5 2>&1)" || status=$?
  [ "$status" -eq 1 ] || fail "0 tests matched must fail at runtime (wanted exit 1)"
  grep -qF "Expected 1 test(s) to run" <<<"$out" ||
    fail "0 tests matched must explain why it failed"

  # Runtime guard: cargo running only 1 of 2 named tests must fail.
  cat >"$night_bin/cargo-one" <<'EOF'
#!/usr/bin/env bash
echo "running 1 test"
echo "test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 5 filtered out; finished in 0.00s"
EOF
  chmod +x "$night_bin/cargo-one"
  status=0
  out="$(cd "$repo" && NIGHT_CARGO="$night_bin/cargo-one" NIGHT_OUT="$tmp/case$cases/out-one" \
    /bin/bash scripts/night.sh stops-core 5 2>&1)" || status=$?
  [ "$status" -eq 1 ] || fail "1 of 2 named tests running must fail at runtime (wanted exit 1)"
  grep -qF "Expected 2 test(s) to run" <<<"$out" ||
    fail "1 of 2 named tests running must explain why it failed"

  # Failure capture: saves regression file, cleans working tree, caps snippet at 60 lines.
  cat >"$night_bin/cargo-fail" <<'EOF'
#!/usr/bin/env bash
mkdir -p crates/core/proptest-regressions
printf 'cc 0123456789abcdef # shrinks to test input\n' >crates/core/proptest-regressions/walk.txt
echo "running 1 test"
echo "test nothing_said_in_a_chat_is_lost_or_twice_or_read_by_an_agent ... FAILED"
echo ""
echo "failures:"
echo ""
echo "---- nothing_said_in_a_chat_is_lost_or_twice_or_read_by_an_agent stdout ----"
for i in $(seq 1 100); do
  echo "failing line $i"
done
exit 101
EOF
  chmod +x "$night_bin/cargo-fail"
  fail_out="$tmp/case$cases/out-fail"
  status=0
  out="$(cd "$repo" && NIGHT_CARGO="$night_bin/cargo-fail" NIGHT_OUT="$fail_out/chats" \
    /bin/bash scripts/night.sh chats 5 2>&1)" || status=$?
  [ "$status" -eq 1 ] || fail "failing test must exit 1"
  [ -f "$fail_out/chats/proptest-regressions/crates/core/proptest-regressions/walk.txt" ] ||
    fail "proptest-regressions file must be saved to NIGHT_OUT"
  [ ! -e "$repo/crates/core/proptest-regressions/walk.txt" ] ||
    fail "temporary proptest-regressions file must be cleaned from crates/"
  [ -f "$fail_out/chats/failures/01.md" ] ||
    fail "failure summary markdown must be written"
  grep -qF "cc 0123456789abcdef" "$fail_out/chats/failures/01.md" ||
    fail "failure summary must include the saved proptest seed"
  grep -qF "failing line 50" "$fail_out/chats/failures/01.md" ||
    fail "failure summary must include early failing lines"
  if grep -qF "failing line 80" "$fail_out/chats/failures/01.md"; then
    fail "failure snippet must be capped at 60 lines"
  fi

  # Report logic with a fake gh stand-in (never starts the real gh).
  gh_state="$tmp/case$cases/gh-state"
  mkdir -p "$gh_state"
  cat >"$night_bin/fake-gh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >>"$GH_LOG"
case "$1 $2" in
  "issue list")
    if [ -f "$GH_STATE/open" ]; then
      cat "$GH_STATE/open"
    fi
    ;;
  "label list")
    if [ -f "$GH_STATE/labels" ]; then
      cat "$GH_STATE/labels"
    fi
    ;;
  "label create")
    printf '%s\n' "$3" >>"$GH_STATE/labels"
    ;;
  "issue create")
    echo "42" >"$GH_STATE/open"
    while [ $# -gt 0 ]; do
      if [ "$1" = "--body-file" ]; then
        cp "$2" "$GH_STATE/last-body"
      fi
      shift
    done
    ;;
  "issue comment")
    while [ $# -gt 0 ]; do
      if [ "$1" = "--body-file" ]; then
        cp "$2" "$GH_STATE/last-body"
      fi
      shift
    done
    ;;
  "issue close")
    rm -f "$GH_STATE/open"
    ;;
  *)
    echo "Unexpected fake-gh call: $*" >&2
    exit 9
    ;;
esac
EOF
  chmod +x "$night_bin/fake-gh"

  # 1) Failure with no open issue creates the label and opens one issue.
  : >"$gh_state/log"
  status=0
  out="$(cd "$repo" && GH_STATE="$gh_state" GH_LOG="$gh_state/log" \
    NIGHT_GH="$night_bin/fake-gh" NIGHT_OUT="$fail_out" \
    NIGHT_REPO="mmayasaurus/nonlinear" NIGHT_SHA="abcdef1234567" \
    NIGHT_RUN_URL="https://github.com/mmayasaurus/nonlinear/actions/runs/99" \
    /bin/bash scripts/night.sh report walks=success chats=failure 2>&1)" || status=$?
  expect "report on first failure creates one issue" 0
  grep -q '^label create night ' "$gh_state/log" || fail "report must create missing night label"
  grep -q '^issue create ' "$gh_state/log" || fail "report must create issue when none is open"
  grep -qF "https://github.com/mmayasaurus/nonlinear/actions/runs/99" "$gh_state/last-body" ||
    fail "issue body must include run link"
  grep -qF "cc 0123456789abcdef" "$gh_state/last-body" ||
    fail "issue body must include seed"

  # 2) Second failure while issue 42 is open adds a comment, not a new issue.
  : >"$gh_state/log"
  status=0
  out="$(cd "$repo" && GH_STATE="$gh_state" GH_LOG="$gh_state/log" \
    NIGHT_GH="$night_bin/fake-gh" NIGHT_OUT="$fail_out" \
    NIGHT_REPO="mmayasaurus/nonlinear" NIGHT_SHA="1111111222222" \
    NIGHT_RUN_URL="https://github.com/mmayasaurus/nonlinear/actions/runs/100" \
    /bin/bash scripts/night.sh report walks=success chats=failure 2>&1)" || status=$?
  expect "report on repeat failure comments on existing issue" 0
  grep -q '^issue comment 42 ' "$gh_state/log" || fail "report must comment on open issue 42"
  if grep -q '^issue create ' "$gh_state/log"; then
    fail "report must not create a second issue when one is already open"
  fi

  # 3) Partial green run (one skipped) must NOT close the open issue.
  : >"$gh_state/log"
  status=0
  out="$(cd "$repo" && GH_STATE="$gh_state" GH_LOG="$gh_state/log" \
    NIGHT_GH="$night_bin/fake-gh" NIGHT_OUT="$fail_out" \
    NIGHT_REPO="mmayasaurus/nonlinear" NIGHT_SHA="2222222333333" \
    NIGHT_RUN_URL="https://github.com/mmayasaurus/nonlinear/actions/runs/101" \
    /bin/bash scripts/night.sh report walks=success chats=skipped 2>&1)" || status=$?
  expect "partial green run leaves open issue open" 0
  [ -f "$gh_state/open" ] || fail "partial green run must not close the open night issue"

  # 4) Full green run comments and closes the open issue.
  : >"$gh_state/log"
  status=0
  out="$(cd "$repo" && GH_STATE="$gh_state" GH_LOG="$gh_state/log" \
    NIGHT_GH="$night_bin/fake-gh" NIGHT_OUT="$fail_out" \
    NIGHT_REPO="mmayasaurus/nonlinear" NIGHT_SHA="3333333444444" \
    NIGHT_RUN_URL="https://github.com/mmayasaurus/nonlinear/actions/runs/102" \
    /bin/bash scripts/night.sh report walks=success chats=success 2>&1)" || status=$?
  expect "full green run comments and closes open issue" 0
  grep -q '^issue comment 42 ' "$gh_state/log" || fail "green run must comment before closing"
  grep -q '^issue close 42 ' "$gh_state/log" || fail "green run must close open issue"
  [ ! -f "$gh_state/open" ] || fail "issue 42 should now be closed"

  # 5) Full green run with no open issue does nothing.
  : >"$gh_state/log"
  status=0
  out="$(cd "$repo" && GH_STATE="$gh_state" GH_LOG="$gh_state/log" \
    NIGHT_GH="$night_bin/fake-gh" NIGHT_OUT="$fail_out" \
    NIGHT_REPO="mmayasaurus/nonlinear" NIGHT_SHA="4444444555555" \
    NIGHT_RUN_URL="https://github.com/mmayasaurus/nonlinear/actions/runs/103" \
    /bin/bash scripts/night.sh report walks=success chats=success 2>&1)" || status=$?
  expect "green run with no open issue does nothing" 0
  if grep -qE '^issue (create|comment|close) ' "$gh_state/log"; then
    fail "green run with no open issue must not touch issues"
  fi
fi

if [ "$failures" -ne 0 ]; then
  echo "$failures guard test(s) failed."
  exit 1
fi
echo "All guard tests passed."
