#!/usr/bin/env bash
# Checks built programs, web assets, and source files for web addresses and bare
# host names that are not listed in docs/addresses.txt with a reason.
#
#   scripts/check-addresses.sh [--list FILE] [--all] [PROGRAM_OR_FOLDER...] \
#     [--source SOURCE_FILE_OR_FOLDER...]
#
# Exit codes:
#   0  every found address is listed (with --all, unused list entries print as hints)
#   1  one or more unlisted addresses were found
#   2  usage error, bad or missing list, or missing/unreadable/empty target
#
# What this script cannot see:
#   - Addresses inside compressed streams (such as Brotli-compressed .woff2 fonts
#     or compressed Tauri bundle assets; crates/app/pages is checked directly
#     before Tauri bundles it, without licenses.html).
#   - Addresses inside base64-encoded inline SVGs or other encoded/obfuscated
#     data inside JS chunks or binaries.
#   - Addresses assembled at run time from pieces without a scheme or host, or
#     short strings inlined into CPU instructions.
#   - In compiled binaries, scheme URLs whose host ends in an uncommon top-level
#     domain outside the IANA list below (in --source mode, unknown domain-like
#     top-level domains still count).
#   - In compiled binaries, bare host names that have no boundary around them
#     because the compiler packed adjacent Rust string literals back to back
#     (for example `--hostnamegithub.comapi` or `third_partyclaude.aioauth_token`),
#     or bare host names with fewer than three letters before the dot, or names
#     that look like code fields, file names, or reverse-DNS identifiers.
#     --source mode checks quoted strings in our own source files to cover bare
#     host names before the compiler packs them.
#   - Addresses supplied at run time by users, environment variables, or files.
exec python3 -I -X utf8 - "$0" "$@" <<'PY'
import hashlib
import os
import re
import sys

USAGE = (
    "Usage: check-addresses.sh [--list FILE] [--all] [PROGRAM_OR_FOLDER...] "
    "[--source SOURCE_FILE_OR_FOLDER...]"
)

# Fixed Brotli static dictionary shipped by brotli-decompressor (brought in by
# tauri-utils). Stripped only when all 122,784 bytes match this exact SHA-256.
BROTLI_DICT_PREFIX = b"timedownlifeleftback"
BROTLI_DICT_LEN = 122784
BROTLI_DICT_SHA256 = (
    "20e42eb1b511c21806d4d227d07e5dd06877d8ce7b3a817f378f313653f35c70"
)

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
# `https://www.jetbrains.comThis` or `https://app.example.This`).
GLUED_TLD_RE = re.compile(
    r"^((?:https?|wss?)://[^/?#:@]+\.(?:com|org|net|edu|gov|io|dev|app|ai|example))\.?[A-Z][a-z]{2,}$"
)

# Reserved DNS names (RFC 2606, RFC 6761, RFC 6762, RFC 7686).
RESERVED_TLDS = frozenset(
    {"arpa", "example", "invalid", "local", "localhost", "onion", "test"}
)

# Curated list of real top-level domains from the IANA Root Zone Database
# (https://data.iana.org/TLD/tlds-alpha-by-domain.txt, checked 2026-12-28).
# Used to filter scheme URLs in compiled binaries so adjacent code/file text
# like `http://keys.json` or `http://bearersrc.len()` is ignored. In --source
# mode, unknown domain-like TLDs still count.
REAL_TLDS = frozenset(
    {
        # Classic and common gTLDs
        "academy", "aero", "agency", "api", "app", "art", "bank", "best", "biz",
        "blog", "bot", "box", "build", "care", "center", "chat", "click", "cloud",
        "club", "codes", "com", "community", "company", "coop", "data", "day", "design",
        "dev", "digital", "docs", "domains", "earth", "eco", "edu", "email",
        "finance", "foundation", "free", "fun", "game", "games", "global", "gov",
        "group", "guide", "health", "help", "host", "inc", "info", "institute",
        "int", "jobs", "land", "law", "life", "link", "live", "llc", "ltd",
        "media", "mil", "mobi", "money", "museum", "music", "name", "net",
        "network", "new", "news", "now", "one", "online", "org", "page",
        "partners", "pay", "play", "plus", "pro", "run", "safe", "school",
        "security", "services", "shop", "site", "social", "software", "solutions",
        "space", "store", "studio", "support", "systems", "team", "tech", "tel",
        "today", "tools", "top", "travel", "trust", "ventures", "video", "vip",
        "wiki", "win", "works", "world", "xyz", "zone",
        # Country-code TLDs
        "ac", "ae", "ai", "am", "ar", "at", "au", "bd", "be", "bg", "br", "by",
        "ca", "cc", "ch", "cl", "cn", "co", "cr", "cx", "cz", "de", "dk", "ec",
        "ee", "eg", "es", "eu", "fi", "fm", "fr", "gg", "gl", "gr", "hk", "hr",
        "hu", "id", "ie", "il", "im", "in", "io", "is", "it", "jp", "ke", "kr",
        "kz", "la", "li", "lk", "lt", "lu", "lv", "ly", "ma", "me", "mx", "my",
        "ng", "nl", "no", "nu", "nz", "pa", "pe", "ph", "pk", "pl", "pr", "pt",
        "pw", "ro", "rs", "ru", "sa", "se", "sg", "sh", "si", "sk", "so", "su",
        "th", "to", "tr", "tv", "tw", "ua", "uk", "us", "uy", "vc", "vn", "ws",
        "za",
    }
)

