#!/usr/bin/env bash
# Checks built programs and folders (server, non, carrier, app, web/dist) for web
# addresses and bare host names that are not listed in docs/addresses.txt with a
# reason.
#
#   scripts/check-addresses.sh [--list FILE] PROGRAM_OR_FOLDER...
#
# Exit codes:
#   0  every found address is listed (unused list entries may be printed as hints)
#   1  one or more unlisted addresses were found
#   2  usage error, bad or missing list, or missing/unreadable/empty target
#
# What this script cannot see:
#   - Addresses inside compressed streams (such as Brotli-compressed .woff2 fonts
#     or compressed Tauri bundle assets).
#   - Addresses assembled at run time from pieces without a scheme or host,
#     encoded/obfuscated bytes, or short strings inlined into CPU instructions.
#   - Single-label URL hosts with no dot and no port (such as http://intranet/x),
#     left out because bare "https://" literals in Rust .rodata sit next to
#     unrelated ASCII words.
#   - Bare host names that have no boundary around them because the compiler
#     packed adjacent Rust string literals back to back (for example
#     `--hostnamegithub.comapi` or `third_partyclaude.aioauth_token`), or that
#     use uncommon TLDs outside the bare-host list below, or look like code
#     fields, file names, or reverse-DNS identifiers.
#   - Addresses supplied at run time by users, environment variables, or files.
exec python3 -I -X utf8 - "$0" "$@" <<'PY'
import os
import re
import sys

# Allowed ASCII bytes inside a scanned URL.
URL_BYTES = frozenset(
    b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
    b"0123456789._~:/?#[]@!$&'()*+,;=%{}-"
)
HOST_BYTES = frozenset(
    b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.-"
)
HOST_BOUNDARY_BEFORE = frozenset(
    b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._/@:-"
)

SCHEMES = (b"https", b"http", b"wss", b"ws")
EMBEDDED_SCHEME_RE = re.compile(r"(?i)(?=(?:https?|wss?)://)")

# Trailing adjacent capitalized English word glued directly after a lowercase TLD
# in an unpacked binary string table or TrueType font name table (for example
# `https://www.jetbrains.comThis` or `https://app.example.This`). Only applies
# when there is no path/query/fragment and nothing follows the word.
GLUED_TLD_RE = re.compile(
    r"^((?:https?|wss?)://[^/?#:@]+\.(?:com|org|net|edu|gov|io|dev|app|ai|example))\.?[A-Z][a-z]{2,}$"
)

# Bare host names (without a scheme). Anchored on `.TLD` for speed and restricted
# to unambiguous web TLDs so minified JS (`e.info`, `t.app`), Rust fields
# (`self.app`, `stream.io`), shell scripts (`.sh`), macOS bundles (`Nonlinear.app`),
# and prose glued to `invalid` (`again.invalid`) do not flood the check.
BARE_TLDS = (
    rb"com|org|net|edu|gov|ai|cloud|example"
    rb"|workers\.dev|pages\.dev|supabase\.co|github\.io|linear\.app|tauri\.app"
)
BARE_TLD_RE = re.compile(
    rb"\.(?:" + BARE_TLDS + rb")(?![A-Za-z0-9_-]|\.[A-Za-z0-9])",
    re.IGNORECASE,
)

REVERSE_DNS_PREFIX = ("com.", "org.", "net.", "io.", "gov.", "edu.")


class Problem(Exception):
    status = 2


class Rule:
    def __init__(self, raw, kind, regex, line_no):
        self.raw = raw
        self.kind = kind  # "url" or "host"
        self.regex = regex
        self.line_no = line_no
        self.used = False

    def matches(self, kind, value):
        if self.kind != kind:
            return False
        return self.regex.fullmatch(value) is not None


def glob_to_regex(text, wildcard_re):
    parts = text.split("*")
    return wildcard_re.join(re.escape(part) for part in parts)


def validate_host_pattern(host, list_label, line_no, raw):
    if not host or "@" in host or "/" in host:
        raise Problem(f"{list_label}:{line_no}: missing or invalid address")
    if "*" not in host:
        return
    labels = host.split(".")
    if host == "*" or len(labels) < 3 or any("*" in lbl for lbl in labels[-2:]):
        raise Problem(f"{list_label}:{line_no}: pattern is too broad: {raw}")


