#!/usr/bin/env bash
# Tests check-private.sh, check-names.sh, check-addresses.sh, rust-part.sh, install-webkit.sh
# browser-parts.py and what-changed.sh in throwaway folders. It never reads the real word list.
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
  mkdir -p "$repo/scripts" "$repo/docs/mockups" "$repo/crates/core/src" "$repo/web/src" "$repo/online/src"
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
  echo "// Clean." >"$repo/online/src/worker.ts"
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

for folder in crates web online; do
  new_repo
  mv "$repo/$folder" "$repo/elsewhere"
  names
  expect "without $folder/ it can't say that all is well" 2 "Could not search $folder/."
done

new_repo
put online/src/worker.ts "// Wobble"
names
expect "name in the online copy" 1 "online/src/worker.ts:1:// Wobble"

new_repo
for folder in node_modules .wrangler; do
  mkdir -p "$repo/online/$folder/snork"
  put "online/$folder/snork/a.js" "// Wobble"
done
names
expect "online packages and wrangler state are not ours" 0

new_repo
put online/wrangler.jsonc 'https://example.workers.dev'
names
expect "workers.dev address in online is refused" 1 'online/wrangler.jsonc:1:https://example.workers.dev'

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

# --- web addresses in built programs

addr_repo() {
  cases=$((cases + 1))
  repo="$tmp/case$cases/repo"
  mkdir -p "$repo/scripts" "$repo/docs" "$repo/bin" \
    "$repo/web/dist/assets" \
    "$repo/Nonlinear.app/Contents/MacOS" \
    "$repo/Nonlinear.app/Contents/Resources"
  if [ -f "$scripts/check-addresses.sh" ]; then
    cp "$scripts/check-addresses.sh" "$repo/scripts/"
  fi
  if [ -f "$scripts/tlds-alpha-by-domain.txt" ]; then
    cp "$scripts/tlds-alpha-by-domain.txt" "$repo/scripts/"
  fi
  cat >"$repo/docs/addresses.txt" <<'LIST'
# Made-up list for tests
http://127.0.0.1:* | local server on this computer
https://allowed.example/ok | only text, never called
https://app.example | only text, never called
https://docs.example/* | only text, never called
https://font.example/ofl | only text, never called
LIST
  printf '\x00\x01binary\x00http://127.0.0.1:47321\x00https://allowed.example/ok\x00' \
    >"$repo/bin/server"
  printf '\x00\x02binary\x00http://127.0.0.1:47321\x00' \
    >"$repo/bin/non"
  printf '\x00\x03binary\x00https://app.example\x00' \
    >"$repo/bin/carrier"
  printf '<!doctype html><script src="/assets/app.js"></script>\n' \
    >"$repo/web/dist/index.html"
  printf 'const u = "https://docs.example/page";\n' \
    >"$repo/web/dist/assets/app.js"
  python3 -c '
import sys
open(sys.argv[1], "wb").write(b"\x00\x01\x00\x00" + "https://font.example/ofl".encode("utf-16-be") + b"\x00\x00")
' "$repo/web/dist/assets/font.ttf"
  printf '\x00\x04app\x00http://127.0.0.1:47321\x00' \
    >"$repo/Nonlinear.app/Contents/MacOS/nonlinear-app"
  printf 'plain text\n' \
    >"$repo/Nonlinear.app/Contents/Resources/info.txt"
}

check_addr() { run check-addresses.sh "$@"; }

all_targets=(bin/server bin/non bin/carrier web/dist Nonlinear.app)

addr_repo
check_addr "${all_targets[@]}"
expect "clean built programs pass the address check" 0

# A made-up address in each kind of built program is found.
addr_repo
printf '\x00https://unlisted-server.example/x\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "unlisted address in server binary" 1 "bin/server: https://unlisted-server.example/x"
grep -qF "docs/addresses.txt" <<<"$out" || fail "missing guidance on unlisted address"

addr_repo
printf '\x00http://unlisted-non.example/y\x00' >>"$repo/bin/non"
check_addr "${all_targets[@]}"
expect "unlisted address in non binary" 1 "bin/non: http://unlisted-non.example/y"

addr_repo
printf '\x00wss://unlisted-carrier.example/z\x00' >>"$repo/bin/carrier"
check_addr "${all_targets[@]}"
expect "unlisted address in carrier binary" 1 "bin/carrier: wss://unlisted-carrier.example/z"

addr_repo
printf 'const s = "ws://unlisted-page.example/live";\n' >>"$repo/web/dist/assets/app.js"
check_addr "${all_targets[@]}"
expect "unlisted address in built web page" 1 "web/dist/assets/app.js: ws://unlisted-page.example/live"

addr_repo
printf '\x00https://unlisted-app.example/ping\x00' >>"$repo/Nonlinear.app/Contents/MacOS/nonlinear-app"
check_addr "${all_targets[@]}"
expect "unlisted address in app bundle" 1 \
  "Nonlinear.app/Contents/MacOS/nonlinear-app: https://unlisted-app.example/ping"

# Wide text (UTF-16LE and UTF-16BE) is found too.
addr_repo
python3 -c '
import sys
with open(sys.argv[1], "ab") as f:
    f.write(b"\x00\x00" + "https://wide-le.example/a".encode("utf-16-le") + b"\x00\x00")
' "$repo/bin/server"
check_addr "${all_targets[@]}"
expect "unlisted UTF-16LE address in binary" 1 "bin/server: https://wide-le.example/a"

addr_repo
python3 -c '
import sys
with open(sys.argv[1], "ab") as f:
    f.write(b"\x00\x00" + "https://wide-be.example/b".encode("utf-16-be") + b"\x00\x00")
' "$repo/web/dist/assets/font.ttf"
check_addr "${all_targets[@]}"
expect "unlisted UTF-16BE address in font" 1 "web/dist/assets/font.ttf: https://wide-be.example/b"

# Back-to-back URLs without a separator still catch the second one.
addr_repo
printf '\x00https://allowed.example/okhttps://sneaky.example/x\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "back-to-back unlisted URL after a listed one" 1 "bin/server: https://sneaky.example/x"

# Narrow pattern does not match a spoofed host or userinfo.
addr_repo
printf 'const a = "https://docs.example.evil.test/x";\n' >>"$repo/web/dist/assets/app.js"
check_addr "${all_targets[@]}"
expect "pattern does not match another host" 1 "web/dist/assets/app.js: https://docs.example.evil.test/x"