# Longer TLDs that may have adjacent .rodata letters glued right after them when
# a string literal ended without a trailing `/` (for example `http://dummy.testcalled`).
GLUED_TAIL_TLDS = frozenset(
    {"app", "cloud", "com", "dev", "edu", "example", "gov", "invalid", "local", "net", "org", "test"}
)

# Two-label public suffixes where `*.suffix` is too broad to allow in the list.
TWO_LABEL_PUBLIC_SUFFIXES = frozenset(
    {
        "ac.jp", "ac.uk", "amazonaws.com", "appspot.com", "azurewebsites.net",
        "cloudfront.net", "co.id", "co.il", "co.in", "co.jp", "co.ke", "co.kr",
        "co.nz", "co.th", "co.uk", "co.za", "com.ar", "com.au", "com.br",
        "com.cn", "com.co", "com.eg", "com.es", "com.hk", "com.mx", "com.my",
        "com.ng", "com.pe", "com.ph", "com.pl", "com.pt", "com.ru", "com.sa",
        "com.sg", "com.tr", "com.tw", "com.ua", "com.vn", "edu.au",
        "firebaseapp.com", "fly.dev", "github.io", "go.jp", "go.kr", "gov.au",
        "gov.br", "gov.cn", "gov.uk", "govt.nz", "herokuapp.com", "me.uk",
        "ne.jp", "net.au", "net.br", "net.cn", "net.in", "net.nz", "net.uk",
        "netlify.app", "onrender.com", "or.jp", "or.kr", "org.au", "org.br",
        "org.cn", "org.in", "org.nz", "org.tw", "org.uk", "pages.dev",
        "railway.app", "sch.uk", "supabase.co", "vercel.app", "web.app",
        "workers.dev",
    }
)

# Bare host names (without a scheme). Anchored on `.TLD` for speed.
BARE_TLDS_BINARY = (
    rb"com|org|net|edu|gov|ai|cloud|example"
    rb"|workers\.dev|pages\.dev|supabase\.co|github\.io|linear\.app|tauri\.app"
)
BARE_TLD_BINARY_RE = re.compile(
    rb"\.(?:" + BARE_TLDS_BINARY + rb")(?![A-Za-z0-9_-]|\.[A-Za-z0-9])",
    re.IGNORECASE,
)

# In quoted strings (web assets and --source mode), also catch .dev/.app/.io/.co.
BARE_TLDS_QUOTED = BARE_TLDS_BINARY + rb"|dev|app|io|co"
BARE_TLD_QUOTED_RE = re.compile(
    rb"\.(?:" + BARE_TLDS_QUOTED + rb")(?![A-Za-z0-9_-]|\.[A-Za-z0-9])",
    re.IGNORECASE,
)

# Host pattern for re-scanning what a `*` wildcard swallowed (even when glued
# directly onto preceding text with no boundary).
TAIL_HOST_RE = re.compile(
    r"(?:[A-Za-z0-9-]+\.)+(?:com|org|net|edu|gov|ai|cloud|example|dev|app|io|co)"
    r"(?![A-Za-z0-9_-]|\.[A-Za-z0-9])",
    re.IGNORECASE,
)

IP_PORT_RE = re.compile(
    rb"(?<![0-9.])(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}):(\d{1,5})(?![0-9])"
)
IP_PORT_TEXT_RE = re.compile(
    r"(?<![0-9.])(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}):(\d{1,5})(?![0-9])"
)
IPV4_RE = re.compile(r"^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$")

# Scheme-relative URLs like `"//cdn.host.com/x"` or `url(//cdn.host.com/x)` or `src=//cdn.host.com/x`.
SCHEME_REL_RE = re.compile(
    r"""(?:^|["'`(=])(//[A-Za-z0-9._~:/?#\[\]@!$&'()*+,;=%{}-]+)"""
)