def compile_rule(entry, list_label, line_no):
    if not entry or any(ch.isspace() for ch in entry):
        raise Problem(f"{list_label}:{line_no}: missing or invalid address")

    if "://" in entry:
        scheme, rest = entry.split("://", 1)
        scheme_low = scheme.lower()
        if scheme_low not in ("http", "https", "ws", "wss") or "*" in scheme:
            raise Problem(f"{list_label}:{line_no}: missing or invalid address")
        if not rest:
            raise Problem(f"{list_label}:{line_no}: pattern is too broad: {entry}")
        sep = len(rest)
        for ch in ("/", "?", "#"):
            idx = rest.find(ch)
            if idx != -1 and idx < sep:
                sep = idx
        authority, tail = rest[:sep], rest[sep:]
        if authority.startswith("["):
            end_bracket = authority.find("]")
            if end_bracket == -1:
                raise Problem(f"{list_label}:{line_no}: missing or invalid address")
            host = authority[: end_bracket + 1]
            port = authority[end_bracket + 1 :]
        elif ":" in authority:
            host, port = authority.split(":", 1)
            port = ":" + port
        else:
            host, port = authority, ""

        validate_host_pattern(host, list_label, line_no, entry)

        scheme_re = "(?i:" + re.escape(scheme_low) + ")://"
        host_re = "(?i:" + glob_to_regex(host, r"[^/@:\s]+") + ")"
        if port:
            if tail:
                port_re = glob_to_regex(port, r"[^/@\s]*")
            else:
                port_re = glob_to_regex(port, r"[^/@\s]*(?:/[^\s]*)?")
        else:
            port_re = ""
        tail_re = glob_to_regex(tail, r"[^\s]*") if tail else ""
        regex = re.compile(scheme_re + host_re + port_re + tail_re)
        norm = scheme_low + "://" + host.lower() + port + tail
        return Rule(entry, "url", regex, line_no), ("url", norm)

    if "/" in entry or ":" in entry or "@" in entry or "." not in entry:
        raise Problem(f"{list_label}:{line_no}: missing or invalid address")
    validate_host_pattern(entry, list_label, line_no, entry)
    regex = re.compile("(?i:" + glob_to_regex(entry, r"[^/@:\s]+") + ")")
    return Rule(entry, "host", regex, line_no), ("host", entry.lower())


def load_list(path, label):
    if not os.path.isfile(path):
        raise Problem(f"Cannot read the address list: {label}")
    try:
        with open(path, encoding="utf-8") as handle:
            lines = handle.read().splitlines()
    except OSError:
        raise Problem(f"Cannot read the address list: {label}")

    rules = []
    seen = set()
    for line_no, raw in enumerate(lines, 1):
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if "|" not in stripped:
            raise Problem(
                f"{label}:{line_no}: missing reason (write: <address> | <reason>)"
            )
        left, right = stripped.split("|", 1)
        entry = left.strip()
        reason = right.strip()
        if not reason or not any(ch.isalnum() for ch in reason):
            raise Problem(
                f"{label}:{line_no}: missing reason (write: <address> | <reason>)"
            )
        rule, key = compile_rule(entry, label, line_no)
        if key in seen:
            raise Problem(f"{label}:{line_no}: duplicate entry: {entry}")
        seen.add(key)
        rules.append(rule)
    return rules


def cut_unbalanced(url):
    """Stop at the first unmatched closing bracket such as `)` in font tables."""
    opens = {"(": ")", "[": "]", "{": "}"}
    closes = {")": "(", "]": "[", "}": "{"}
    counts = {"(": 0, "[": 0, "{": 0}
    for i, ch in enumerate(url):
        if ch in opens:
            counts[ch] += 1
        elif ch in closes:
            opener = closes[ch]
            if counts[opener] == 0:
                return url[:i]
            counts[opener] -= 1
    return url


def trim_url(url):
    url = cut_unbalanced(url)
    while url and url[-1] in ".,;:'\"":
        url = url[:-1]
    if url.endswith(":"):
        url = url[:-1]
    glued = GLUED_TLD_RE.match(url)
    if glued:
        url = glued.group(1)
    return url