addr_repo
printf 'const a = "https://docs.example.Evil.com/x";\n' >>"$repo/web/dist/assets/app.js"
check_addr "${all_targets[@]}"
expect "mixed-case spoofed host is still caught" 1 "web/dist/assets/app.js: https://docs.example.Evil.com/x"

addr_repo
printf 'const a = "https://docs.example@evil.test/x";\n' >>"$repo/web/dist/assets/app.js"
check_addr "${all_targets[@]}"
expect "pattern does not match userinfo spoof" 1 "web/dist/assets/app.js: https://docs.example@evil.test/x"

# Glued binary literals (unbalanced paren, TLD+Word, bare scheme+word) behave cleanly.
addr_repo
printf '\x00https://app.example.This carrier\x00https://allowed.example/ok)Trailing\x00https://AcceptedConflictGone\x00' \
  >>"$repo/bin/carrier"
check_addr "${all_targets[@]}"
expect "glued binary literals around listed addresses pass" 0

addr_repo
printf 'https://known.com | only text, never called\n' >>"$repo/docs/addresses.txt"
printf '\x00https://known.comDay\x00https://known.com.Cloud\x00' >>"$repo/bin/server"
check_addr bin/server
expect "a word after a listed host in a binary is trimmed" 0
put lib.rs 'const URL: &str = "https://known.com.Cloud";'
put page.html '<a href="https://known.com.Cloud">Link</a>'
check_addr --source lib.rs page.html
expect "a mixed-case ending in Rust stays on the host" 1 "lib.rs: https://known.com.Cloud"
expect "a mixed-case ending in source HTML stays on the host" 1 "page.html: https://known.com.Cloud"

# Listed bare host name passes; unlisted bare host name is found.
addr_repo
printf '\x00call api.unlisted-host.com now\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "unlisted bare host name in binary" 1 "bin/server: api.unlisted-host.com"
printf 'api.unlisted-host.com | only text, never called\n' >>"$repo/docs/addresses.txt"
check_addr "${all_targets[@]}"
expect "listed bare host name passes" 0

# Scheme and host matching is case-insensitive.
addr_repo
printf '\x00HTTPS://ALLOWED.EXAMPLE/ok\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "listed address in uppercase host passes" 0

# Unused lines in the list stay quiet by default, and print a hint with --all.
addr_repo
printf 'https://stale.example/old | only text, never called\n' >>"$repo/docs/addresses.txt"
check_addr "${all_targets[@]}"
expect "unused list entry stays quiet without --all" 0
check_addr --all "${all_targets[@]}"
expect "unused list entry is a hint with --all" 0 "  https://stale.example/old"

# C1: http://dummy.test* matches glued .rodata suffixes without letting another host through,
# and a tampered 122,784-byte dictionary prefix is not skipped.
addr_repo
printf 'http://dummy.test* | only text, never called\n' >>"$repo/docs/addresses.txt"
printf '\x00http://dummy.testcalled\x00http://dummy.testdummyhttpswswssftp/-assertion\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "trailing star after concrete TLD matches glued library bytes" 0
printf '\x00http://dummy.test.evil.com/x\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "trailing star after concrete TLD rejects another host" 1 "bin/server: http://dummy.test.evil.com/x"

addr_repo
python3 -c '
import sys
blob = bytearray(b"timedownlifeleftback" + b"a" * (122784 - 20))
payload = b"\x00https://tampered-dict.example/ping\x00"
blob[100:100+len(payload)] = payload
with open(sys.argv[1], "ab") as f:
    f.write(b"\x00" + bytes(blob) + b"\x00")
' "$repo/bin/server"
check_addr "${all_targets[@]}"
expect "tampered brotli dictionary bytes are not skipped" 1 "bin/server: https://tampered-dict.example/ping"

# I1: binary noise from adjacent literals and 2-letter bare hosts is ignored,
# while real TLDs, reserved names, localhost, IPs, and unknown TLDs in source still count.
addr_repo
printf '\x00http://keys.json\x00http://keys.json/pullsrepositories/repos/bearerat=This\x00http://bearer.DS_Store._.non-save-a\x00http://bearersrc.len()\x00http://git.//usr/bin/git\x00JT.ai\x00or undo a change.Example:\x00Use that one instead.AI\x00first.api-iGET--hostnamegithub.com\x00' \
  >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "binary non-TLD scheme noise and short bare names are ignored" 0

addr_repo
printf '\x00https://unlisted.dev/x\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "real TLD in binary is caught" 1 "bin/server: https://unlisted.dev/x"
grep -qF "next string" <<<"$out" || fail "missing neighboring-string guidance on unlisted address"

addr_repo
printf '\x00http://unlisted.local/x\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "reserved TLD in binary is caught" 1 "bin/server: http://unlisted.local/x"

addr_repo
printf '\x00http://203.0.113.9/x\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "IPv4 URL in binary is caught" 1 "bin/server: http://203.0.113.9/x"

addr_repo
printf '\x00http://[2001:db8::7]/x\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "IPv6 URL in binary is caught" 1 "bin/server: http://[2001:db8::7]/x"

addr_repo
printf '\x00http://localhost:9999/x\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "localhost URL in binary is caught" 1 "bin/server: http://localhost:9999/x"

# I2.1: what a * captures is re-scanned for another host, IP:port, or non-linked api.github.com paths.
addr_repo
printf 'https://api.github.com/* | github api prefix\n' >>"$repo/docs/addresses.txt"
printf '\x00https://api.github.com/HTTP/GITHUB_TOKENrate_limituser/reposcrash\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "glued gh.rs bytes after api.github.com/ still pass" 0

printf '\x00https://api.github.com/user/emails\x00' >>"$repo/bin/server"
check_addr bin/server
expect "api.github.com user path is caught despite star" 1 \
  "bin/server: https://api.github.com/user/emails"

addr_repo
printf 'https://api.github.com/* | github api prefix\n' >>"$repo/docs/addresses.txt"
printf '\x00https://api.github.com/repos/someone/nonlinear/releases/latest\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "api.github.com releases path is caught despite star" 1 \
  "bin/server: https://api.github.com/repos/someone/nonlinear/releases/latest"

