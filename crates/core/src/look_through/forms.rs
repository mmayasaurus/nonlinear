use std::sync::LazyLock;

use aho_corasick::AhoCorasick;
use regex::Regex;

use super::{Hit, Kind};

// Explanation, words to look for first, least entropy, pattern.
const LIST: &[(&str, &str, f64, &str)] = include!("../../key-forms/list.rs");

struct Forms {
    words: AhoCorasick,
    which: Vec<usize>,
    patterns: Vec<Regex>,
}

fn pattern(source: &str) -> Regex {
    // A page of nearly matching PyPI keys repeatedly fills the smaller
    // default cache. Only a search that needs the space uses it.
    regex::RegexBuilder::new(source)
        .dfa_size_limit(8 * 1024 * 1024)
        .build()
        .unwrap_or_else(|_| panic!("Check the pattern in the list of key forms."))
}

static FORMS: LazyLock<Forms> = LazyLock::new(|| {
    let mut words = Vec::new();
    let mut which = Vec::new();
    let mut patterns = Vec::new();
    for (i, &(_, clues, _, source)) in LIST.iter().enumerate() {
        for word in clues.split_ascii_whitespace() {
            words.push(word);
            which.push(i);
        }
        patterns.push(pattern(source));
    }
    let words = AhoCorasick::builder()
        .ascii_case_insensitive(true)
        .build(words)
        .unwrap_or_else(|_| panic!("Check the words in the list of key forms."));
    Forms {
        words,
        which,
        patterns,
    }
});

// Shannon entropy in bits per byte, as in the list.
fn entropy(value: &str) -> f64 {
    let mut counts = [0usize; 256];
    let mut seen = [0u8; 256];
    let mut distinct = 0;
    for byte in value.bytes() {
        let count = &mut counts[byte as usize];
        if *count == 0 {
            seen[distinct] = byte;
            distinct += 1;
        }
        *count += 1;
    }
    seen[..distinct]
        .iter()
        .map(|&byte| {
            let n = counts[byte as usize];
            let p = n as f64 / value.len() as f64;
            -p * p.log2()
        })
        .sum()
}

fn listed(text: &str, hits: &mut Vec<Hit>) {
    let forms = &*FORMS;
    let mut last = [0; LIST.len()];
    for word in forms.words.find_overlapping_iter(text) {
        last[forms.which[word.pattern().as_usize()]] = word.end();
    }
    for (i, &at) in last.iter().enumerate() {
        if at == 0 {
            continue;
        }
        // A list of service names near the top shouldn't make every pattern
        // read the whole page. Allow the separators and curl’s five pairs of line breaks.
        let end = text[at..]
            .match_indices('\n')
            .nth(11)
            .map_or(text.len(), |(n, _)| at + n + 1);
        let (form, _, minimum, _) = LIST[i];
        for parts in forms.patterns[i].captures_iter(&text[..end]) {
            let key = parts
                .iter()
                .skip(1)
                .flatten()
                .next()
                .unwrap_or_else(|| parts.get_match());
            let value = key.as_str();
            if (key.start() > parts.get_match().start() && sample(value))
                || value.ends_with("EXAMPLE")
                || entropy(value) <= minimum.max(1.0)
            {
                continue;
            }
            hits.push(Hit {
                from: key.start(),
                to: key.end(),
                kind: Kind::Key,
                form,
            });
        }
    }
}

fn frames(text: &str, hits: &mut Vec<Hit>) {
    // The heading alone often occurs in instructions. Require a line of
    // key material, and stop at the last such line if the end is missing.
    static FRAME: LazyLock<Regex> = LazyLock::new(|| {
        pattern(concat!(
            r"(?i)-----BEGIN [ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----",
            r"(?:(?:\r?\n|(?:\\r)?\\n)(?:(?:Proc-Type|DEK-Info|Version|Comment):[^\r\n\\]*)?)*",
            r"(?:(?:\r?\n|(?:\\r)?\\n)[ \t]*[a-z0-9+/]{16,}={0,2})+",
            r"(?:(?:\r?\n|(?:\\r)?\\n)[ \t]*(?:[a-z0-9+/]{1,15}={0,2}(?:\r?\n|(?:\\r)?\\n))?",
            r"-----END [ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----)?",
        ))
    });
    for key in FRAME.find_iter(text) {
        hits.push(Hit {
            from: key.start(),
            to: key.end(),
            kind: Kind::Key,
            form: "looks like a private key",
        });
    }
}

