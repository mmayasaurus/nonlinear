//! Sign-ins and values whose names say what they are.

use std::sync::LazyLock;

use regex::Regex;

use super::forms::{entropy, pattern};
use super::{Hit, Kind};

fn logins(text: &str, hits: &mut Vec<Hit>) {
    // People sometimes paste unescaped punctuation in a connection string.
    // With a password the last @ separates the host.
    static LOGIN: LazyLock<Regex> = LazyLock::new(|| {
        pattern(r#"(?i)[a-z][a-z0-9+.-]*://([^:/\s?#@"'()<>,;]*(?::[^/\s"'<>,]*)?)@"#)
    });
    for parts in LOGIN.captures_iter(text) {
        let Some(login) = parts.get(1) else { continue };
        let (user, password) = login
            .as_str()
            .split_once(':')
            .unwrap_or((login.as_str(), ""));
        // The part before @ may be an address and port used as a name.
        if (user.parse::<std::net::Ipv4Addr>().is_ok() && password.parse::<u16>().is_ok())
            || ((user.contains('.') || user == "localhost")
                && password
                    .split_once(['?', '#'])
                    .is_some_and(|(port, _)| port.parse::<u16>().is_ok()))
        {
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
            from: login.start() + usize::from(user.is_empty()),
            to: login.start() + len,
            kind,
            form: "looks like a sign-in in a link",
        });
    }
}

static LABEL: LazyLock<Regex> = LazyLock::new(|| {
    pattern(concat!(
        r"(?i)(?:pass(?:w(?:or)?d|phrase)?|pwd|(?:secret[ _-]?)?(?:(?:api|access)[ _-]?key|token)|",
        r"(?:secret|private|signing|encryption|master|app|account)[ _-]?key|secret|",
        r"bearer|basic|auth(?:orization)?|[?&](?:key|signature|sig)|identified[ \t]+by|",
        r"cookie:[ \t]*[\w.-]+|;[ \t]*(?:session(?:id)?|sid)|(?-i:-u)[ \t]+[^:\s]+)",
        r"(?:[_-][a-z0-9]+)*|(?:^|\s)-(?:password|(?-i:p))",
    ))
});

fn hit(name: &str, from: usize, to: usize) -> Hit {
    let (kind, form) = if name.starts_with("pass")
        || name.starts_with("pwd")
        || name.starts_with("identified")
        || name.starts_with('-')
    {
        (Kind::Password, "looks like a password")
    } else {
        (Kind::Key, "looks like a key after its name")
    };
    Hit {
        from,
        to,
        kind,
        form,
    }
}