addr_repo
printf 'https://api.github.com/* | github api prefix\n' >>"$repo/docs/addresses.txt"
printf '\x00https://api.github.com/repos/someone/nonlinear/issues\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "api.github.com repos path is caught despite star" 1 \
  "bin/server: https://api.github.com/repos/someone/nonlinear/issues"

addr_repo
printf 'https://api.github.com/* | github api prefix\n' >>"$repo/docs/addresses.txt"
printf '\x00https://api.github.com/HTTP/latesttelemetry.makers.com\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "another host hidden inside api.github.com star tail is caught" 1 \
  "bin/server: https://api.github.com/HTTP/latesttelemetry.makers.com"

addr_repo
printf '\x00https://docs.example/pagetelemetry.makers.com\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "another host hidden inside any star tail is caught" 1 \
  "bin/server: https://docs.example/pagetelemetry.makers.com"

addr_repo
printf '\x00https://docs.example/page203.0.113.9:443\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "IP with port hidden inside a star tail is caught" 1 \
  "bin/server: https://docs.example/page203.0.113.9:443"

# I2.2: a host starting with a dot or placeholder behind :// counts.
addr_repo
printf '\x00https://.ingest.makers.com/v1\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "leading-dot host behind scheme is caught" 1 "bin/server: https://*.ingest.makers.com/v1"

addr_repo
printf '\x00\x08https://\xc0\x15.ingest.makers.com/v1\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "Rust format placeholder host behind scheme is caught" 1 "bin/server: https://*.ingest.makers.com/v1"

addr_repo
printf '\x00\x15.ingest.makers.com/v1\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "split leading-dot bare host in binary is caught" 1 "bin/server: ingest.makers.com"

# I2.3: bare IPv4 with port counts, except 127.0.0.1 and 0.0.0.0.
addr_repo
printf '\x00127.0.0.1:47321\x000.0.0.0:8080\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "loopback and zero IP with port are ignored" 0
printf '\x00203.0.113.9:443\x00' >>"$repo/bin/server"
check_addr "${all_targets[@]}"
expect "non-local IPv4 with port is caught" 1 "bin/server: 203.0.113.9:443"
printf '203.0.113.9:443 | only text, never called\n' >>"$repo/docs/addresses.txt"
check_addr "${all_targets[@]}"
expect "listed IPv4 with port passes" 0

# I2.4: --source scans quoted strings in our own source, skips comments/tests/gallery/wire,
# and catches unknown domain-like TLDs; crates/app/pages skips licenses.html.
addr_repo
mkdir -p "$repo/crates/server/src/tests" "$repo/crates/app/pages" \
  "$repo/web/src/gallery" "$repo/web/src/wire"
cat >"$repo/crates/server/src/lib.rs" <<'RS'
// https://comment-only.example and comment-host.com
/* block https://block-comment.example */
fn ok() {
    let _ = self.ai;
    let _ = "Nonlinear.app/Contents/MacOS/non";
    let _ = "https://allowed.example/ok";
}
#[cfg(test)]
mod tests {
    const IGNORED: &str = "https://in-unit-test.example";
    const IGNORED_HOST: &str = "unit-test.makers.com";
}
RS
printf 'const S: &str = "https://in-tests-file.example";\n' >"$repo/crates/server/src/a_tests.rs"
printf 'const S: &str = "https://in-testing.example";\n' >"$repo/crates/server/src/testing.rs"
printf 'const S: &str = "https://in-tests-dir.example";\n' >"$repo/crates/server/src/tests/a.rs"
printf 'export const a = "https://in-gallery.example";\n' >"$repo/web/src/gallery/a.tsx"
printf '// This file was generated by [ts-rs](https://github.com/Aleph-Alpha/ts-rs).\n' >"$repo/web/src/wire/A.ts"
printf 'const r = /don'\''t/; export const ok = r.test("x");\n' >"$repo/web/src/main.ts"
printf 'export const t = "https://in-vitest.example";\n' >"$repo/web/src/main.test.ts"
printf '<html><a href="https://unlisted-license.example">MIT</a></html>\n' >"$repo/crates/app/pages/licenses.html"
printf '<html><p>Clean page</p></html>\n' >"$repo/crates/app/pages/problem.html"
check_addr crates/app/pages --source crates/server/src web/src
expect "clean source and app pages pass (ignoring comments, tests, gallery, wire, licenses)" 0

printf 'fn leak() { let _ = "telemetry.makers.com"; }\n' >>"$repo/crates/server/src/lib.rs"
check_addr --source crates/server/src
expect "quoted bare host in Rust source is caught" 1 "crates/server/src/lib.rs: telemetry.makers.com"

addr_repo
for note in '// #[cfg(test)]' '/* /* nested */ #[cfg(test)] */' \
  'const NOTE: &str = "#[cfg(test)]";' 'const NOTE: &str = r#"a " #[cfg(test)]"#;'; do
  put lib.rs "$note