REVERSE_DNS_PREFIX = ("com.", "org.", "net.", "io.", "gov.", "edu.")

API_GITHUB_FORBIDDEN_PREFIXES = (
    "repos/",
    "repositories/",
    "orgs/",
    "users/",
    "gists/",
    "graphql",
    "search/",
    "app/",
    "applications/",
    "notifications",
    "feeds",
    "events",
    "meta",
    "octocat",
    "zen",
    "markdown",
    "licenses",
    "gitignore",
    "codes_of_conduct",
    "emojis",
    "advisories",
)

WEB_ASSET_EXTS = frozenset({".js", ".mjs", ".cjs", ".html", ".htm", ".css", ".svg"})
JS_TS_EXTS = frozenset({".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"})

SOURCE_SKIP_DIRS = frozenset(
    {
        ".git",
        "binaries",
        "dist",
        "gallery",
        "gen",
        "icons",
        "licenses",
        "node_modules",
        "playwright-report",
        "stand_in",
        "target",
        "test-results",
        "tests",
        "wire",
    }
)


class Problem(Exception):
    status = 2


def is_valid_ipv4(text):
    m = IPV4_RE.match(text)
    if not m:
        return False
    for part in m.groups():
        if len(part) > 1 and part.startswith("0"):
            return False
        if int(part) > 255:
            return False
    return True


def is_valid_ip_port(ip, port_str):
    if not is_valid_ipv4(ip):
        return False
    if port_str.startswith("0"):
        return False
    port = int(port_str)
    return 1 <= port <= 65535


def has_three_letters_before_dot(host):
    labels = host.lower().split(".")
    if len(labels) < 2:
        return False
    before = labels[:-1]
    total = sum(1 for lbl in before for ch in lbl if ch.isalpha())
    return total >= 3 and any(sum(1 for ch in lbl if ch.isalpha()) >= 3 for lbl in before)


def is_valid_dns_label(lbl, allow_placeholder=False):
    if not lbl or len(lbl) > 63:
        return False
    if allow_placeholder and ("{" in lbl and "}" in lbl):
        cleaned = re.sub(r"\$\{[^}]*\}|\{[^}]*\}", "x", lbl)
        if not cleaned or cleaned.startswith("-") or cleaned.endswith("-"):
            return False
        return all(ch.isalnum() or ch == "-" for ch in cleaned)
    if lbl.startswith("-") or lbl.endswith("-"):
        return False
    return all(ch.isalnum() or ch == "-" for ch in lbl)


def is_allowed_tld(tld, source_mode=False):
    low = tld.lower()
    if low in RESERVED_TLDS or low in REAL_TLDS:
        return True
    if low.startswith("xn--") and len(low) >= 6 and all(ch.isalnum() or ch == "-" for ch in low):
        return True
    if source_mode:
        return 2 <= len(low) <= 24 and low.isalpha()
    if low.isalpha():
        for glued in GLUED_TAIL_TLDS:
            if len(low) > len(glued) and low.startswith(glued):
                return True
    return False


def strip_brotli_dictionary(data):
    pos = data.find(BROTLI_DICT_PREFIX)
    if pos == -1:
        return data
    out = bytearray()
    last = 0
    while pos != -1:
        end = pos + BROTLI_DICT_LEN
        if (
            end <= len(data)
            and hashlib.sha256(data[pos:end]).hexdigest() == BROTLI_DICT_SHA256
        ):
            out.extend(data[last:pos])
            out.append(0)
            last = end
            pos = data.find(BROTLI_DICT_PREFIX, end)
        else:
            pos = data.find(BROTLI_DICT_PREFIX, pos + 1)
    if last == 0:
        return data
    out.extend(data[last:])
    return bytes(out)


def is_forbidden_api_github_tail(tail):
    low = tail.lstrip("/").lower()
    if not low:
        return False
    if "releases" in low or "/repos/" in low:
        return True
    return low.startswith(API_GITHUB_FORBIDDEN_PREFIXES)


def tail_has_hidden_address(piece):
    if "://" in piece:
        for url in split_embedded_urls(piece, source_mode=False):
            if url:
                return True
    for m in IP_PORT_TEXT_RE.finditer(piece):
        ip, port_str = m.group(1), m.group(2)
        if is_valid_ip_port(ip, port_str) and ip not in ("127.0.0.1", "0.0.0.0"):
            return True
    for m in TAIL_HOST_RE.finditer(piece):
        candidate = m.group(0)
        low = candidate.lower()
        labels = low.split(".")
        if (
            len(labels) >= 2
            and all(is_valid_dns_label(lbl) for lbl in labels)
            and not low.startswith(REVERSE_DNS_PREFIX)
            and has_three_letters_before_dot(candidate)
        ):
            return True
    return False


