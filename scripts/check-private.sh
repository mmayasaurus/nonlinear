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
import functools
import hashlib
import html
import os
import re
import sqlite3
import subprocess
import sys
import unicodedata
from contextlib import closing

LIST_VARIABLE = "NONLINEAR_PRIVATE_WORDS"
APOSTROPHE_ENTITY = re.compile(
    r"&(?:apos|rsquo|lsquo|#0*(?:39|8216|8217)|#[xX]0*(?:27|2018|2019));"
)
APOSTROPHES = dict.fromkeys(map(ord, "\u2018\u2019\u201a\u201b\u02bc\u2032\uff07\u00b4"), "'")
COMMIT_ID = re.compile(r"[0-9a-f]{40}|[0-9a-f]{64}")
FOLDER, SUBMODULE = "040000", "160000"  # Git's modes for entries with no text
GIT_ERROR = "Git could not read what was asked for."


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


def check_line(text):
    # Keep only fingerprints in the temporary file, never the words themselves.
    key = hashlib.sha256(text.encode("utf-8", "surrogatepass")).digest()
    saved = cache.execute("SELECT hit FROM lines WHERE id = ?", (key,)).fetchone()
    if saved is not None:
        return saved[0]
    text = normalise(text)
    hit = any(p.search(text) for p in patterns)
    cache.execute("INSERT INTO lines VALUES (?, ?)", (key, hit))
    return hit


# Most lines recur nearby. A whole binary file can also be one line.
short_line = functools.lru_cache(maxsize=32768)(check_line)


def matches(text):
    return short_line(text) if len(text) <= 256 else check_line(text)


def safe(path):
    """The path with every matching part hidden."""
    shown = "/".join("[hidden]" if matches(part) else part for part in path.split("/"))
    return "[hidden]" if matches(shown) else shown


def git(*args, input=None):
    done = subprocess.run(
        ["git", "--no-replace-objects", *args], input=input, stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL
    )
    if done.returncode != 0:
        raise Problem(GIT_ERROR)
    return done.stdout


def object_lines(oid, kind):
    try:
        request = oid.encode()
        reader.stdin.write(request + b"\n")
        reader.stdin.flush()
        header = reader.stdout.readline()
        fields = header.rstrip(b"\n").split(b" ")
        if (not header.endswith(b"\n") or len(fields) != 3
                or fields[:2] != [request, kind] or not fields[2].isdigit()):
            raise Problem(GIT_ERROR)
        left = int(fields[2])
        while left:
            # The last line need not end in a newline. Git adds one of its own.
            line = reader.stdout.readline(left)
            if not line:
                raise Problem(GIT_ERROR)
            left -= len(line)
            yield line.removesuffix(b"\n")
        if reader.stdout.read(1) != b"\n":
            raise Problem(GIT_ERROR)
    except OSError:
        raise Problem(GIT_ERROR)


@functools.cache
def read_blob(blob):
    for number, line in enumerate(object_lines(blob, b"blob"), 1):
        if matches(line.decode("utf-8", "replace")):
            # Count the original bytes. Different lines can decode to the same text.
            key = hashlib.sha256(line).digest()
            cache.execute("INSERT INTO hits VALUES (?, ?, ?)", (blob, key, number))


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

    def on_disk(path, contents):
        for number, line in enumerate(contents, 1):
            if matches(line.removesuffix(b"\n").decode("utf-8", "replace")):
                hits["%s:%d" % (safe(path), number)] = None

    for path in listed:
        if matches(path):
            hits[safe(path) + " (file name)"] = None
        try:
            if os.path.islink(path):
                on_disk(path, os.fsencode(os.readlink(path)).split(b"\n"))
            elif os.path.isfile(path):
                with open(path, "rb") as handle:
                    on_disk(path, handle)
        except OSError:
            raise Problem("Cannot read " + safe(path))

    for mode, blob, path in index:
        if mode == SUBMODULE:
            continue  # a submodule has no content here
        read_blob(blob)
        for number, in cache.execute("SELECT number FROM hits WHERE blob = ? ORDER BY number", (blob,)):
            found = "%s:%d" % (safe(path), number)
            if found not in hits:
                hits[found + " (staged)"] = None
    return list(hits)