fn live() { let _ = \"https://live.example\"; }"
  check_addr --source lib.rs
  expect "a test attribute in $note leaves the function in the check" 1 "lib.rs: https://live.example"
done

addr_repo
mkdir -p "$repo/crates/server/src"
printf 'fn leak() { let _ = r#"https://ping.customtld/v1"#; }\n' >"$repo/crates/server/src/lib.rs"
check_addr --source crates/server/src
expect "unknown domain-like TLD in Rust source is caught" 1 "crates/server/src/lib.rs: https://ping.customtld/v1"

addr_repo
mkdir -p "$repo/crates/server/src"
printf 'fn leak(r: &str) { let _ = format!("https://{r}.ingest.makers.com/v1"); }\n' >"$repo/crates/server/src/lib.rs"
check_addr --source crates/server/src
expect "format template host in Rust source is caught" 1 "crates/server/src/lib.rs: https://{r}.ingest.makers.com/v1"

addr_repo
mkdir -p "$repo/crates/app/pages"
printf '<html><a href="https://unlisted-license.example">MIT</a></html>\n' >"$repo/crates/app/pages/licenses.html"
printf '<html><a href="https://sneaky-page.example/x">x</a></html>\n' >"$repo/crates/app/pages/problem.html"
check_addr crates/app/pages
expect "unlisted address in crates/app/pages/problem.html is caught" 1 \
  "crates/app/pages/problem.html: https://sneaky-page.example/x"
if grep -qF "licenses.html" <<<"$out"; then
  fail "crates/app/pages/licenses.html should have been skipped"
fi

# Minor 3: host * blocks ? and # spoofs, and *.co.uk is refused as too broad.
addr_repo
printf 'https://*.example.com/* | only text, never called\n' >>"$repo/docs/addresses.txt"
printf 'const ok = "https://sub.example.com/a";\n' >>"$repo/web/dist/assets/app.js"
check_addr "${all_targets[@]}"
expect "narrow subdomain wildcard passes" 0
printf 'const bad = "https://evil.dev?.example.com/a";\n' >>"$repo/web/dist/assets/app.js"
check_addr "${all_targets[@]}"
expect "host star does not match query spoof" 1 "web/dist/assets/app.js: https://evil.dev?.example.com/a"

addr_repo
printf 'https://*.example.com/* | only text, never called\n' >>"$repo/docs/addresses.txt"
printf 'const bad = "https://evil.dev#.example.com/a";\n' >>"$repo/web/dist/assets/app.js"
check_addr "${all_targets[@]}"
expect "host star does not match fragment spoof" 1 "web/dist/assets/app.js: https://evil.dev#.example.com/a"

addr_repo
printf 'https://*.co.uk | too broad\n' >>"$repo/docs/addresses.txt"
check_addr "${all_targets[@]}"
expect "two-label public suffix wildcard is refused" 2 "docs/addresses.txt:7: pattern is too broad: https://*.co.uk"

# Minor 4: web pages catch //cdn.host.com/x, `https://${r}.host.com`, and quoted .dev/.app/.io/.co.
addr_repo
printf 'const x = "//cdn.host.com/x";\n' >>"$repo/web/dist/assets/app.js"
check_addr "${all_targets[@]}"
expect "scheme-relative URL in JS is caught" 1 "web/dist/assets/app.js: //cdn.host.com/x"

addr_repo
printf '<script src="//cdn.host.com/y"></script>\n' >>"$repo/web/dist/index.html"
check_addr "${all_targets[@]}"
expect "scheme-relative URL in HTML is caught" 1 "web/dist/index.html: //cdn.host.com/y"

addr_repo
printf 'body { background: url(//cdn.host.com/bg.png); }\n' >"$repo/web/dist/assets/style.css"
check_addr "${all_targets[@]}"
expect "scheme-relative URL in CSS is caught" 1 "web/dist/assets/style.css: //cdn.host.com/bg.png"

addr_repo
printf '<svg><image href="//cdn.host.com/i.png"/></svg>\n' >"$repo/web/dist/assets/icon.svg"
check_addr "${all_targets[@]}"
expect "scheme-relative URL in SVG is caught" 1 "web/dist/assets/icon.svg: //cdn.host.com/i.png"

addr_repo
printf '%s\n' "const f = (r) => \`https://\${r}.host.com/v1\`;" >>"$repo/web/dist/assets/app.js"
check_addr "${all_targets[@]}"
expect "JS template host URL is caught" 1 "web/dist/assets/app.js: https://\${r}.host.com/v1"

# A text inside a text: the inner one doesn't end the outer one, and nothing behind it is lost.
mkdir -p "$tmp/nested"
cat >"$tmp/nested/in-a-text.ts" <<'TS'
export const a = (ok: boolean) => `a ${ok ? `https://telemetry.makers.io/v1` : `b`}`
TS
cat >"$tmp/nested/deeper.ts" <<'TS'
export const a = (all: string[]) => `a ${all.map((one) => { return `b ${one ? `https://telemetry.makers.io/v1` : '}'}` }).join()} c`
TS
cat >"$tmp/nested/behind.ts" <<'TS'
export const a = (ok: boolean) => `a ${ok ? `it's {` : { b: `b` }.b}`
export const b = 'https://telemetry.makers.io/v1'
TS
cat >"$tmp/nested/around.ts" <<'TS'
export const a = (ok: boolean) => `https://telemetry.makers.io/v1 ${ok ? `b` : ''}`
TS
for text in in-a-text deeper behind around; do
  addr_repo
  mkdir -p "$repo/web/src"
  cp "$tmp/nested/$text.ts" "$repo/web/src/main.ts"
  check_addr --source web/src
  expect "an address with a text inside a text is caught: $text" 1 "web/src/main.ts: https://telemetry.makers.io/v1"
done
addr_repo
printf '%s\n' 'const f = (ok) => `${ok ? `api.makers.io` : ``}`;' >>"$repo/web/dist/assets/app.js"
check_addr "${all_targets[@]}"
expect "a bare host in a text inside a text is caught" 1 "web/dist/assets/app.js: api.makers.io"
addr_repo
mkdir -p "$repo/web/src"
cat >"$repo/web/src/main.ts" <<'TS'
// It's a `text that never ends, about https://in-a-comment.example
export const a = (ok: boolean) => `a ${ok ? `b` : `c`}` // https://in-a-comment.example
/* `${ https://in-a-comment.example */
export const b = (n: number) => `${n / 2} ${ /[`"{]/.test('x') } ${{ n }.n}`
// https://in-a-comment.example
TS
check_addr --source web/src
expect "comments beside a text inside a text are still left out" 0

for host in api.makers.dev ping.makers.app data.makers.io hit.makers.co; do
  addr_repo
  printf 'const h = "%s";\n' "$host" >>"$repo/web/dist/assets/app.js"
  check_addr "${all_targets[@]}"
  expect "quoted $host in web page is caught" 1 "web/dist/assets/app.js: $host"
done

addr_repo
printf '// see //ignored-comment.com/x\nconst o = e.dev + t.app + n.io + r.co;\n' >>"$repo/web/dist/assets/app.js"
check_addr "${all_targets[@]}"
expect "JS comments and short property accesses do not false-positive" 0

# N2: full IANA TLD list catches uncommon real TLDs in binaries, and refuses a missing TLD file.
for url in \
  "https://dns.google/dns-query" \
  "https://aka.ms/x" \
  "https://pki.goog/x" \
  "https://a.b.engineering/x"
do
  addr_repo
  printf '\x00%s\x00' "$url" >>"$repo/bin/server"
  check_addr "${all_targets[@]}"
  expect "full IANA TLD list catches $url" 1 "bin/server: $url"
done

addr_repo
rm -f "$repo/scripts/tlds-alpha-by-domain.txt"
check_addr "${all_targets[@]}"
expect "missing IANA TLD list is an error" 2 "Cannot read the TLD list: scripts/tlds-alpha-by-domain.txt"

# Minor 1 & Minor 2: one word with .app, JS module specifiers after from/import/require,
# and web/src/.../made-up are not flagged in --source; real URLs and non-import strings still are.
addr_repo
mkdir -p "$repo/crates/app/src" "$repo/web/src/screens/shell/made-up"
cat >"$repo/crates/app/src/lib.rs" <<'RS'
fn msg() {
    let _ = "Quit Nonlinear.app first";
    let _ = "Terminal.app";
}
RS
cat >"$repo/web/src/main.ts" <<'TS'
import Color from 'colorjs.io/fn';
export { x } from "pkg.dev/sub";
const a = import('colorjs.io/fn');
const b = require("colorjs.io/fn");
const c = t("settings.app");
TS
printf 'export const demo = "https://example.com/a-page";\n' \
  >"$repo/web/src/screens/shell/made-up/screens.tsx"
check_addr --source crates/app/src web/src
expect "single-word .app, JS imports, and made-up folder pass in --source" 0

addr_repo
mkdir -p "$repo/web/src"
printf 'const m = import("https://evil.com/x.js");\n' >"$repo/web/src/main.ts"
check_addr --source web/src
expect "URL inside dynamic import() is still caught" 1 "web/src/main.ts: https://evil.com/x.js"

addr_repo
mkdir -p "$repo/web/src"
printf 'import x from "https://evil.com/x.js";\n' >"$repo/web/src/main.ts"
check_addr --source web/src
expect "URL after from is still caught" 1 "web/src/main.ts: https://evil.com/x.js"

addr_repo
mkdir -p "$repo/web/src"
printf 'const host = "colorjs.io/fn";\n' >"$repo/web/src/main.ts"
check_addr --source web/src
expect "non-import quoted bare host is still caught" 1 "web/src/main.ts: colorjs.io"

addr_repo
mkdir -p "$repo/crates/app/src"
printf 'fn leak() { let _ = "https://nonlinear.app/x"; }\n' >"$repo/crates/app/src/lib.rs"
check_addr --source crates/app/src
expect "scheme URL with .app is still caught" 1 "crates/app/src/lib.rs: https://nonlinear.app/x"

# Minor 3: --skip skips test-only crate folders while crates/*/src catches new crates.
addr_repo
mkdir -p "$repo/crates/carry-kit/src" "$repo/crates/newcrate/src"
printf 'const TEST: &str = "https://app.example.net";\n' >"$repo/crates/carry-kit/src/lib.rs"
printf 'const OK: &str = "https://allowed.example/ok";\n' >"$repo/crates/newcrate/src/lib.rs"
check_addr --skip crates/carry-kit/src --source crates/carry-kit/src crates/newcrate/src
expect "--skip skips test-only crate folder" 0
printf 'const LEAK: &str = "https://new-crate-leak.example/x";\n' >>"$repo/crates/newcrate/src/lib.rs"
check_addr --skip crates/carry-kit/src --source crates/carry-kit/src crates/newcrate/src
expect "new crate beside skipped crate is still checked" 1 \
  "crates/newcrate/src/lib.rs: https://new-crate-leak.example/x"
check_addr --skip crates/carry-kit/src --source crates/carry-kit/src
expect "a check that has nothing left to look at doesn't pass" 2 "Nothing to check. --skip excludes every target."

# Minor 2: empty file and unreadable subfolder inside a target are refused (exit 2).
addr_repo
: >"$repo/bin/empty-file"
check_addr bin/empty-file
expect "empty target file is an error" 2 "Target file is empty: bin/empty-file"

addr_repo
mkdir -p "$repo/web/dist/secret"
printf 'const s = "https://hidden-in-dir.example/x";\n' >"$repo/web/dist/secret/a.js"
chmod 000 "$repo/web/dist/secret"
if [ ! -r "$repo/web/dist/secret" ]; then
  check_addr web/dist
  expect "unreadable subfolder inside target is an error" 2 "Cannot read target: web/dist/secret"
fi
chmod 755 "$repo/web/dist/secret"

# Malformed list lines are refused (exit 2).
addr_repo
printf 'https://no-reason.example\n' >>"$repo/docs/addresses.txt"
check_addr "${all_targets[@]}"
expect "line without a reason is refused" 2 "docs/addresses.txt:7: missing reason (write: <address> | <reason>)"

addr_repo
printf 'https://empty-reason.example |   \n' >>"$repo/docs/addresses.txt"
check_addr "${all_targets[@]}"
expect "line with blank reason is refused" 2 "docs/addresses.txt:7: missing reason (write: <address> | <reason>)"

addr_repo
printf 'https://dash-reason.example | ---\n' >>"$repo/docs/addresses.txt"
check_addr "${all_targets[@]}"
expect "line with punctuation-only reason is refused" 2 "docs/addresses.txt:7: missing reason (write: <address> | <reason>)"

addr_repo
printf 'https://* | too broad\n' >>"$repo/docs/addresses.txt"
check_addr "${all_targets[@]}"
expect "overly broad wildcard is refused" 2 "docs/addresses.txt:7: pattern is too broad: https://*"

addr_repo
printf 'https://allowed.example/ok | duplicate\n' >>"$repo/docs/addresses.txt"
check_addr "${all_targets[@]}"
expect "duplicate entry is refused" 2 "docs/addresses.txt:7: duplicate entry: https://allowed.example/ok"

addr_repo
rm "$repo/docs/addresses.txt"
check_addr "${all_targets[@]}"
expect "missing address list is an error" 2 "Cannot read the address list: docs/addresses.txt"

# Missing, empty, or unreadable targets are errors, never a silent yes.
addr_repo
check_addr
expect "no targets given is an error" 2 "Usage: check-addresses.sh [--list FILE] [--all] [--skip PATH]... [PROGRAM_OR_FOLDER...] [--source SOURCE_FILE_OR_FOLDER...]"

addr_repo
check_addr no-such-program
expect "missing file is an error" 2 "Cannot read target: no-such-program"

addr_repo
check_addr bin/server no-such-program
expect "missing second target is an error" 2 "Cannot read target: no-such-program"

addr_repo
ln -s "$tmp/nowhere" "$repo/bin/broken-link"
check_addr bin/broken-link
expect "broken symlink target is an error" 2 "Cannot read target: bin/broken-link"

addr_repo
mkdir "$repo/empty-dir"
check_addr empty-dir
expect "empty folder target is an error" 2 "No files found under: empty-dir"

addr_repo
chmod 000 "$repo/bin/server"
if [ ! -r "$repo/bin/server" ]; then
  check_addr bin/server
  expect "unreadable file target is an error" 2 "Cannot read target: bin/server"
fi
chmod 644 "$repo/bin/server"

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
  for crate in app carrier carry-kit core import linear non proof server wire; do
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
  if ! grep -qF "scripts/rust-part.sh \"\${{ matrix.part }}\"" "$wf"; then
    status=1; out="$wf"
    fail "$wf must call scripts/rust-part.sh"
  fi
done

night="$root/.github/workflows/night.yml"
for wf in "$root/.github/workflows/ci.yml" "$root/.github/workflows/try.yml" "$night"; do
  bad_uses="$(grep -E '^[[:space:]]*-?[[:space:]]*uses:' "$wf" | grep -vE '@[0-9a-f]{40}([[:space:]]|#|$)' || true)"
  if [ -n "$bad_uses" ]; then
    status=1; out="$bad_uses"
    fail "$wf must pin every action to a 40-hex commit SHA"
  fi
done

if ! grep -qx 'permissions:' "$night" || ! grep -qx '  contents: read' "$night" ||
   grep -Eq ':[^[:alnum:]]*write|^[[:space:]]+permissions:' "$night"; then
  status=1; out="$night"
  fail "Give Night only read access to the repository"
fi

# Read continued lines together so both names in a pair are checked.
# shellcheck disable=SC2162
while read command _ crate target names; do
  [ "$command" = run ] || continue
  file="$root/crates/$crate/tests/$target"
  status=1; out="$file.rs"
  grep -qF '#[test]' "$file.rs" || fail "Check the test program $target in scripts/night.sh"
  for name in $names; do
    [ "$name" != --ignored ] || continue
    source="$file.rs"
    if [[ "$name" == *::* ]]; then source="$file/${name%%::*}.rs"; fi
    grep -qF "fn ${name##*::}(" "$source" || fail "Check the test $name in scripts/night.sh"
  done
done < "$scripts/night.sh"

# Cargo exits successfully when a filter matches nothing.
printf '%s\n' '#!/bin/sh' 'echo "test result: ok. 0 passed; 0 failed"' >"$tmp/cargo"
chmod +x "$tmp/cargo"
status=0
out="$(PATH="$tmp:$PATH" "$scripts/night.sh" chats 1 2>&1)" || status=$?
[ "$status" -eq 1 ] || fail "Night must fail when no test ran"

ci="$root/.github/workflows/ci.yml"
if ! grep -qF "always() && (needs.guards.result != 'success' || needs.guards.outputs.no_linux != 'true')" "$ci" ||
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

  # The Mac jobs share the browser steps in ci.yml. Only Linux uses these packages.
  out="$(sed -n '/^  browser:/,/^  [a-z_]*:/p' "$wf")"
  pin="$(sed -n 's/.*actions\/cache\/restore@\([a-f0-9]*\).*/\1/p' "$ci" | tail -1)"
  before="${out%%../scripts/install-webkit.sh*}"
  after="${out#*../scripts/install-webkit.sh}"
  if ! grep -qF "actions/cache/restore@$pin" <<<"$before" ||
     ! grep -qF "if: runner.os == 'Linux'" <<<"$before" ||
     ! grep -qF "\$ImageVersion" <<<"$before" ||
     ! grep -qF 'playwright/package.json' <<<"$before" ||
     ! grep -qF 'restore-keys: webkit-debs-' <<<"$before" ||
     ! grep -qF "path: \${{ runner.temp }}/webkit-debs" <<<"$before"; then
    fail "$wf must look for this image and Playwright's packages, then older ones"
  fi
  if [ "$wf" = "$ci" ]; then
    if ! grep -qF "actions/cache/save@$pin" <<<"$after" ||
       ! grep -qF "runner.os == 'Linux' && github.event_name == 'push' && github.ref == 'refs/heads/main' && env.SHARD == '1' && steps.packages.outputs.cache-hit != 'true'" <<<"$after" ||
       ! grep -qF "key: \${{ steps.packages.outputs.cache-primary-key }}" <<<"$after" ||
       ! grep -qF "path: \${{ runner.temp }}/webkit-debs" <<<"$after"; then
      fail "Only one Linux part on main should save missing packages after the install"
    fi
  elif grep -qF 'actions/cache/save@' <<<"$out"; then
    fail "A try must never save packages"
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
[ -z "$NONLINEAR_FIRST_START" ] || exit 0
n=0
[ -f "$WEBKIT_COUNT" ] && n="$(cat "$WEBKIT_COUNT")"
n=$((n + 1))
printf '%s\n' "$n" >"$WEBKIT_COUNT"
if [ "$n" -eq 1 ]; then
  sleep 30
fi
EOF
  chmod +x "$webkit_dir/flaky.sh"
  # As in stand_in, let the Mac check the new script before the two seconds start.
  NONLINEAR_FIRST_START=1 "$webkit_dir/flaky.sh"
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

  # Installation can fail before the download starts.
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
  grep -qxF "Could not install WebKit after 3 tries (30 seconds each). The browser tests have not run." <<<"$out" ||
    fail "Explain that WebKit could not be installed before the browser tests"

  # A runner of our own. Give the installer only our paths, even on a real Linux runner.
  runner="$webkit_dir/runner"
  bin="$runner/bin"
  mkdir -p "$bin" "$runner/web" "$runner/archives/partial"
  sed -e "s|/var/cache/apt/archives|$runner/archives|g" \
      -e "s|/etc/apt/apt-mirrors.txt|$runner/mirrors|g" \
      -e "s|sudo |$bin/sudo |g" -e "s|npx playwright|$bin/npx playwright|g" \
      "$scripts/install-webkit.sh" >"$bin/install-webkit.sh"
  cat >"$bin/sudo" <<'EOF'
#!/usr/bin/env bash
set -eu
echo "$*" >>"$RUNNER_TEMP/calls"
case "$1" in
  systemd-run)
    if [ "${CANNOT_START:-}" = 1 ]; then exit 1; fi
    unset PLAYWRIGHT_BROWSERS_PATH XDG_CACHE_HOME
    shift
    while [ "$1" != -- ]; do
      case "$1" in
        --setenv=PLAYWRIGHT_BROWSERS_PATH=*|--setenv=XDG_CACHE_HOME=*) export "${1#--setenv=}" ;;
        --property=RuntimeMaxSec=*) seconds=${1##*=} ;;
        --property=TimeoutStopSec=*) grace=${1##*=} ;;
      esac
      shift
    done
    shift
    # sudo does not have the PATH that setup-node gave the runner.
    [ "$1" = /bin/bash ] || exit 1
    # The Mac has no systemd. Where available, use a real timer for the hang.
    if command -v timeout >/dev/null; then
      export HANG=1
      exec timeout -k "$grace" "$seconds" "$@"
    fi
    exec "$@" ;;
  # Fail on the first repair and succeed on the next.
  dpkg) test -f "$RUNNER_TEMP/archives/second.deb" ;;
  apt-get) shift; exec "$RUNNER_TEMP/bin/apt-get" "$@" ;;
  mkdir) [ "$3" = "$RUNNER_TEMP/archives/partial" ]; exec mkdir -p "$3" ;;
  install)
    [ "$2" = -p ]
    while [ "$1" != -t ]; do shift; done
    dest=$2; shift 2
    [ "$dest" = "$RUNNER_TEMP/archives/partial" ]
    exec cp -p "$@" "$dest/" ;;
  sed)
    [ "${!#}" = "$RUNNER_TEMP/mirrors" ]
    shift 2
    sed "$@" >"$RUNNER_TEMP/new"
    mv "$RUNNER_TEMP/new" "$RUNNER_TEMP/mirrors" ;;
  *) exit 1 ;;