class Rule:
    def __init__(self, raw, kind, regex, line_no, host_low="", has_star=False):
        self.raw = raw
        self.kind = kind  # "url" or "host"
        self.regex = regex
        self.line_no = line_no
        self.host_low = host_low
        self.has_star = has_star
        self.used = False

    def matches(self, kind, value):
        if self.kind != kind:
            return False
        m = self.regex.fullmatch(value)
        if m is None:
            return False
        if self.has_star:
            for piece in m.groups():
                if not piece:
                    continue
                if self.host_low == "api.github.com" and is_forbidden_api_github_tail(piece):
                    return False
                if tail_has_hidden_address(piece):
                    return False
        return True


def glob_to_regex(text, wildcard_re):
    parts = text.split("*")
    return f"({wildcard_re})".join(re.escape(part) for part in parts)


def is_trailing_glued_tld_host(host):
    """True for narrow binary-glue patterns like `dummy.test*`."""
    if host.count("*") != 1 or not host.endswith("*"):
        return False
    base = host[:-1]
    labels = base.lower().split(".")
    if len(labels) < 2 or any(not is_valid_dns_label(lbl) for lbl in labels):
        return False
    return labels[-1] in RESERVED_TLDS or labels[-1] in REAL_TLDS


def validate_host_pattern(host, list_label, line_no, raw, allow_trailing_glue=False):
    if not host or "@" in host or "/" in host:
        raise Problem(f"{list_label}:{line_no}: missing or invalid address")
    if "*" not in host:
        return
    if allow_trailing_glue and is_trailing_glued_tld_host(host):
        return
    labels = host.lower().split(".")
    if host == "*" or len(labels) < 3 or any("*" in lbl for lbl in labels[-2:]):
        raise Problem(f"{list_label}:{line_no}: pattern is too broad: {raw}")
    if f"{labels[-2]}.{labels[-1]}" in TWO_LABEL_PUBLIC_SUFFIXES:
        if len(labels) < 4 or any("*" in lbl for lbl in labels[-3:]):
            raise Problem(f"{list_label}:{line_no}: pattern is too broad: {raw}")


def compile_rule(entry, list_label, line_no):
    if not entry or any(ch.isspace() for ch in entry):
        raise Problem(f"{list_label}:{line_no}: missing or invalid address")

    has_star = "*" in entry
    if "://" in entry or entry.startswith("//"):
        if "://" in entry:
            scheme, rest = entry.split("://", 1)
            scheme_low = scheme.lower()
            if scheme_low not in ("http", "https", "ws", "wss") or "*" in scheme:
                raise Problem(f"{list_label}:{line_no}: missing or invalid address")
            prefix_re = "(?i:" + re.escape(scheme_low) + ")://"
            norm_prefix = scheme_low + "://"
        else:
            rest = entry[2:]
            prefix_re = "//"
            norm_prefix = "//"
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

        trailing_glue = not port and not tail and is_trailing_glued_tld_host(host)
        validate_host_pattern(
            host, list_label, line_no, entry, allow_trailing_glue=trailing_glue
        )

        if trailing_glue:
            base = host[:-1]
            host_re = "(?i:" + re.escape(base) + r")([^./@:?#\s]*(?:/[^\s]*)?)"
            port_re = ""
            tail_re = ""
        else:
            host_re = "(?i:" + glob_to_regex(host, r"[^/@:?#\s]+") + ")"
            if port:
                if tail:
                    port_re = glob_to_regex(port, r"[^/@:?#\s]*")
                else:
                    port_re = glob_to_regex(port, r"[^/@:?#\s]*(?:/[^\s]*)?")
            else:
                port_re = ""
            tail_re = glob_to_regex(tail, r"[^\s]*") if tail else ""
        regex = re.compile(prefix_re + host_re + port_re + tail_re)
        norm = norm_prefix + host.lower() + port + tail
        return Rule(entry, "url", regex, line_no, host.lower(), has_star), ("url", norm)

    # Bare IPv4 with port (e.g. 203.0.113.9:443 or 203.0.113.9:*)
    if ":" in entry and "/" not in entry and "@" not in entry:
        ip, port = entry.split(":", 1)
        if not is_valid_ipv4(ip) or not port:
            raise Problem(f"{list_label}:{line_no}: missing or invalid address")
        if port != "*" and not (port.isdigit() and is_valid_ip_port(ip, port)):
            raise Problem(f"{list_label}:{line_no}: missing or invalid address")
        port_re = r"(\d{1,5})" if port == "*" else re.escape(port)
        regex = re.compile(re.escape(ip) + ":" + port_re)
        return Rule(entry, "host", regex, line_no, ip, has_star), ("host", entry)

    if "/" in entry or ":" in entry or "@" in entry or "." not in entry:
        raise Problem(f"{list_label}:{line_no}: missing or invalid address")
    validate_host_pattern(entry, list_label, line_no, entry)
    regex = re.compile("(?i:" + glob_to_regex(entry, r"[^/@:?#\s]+") + ")")
    return Rule(entry, "host", regex, line_no, entry.lower(), has_star), ("host", entry.lower())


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