def changes(fields, commit):
    """One answer per parent, even when the trees are the same."""
    if not fields or fields.popleft() != commit:
        raise Problem(GIT_ERROR)
    found = {}
    while fields and fields[0].startswith(":"):
        info = fields.popleft()
        if not fields:
            raise Problem(GIT_ERROR)
        path = fields.popleft()
        old_mode, new_mode, old, new, _status = info[1:].split(" ")
        if new_mode == "000000" or old_mode == new_mode == FOLDER:
            continue  # removed, or a folder that was there before
        if new_mode in (FOLDER, SUBMODULE):
            found[path] = (None, None)
            continue
        read_blob(new)
        if old_mode in ("000000", FOLDER, SUBMODULE):
            old = None
        else:
            read_blob(old)
        found[path] = (new, old)
    return found


def adds_line(new, parents):
    # A merge must have more copies of the same line than every parent.
    counts = "SELECT line, count(*) FROM hits WHERE blob = ? GROUP BY line"
    copies = "SELECT count(*) FROM hits WHERE blob = ? AND line = ?"
    for line, count in cache.execute(counts, (new,)):
        if all(cache.execute(copies, (old, line)).fetchone()[0] < count for old in parents):
            return True
    return False


def message_matches(commit):
    """Headers and message, without ids and the encoded part of a signature."""
    header = True
    signature = False
    found = False
    for line in object_lines(commit, b"commit"):
        # Finish reading the object even when its first line matches.
        if found:
            continue
        if not line:
            header = False
        if header:
            if not line.startswith(b" "):
                signature = line.startswith(b"gpgsig")
            # Encoded lines hold no spaces. Others can be text, like "Comment: ...".
            encoded = signature and b" " not in line.strip()
            if encoded or line.startswith((b"tree ", b"parent ")):
                continue
        found = matches(line.decode("utf-8", "replace"))
    return found


def scan_batch(commits, hits):
    requests = []
    for commit, parents in commits:
        # A single id asks for the root. A second id names just one parent.
        for parent in parents or [None]:
            requests.append((commit + " " + parent if parent else commit) + "\n")
    # -t includes hand-made empty folders. --always marks even an empty answer.
    data = git("diff-tree", "--stdin", "--root", "--always", "-r", "-t", "-z", "--no-renames",
               input="".join(requests).encode())
    if data and not data.endswith(b"\0"):
        raise Problem(GIT_ERROR)
    fields = collections.deque(records(data))
    for commit, parents in commits:
        short = commit[:7]
        if message_matches(commit):
            hits.append(short + ":message")
        comparisons = [changes(fields, commit) for _ in parents or [None]]
        for path, (new, _) in comparisons[0].items():
            if not all(path in other for other in comparisons):
                continue
            if matches(path) or adds_line(new, [other[path][1] for other in comparisons]):
                hits.append(short + ":" + safe(path))
    if fields:
        raise Problem(GIT_ERROR)


def scan_commits(revisions, accepted):
    hits = []
    listing = git("rev-list", "--reverse", "--parents", "--end-of-options", *revisions.split(), "--")
    commits = []
    for entry in listing.decode().splitlines():
        commit, *parents = entry.split()
        if commit not in accepted:
            commits.append((commit, parents))
    # A few hundred at a time, so that a long history needn't fit into memory at once.
    for start in range(0, len(commits), 256):
        scan_batch(commits[start:start + 256], hits)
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

    global reader, cache
    with closing(sqlite3.connect("")) as cache, subprocess.Popen(
        ["git", "--no-replace-objects", "cat-file", "--batch"],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL
    ) as reader:
        cache.execute("PRAGMA cache_size = -8192")
        cache.execute("CREATE TABLE lines (id PRIMARY KEY, hit) WITHOUT ROWID")
        cache.execute("CREATE TABLE hits (blob, line, number, PRIMARY KEY (blob, line, number)) WITHOUT ROWID")
        hits = scan_files() if revisions is None else scan_commits(revisions, accepted)
    if reader.returncode:
        raise Problem(GIT_ERROR)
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
