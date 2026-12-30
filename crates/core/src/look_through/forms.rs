use std::sync::LazyLock;

use aho_corasick::AhoCorasick;
use regex::Regex;

use super::{Hit, Kind, named};

// Explanation, words to look for first, least entropy, pattern.
const LIST: &[(&str, &str, f64, &str)] = include!("../../key-forms/list.rs");

struct Forms {
    words: AhoCorasick,
    which: Vec<usize>,
    patterns: Vec<Regex>,
}

pub(super) fn pattern(source: &str) -> Regex {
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
pub(super) fn entropy(value: &str) -> f64 {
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
    let mut first = [usize::MAX; LIST.len()];
    let mut last = [0; LIST.len()];
    for word in forms.words.find_overlapping_iter(text) {
        let i = forms.which[word.pattern().as_usize()];
        first[i] = first[i].min(word.start());
        last[i] = word.end();
    }
    for (i, &at) in last.iter().enumerate() {
        if at == 0 {
            continue;
        }
        // Service names in a header or footer shouldn't send every pattern
        // through the whole page. Keep a line before the first clue and
        // enough lines after the last for curl's five pairs of line breaks.
        let start = text[..first[i]]
            .rmatch_indices('\n')
            .nth(1)
            .map_or(0, |(n, _)| n + 1);
        let end = text[at..]
            .match_indices('\n')
            .nth(11)
            .map_or(text.len(), |(n, _)| at + n + 1);
        let (form, _, least, _) = LIST[i];
        let part = &text[start..end];
        let mut next = 0;
        while let Some(parts) = forms.patterns[i].captures_at(part, next) {
            let key = parts
                .iter()
                .skip(1)
                .flatten()
                .next()
                .unwrap_or_else(|| parts.get_match());
            // The space between two keys can belong to both of them, so go on
            // right behind this one. Each form asks for some letters.
            next = key.end();
            let value = key.as_str();
            // Only a service name followed by an assignment can capture
            // a reference instead of a key. Azure includes one delimiter.
            let contextual = key.start() > parts.get_match().start() + 1;
            let tail = value.rsplit(['_', '-']).next().unwrap_or_default();
            if (least > 0.0 && entropy(value) <= least)
                || value.ends_with("EXAMPLE")
                || (tail.len() >= 12 && tail.bytes().all(|b| b == tail.as_bytes()[0]))
                || (contextual && named::placeholder(value))
            {
                continue;
            }
            hits.push(Hit {
                from: start + key.start(),
                to: start + key.end(),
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
        let line = r"(?:\r?\n|(?:\\{1,2}r)?\\{1,2}n)[ \t]*";
        pattern(&format!(
            concat!(
                r"(?i)-----BEGIN [ A-Z0-9_-]{{0,100}}PRIVATE KEY(?: BLOCK)?-----",
                r"(?:{line}(?:(?:Proc-Type|DEK-Info|Version|Comment):[^\r\n\\]*)?)*",
                r"(?:{line}[a-z0-9+/]{{16,}}={{0,2}}[ \t]*)+",
                r"(?:{line}(?:[a-z0-9+/]{{1,15}}={{0,2}}[ \t]*{line})?",
                r"-----END [ A-Z0-9_-]{{0,100}}PRIVATE KEY(?: BLOCK)?-----)?",
            ),
            line = line,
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
    named::find(text, hits);
    if !text.contains('\n') {
        return;
    }
    hits.sort_by_key(|hit| hit.to);
    let original = hits.len();
    // Try each alignment so a neighbouring line can't run into a key.
    for (width, offset) in [(2, 0), (2, 1), (3, 0), (3, 1), (3, 2)] {
        let mut joined = String::new();
        let mut gaps = Vec::new();
        let mut start = 0;
        for (n, (i, _)) in text.match_indices('\n').enumerate().skip(offset) {
            if (n - offset) % width == width - 1 {
                continue;
            }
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
        if gaps.len() < width - 1 {
            continue;
        }
        joined.push_str(&text[start..]);
        let mut across = Vec::new();
        listed(&joined, &mut across);
        named::find(&joined, &mut across);
        for mut hit in across {
            let right = gaps.partition_point(|&(at, _)| at < hit.to);
            if right < width - 1 || gaps[right + 1 - width].0 <= hit.from {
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
                && (!named::plausible(tail, false)
                    || joined[hit.to..]
                        .trim_start_matches([' ', '\t'])
                        .starts_with([':', '='])
                    || tail.contains(':')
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