esac
EOF
  cat >"$bin/npx" <<'EOF'
#!/usr/bin/env bash
echo "$*" >>"$RUNNER_TEMP/calls"
[ "$RUNNER_ENVIRONMENT" = github-hosted ] && [ "$RUNNER_OS" = Linux ] || exit 0
[ "$*" = 'playwright install --with-deps webkit' ] || exit 1
echo "paths ${PLAYWRIGHT_BROWSERS_PATH:-} ${XDG_CACHE_HOME:-}" >>"$RUNNER_TEMP/calls"
exec "$RUNNER_TEMP/bin/apt-get" install
EOF
  cat >"$bin/apt-get" <<'EOF'
#!/usr/bin/env bash
set -eu
[ -z "${NONLINEAR_FIRST_START:-}" ] || exit 0
cd "$RUNNER_TEMP"
if [ "$*" = 'install --fix-broken --no-remove -y' ]; then exit 0; fi
grep 'priority:1$' mirrors >>calls
if [ ! -f archives/first.deb ]; then
  # Only a partial file will have its hash checked. APT can trust a finished one by size.
  if [ -f archives/partial/good.deb ] && [ ! -e archives/good.deb ]; then
    mv archives/partial/good.deb archives/good.deb
    echo checked >>calls
  fi
  touch -r date archives/first.deb
  touch archives/partial/unfinished.deb archives/lock
  if [ "${HANG:-}" = 1 ]; then exec sleep 15; fi
  exit 124
