#!/usr/bin/env bash
# Fails if a word from the owner's private list appears in the repository.
# The list has one word or phrase per line. Matched words are never printed.
#
#   scripts/check-private.sh                  working copy and index
#   scripts/check-private.sh --commits RANGE  every commit in the range, for
#                                             example origin/main..HEAD or HEAD.
#                                             Or one word holding several, like
#                                             "HEAD ^abc123" (all but abc123's)
#   --strict                                  a missing list is an error
#
# accepted-commits.txt, beside the list in use, names commits already in shared
# history that the owner has looked at and accepts: --commits skips them. It
# holds one full commit id per line; blank lines and # lines are ignored.
#
# The list is $NONLINEAR_PRIVATE_WORDS, or else
# ../nonlinear-private/private-words.txt beside the main checkout.
# Exit codes: 0 no hits or no list, 1 hits, 2 the check could not run,
# 3 --strict and there is nothing at all where the default list would be.
# Something there that cannot be read as a file is exit 2.
exec python3 -I -X utf8 - "$@" <<'PY'
import collections
import html
import os
import re
import subprocess
import sys
import unicodedata

LIST_VARIABLE = "NONLINEAR_PRIVATE_WORDS"
APOSTROPHE_ENTITY = re.compile(
    r"&(?:apos|rsquo|lsquo|#0*(?:39|8216|8217)|#[xX]0*(?:27|2018|2019));"
)
APOSTROPHES = dict.fromkeys(map(ord, "\u2018\u2019\u201a\u201b\u02bc\u2032\uff07\u00b4"), "'")
COMMIT_ID = re.compile(r"[0-9a-f]{40}|[0-9a-f]{64}")
FOLDER, SUBMODULE = "040000", "160000"  # Git's modes for entries with no text


class Problem(Exception):
    """A message that is safe to print."""

    status = 2


class NoList(Problem):
    """This computer has no default list."""

    status = 3


def normalise(text):
    """One form for entries, lines, paths and messages."""
    text = APOSTROPHE_ENTITY.sub(lambda m: html.unescape(m.group()), text)
    text = unicodedata.normalize("NFC", text.translate(APOSTROPHES))
    return unicodedata.normalize("NFC", text.casefold())


patterns = []


def matches(text):
    text = normalise(text)
    return any(p.search(text) for p in patterns)


def safe(path):
    """The path with every matching part hidden."""
    shown = "/".join("[hidden]" if matches(part) else part for part in path.split("/"))
    return "[hidden]" if matches(shown) else shown


