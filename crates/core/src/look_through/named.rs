//! Sign-ins and values whose names say what they are.

use std::sync::LazyLock;

use regex::Regex;

use super::forms::{entropy, pattern};
use super::{Hit, Kind};

fn logins(text: &str, hits: &mut Vec<Hit>) {
    static LOGIN: LazyLock<Regex> = LazyLock::new(|| {
        pattern(r#"(?i)[a-z][a-z0-9+.-]*://([^:/\s?#@"'()<>,;]+(?::[^/\s?#@"'<>,]*)?)@"#)
    });
    for parts in LOGIN.captures_iter(text) {
        let Some(login) = parts.get(1) else { continue };
        let (user, password) = login
            .as_str()
            .split_once(':')
            .unwrap_or((login.as_str(), ""));
        // The part before @ may be an address and port used as a name.
        if user.parse::<std::net::Ipv4Addr>().is_ok() && password.parse::<u16>().is_ok() {
            continue;
        }
        let (kind, len) =
            if !password.is_empty() && !placeholder(login.as_str()) && !placeholder(password) {
                (Kind::Password, login.len())
            } else if random_word(user) {
                (Kind::Key, user.len())
            } else {
                continue;
            };
        hits.push(Hit {
            from: login.start(),
            to: login.start() + len,
            kind,
            form: "looks like a sign-in in a link",
        });
    }
}

pub(super) fn find(text: &str, hits: &mut Vec<Hit>) {
    static LABEL: LazyLock<Regex> = LazyLock::new(|| {
        pattern(concat!(
            r"(?i)(?:pass(?:w(?:or)?d|phrase)?|pwd|(?:secret[ _-]?)?(?:(?:api|access)[ _-]?key|token)|",
            r"(?:secret|private|signing|encryption|master|app|account)[ _-]?key|secret|",
            r"bearer|basic|auth(?:orization)?|[?&](?:key|signature|sig)|identified[ \t]+by|",
            r#"cookie:[ \t]*[\w.-]+|;[ \t]*(?:session(?:id)?|sid)|(?-i:-u)[ \t]+[^:\s]+|(?-i:-p))"#,
            r#"(?:[_-][a-z0-9]+)*(?:\\?["'])?[ \t]*"#,
            r#"(?::[ \t]*(?:&?[a-z_][a-z0-9_]*[ \t]+|&?str(?:ing)?)=|:=|=>|={1,3}|:|\|\||,|[ \t])"#,
            r"[ \t]*(?:(?:\\|[|>][-+]?)?\r?\n[ \t]*)?",
        ))
    });
    static VALUE: LazyLock<Regex> = LazyLock::new(|| {
        // An equals sign can pad base64. Don't read through the next
        // assignment or a chain of empty assignments scans the tail each time.
        pattern(concat!(
            r#"^(?:\\"([^"\r\n]+?)\\"|(?:r#*|b)?"((?:[^"\\\r\n]|\\.)+)"|b?'([^'\r\n]+)'|\x60([^\x60\r\n]+)\x60|"#,
            r#"(data:image/[\w+.-]+;base64,[a-zA-Z0-9+/=]+|[^\s"'\x60;,()\[\]&|\\=]+={0,2}))"#,
        ))
    });
    // A known form gives an exact end even before punctuation that
    // could be part of a password. Keep its range and explanation.
    let listed = hits.len();
    hits.sort_unstable_by_key(|hit| hit.from);
    if text.contains("://") {
        logins(text, hits);
    }
    let mut end = 0;
    for label in LABEL.find_iter(text) {
        if label.start() < end {
            continue;
        }
        let rest = &text[label.end()..];
        let before = &text[..label.start()];
        let name = label.as_str().trim_end();
        // A comma introduces a fallback in getenv, but usually just
        // separates names in a list. Repeated labels have no value yet.
        if rest.starts_with(label.as_str())
            || (name.ends_with(',') && !before.trim_end_matches(['"', '\'']).ends_with("getenv("))
        {
            continue;
        }
        let Some(parts) = VALUE.captures(rest) else {
            continue;
        };
        let Some(value) = parts.iter().skip(1).flatten().next() else {
            continue;
        };
        let quoted = value.start() > 0;
        let mut word = value.as_str();
        let mut from = label.end() + value.start();
        if !quoted {
            if before.ends_with(['?', '&']) || name.starts_with(['?', '&']) {
                word = word.split('#').next().unwrap_or_default();
            }
            word = word.trim_end_matches(['.', '?']);
        }
        // A quoted header may include the scheme inside the same quotes.
        if let Some((scheme, token)) = word.split_once(' ')
            && (scheme.eq_ignore_ascii_case("bearer") || scheme.eq_ignore_ascii_case("basic"))
        {
            let token = token.trim_start();
            from += word.len() - token.len();
            word = token;
        }
        // Rejected values can contain another label near the end. Don't
        // read a long chain of colon-separated names from every colon.
        end = (from + word.len()).saturating_sub(64);
        if hits[..listed]
            .binary_search_by_key(&from, |hit| hit.from)
            .is_ok()
        {
            continue;
        }
        let name = name.to_ascii_lowercase();
        let password = name.starts_with("pass")
            || name.starts_with("pwd")
            || name.starts_with("identified")
            || name.starts_with('-');
        let strong = name.contains([':', '=', '|', ','])
            || matches!(name.as_str(), "bearer" | "basic" | "-p")
            || name.starts_with("identified")
            || (password && quoted)
            || config_line(before, &name);
        // A label can itself be the value in a dictionary of names.
        let field = text[..label.end()].trim_end_matches([' ', '\t', ':', '=', '"', '\'']);
        let field = field
            .rsplit(|c: char| !c.is_ascii_alphanumeric() && c != '_')
            .next()
            .unwrap_or_default();
        if !quoted && rest[value.end()..].starts_with('(')
            || field.eq_ignore_ascii_case(word)
            || (!strong && !random_word(word))
            || (strong && !plausible(word, quoted))
        {
            continue;
        }
        end = from + word.len();
        let (kind, form) = if password {
            (Kind::Password, "looks like a password")
        } else {
            (Kind::Key, "looks like a key after its name")
        };
        hits.push(Hit {
            from,
            to: end,
            kind,
            form,
        });
    }
}

// A .netrc entry or a Dockerfile ENV line uses a space instead of '='.
fn config_line(before: &str, name: &str) -> bool {
    let before = before.trim_end_matches(|c: char| c.is_ascii_alphanumeric() || c == '_');
    let prefix = before.trim_end_matches([' ', '\t']);
    prefix.ends_with("ENV")
        || (name == "password"
            && (prefix.is_empty()
                || prefix.ends_with('\n')
                || prefix.split_ascii_whitespace().rev().nth(1) == Some("login")))
}

pub(super) fn placeholder(s: &str) -> bool {
    static REFERENCE: LazyLock<Regex> = LazyLock::new(|| {
        pattern(concat!(
            r"^(?:\$[a-zA-Z_]\w*|%\w+%|\{\{.*\}\}|<[\w .-]+>|",
            r"(?:\w+\.)*(?:env|self)\.[\w.]+|\w*<[\w:]+>|",
            r"\{\w+\}|\w*\{\}|[a-zA-Z]+%20\{\w+\}|\|.*\|)$",
        ))
    });
    s.starts_with("YOUR_")
        || s.ends_with("EXAMPLE")
        || s.contains("::")
        || s.contains("</")
        || s.contains("://")
        || s.contains("${")
        || s.starts_with("change_me")
        || s.starts_with("not-a-real-")
        || s.starts_with("paste-your-")
        || s.starts_with("example-")
        || s.contains("...")
        || s.starts_with("-----BEGIN")
        || [
            "password", "secret", "token", "redacted", "example", "bearer", "basic", "base64",
        ]
        .iter()
        .any(|name| s.eq_ignore_ascii_case(name))
        || s.bytes().all(|b| matches!(b, b'x' | b'X' | b'*'))
        || REFERENCE.is_match(s)
}

// In prose a word after a space needs more evidence than an assignment.
fn random_word(s: &str) -> bool {
    s.len() >= 12
        && s.bytes().any(|b| b.is_ascii_digit())
        && s.bytes().any(|b| b.is_ascii_alphabetic())
        && plausible(s, false)
}

pub(super) fn plausible(s: &str, quoted: bool) -> bool {
    static PATH: LazyLock<Regex> =
        LazyLock::new(|| pattern(r"^(?:~?|\.\.?|\$\w+|[\w.-]+)(?:/[\w.-]+){2,}$"));
    // A slash can also be a base64 letter. A path has word-like parts.
    if s.contains('/')
        && PATH.is_match(s)
        && !s
            .split('/')
            .any(|part| part.len() >= 12 && entropy(part) >= 3.4)
    {
        return false;
    }
    if s.len() < 6
        || s.chars().count() < 6
        || placeholder(s)
        || (!quoted && (s.starts_with(':') || s.ends_with(':')))
        || (!quoted
            && s.ends_with('=')
            && s.len() < 12
            && s.trim_end_matches('=')
                .bytes()
                .all(|b| b.is_ascii_alphabetic() || b == b'_'))
    {
        return false;
    }
    let digit = s.bytes().any(|b| b.is_ascii_digit());
    let symbol = s
        .bytes()
        .any(|b| b.is_ascii_punctuation() && !b"_-.".contains(&b));
    let chance = entropy(s);
    if s.contains(char::is_whitespace) {
        return chance >= 3.0
            && (digit && s.trim() == s
                || quoted
                    && s.len() >= 20
                    && s.split_whitespace().count() >= 4
                    && s.bytes().all(|b| b.is_ascii_lowercase() || b == b' '));
    }
    if s.contains('_')
        && s.trim_end_matches('=')
            .bytes()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
    {
        return s.len() >= 20 && digit;
    }
    if s.contains('.')
        && s.split('.').all(|part| {
            part.starts_with(|c: char| c.is_ascii_alphabetic())
                && part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
        })
    {
        return digit && (chance >= 3.15 || s.len() >= 16);
    }
    let mixed = s.bytes().any(|b| b.is_ascii_lowercase())
        && (s
            .as_bytes()
            .windows(2)
            .any(|pair| pair.iter().all(u8::is_ascii_uppercase))
            || (quoted && s.bytes().filter(u8::is_ascii_uppercase).count() >= 2));
    if (digit && (s.len() >= 7 || symbol)) || mixed || symbol {
        chance >= 2.5
    } else {
        (s.len() >= 12 && !s.contains(['_', '-']) && chance >= 3.4)
            || (s.len() >= 16 && s.split('-').count() >= 3 && chance >= 3.0)
    }
}