def has_real_host(url):
    """True when the authority looks like a real host, IP, localhost, or host:port."""
    after = url.split("://", 1)[1]
    if not after or not (after[0].isalnum() or after[0] == "["):
        return False
    sep = len(after)
    for ch in ("/", "?", "#"):
        idx = after.find(ch)
        if idx != -1 and idx < sep:
            sep = idx
    authority = after[:sep]
    # Strip optional userinfo so `@evil.com` is checked by its real host.
    host_port = authority.rsplit("@", 1)[-1]
    if not host_port:
        return False
    if host_port.startswith("["):
        return "]" in host_port
    if ":" in host_port:
        host, port = host_port.split(":", 1)
        if not host:
            return False
        if "." in host or host.lower() == "localhost":
            return True
        return bool(port) and (port[0].isdigit() or port[0] == "{")
    host = host_port
    return "." in host or host.lower() == "localhost"


def split_embedded_urls(text):
    starts = [m.start() for m in EMBEDDED_SCHEME_RE.finditer(text)]
    if not starts:
        return []
    out = []
    for i, start in enumerate(starts):
        end = starts[i + 1] if i + 1 < len(starts) else len(text)
        cleaned = trim_url(text[start:end])
        if "://" in cleaned and has_real_host(cleaned):
            out.append(cleaned)
    return out


def match_scheme_before(data, sep_pos, step, pad_before):
    """Check if http/https/ws/wss appears immediately before `://` (step=1 or 2)."""
    for scheme in SCHEMES:
        span = len(scheme) * step
        start = sep_pos - span
        if start < 0:
            continue
        ok = True
        for i, byte in enumerate(scheme):
            pos = start + i * step
            if pad_before:
                if data[pos] != 0 or (data[pos + 1] | 0x20) != byte:
                    ok = False
                    break
            else:
                if (data[pos] | 0x20) != byte or (step == 2 and data[pos + 1] != 0):
                    ok = False
                    break
        if ok:
            return start
    return None


def scan_ascii_urls(data, found, url_spans):
    n = len(data)
    pos = 0
    while True:
        sep = data.find(b"://", pos)
        if sep == -1:
            break
        start = match_scheme_before(data, sep, 1, False)
        if start is None:
            pos = sep + 3
            continue
        end = sep + 3
        while end < n and data[end] in URL_BYTES:
            end += 1
        if end > sep + 3:
            raw = data[start:end].decode("ascii", "ignore")
            urls = split_embedded_urls(raw)
            if urls:
                url_spans.append((start, end))
                for url in urls:
                    found.add(("url", url))
        pos = end


def scan_wide_urls(data, found, marker, pad_before):
    n = len(data)
    pos = 0
    while True:
        sep = data.find(marker, pos)
        if sep == -1:
            break
        start = match_scheme_before(data, sep, 2, pad_before)
        if start is None:
            pos = sep + 6
            continue
        end = sep + 6
        chars = []
        # Decode prefix + `://` + body bytes.
        cur = start
        while cur + 1 < n:
            hi, lo = data[cur], data[cur + 1]
            byte = lo if pad_before else hi
            zero = hi if pad_before else lo
            if zero != 0:
                break
            if cur >= end and byte not in URL_BYTES:
                break
            chars.append(chr(byte))
            cur += 2
        if cur > end:
            raw = "".join(chars)
            for url in split_embedded_urls(raw):
                found.add(("url", url))
        pos = max(cur, sep + 6)


def scan_bare_hosts(data, found, url_spans):
    span_idx = 0
    span_count = len(url_spans)
    for match in BARE_TLD_RE.finditer(data):
        tld_start, end = match.start(), match.end()
        # Walk backwards from `.TLD` to find the start of the host name.
        start = tld_start
        limit = max(0, end - 253)
        while start > limit and data[start - 1] in HOST_BYTES:
            start -= 1
        if start == tld_start:
            continue
        if start > 0 and data[start - 1] in HOST_BOUNDARY_BEFORE:
            continue
        while span_idx < span_count and url_spans[span_idx][1] <= start:
            span_idx += 1
        if (
            span_idx < span_count
            and url_spans[span_idx][0] <= start
            and end <= url_spans[span_idx][1]
        ):
            continue
        host = data[start:end].decode("ascii", "ignore")
        low = host.lower()
        labels = low.split(".")
        if (
            len(labels) < 2
            or any(not lbl or lbl.startswith("-") or lbl.endswith("-") or len(lbl) > 63 for lbl in labels)
            or len(labels[0]) < 2
            or low.startswith(REVERSE_DNS_PREFIX)
        ):
            continue
        found.add(("host", host))