def normalize_url(url):
    """Normalize leading-dot hosts (`https://.host.com`) to `https://*.host.com`."""
    if "://" in url:
        scheme, rest = url.split("://", 1)
        if rest.startswith("."):
            return f"{scheme}://*{rest}"
    return url


def has_real_host(url, source_mode=False):
    """True when authority is localhost, an IP, or ends in a real/reserved TLD."""
    if "://" in url:
        after = url.split("://", 1)[1]
    elif url.startswith("//"):
        after = url[2:]
    else:
        return False
    if not after:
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
        end = host_port.find("]")
        return end != -1 and ":" in host_port[1:end]
    if ":" in host_port:
        host, port = host_port.split(":", 1)
        if not host:
            return False
        if port and not (port[0].isdigit() or port[0] in ("{", "$")):
            return False
    else:
        host = host_port

    low = host.lower()
    if low == "localhost" or is_valid_ipv4(low):
        return True

    # Leading wildcard / dot / template placeholder (e.g. `*.ingest.makers.com`,
    # `.ingest.makers.com`, `{region}.ingest.makers.com`, `${r}.host.com`).
    if low.startswith("*."):
        labels = low[2:].split(".")
        if len(labels) < 2:
            return False
        return all(is_valid_dns_label(lbl, allow_placeholder=True) for lbl in labels[:-1]) and is_allowed_tld(
            labels[-1], source_mode=source_mode
        )
    if low.startswith("."):
        labels = low[1:].split(".")
        if len(labels) < 2:
            return False
        return all(is_valid_dns_label(lbl, allow_placeholder=True) for lbl in labels[:-1]) and is_allowed_tld(
            labels[-1], source_mode=source_mode
        )

    if "." not in low:
        return False
    labels = low.split(".")
    if len(labels) < 2:
        return False
    if not all(is_valid_dns_label(lbl, allow_placeholder=True) for lbl in labels[:-1]):
        return False
    return is_allowed_tld(labels[-1], source_mode=source_mode)


def split_embedded_urls(text, source_mode=False):
    starts = [m.start() for m in EMBEDDED_SCHEME_RE.finditer(text)]
    if not starts:
        return []
    out = []
    for i, start in enumerate(starts):
        end = starts[i + 1] if i + 1 < len(starts) else len(text)
        cleaned = normalize_url(trim_url(text[start:end]))
        if "://" in cleaned and has_real_host(cleaned, source_mode=source_mode):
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


def scan_ascii_urls(data, found, url_spans, source_mode=False):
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
        body = sep + 3
        # Rust compact format_args! puts 1..=8 non-URL marker/length bytes
        # (such as `\xc0\x15`) between `https://` and `.ingest.makers.com/v1`.
        if not source_mode and body < n and data[body] not in URL_BYTES:
            gap = body
            gap_limit = min(n, body + 8)
            while gap < gap_limit and data[gap] not in URL_BYTES:
                gap += 1
            if (
                gap < n
                and data[gap] == ord(".")
                and gap + 1 < n
                and chr(data[gap + 1]).isalnum()
            ):
                end = gap
                while end < n and data[end] in URL_BYTES:
                    end += 1
                scheme = data[start:sep].decode("ascii", "ignore")
                rest = data[gap:end].decode("ascii", "ignore")
                candidate = trim_url(f"{scheme}://*{rest}")
                if has_real_host(candidate, source_mode=False):
                    url_spans.append((start, end))
                    found.add(("url", candidate))
                pos = end
                continue

        end = body
        while end < n and data[end] in URL_BYTES:
            end += 1
        if end > body:
            raw = data[start:end].decode("ascii", "ignore")
            urls = split_embedded_urls(raw, source_mode=source_mode)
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
            for url in split_embedded_urls(raw, source_mode=False):
                found.add(("url", url))
        pos = max(cur, sep + 6)


