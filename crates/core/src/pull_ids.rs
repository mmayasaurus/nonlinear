//! Which issues a pull request is about, by the IDs that stand in it. Somebody outside may
//! have written any of it, so only what is surely an ID counts.

use nonlinear_wire::{PullKind, is_invisible};

use crate::SeenPull;
use crate::pull_text::in_sight;

/// How many issues one pull request can name. A description can hold thousands.
const NAMED: usize = 20;
/// How long the letters of an ID can be.
const PREFIX: usize = 7;
/// What a title begins with if the pull request takes back another one. It names the same
/// issue, and finishes nothing.
const REVERT: &str = "Revert \"";

/// The letters of an ID as somebody wrote them, and its number.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Named {
    pub prefix: String,
    pub number: String,
}

impl Named {
    pub(crate) fn id(&self) -> String {
        format!("{}-{}", self.prefix, self.number)
    }
}

/// The IDs in the name of the branch and in the title, and those in the description that come
/// right after a word such as "Fixes". Each once, in capitals.
///
/// Whoever merges it sees the title and the branch at the top of GitHub's page. The description
/// only counts if somebody who works in the repository wrote it, and only what is in sight
/// there. A program copies what strangers wrote, such as the notes of a package.
pub(crate) fn named_in(pull: &SeenPull, from_outside: bool) -> Vec<(Named, PullKind)> {
    let title = seen(&pull.title);
    if title.starts_with(REVERT) {
        return Vec::new();
    }
    let mut all: Vec<(Named, PullKind)> = Vec::new();
    let branch = seen(&pull.branch);
    let body = match pull.by_a_person && !from_outside {
        true => seen(&in_sight(&pull.body)),
        false => String::new(),
    };
    // A branch has no spaces. Read its words as in "part-of/tst-1", keeping
    // the dashes of the IDs themselves in the original name.
    let words = branch.replace(['-', '/', '_'], " ").to_ascii_lowercase();
    let mut start = words.split_whitespace();
    let first = start
        .next()
        .and_then(|word| one_word(word).or_else(|| two_words(word, start.next()?)));
    for (text, before, bare, leading) in [
        (&branch, &words, true, first),
        (&title, &title, true, None),
        (&body, &body, false, None),
    ] {
        let mut end = 0;
        let mut said = None;
        for (at, named) in ids(text) {
            let between = &before[end..at];
            let here = kind_of(&before[..at]);
            said = if end == 0 && at > 0 {
                here.max(leading)
            } else {
                here.or_else(|| said.filter(|_| continues(between)))
            };
            end = at + named.prefix.len() + 1 + named.number.len();
            let Some(kind) = said.or(bare.then_some(PullKind::Finishes)) else {
                continue;
            };
            // Even after the twentieth ID there may be an "Ignore" for the first.
            if let Some((_, old)) = all.iter_mut().find(|(one, _)| one == &named) {
                *old = (*old).max(kind);
            } else if all.len() < NAMED {
                all.push((named, kind));
            }
        }
    }
    all
}

/// The ID that the name of a branch begins with, as in those that Nonlinear names.
pub(crate) fn begins_with(branch: &str) -> Option<Named> {
    let (at, named) = ids(&seen(branch)).next()?;
    (at == 0).then_some(named)
}

pub(crate) fn seen(text: &str) -> String {
    text.chars().filter(|c| !is_invisible(*c)).collect()
}

/// Everything in a text that is written as an ID, with where it begins: letters, a dash and a
/// number, with neither a letter nor a digit before it or after it.
pub(crate) fn ids(text: &str) -> impl Iterator<Item = (usize, Named)> {
    let is_word = |c: char| c.is_alphanumeric();
    text.match_indices('-').filter_map(move |(dash, _)| {
        let (before, after) = (&text[..dash], &text[dash + 1..]);
        let from = before
            .char_indices()
            .rev()
            .take_while(|(_, c)| is_word(*c))
            .last()?
            .0;
        let prefix = &before[from..];
        let number = &after[..after.find(|c| !is_word(c)).unwrap_or(after.len())];
        let fits = prefix.len() <= PREFIX
            && prefix.starts_with(|c: char| c.is_ascii_alphabetic())
            && prefix.bytes().all(|b| b.is_ascii_alphanumeric())
            && number.starts_with(|c: char| matches!(c, '1'..='9'))
            && number.bytes().all(|b| b.is_ascii_digit());
        let named = || Named {
            prefix: prefix.to_ascii_uppercase(),
            number: number.into(),
        };
        fits.then(|| (from, named()))
    })
}

/// The next ID belongs to the same list, on the same line.
fn continues(between: &str) -> bool {
    let gap = between.trim_matches([' ', '\t', '*', '_', '[', ']']);
    let rest = gap
        .strip_prefix(',')
        .unwrap_or(gap)
        .trim_start_matches([' ', '\t']);
    gap == "," || rest.eq_ignore_ascii_case("and")
}

/// What the words just before an ID say about it, if anything.
pub(crate) fn kind_of(before: &str) -> Option<PullKind> {
    // It can be bold, and so can the ID, or that is a link.
    let word = before.trim_end_matches([' ', '\t', ':', '*', '_', '[']);
    if !before[word.len()..].contains([' ', '\t', ':']) {
        return None;
    }
    // Keep identifiers, flags, paths and addresses whole. A slash joins two
    // words only when both count, as in "Closes/Fixes".
    let last = |text: &str| {
        text.rsplit(char::is_whitespace)
            .next()
            .unwrap_or_default()
            .trim_start_matches(['(', '[', '*', '_', '"', '\''])
            .to_ascii_lowercase()
    };
    let end = last(word);
    if let Some((left, right)) = end.split_once('/') {
        return Some(one_word(left)?.max(one_word(right)?));
    }
    if matches!(end.as_str(), "of" | "to") {
        let first = &word[..word.len() - end.len()];
        let rest = first.trim_end_matches([' ', '\t']);
        if rest != first {
            return two_words(&last(rest), &end);
        }
    }
    one_word(&end)
}

fn one_word(word: &str) -> Option<PullKind> {
    match word {
        "fix" | "fixes" | "fixed" | "close" | "closes" | "closed" | "resolve" | "resolves"
        | "resolved" | "complete" | "completes" | "completed" | "implement" | "implements"
        | "implemented" => Some(PullKind::Finishes),
        "ref" | "refs" | "references" | "toward" => Some(PullKind::Part),
        "skip" | "ignore" => Some(PullKind::Not),
        _ => None,
    }
}

fn two_words(first: &str, second: &str) -> Option<PullKind> {
    match (first, second) {
        ("part", "of") | ("contributes", "to") => Some(PullKind::Part),
        ("relates" | "related", "to") => Some(PullKind::Related),
        _ => None,
    }
}

#[cfg(test)]
#[path = "pull_ids_tests.rs"]
mod tests;