fi
test -f archives/partial/unfinished.deb
if [ ! -f archives/second.deb ]; then
  touch archives/second.deb
  exit 1
fi
touch archives/last.deb
EOF
  chmod +x "$bin"/{sudo,npx,apt-get}
  printf 'http://one/\tpriority:1\nhttp://two/\tpriority:2\n' >"$runner/mirrors"
  run_webkit() {
    : >"$runner/calls"
    status=0
    out="$(RUNNER_TEMP="$runner" RUNNER_OS="$1" GITHUB_ACTIONS=true RUNNER_ENVIRONMENT="$2" \
      PATH="$bin:$PATH" INSTALL_WEBKIT_SECONDS=2 INSTALL_WEBKIT_GRACE=1 INSTALL_WEBKIT_WAIT=0 \
      /bin/bash "$bin/install-webkit.sh" 2>&1)" || status=$?
    out="$out
$(cat "$runner/calls")"
  }
  run_webkit Linux self-hosted
  [ "$status" = 0 ] && [ "$(cat "$runner/calls")" = 'playwright install --with-deps webkit' ] ||
    fail "A computer of our own must never use sudo or change APT"
  run_webkit macOS github-hosted
  [ "$status" = 0 ] && [ "$(cat "$runner/calls")" = 'playwright install webkit' ] ||
    fail "A Mac on GitHub must leave APT alone"
  unset PLAYWRIGHT_BROWSERS_PATH XDG_CACHE_HOME
  CANNOT_START=1 run_webkit Linux github-hosted
  expect "systemd could not start the installer" 1 \
    "Could not install WebKit after 3 tries (2 seconds each). The browser tests have not run."
  if grep -qF 'WebKit download attempt' <<<"$out"; then
    fail "Do not blame a download when systemd could not start the installer"
  fi
  if grep -Eq -- '--setenv=(PLAYWRIGHT_BROWSERS_PATH|XDG_CACHE_HOME)=' "$runner/calls"; then
    fail "Leave unset cache paths alone"
  fi
  mkdir -p "$runner/webkit-debs"
  touch -t 200101010101 "$runner/date" "$runner/webkit-debs"/{good,stale}.deb
  ln -s "$runner/mirrors" "$runner/webkit-debs/link.deb"
  # The Mac has already checked sudo and npx in the earlier tries.
  NONLINEAR_FIRST_START=1 "$bin/apt-get"
  began=$SECONDS
  PLAYWRIGHT_BROWSERS_PATH="$runner/browser files" XDG_CACHE_HOME="$runner/cache files" run_webkit Linux github-hosted
  [ "$status" = 0 ] && [ $((SECONDS - began)) -lt 12 ] ||
    fail "The Linux retry must finish with the first download still on disk"
  grep -qx checked "$runner/calls" && [ ! -e "$runner/archives/partial/link.deb" ] ||
    fail "Only regular packages may go to APT, and only as partial downloads"
  grep -qxF 'Restored 2 packages for APT to check.' <<<"$out" ||
    fail "Count only the packages put back for APT to check"
  for file in "$runner/archives/partial/stale.deb" "$runner/webkit-debs"/{good,first}.deb; do
    [ -f "$file" ] && [ ! "$file" -nt "$runner/date" ] && [ ! "$file" -ot "$runner/date" ] ||
      fail "Keep the server's date on $file"
  done
  [ "$(ls "$runner/webkit-debs")" = $'first.deb\ngood.deb\nlast.deb\nsecond.deb' ] ||
    fail "Save only finished packages, including what the first try fetched"
  [ "$(grep -cxF "paths $runner/browser files $runner/cache files" "$runner/calls")" = 3 ] ||
    fail "Install WebKit where the browser tests will look for it on every try"
  [ "$(grep -c 'systemd-run .*--wait .*--uid=.*RuntimeMaxSec=2 .*TimeoutStopSec=1 ' "$runner/calls")" = 3 ] ||
    fail "Every try needs the same limit and grace for the whole group, with Playwright as the runner"
  repair=$'dpkg --configure -a\napt-get install --fix-broken --no-remove -y'
  expected="$(printf 'http://one/\tpriority:1\n%s\nhttp://two/\tpriority:1\n%s\nhttp://one/\tpriority:1' "$repair" "$repair")"
  [ "$(grep -E '^(http|dpkg|apt-get)' "$runner/calls")" = "$expected" ] ||
    fail "Repair packages even when dpkg succeeds and switch mirrors on each retry"