def scan_scheme_relative_urls(text, found, source_mode=False):
    for m in SCHEME_REL_RE.finditer(text):
        raw = trim_url(m.group(1))
        if has_real_host(raw, source_mode=source_mode):
            found.add(("url", raw))


def scan_ip_ports(data, found, url_spans):
    span_idx = 0
    span_count = len(url_spans)
    for m in IP_PORT_RE.finditer(data):
        start, end = m.start(), m.end()
        while span_idx < span_count and url_spans[span_idx][1] <= start:
            span_idx += 1
        if (
            span_idx < span_count
            and url_spans[span_idx][0] <= start
            and end <= url_spans[span_idx][1]
        ):
            continue
        ip = m.group(1).decode("ascii", "ignore")
        port_str = m.group(2).decode("ascii", "ignore")
        if ip in ("127.0.0.1", "0.0.0.0"):
            continue
        if is_valid_ip_port(ip, port_str):
            found.add(("host", f"{ip}:{port_str}"))


def scan_bare_hosts(data, found, url_spans, extended_tlds=False, binary_mode=True):
    pattern = BARE_TLD_QUOTED_RE if extended_tlds else BARE_TLD_BINARY_RE
    span_idx = 0
    span_count = len(url_spans)
    for match in pattern.finditer(data):
        tld_start, end = match.start(), match.end()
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
        # A split format string in .rodata can leave `.ingest.makers.com/v1`.
        if host.startswith("."):
            host = host[1:]
        low = host.lower()
        # Skip macOS app bundle paths such as `Nonlinear.app/Contents/MacOS/non`.
        if low.endswith(".app") and data[end : end + 10] == b"/Contents/":
            continue
        labels = low.split(".")
        if (
            len(labels) < 2
            or any(not is_valid_dns_label(lbl) for lbl in labels)
            or low.startswith(REVERSE_DNS_PREFIX)
            or not has_three_letters_before_dot(host)
        ):
            continue
        if binary_mode and any("--" in lbl and not lbl.startswith("xn--") for lbl in labels):
            continue
        found.add(("host", host))


def extract_js_quoted_strings(text):
    """Extract string and template literal contents from JS/TS/CSS/HTML text."""
    out = []
    n = len(text)
    i = 0
    prev_sig = ""
    regex_prev = frozenset("=(,;:!&|?[{\n")
    while i < n:
        ch = text[i]
        if ch == "/" and i + 1 < n and text[i + 1] == "/":
            nl = text.find("\n", i + 2)
            i = n if nl == -1 else nl + 1
            continue
        if ch == "/" and i + 1 < n and text[i + 1] == "*":
            end = text.find("*/", i + 2)
            i = n if end == -1 else end + 2
            continue
        if ch == "/" and (not prev_sig or prev_sig in regex_prev):
            # Skip simple JS regex literal so `/` containing `'` doesn't start a string.
            j = i + 1
            in_class = False
            closed = False
            while j < n and text[j] != "\n":
                c = text[j]
                if c == "\\":
                    j += 2
                    continue
                if c == "[":
                    in_class = True
                elif c == "]":
                    in_class = False
                elif c == "/" and not in_class:
                    closed = True
                    j += 1
                    break
                j += 1
            if closed:
                prev_sig = "/"
                i = j
                continue
        if ch in ('"', "'"):
            quote = ch
            j = i + 1
            buf = []
            closed = False
            while j < n:
                c = text[j]
                if c == "\\":
                    if j + 1 < n:
                        buf.append(text[j + 1])
                        j += 2
                        continue
                    break
                if c == "\n":
                    break
                if c == quote:
                    closed = True
                    j += 1
                    break
                buf.append(c)
                j += 1
            if closed:
                out.append("".join(buf))
                prev_sig = quote
                i = j
            else:
                i += 1
            continue
        if ch == "`":
            j = i + 1
            buf = []
            closed = False
            while j < n:
                c = text[j]
                if c == "\\":
                    if j + 1 < n:
                        buf.append(text[j + 1])
                        j += 2
                        continue
                    break
                if c == "`":
                    closed = True
                    j += 1
                    break
                buf.append(c)
                j += 1
            if closed:
                out.append("".join(buf))
                prev_sig = "`"
                i = j
            else:
                i += 1
            continue
        if not ch.isspace():
            prev_sig = ch
        i += 1
    return out