def git(*args):
    done = subprocess.run(
        ["git", "--no-replace-objects", *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE
    )
    if done.returncode != 0:
        raise Problem("Git could not read what was asked for.")
    return done.stdout


def lines(data):
    return data.decode("utf-8", "replace").split("\n")


def records(data):
    return [os.fsdecode(item) for item in data.split(b"\0") if item]


def load_list(path):
    try:
        with open(path, encoding="utf-8-sig", errors="replace") as handle:
            entries = handle.read().splitlines()
    except OSError:
        raise Problem("Cannot read the private word list.")
    for entry in entries:
        word = normalise(entry.strip())
        if not word:
            continue
        # Whole words only, on each side that ends in a letter or digit.
        before = r"(?<![^\W_])" if word[0].isalnum() else ""
        after = r"(?![^\W_])" if word[-1].isalnum() else ""
        patterns.append(re.compile(before + re.escape(word) + after))
    if not patterns:
        raise Problem("The private word list is empty.")


def load_accepted(list_path):
    """Full ids of the commits to skip, from the file beside the word list."""
    path = os.path.join(os.path.dirname(list_path), "accepted-commits.txt")
    cannot = "Cannot read the accepted commits file."
    try:
        os.lstat(path)
    except FileNotFoundError:
        return set()
    except OSError:
        raise Problem(cannot)
    if not os.path.isfile(path):
        raise Problem(cannot)
    try:
        with open(path, encoding="utf-8-sig", errors="replace") as handle:
            entries = [entry.strip() for entry in handle.read().splitlines()]
    except OSError:
        raise Problem(cannot)
    accepted = set()
    for entry in entries:
        if not entry or entry.startswith("#"):
            continue
        if not COMMIT_ID.fullmatch(entry):
            raise Problem("The accepted commits file has a line that is not a full commit id.")
        accepted.add(entry)
    return accepted


def find_list(strict):
    """The list's absolute path, or None when there is none to use."""
    if LIST_VARIABLE in os.environ:
        path = os.environ[LIST_VARIABLE]
        if not os.path.isfile(path):
            raise Problem(LIST_VARIABLE + " is set, but there is no file there.")
        return os.path.abspath(path)
    # The default sits beside the main checkout, also when run from a worktree.
    git_dir = os.fsdecode(git("rev-parse", "--path-format=absolute", "--git-common-dir")).rstrip("\n")
    path = os.path.join(
        os.path.dirname(os.path.dirname(git_dir)), "nonlinear-private", "private-words.txt"
    )
    if os.path.isfile(path):
        return path
    if not nothing_there(path):
        raise Problem("Cannot read the private word list.")
    if strict:
        raise NoList("No private word list here.")
    return None


def nothing_there(path):
    """True only when it is certain that nothing is where the list would be."""
    try:
        os.lstat(path)
    except FileNotFoundError:
        # A broken link in place of the folder counts as something there.
        folder = os.path.dirname(path)
        return os.path.isdir(folder) or not os.path.lexists(folder)
    except OSError:
        return False
    return False


def scan_files():
    """The working copy of tracked and new files, then the index."""
    hits = {}  # dict keeps the order and drops repeats
    index = []
    for record in records(git("ls-files", "-s", "-z")):
        info, path = record.split("\t", 1)
        mode, blob, _stage = info.split(" ")
        index.append((mode, blob, path))
    listed = records(git("ls-files", "-z", "--cached", "--others", "--exclude-standard"))

    for path in listed:
        if matches(path):
            hits[safe(path) + " (file name)"] = None
        try:
            if os.path.islink(path):
                data = os.fsencode(os.readlink(path))
            elif os.path.isfile(path):
                with open(path, "rb") as handle:
                    data = handle.read()
            else:
                continue  # deleted on disk (the index still has it), or a folder
        except OSError:
            raise Problem("Cannot read " + safe(path))
        for number, line in enumerate(lines(data), 1):
            if matches(line):
                hits["%s:%d" % (safe(path), number)] = None

    for mode, blob, path in index:
        if mode == SUBMODULE:
            continue  # a submodule has no content here
        for number, line in enumerate(lines(git("cat-file", "blob", blob)), 1):
            if matches(line):
                found = "%s:%d" % (safe(path), number)
                if found not in hits:
                    hits[found + " (staged)"] = None
    return list(hits)


def changes(commit, parent):
    """For each path the commit adds or changes: the lines it adds."""
    where = [parent, commit] if parent else ["--root", commit]
    # -t lists folders too, because a hand-made commit can hold an empty one.
    fields = records(git("diff-tree", "-r", "-t", "-z", "--no-renames", "--no-commit-id", *where))
    found = {}
    for info, path in zip(fields[::2], fields[1::2]):
        old_mode, new_mode, old, new, _status = info.lstrip(":").split(" ")
        if new_mode == "000000" or old_mode == new_mode == FOLDER:
            continue  # removed, or a folder that was there before
        added = collections.Counter()
        if new_mode not in (FOLDER, SUBMODULE):
            added.update(git("cat-file", "blob", new).split(b"\n"))
            if old_mode not in ("000000", FOLDER, SUBMODULE):
                added.subtract(git("cat-file", "blob", old).split(b"\n"))
        found[path] = +added  # keep only the lines there are more of
    return found


def message_lines(commit):
    """Headers and message, without ids and the encoded part of a signature."""
    head, _, message = git("cat-file", "commit", commit).partition(b"\n\n")
    kept = []
    signature = False
    for line in head.split(b"\n"):
        if not line.startswith(b" "):
            signature = line.startswith(b"gpgsig")
        # Encoded lines hold no spaces. Others can be text, like "Comment: ...".
        encoded = signature and b" " not in line.strip()
        if not encoded and not line.startswith((b"tree ", b"parent ")):
            kept.append(line)
    return lines(b"\n".join(kept) + b"\n" + message)


def scan_commits(revisions, accepted):
    hits = []
    listing = git("rev-list", "--reverse", "--parents", "--end-of-options", *revisions.split(), "--")
    for entry in listing.decode().splitlines():
        commit, *parents = entry.split()
        if commit in accepted:
            continue
        short = commit[:7]
        if any(matches(line) for line in message_lines(commit)):
            hits.append(short + ":message")
        # A merge adds only what none of its parents already had.
        first, *others = [changes(commit, parent) for parent in parents or [None]]
        for path, added in first.items():
            for other in others:
                added = added & other.get(path, collections.Counter())
            new_path = all(path in other for other in others)
            if (new_path and matches(path)) or any(
                matches(line.decode("utf-8", "replace")) for line in added
            ):
                hits.append(short + ":" + safe(path))
    return hits


def main(args):
    strict = False
    revisions = None
    while args:
        arg = args.pop(0)
        if arg == "--strict":
            strict = True
        elif arg == "--commits" and args and revisions is None:
            revisions = args.pop(0)
        else:
            raise Problem("Usage: check-private.sh [--strict] [--commits RANGE]")

    path = find_list(strict)
    if path is None:
        print("No private word list here, skipped.")
        return 0
    load_list(path)
    accepted = set() if revisions is None else load_accepted(path)
    os.chdir(os.fsdecode(git("rev-parse", "--show-toplevel")).rstrip("\n"))

    hits = scan_files() if revisions is None else scan_commits(revisions, accepted)
    for hit in hits:
        print(hit)
    return 1 if hits else 0


# A crash would exit 1, which means "hits", and its text could hold a word.
try:
    sys.stdout.reconfigure(errors="replace")
    status = main(sys.argv[1:])
except Problem as problem:
    print(problem, file=sys.stderr)
    status = problem.status
except BaseException:
    print("The private word check could not run.", file=sys.stderr)
    status = 2
sys.exit(status)
PY
