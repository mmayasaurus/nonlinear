//! Which issues a pull request is about, by the IDs that stand in it. Somebody outside may
//! have written any of it, so only what is surely an ID counts.

use nonlinear_wire::is_invisible;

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
pub(crate) fn named_in(pull: &SeenPull, from_outside: bool) -> Vec<Named> {
    let title = seen(&pull.title);
    if title.starts_with(REVERT) {
        return Vec::new();
    }
    let mut all: Vec<Named> = Vec::new();
    let branch = seen(&pull.branch);
    let body = match pull.by_a_person && !from_outside {
        true => seen(&in_sight(&pull.body)),
        false => String::new(),
    };
    let anywhere = [&branch, &title].into_iter().flat_map(|text| ids(text));
    let after_fixes = ids(&body).filter(|(at, _)| ends_with_fixes(&body[..*at]));
    for (_, named) in anywhere.chain(after_fixes) {
        if !all.contains(&named) {
            all.push(named);
        }
        if all.len() == NAMED {
            break;
        }
    }
    all
}

/// The ID that the name of a branch begins with, as in those that Nonlinear names.
pub(crate) fn begins_with(branch: &str) -> Option<Named> {
    let (at, named) = ids(&seen(branch)).next()?;
    (at == 0).then_some(named)
}

fn seen(text: &str) -> String {
    text.chars().filter(|c| !is_invisible(*c)).collect()
}

/// Everything in a text that is written as an ID, with where it begins: letters, a dash and a
/// number, with neither a letter nor a digit before it or after it.
fn ids(text: &str) -> impl Iterator<Item = (usize, Named)> {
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

/// Whether what comes next is what a pull request says that it finishes.
fn ends_with_fixes(before: &str) -> bool {
    // It can be bold, and so can the ID, or that is a link.
    let word = before.trim_end_matches([' ', '\t', ':', '*', '_', '[']);
    if !before[word.len()..].contains([' ', '\t', ':']) {
        return false;
    }
    if is_address(word.rsplit(char::is_whitespace).next().unwrap_or_default()) {
        return false;
    }
    let last = word.rsplit(|c: char| !c.is_alphanumeric()).next();
    let last = last.unwrap_or_default().to_ascii_lowercase();
    matches!(
        last.as_str(),
        "fix"
            | "fixes"
            | "fixed"
            | "close"
            | "closes"
            | "closed"
            | "resolve"
            | "resolves"
            | "resolved"
    )
}

/// Whether words without a space between them are where something is, on the internet or in a
/// folder. A word in there says nothing.
fn is_address(words: &str) -> bool {
    let (before, _) = words.split_once('/').unwrap_or_default();
    words.contains("://") || before.contains('.')
}

#[cfg(test)]
#[path = "pull_ids_tests.rs"]
mod tests;