def strip_rust_cfg_test(text):
    """Remove items annotated with #[cfg(test)] from Rust source."""
    out = []
    n = len(text)
    i = 0
    while i < n:
        idx = text.find("#[cfg(test)]", i)
        if idx == -1:
            out.append(text[i:])
            break
        out.append(text[i:idx])
        # Advance past the annotated item (either `;` or matching `{ ... }`).
        j = idx + len("#[cfg(test)]")
        depth = 0
        saw_brace = False
        while j < n:
            ch = text[j]
            if ch == "/" and j + 1 < n and text[j + 1] == "/":
                nl = text.find("\n", j + 2)
                j = n if nl == -1 else nl + 1
                continue
            if ch == "/" and j + 1 < n and text[j + 1] == "*":
                bdepth = 1
                j += 2
                while j + 1 < n and bdepth > 0:
                    if text[j] == "/" and text[j + 1] == "*":
                        bdepth += 1
                        j += 2
                    elif text[j] == "*" and text[j + 1] == "/":
                        bdepth -= 1
                        j += 2
                    else:
                        j += 1
                continue
            if ch == '"':
                j += 1
                while j < n:
                    if text[j] == "\\":
                        j += 2
                        continue
                    if text[j] == '"':
                        j += 1
                        break
                    j += 1
                continue
            if ch == "{":
                depth += 1
                saw_brace = True
            elif ch == "}":
                if depth > 0:
                    depth -= 1
                    if saw_brace and depth == 0:
                        j += 1
                        break
            elif ch == ";" and not saw_brace and depth == 0:
                j += 1
                break
            j += 1
        i = j
    return "".join(out)


def extract_rust_quoted_strings(text):
    """Extract normal and raw Rust string literals, skipping comments and #[cfg(test)]."""
    text = strip_rust_cfg_test(text)
    out = []
    n = len(text)
    i = 0
    while i < n:
        ch = text[i]
        if ch == "/" and i + 1 < n and text[i + 1] == "/":
            nl = text.find("\n", i + 2)
            i = n if nl == -1 else nl + 1
            continue
        if ch == "/" and i + 1 < n and text[i + 1] == "*":
            depth = 1
            i += 2
            while i + 1 < n and depth > 0:
                if text[i] == "/" and text[i + 1] == "*":
                    depth += 1
                    i += 2
                elif text[i] == "*" and text[i + 1] == "/":
                    depth -= 1
                    i += 2
                else:
                    i += 1
            continue
        # Raw string: r"...", r#"..."#, br#"..."#, cr#"..."#
        if ch in ("r", "b", "c"):
            prev = text[i - 1] if i > 0 else " "
            if not (prev.isalnum() or prev == "_"):
                j = i
                if ch in ("b", "c") and j + 1 < n and text[j + 1] == "r":
                    j += 1
                if text[j] == "r":
                    k = j + 1
                    hashes = 0
                    while k < n and text[k] == "#":
                        hashes += 1
                        k += 1
                    if k < n and text[k] == '"':
                        closing = '"' + "#" * hashes
                        end = text.find(closing, k + 1)
                        if end != -1:
                            out.append(text[k + 1 : end])
                            i = end + len(closing)
                            continue
        # Character literal like `'"'` so it doesn't open a string.
        if ch == "'":
            if i + 2 < n and text[i + 1] != "\\" and text[i + 2] == "'":
                i += 3
                continue
            if i + 3 < n and text[i + 1] == "\\" and text[i + 3] == "'":
                i += 4
                continue
            i += 1
            continue
        if ch == '"':
            j = i + 1
            buf = []
            while j < n:
                c = text[j]
                if c == "\\":
                    if j + 1 < n:
                        nxt = text[j + 1]
                        if nxt == "\n":
                            j += 2
                            while j < n and text[j] in " \t":
                                j += 1
                            continue
                        buf.append(nxt)
                        j += 2
                        continue
                    break
                if c == '"':
                    j += 1
                    break
                buf.append(c)
                j += 1
            out.append("".join(buf))
            i = j
            continue
        i += 1
    return out


def scan_quoted_string_value(text, found, source_mode=True):
    raw = text.encode("utf-8", "ignore")
    url_spans = []
    scan_ascii_urls(raw, found, url_spans, source_mode=source_mode)
    scan_scheme_relative_urls(text, found, source_mode=source_mode)
    scan_ip_ports(raw, found, url_spans)
    scan_bare_hosts(raw, found, url_spans, extended_tlds=True, binary_mode=False)


