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
    Regex::new(source).unwrap_or_else(|_| panic!("Check the pattern in the list of key forms."))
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
    for byte in value.bytes() {
        counts[byte as usize] += 1;
    }
    counts
        .into_iter()
        .filter(|&n| n > 0)
        .map(|n| {
            let p = n as f64 / value.len() as f64;
            -p * p.log2()
        })
        .sum()
}

fn listed(text: &str, hits: &mut Vec<Hit>) {
    let forms = &*FORMS;
    let mut try_it = [false; LIST.len()];
    for word in forms.words.find_overlapping_iter(text) {
        try_it[forms.which[word.pattern().as_usize()]] = true;
    }
    for (i, &try_it) in try_it.iter().enumerate() {
        if !try_it {
            continue;
        }
        let (form, _, minimum, _) = LIST[i];
        for parts in forms.patterns[i].captures_iter(text) {
            let key = parts
                .iter()
                .skip(1)
                .flatten()
                .next()
                .unwrap_or_else(|| parts.get_match());
            let value = key.as_str();
            if value.ends_with("EXAMPLE") || entropy(value) <= minimum.max(1.0) {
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

fn named(text: &str, hits: &mut Vec<Hit>) {
    static FRAME: LazyLock<Regex> = LazyLock::new(|| {
        pattern(
            r"(?is)-----BEGIN [ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----.*?(?:-----END [ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----|\z)",
        )
    });
    static LOGIN: LazyLock<Regex> =
        LazyLock::new(|| pattern(r#"(?i)[a-z][a-z0-9+.-]*://([^/\s?#@"']+)@"#));
    static LABEL: LazyLock<Regex> = LazyLock::new(|| {
        pattern(concat!(
            r"(?i)(passw(?:or)?d|pwd|(?:secret[ _-]?)?(?:(?:api|access)[ _-]?key|token)|",
            r"secret[ _-]?key|secret|bearer|[?&](?:key|auth|signature|sig))",
            r#"["']?(?:[ \t]*[:=][ \t]*|[ \t]+)"#,
            r#"(?:"([^"\r\n]+)"|'([^'\r\n]+)'|"#,
            r#"(data:image/[\w+.-]+;base64,[a-z0-9+/=]+|[^ \t\r\n"';,(){}\[\]&<>#]+))"#,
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
    if text.contains("://") {
        for parts in LOGIN.captures_iter(text) {
            if let Some(login) = parts.get(1) {
                let kind = if let Some((_, password)) = login.as_str().split_once(':') {
                    if password.is_empty() || sample(password) {
                        continue;
                    }
                    Kind::Password
                } else if plausible(login.as_str()) {
                    Kind::Key
                } else {
                    continue;
                };
                hits.push(Hit {
                    from: login.start(),
                    to: login.end(),
                    kind,
                    form: "looks like a sign-in in a link",
                });
            }
        }
    }
    for parts in LABEL.captures_iter(text) {
        let Some(value) = parts.iter().skip(2).flatten().next() else {
            continue;
        };
        let word = if parts.get(4).is_some() {
            value.as_str().trim_end_matches('.')
        } else {
            value.as_str()
        };
        if text[value.end()..].starts_with('(') || !plausible(word) {
            continue;
        }
        let (kind, form) = if parts[1].starts_with(['p', 'P']) {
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
    s.starts_with(['$', '%'])
        || s.contains("...")
        || s.contains("env.")
        || (s.contains('_')
            && s.bytes()
                .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_'))
        || (s.contains('.') && s.bytes().all(|b| b.is_ascii_alphabetic() || b == b'.'))
        || s.starts_with("YOUR_")
        || s.starts_with("change_me")
        || s.bytes().all(|b| matches!(b, b'x' | b'X' | b'*'))
}

fn plausible(s: &str) -> bool {
    if s.len() < 6 || sample(s) {
        return false;
    }
    // A mix of letters, digits or punctuation needs less evidence than a
    // word in one case. A capital at the start alone is common in code.
    let digit = s.bytes().any(|b| b.is_ascii_digit());
    let mixed = s.bytes().any(|b| b.is_ascii_lowercase())
        && s.bytes().filter(u8::is_ascii_uppercase).take(3).count() >= 3;
    let symbol = s
        .bytes()
        .any(|b| !b.is_ascii_alphanumeric() && !b"_-.".contains(&b));
    if digit || mixed || symbol {
        entropy(s) >= 2.5
    } else {
        s.len() >= 12 && !s.contains('_') && entropy(s) >= 3.4
    }
}

pub(super) fn find(text: &str, hits: &mut Vec<Hit>) {
    listed(text, hits);
    named(text, hits);
    hits.sort_by_key(|hit| hit.to);
    let original = hits.len();
    // Join alternate pairs so that the lines before and after a wrapped key
    // can't run into it. A gap at either end stays outside the match.
    for parity in 0..2 {
        let mut joined = String::new();
        let mut gaps = Vec::new();
        let mut start = 0;
        let mut line = 0;
        for (i, gap) in text.match_indices([
            '\n', '\u{200b}', '\u{200c}', '\u{200d}', '\u{feff}', '\u{2060}',
        ]) {
            let mut end = i;
            if gap == "\n" {
                line += 1;
                if line % 2 == parity {
                    continue;
                }
                if text[..i].ends_with('\r') {
                    end -= 1;
                }
                let (Some(&left), Some(&right)) =
                    (text.as_bytes()[..end].last(), text.as_bytes().get(i + 1))
                else {
                    continue;
                };
                if !continues(left) || !continues(right) {
                    continue;
                }
            }
            joined.push_str(&text[start..end]);
            start = i + gap.len();
            gaps.push((joined.len(), start - joined.len(), end));
        }
        if !gaps.is_empty() {
            joined.push_str(&text[start..]);
            let mut across = Vec::new();
            listed(&joined, &mut across);
            named(&joined, &mut across);
            for mut hit in across {
                let left = gaps.partition_point(|&(at, ..)| at <= hit.from);
                let right = gaps.partition_point(|&(at, ..)| at < hit.to);
                if left == right {
                    continue;
                }
                // If the first line already had a key, don't add an ordinary
                // word or the next assignment to the end of it.
                let (at, _, end) = gaps[right - 1];
                let tail = &joined[at..hit.to];
                if text[end..].starts_with(['\r', '\n'])
                    && hits[..original]
                        .binary_search_by_key(&end, |h| h.to)
                        .is_ok()
                    && (!plausible(tail)
                        || tail.ends_with(':')
                        || tail.trim_end_matches('=').contains('='))
                {
                    continue;
                }
                if left > 0 {
                    hit.from += gaps[left - 1].1;
                }
                hit.to += gaps[right - 1].1;
                hits.push(hit);
            }
        }
        if line < 2 {
            break;
        }
    }
}

fn continues(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b"_.-+=/:~%".contains(&b)
}