fn named(text: &str, hits: &mut Vec<Hit>) {
    static LOGIN: LazyLock<Regex> =
        LazyLock::new(|| pattern(r#"(?i)[a-z][a-z0-9+.-]*://([^/\s?#@"'()<>,;]+)@"#));
    static LABEL: LazyLock<Regex> = LazyLock::new(|| {
        pattern(concat!(
            r"(?i)(passw(?:or)?d|pwd|(?:secret[ _-]?)?(?:(?:api|access)[ _-]?key|token)|",
            r#"secret[ _-]?key|secret|bearer|authorization["']?[ \t]*[:=][ \t]*["']?basic|[?&](?:key|auth|signature|sig))"#,
            r#"(?:\\?["'])?(?:[ \t]*[:=][ \t]*(?:\r?\n[ \t]*)?|[ \t]+)"#,
            r#"(?:\\"([^"\r\n]+?)\\"|"((?:[^"\\\r\n]|\\.)+)"|'([^'\r\n]+)'|"#,
            r#"(data:image/[\w+.-]+;base64,[a-z0-9+/=]+|[^ \t\r\n"'\x60:;,(){}\[\]&<>#|\\]+))"#,
        ))
    });
    if text.contains("://") {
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
            let (kind, len) = if !password.is_empty() && !sample(password) {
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
    let mut at = 0;
    while let Some(parts) = LABEL.captures_at(text, at) {
        let Some(label) = parts.get(1) else { break };
        // A rejected value can itself be the label, as in "token: Bearer …".
        at = label.end();
        let Some(value) = parts.iter().skip(2).flatten().next() else {
            continue;
        };
        let word = if parts.get(5).is_some() {
            value.as_str().trim_end_matches(['.', '?', '!'])
        } else {
            value.as_str()
        };
        let assigned = text[label.start()..value.start()].contains([':', '=']);
        let name = text[..label.end()]
            .rsplit(|c: char| !c.is_ascii_alphanumeric() && c != '_')
            .next()
            .unwrap_or_default();
        if name.eq_ignore_ascii_case(word)
            || text[value.end()..].starts_with('(')
            || !(if assigned {
                plausible(word)
            } else {
                random_word(word)
            })
        {
            continue;
        }
        at = value.end();
        let (kind, form) = if label.as_str().starts_with(['p', 'P']) {
            (Kind::Password, "looks like a password")
        } else {
            (Kind::Key, "looks like a key after its name")
        };
        hits.push(Hit {
            from: value.start(),
            to: value.start() + word.len(),
            kind,
            form,
        });
    }
}

fn sample(s: &str) -> bool {
    s.starts_with(['$', '%', '/', '~', '<'])
        || s.contains(['{', '}'])
        || s.contains("...")
        || s.contains("::")
        || s.contains("env.")
        || (s.contains('_')
            && s.bytes()
                .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_'))
        || s.starts_with("YOUR_")
        || s.starts_with("change_me")
        || ["password", "secret", "token", "redacted", "example"]
            .iter()
            .any(|name| s.eq_ignore_ascii_case(name))
        || s.bytes().all(|b| matches!(b, b'x' | b'X' | b'*'))
}

// In prose a word after a space needs more evidence than an assignment.
fn random_word(s: &str) -> bool {
    s.len() >= 12
        && s.bytes().any(|b| b.is_ascii_digit())
        && s.bytes().any(|b| b.is_ascii_alphabetic())
        && plausible(s)
}

fn plausible(s: &str) -> bool {
    if s.len() < 6
        || s.chars().count() < 6
        || sample(s)
        || (s.contains('.')
            && s.split('.').all(|part| {
                part.starts_with(|c: char| c.is_ascii_alphabetic())
                    && part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
            }))
    {
        return false;
    }
    let digit = s.bytes().any(|b| b.is_ascii_digit());
    let mixed = s.bytes().any(|b| b.is_ascii_lowercase())
        && s.as_bytes()
            .windows(2)
            .any(|pair| pair.iter().all(u8::is_ascii_uppercase));
    if s.contains(char::is_whitespace) && !(digit && mixed) {
        return false;
    }
    let symbol = s
        .bytes()
        .any(|b| b.is_ascii_punctuation() && !b"_-.".contains(&b));
    if (digit && s.len() >= 8) || mixed || symbol {
        entropy(s) >= 2.5
    } else {
        s.len() >= 12 && !s.contains(['_', '-']) && entropy(s) >= 3.4
    }
}

pub(super) fn find(text: &str, hits: &mut Vec<Hit>) {
    // An invisible character may split the label as well as the value.
    // Remove it before checking which letters touch a line break.
    let mut visible = String::new();
    let mut gaps = Vec::new();
    let mut start = 0;
    if !text.is_ascii() {
        for (at, gap) in
            text.match_indices(['\u{200b}', '\u{200c}', '\u{200d}', '\u{feff}', '\u{2060}'])
        {
            visible.push_str(&text[start..at]);
            start = at + gap.len();
            gaps.push((visible.len(), start - visible.len()));
        }
    }
    if gaps.is_empty() {
        find_visible(text, hits);
    } else {
        visible.push_str(&text[start..]);
        find_visible(&visible, hits);
        for hit in hits {
            restore_offsets(hit, &gaps);
        }
    }
}

// A gap at either end stays outside the match.
fn restore_offsets(hit: &mut Hit, gaps: &[(usize, usize)]) {
    let left = gaps.partition_point(|&(at, _)| at <= hit.from);
    let right = gaps.partition_point(|&(at, _)| at < hit.to);
    if left > 0 {
        hit.from += gaps[left - 1].1;
    }
    if right > 0 {
        hit.to += gaps[right - 1].1;
    }
}

fn find_visible(text: &str, hits: &mut Vec<Hit>) {
    frames(text, hits);
    listed(text, hits);
    named(text, hits);
    if !text.contains('\n') {
        return;
    }
    hits.sort_by_key(|hit| hit.to);
    let original = hits.len();
    // Join alternate pairs so that the lines before and after a wrapped key
    // can't run into it.
    for parity in 0..2 {
        let mut joined = String::new();
        let mut gaps = Vec::new();
        let mut start = 0;
        for (i, _) in text.match_indices('\n').skip(parity).step_by(2) {
            let before = text[..i].strip_suffix('\r').unwrap_or(&text[..i]);
            let before = before.strip_suffix('\\').unwrap_or(before);
            let (Some(&left), Some(&right)) =
                (before.as_bytes().last(), text.as_bytes().get(i + 1))
            else {
                continue;
            };
            if !continues(left) || !continues(right) {
                continue;
            }
            joined.push_str(&text[start..before.len()]);
            start = i + 1;
            gaps.push((joined.len(), start - joined.len()));
        }
        if gaps.is_empty() {
            continue;
        }
        joined.push_str(&text[start..]);
        let mut across = Vec::new();
        listed(&joined, &mut across);
        named(&joined, &mut across);
        for mut hit in across {
            let right = gaps.partition_point(|&(at, _)| at < hit.to);
            if right == 0 || gaps[right - 1].0 <= hit.from {
                continue;
            }
            // Don't extend a complete key with an ordinary word or the
            // next assignment, even after a sentence-ending period.
            let (at, shift) = gaps[right - 1];
            let end = text[..at + shift]
                .trim_end_matches(['\n', '\r', '\\', '.'])
                .len();
            let tail = &joined[at..hit.to];
            if hits[..original]
                .binary_search_by_key(&end, |h| h.to)
                .is_ok()
                && (!plausible(tail)
                    || tail.ends_with(':')
                    || tail.trim_end_matches('=').contains('='))
            {
                continue;
            }
            restore_offsets(&mut hit, &gaps);
            hits.push(hit);
        }
    }
}

fn continues(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b"_.-+=/:~%".contains(&b)
}