def extract_built_findings(path, data):
    """Extract findings from a compiled program or built web asset."""
    data = strip_brotli_dictionary(data)
    found = set()
    url_spans = []
    ext = os.path.splitext(path)[1].lower()
    is_web = ext in WEB_ASSET_EXTS
    scan_ascii_urls(data, found, url_spans, source_mode=False)
    scan_wide_urls(data, found, b":\x00/\x00/\x00", pad_before=False)
    scan_wide_urls(data, found, b"\x00:\x00/\x00/", pad_before=True)
    scan_ip_ports(data, found, url_spans)
    scan_bare_hosts(data, found, url_spans, extended_tlds=False, binary_mode=not is_web)
    if is_web:
        text = data.decode("utf-8", "ignore")
        scan_scheme_relative_urls(text, found, source_mode=False)
        for quoted in extract_js_quoted_strings(text):
            scan_quoted_string_value(quoted, found, source_mode=False)
    return sorted(found)


def extract_source_findings(path, data):
    """Extract findings from quoted strings in our own source files."""
    ext = os.path.splitext(path)[1].lower()
    if ext in (".html", ".htm", ".css", ".svg"):
        return extract_built_findings(path, data)
    text = data.decode("utf-8", "ignore")
    found = set()
    if ext == ".rs":
        strings = extract_rust_quoted_strings(text)
    elif ext in JS_TS_EXTS:
        strings = extract_js_quoted_strings(text)
    else:
        # Shell or config files: strip full-line `#` comments, then scan quoted strings.
        cleaned = "\n".join(
            line for line in text.splitlines() if not line.lstrip().startswith("#")
        )
        strings = extract_js_quoted_strings(cleaned)
    for item in strings:
        scan_quoted_string_value(item, found, source_mode=True)
    return sorted(found)


def is_skipped_source_file(name):
    low = name.lower()
    if low == "testing.rs" or low.endswith("_tests.rs") or low.endswith("_test.rs"):
        return True
    for marker in (".test.", ".spec."):
        if marker in low:
            return True
    return False


def collect_files(target_specs):
    files = []
    for mode, target in target_specs:
        if os.path.islink(target) and not os.path.exists(target):
            raise Problem(f"Cannot read target: {target}")
        if not os.path.exists(target):
            raise Problem(f"Cannot read target: {target}")
        if os.path.isfile(target):
            try:
                size = os.path.getsize(target)
            except OSError:
                raise Problem(f"Cannot read target: {target}")
            if size == 0:
                raise Problem(f"Target file is empty: {target}")
            files.append((mode, target))
        elif os.path.isdir(target):
            found_any = False

            def on_walk_error(err):
                bad = err.filename or target
                raise Problem(f"Cannot read target: {bad}")

            for dirpath, dirnames, filenames in os.walk(target, onerror=on_walk_error):
                if mode == "source":
                    dirnames[:] = sorted(d for d in dirnames if d not in SOURCE_SKIP_DIRS)
                else:
                    dirnames.sort()
                in_pages_dir = os.path.basename(os.path.normpath(dirpath)) == "pages"
                for name in sorted(filenames):
                    if in_pages_dir and name == "licenses.html":
                        continue
                    if mode == "source" and is_skipped_source_file(name):
                        continue
                    path = os.path.join(dirpath, name)
                    if os.path.islink(path) and not os.path.exists(path):
                        continue
                    if os.path.isfile(path):
                        files.append((mode, path))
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
    show_unused = False
    mode = "built"
    target_specs = []
    while args:
        arg = args.pop(0)
        if arg == "--list":
            if not args:
                raise Problem(USAGE)
            list_path = args.pop(0)
        elif arg == "--all":
            show_unused = True
        elif arg == "--source":
            mode = "source"
        elif arg == "--":
            for rest in args:
                target_specs.append((mode, rest))
            break
        elif arg.startswith("-"):
            raise Problem(USAGE)
        else:
            target_specs.append((mode, arg))

    if not target_specs:
        raise Problem(USAGE)

    if list_path is None:
        repo_root = os.path.dirname(os.path.dirname(os.path.abspath(script_path)))
        list_path = os.path.join(repo_root, "docs", "addresses.txt")
    list_label = display_label(list_path)
    rules = load_list(list_path, list_label)
    files = collect_files(target_specs)

    unlisted = []
    for file_mode, path in files:
        try:
            with open(path, "rb") as handle:
                data = handle.read()
        except OSError:
            raise Problem(f"Cannot read target: {path}")
        if file_mode == "source":
            findings = extract_source_findings(path, data)
        else:
            findings = extract_built_findings(path, data)
        for kind, value in findings:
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
            "Found unlisted web address(es). In compiled programs, text after an address "
            f"may belong to the next string in the file. Add each to {list_label} with "
            "its reason, or remove it from the program.",
            file=sys.stderr,
        )
        return 1

    if show_unused:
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