fn xml(text: &str, hits: &mut Vec<Hit>) {
    // A property list puts the name in a separate element.
    static TAG: LazyLock<Regex> = LazyLock::new(|| {
        pattern(r"(?i)<key>\s*([\w.-]+)\s*</key>\s*<string>|<([a-z_][\w:.-]*)[^<>]*>")
    });
    static FIELD: LazyLock<Regex> =
        LazyLock::new(|| pattern(r#"(?i)\s(?:name|key|id|type)\s*=\s*["']([^"']+)["']"#));
    static VALUE: LazyLock<Regex> =
        LazyLock::new(|| pattern(r#"(?i)\svalue\s*=\s*["']([^"']+)["']"#));
    for parts in TAG.captures_iter(text) {
        let tag = parts.get_match();
        let label = parts
            .get(1)
            .or_else(|| parts.get(2))
            .and_then(|name| LABEL.find(name.as_str()))
            .or_else(|| {
                FIELD
                    .captures_iter(tag.as_str())
                    .find_map(|m| LABEL.find(m.get(1)?.as_str()))
            });
        let Some(label) = label else { continue };
        let (from, word) = if let Some(value) = VALUE.captures(tag.as_str()).and_then(|m| m.get(1))
        {
            (tag.start() + value.start(), value.as_str())
        } else {
            let rest = text[tag.end()..].trim_start();
            let rest = rest.strip_prefix("<value>").unwrap_or(rest).trim_start();
            let rest = rest.strip_prefix("<![CDATA[").unwrap_or(rest);
            let Some((value, _)) = rest.split_once('<') else {
                continue;
            };
            (
                text.len() - rest.len(),
                value.trim_end_matches("]]>").trim_end(),
            )
        };
        if plausible(word, !word.contains(char::is_whitespace)) {
            hits.push(hit(
                &label.as_str().to_ascii_lowercase(),
                from,
                from + word.len(),
            ));
        }
    }
}

pub(super) fn find(text: &str, hits: &mut Vec<Hit>) {
    static AFTER: LazyLock<Regex> = LazyLock::new(|| {
        pattern(concat!(
            r#"(?i)^(?:\\?["'](?:[ \t]*\])?)?(?:\.[a-z_]\w*|\[["'][\w.-]+["']\]){0,3}[ \t]*"#,
            r#"(?::[ \t]*(?:&?[a-z_][a-z0-9_]*[ \t]+|&?str(?:ing)?)=|:=|=>|={2,3}[ \t]+|=|:|\|\||,|-value[ \t]+|[ \t])"#,
            r"[ \t]*(?:(?:\\|[|>][-+]?)?\r?\n[ \t]*)?",
        ))
    });
    static PROSE: LazyLock<Regex> = LazyLock::new(|| {
        pattern(concat!(
            r"(?i)^(?:for[ \t]+(?:[\w.-]+[ \t]+){0,4}?[\w.-]+[ \t]*)?",
            r"(?:(?:\b(?:is|was)\b[ \t]*)?(?:[:=–—]|--?[ \t])[ \t]*|",
            r"\b(?:is|was)[ \t]+(?:set[ \t]+to[ \t]+)?)",
        ))
    });
    static VALUE: LazyLock<Regex> = LazyLock::new(|| {
        pattern(concat!(
            r#"^(?:={0,2}(?:\\"([^"\r\n]+?)\\"|(?:r#*|b)?"((?:[^"\\\r\n]|\\.)+)"|b?'([^'\r\n]+)'|\x60([^\x60\r\n]+)\x60|[“‘]([^”’\r\n]+)[”’])|"#,
            r#"(data:image/[\w+.-]+;base64,[a-zA-Z0-9+/=]+|[^\s"'\x60;,()\[\]&|\\]+))"#,
        ))
    });
    if text.contains("://") {
        logins(text, hits);
    }
    if text.contains('<') {
        xml(text, hits);
    }
    // Keep the exact ranges of known forms. A label inside one, such as
    // "pwd=" in a URL password, must not extend it past its delimiter.
    let known = hits.len();
    hits.sort_unstable_by_key(|hit| hit.from);
    let mut next = 0;
    let mut end = 0;
    for label in LABEL.find_iter(text) {
        while next < known && hits[next].from <= label.start() {
            end = end.max(hits[next].to);
            next += 1;
        }
        if label.start() < end {
            continue;
        }
        let before = &text[..label.start()];
        let name = label.as_str().trim_start();
        let suffix = &text[label.end()..];
        if before.ends_with("--") && name.ends_with("-stdin") {
            continue;
        }
        let gap = if name == "-p" || (before.ends_with("--") && suffix.starts_with([' ', '\t'])) {
            &suffix[..suffix.len() - suffix.trim_start_matches([' ', '\t']).len()]
        } else if let Some(gap) = AFTER.find(suffix) {
            gap.as_str()
        } else {
            continue;
        };
        let mut rest = &suffix[gap.len()..];
        // A comma introduces a fallback in getenv, but usually just
        // separates names in a list. Repeated labels have no value yet.
        if rest.starts_with(&text[label.start()..label.end() + gap.len()])
            || (gap.trim_end().ends_with(',')
                && !before.trim_end_matches(['"', '\'']).ends_with("getenv("))
        {
            continue;
        }
        let mut prose = false;
        if gap.trim().is_empty()
            && name != "-p"
            && !before.ends_with("--")
            && let Some(words) = PROSE.find(rest)
        {
            prose = true;
            rest = rest[words.end()..].trim_start_matches(['(', '[']);
        }
        let Some(parts) = VALUE.captures(rest) else {
            continue;
        };
        let Some(value) = parts.iter().skip(1).flatten().next() else {
            continue;
        };
        let quoted = value.start() > 0;
        let mut word = value.as_str();
        let mut from = text.len() - rest.len() + value.start();
        if !quoted {
            if before.ends_with(['?', '&']) || name.starts_with(['?', '&']) {
                word = word.split('#').next().unwrap_or_default();
            }
            word = word.trim_end_matches('.');
        }
        // A quoted header may include the scheme inside the same quotes.
        if let Some((scheme, token)) = word.split_once(' ')
            && (scheme.eq_ignore_ascii_case("bearer") || scheme.eq_ignore_ascii_case("basic"))
        {
            let token = token.trim_start();
            from += word.len() - token.len();
            word = token;
        }
        // Equals signs and colons can occur inside passwords. Only revisit
        // the tail of a rejected value, so a chain of labels stays linear.
        end = (from + word.len()).saturating_sub(64);
        if hits[..known]
            .binary_search_by_key(&from, |hit| hit.from)
            .is_ok()
        {
            continue;
        }
        let name = name.to_ascii_lowercase();
        let found = hit(&name, from, from + word.len());
        let strong = gap.contains([':', '=', '|', ',', '-'])
            || name.starts_with('-')
            || matches!(name.as_str(), "bearer" | "basic")
            || before.ends_with("--")
            || name.starts_with("identified")
            || (found.kind == Kind::Password && quoted)
            || config_line(before, &name);
        let field = text[..label.end()]
            .rsplit(|c: char| !c.is_ascii_alphanumeric() && c != '_')
            .next()
            .unwrap_or_default();
        let ok = if prose {
            // A final question mark or exclamation mark alone is weak
            // evidence in a sentence. Keep it in the range if we do match.
            let inner = word.trim_end_matches(['?', '!']);
            word.len() >= 8
                && !word.contains("***")
                && inner.bytes().any(|b| b.is_ascii_alphabetic())
                && (inner
                    .bytes()
                    .any(|b| b.is_ascii_digit() || b"!@#$%^*+=?".contains(&b))
                    || (inner.len() != word.len()
                        && adjacent_capitals(inner)
                        && inner.bytes().any(|b| b.is_ascii_lowercase())))
                && plausible(word, quoted)
        } else if strong {
            plausible(word, quoted)
        } else {
            random_word(word)
        };
        if ok
            && !field.eq_ignore_ascii_case(word)
            && (quoted || !rest[value.end()..].starts_with('('))
        {
            end = found.to;
            hits.push(found);
        }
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
            r"^(?:(?i:\$env:)\w+|\{\{.*\}\}|<[\w .-]+>|",
            r"(?:\w+\.)*(?:env|self)\.[\w.]+|\w*<[\w:]+>|",
            r"\{\w+\}|\w*\{\}|[a-zA-Z]+%20\{\w+\}|\|.*\|)$",
        ))
    });
    // A leading dollar or a pair of percent signs can also be part of a
    // generated password. Keep ordinary variable names out of the results.
    static VARIABLE: LazyLock<Regex> = LazyLock::new(|| pattern(r"^(?:\$[a-zA-Z_]\w*|%\w+%)$"));
    if VARIABLE.is_match(s) {
        return !(s.len() >= 12
            && entropy(s) >= 3.3
            && s.bytes().any(|b| b.is_ascii_lowercase())
            && s.bytes().any(|b| b.is_ascii_uppercase())
            && (s.bytes().any(|b| b.is_ascii_digit()) || adjacent_capitals(s)));
    }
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

fn adjacent_capitals(s: &str) -> bool {
    s.as_bytes()
        .windows(2)
        .any(|pair| pair.iter().all(u8::is_ascii_uppercase))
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
        return digit
            && (s.len() >= 20
                || (s.len() >= 12 && s.bytes().filter(u8::is_ascii_digit).count() >= 3));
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
        && (adjacent_capitals(s)
            || (quoted && s.bytes().filter(u8::is_ascii_uppercase).count() >= 2)
            || (s.len() >= 12 && chance >= 3.4 && s.bytes().any(|b| b.is_ascii_uppercase())));
    if (digit && (s.len() >= 7 || symbol)) || mixed || symbol {
        chance >= 2.5
    } else {
        (s.len() >= 12 && !s.contains(['_', '-']) && chance >= 3.4)
            || (s.len() >= 16 && s.split('-').count() >= 3 && chance >= 3.0)
    }
}