fi

# --- browser-parts.py
# A complete file with a retry and two tests at the same place, a cut-off
# file and a missing one. Nothing here needs Playwright installed.
(
  mkdir "$tmp/browser"
  cd "$tmp/browser"
  cp "$scripts/browser-parts.py" .
  export PATH="$PWD:$PATH"
  cat > npx <<'EOF'
#!/bin/sh
cat <<'LIST'
  [webkit] › a.spec.ts:1:1 › light
  [webkit] › a.spec.ts:1:1 › dark
  [webkit] › b.spec.ts:1:1 › one
  [webkit] › b.spec.ts:2:1 › two
  [webkit] › c.spec.ts:1:1 › one
Total: 5 tests in 3 files
LIST
EOF
  chmod +x npx
  echo '{"b.spec.ts": [8, 2], "c.spec.ts": [7, 1]}' > browser-seconds.json
  python3 browser-parts.py --refresh <<'LOG'
[webkit] › a.spec.ts:1:1 › light (30s)
[webkit] › a.spec.ts:1:1 › light (retry #1) (2s)
[webkit] › a.spec.ts:1:1 › dark (8s)
[webkit] › b.spec.ts:1:1 › one (3s)
LOG
  python3 - <<'PY'
import json, runpy
with open('browser-seconds.json') as f:
    times = json.load(f)
assert times.get('a.spec.ts') == [10, 2], times
assert times.get('b.spec.ts') == [8, 2] and times.get('c.spec.ts') == [7, 1], times
parts = runpy.run_path('browser-parts.py')
light, _, one, two, other = parts['listed']()
# With dark left out, a costs five seconds. The eight-second b goes first.
cut = parts['divide'](2, [light, one, two, other], set())
assert cut[0]['rest'] == [one, two], cut
PY
)

# --- what-changed.sh

# Which jobs it leaves out for these files, in one line.
leaves_out() {
  local want="$1" said
  shift
  said="$(printf '%s\0' "$@" | "$scripts/what-changed.sh" | sed 's/^no_//; s/=true$//' | tr '\n' ' ')"
  [ "$said" = "$want" ] || fail "what-changed.sh for $*: leaves out \"$said\" instead of \"$want\""
}
leaves_out 'linux rust browser mac_rust app_style app windows texts ' docs/superpowers/plans/a.md docs/notes/b.md docs/linear-parity.md
leaves_out 'rust browser mac_rust app_style app windows texts ' docs/mockups/kit.py docs/superpowers/plans/a.md web/src/parts/press.test.ts web/scripts/random/world.ts scripts/bring-plans.py
leaves_out 'browser mac_rust app_style app windows texts ' AGENTS.md
leaves_out 'rust mac_rust app_style app windows texts extra_looks ' web/guide/articles/claims.md web/guide/WRITING.md
leaves_out 'rust mac_rust app_style app windows texts ' web/src/parts/press.ts web/tests/press.spec.ts docs/notes/b.md
leaves_out 'rust mac_rust app_style app texts extra_looks ' web/src/parts/press.ts web/src/store/carrier.ts
leaves_out 'rust mac_rust app_style app windows extra_looks ' web/src/parts/markdown.tsx
leaves_out 'mac_rust app_style app ' web/src/theme/fonts.css
leaves_out 'app_style app windows texts gallery extra_looks ' crates/core/src/claims.rs docs/notes/b.md web/src/parts/press.test.ts
leaves_out 'app_style app texts gallery extra_looks ' crates/server/src/call.rs
leaves_out 'browser app_style app windows texts ' crates/server/tests/watch.rs
leaves_out 'app_style app windows texts gallery extra_looks ' crates/server/tests/pages.rs
leaves_out 'rust browser app texts ' crates/app/src/app.rs
leaves_out 'rust browser texts ' crates/app/src/app.rs crates/app/tauri.conf.json
leaves_out 'app_style texts gallery extra_looks ' crates/core/src/home.rs
leaves_out 'app_style app windows texts extra_looks ' crates/core/src/a.rs web/src/wire/Look.ts
leaves_out 'app_style app windows texts ' crates/core/src/a.rs web/src/parts/press.css
leaves_out 'mac_rust app_style app windows texts ' web/src/theme/palettes.ts
leaves_out 'rust mac_rust app_style app windows texts ' web/src/screens/appearance/fonts.tsx
leaves_out 'rust mac_rust app_style app windows ' web/tests/gallery.ts
leaves_out 'rust mac_rust app_style ' web/fonts/letters.woff2
leaves_out 'app_style app windows texts ' crates/core/src/a.rs web/tests/phone/test.spec.ts
for file in Cargo.lock Cargo.toml rust-toolchain.toml web/package-lock.json web/index.html web/scripts/licenses.ts scripts/build-app.sh .github/workflows/ci.yml docs/addresses.txt new-thing docs/notes; do
  leaves_out '' "$file"
  leaves_out '' docs/notes/b.md "$file" web/src/a.ts
done
[ -z "$("$scripts/what-changed.sh" </dev/null)" ] || fail "what-changed.sh without a file has to leave nothing out"

if [ "$failures" -ne 0 ]; then
  echo "$failures guard test(s) failed."
  exit 1
fi
echo "All guard tests passed."