def extract_findings(data):
    """Return a sorted list of unique (kind, value) found in raw bytes."""
    found = set()
    url_spans = []
    scan_ascii_urls(data, found, url_spans)
    scan_wide_urls(data, found, b":\x00/\x00/\x00", pad_before=False)
    scan_wide_urls(data, found, b"\x00:\x00/\x00/", pad_before=True)
    scan_bare_hosts(data, found, url_spans)
    return sorted(found)


def collect_files(targets):
    files = []
    for target in targets:
        if os.path.islink(target) and not os.path.exists(target):
            raise Problem(f"Cannot read target: {target}")
        if not os.path.exists(target):
            raise Problem(f"Cannot read target: {target}")
        if os.path.isfile(target):
            files.append(target)
        elif os.path.isdir(target):
            found_any = False
            for dirpath, dirnames, filenames in os.walk(target):
                dirnames.sort()
                for name in sorted(filenames):
                    path = os.path.join(dirpath, name)
                    if os.path.islink(path) and not os.path.exists(path):
                        continue
                    if os.path.isfile(path):
                        files.append(path)
                        found_any = True
            if not found_any:
                raise Problem(f"No files found under: {target}")
        else:
            raise Problem(f"Cannot read target: {target}")
    return files


def display_label(path):
    try:
        rel = os.path.relpath(path)
        if not rel.startswith(".."):
            return rel
    except ValueError:
        pass
    return path


def main(argv):
    script_path = argv[0]
    args = list(argv[1:])
    list_path = None
    targets = []
    while args:
        arg = args.pop(0)
        if arg == "--list":
            if not args:
                raise Problem("Usage: check-addresses.sh [--list FILE] PROGRAM_OR_FOLDER...")
            list_path = args.pop(0)
        elif arg == "--":
            targets.extend(args)
            break
        elif arg.startswith("-"):
            raise Problem("Usage: check-addresses.sh [--list FILE] PROGRAM_OR_FOLDER...")
        else:
            targets.append(arg)

    if not targets:
        raise Problem("Usage: check-addresses.sh [--list FILE] PROGRAM_OR_FOLDER...")

    if list_path is None:
        repo_root = os.path.dirname(os.path.dirname(os.path.abspath(script_path)))
        list_path = os.path.join(repo_root, "docs", "addresses.txt")
    list_label = display_label(list_path)
    rules = load_list(list_path, list_label)
    files = collect_files(targets)

    unlisted = []
    for path in files:
        try:
            with open(path, "rb") as handle:
                data = handle.read()
        except OSError:
            raise Problem(f"Cannot read target: {path}")
        for kind, value in extract_findings(data):
            matched = False
            for rule in rules:
                if rule.matches(kind, value):
                    rule.used = True
                    matched = True
            if not matched:
                unlisted.append((path, value))

    if unlisted:
        for path, value in unlisted:
            print(f"{path}: {value}")
        print(
            f"Found unlisted web address(es). Add each to {list_label} with its reason, "
            "or remove it from the program.",
            file=sys.stderr,
        )
        return 1

    unused = [rule.raw for rule in rules if not rule.used]
    if unused:
        print(
            f"Hint: listed in {list_label} but not found in the given files:",
            file=sys.stderr,
        )
        for entry in unused:
            print(f"  {entry}", file=sys.stderr)
    return 0


try:
    status = main(sys.argv[1:])
except Problem as problem:
    print(problem, file=sys.stderr)
    status = problem.status
except BaseException:
    print("The address check could not run.", file=sys.stderr)
    status = 2
sys.exit(status)
PY
