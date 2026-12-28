//! The words of a text, for finding out whether two pieces are about the same.

use std::hash::{DefaultHasher, Hash, Hasher};

/// The words of a text. Where nobody writes blanks between words, each letter counts as one.
pub(super) fn words_of(text: &str) -> impl Iterator<Item = &str> {
    let mut rest = text;
    std::iter::from_fn(move || {
        rest = rest.trim_start_matches(|letter: char| !letter.is_alphanumeric());
        let first = rest.chars().next()?;
        let end = if has_no_blanks(first) {
            first.len_utf8()
        } else {
            let ends = |letter: char| !letter.is_alphanumeric() || has_no_blanks(letter);
            rest.find(ends).unwrap_or(rest.len())
        };
        let (word, behind) = rest.split_at(end);
        rest = behind;
        Some(word)
    })
}

pub(super) fn number_of(word: &str) -> u64 {
    let mut hasher = DefaultHasher::new();
    word.hash(&mut hasher);
    hasher.finish()
}

/// As many words as say something: at least three, with at least ten letters or signs.
const RUN: (usize, usize) = (3, 10);

/// All runs of words, each as a number.
pub(super) fn runs_of(text: &str) -> impl Iterator<Item = u64> {
    let words: Vec<&str> = words_of(text).collect();
    let numbers: Vec<u64> = words.iter().copied().map(number_of).collect();
    (0..words.len()).filter_map(move |from| {
        let (mut letters, mut to) = (0, from);
        while to - from < RUN.0 || letters < RUN.1 {
            letters += words.get(to)?.chars().count();
            to += 1;
        }
        let run = numbers[from..to].iter();
        Some(run.fold(0, |all: u64, one| all.rotate_left(7).wrapping_mul(31) ^ one))
    })
}

/// Whether at least half of these words are in the whole and no longer in what became of it. All
/// three are sorted.
///
/// Of one or two words it takes all: "to" is in many sentences, and "to do" is no half of them. And
/// if what it became is mostly not from the whole, perhaps nobody cut it. Then it takes more than
/// half.
pub(super) fn is_half(half: &[u64], whole: &[u64], rest: &[u64]) -> bool {
    let known = rest.iter().filter(|word| whole.binary_search(word).is_ok());
    let is_kin = known.count() * 2 > rest.len();
    let (mut found, mut in_whole, mut in_rest) = (0, 0, 0);
    let count = |all: &[u64], at: &mut usize, word: u64| {
        while all.get(*at).is_some_and(|&other| other < word) {
            *at += 1;
        }
        all[*at..]
            .iter()
            .take_while(|&&other| other == word)
            .count()
    };
    for words in half.chunk_by(|a, b| a == b) {
        let word = words[0];
        let left =
            count(whole, &mut in_whole, word).saturating_sub(count(rest, &mut in_rest, word));
        found += left.min(words.len());
    }
    let least = match half.len() {
        words if words < RUN.0 => words,
        words if is_kin => words.div_ceil(2),
        words => words / 2 + 1,
    };
    found > 0 && found >= least
}

/// Chinese, Japanese, Korean, Thai, Lao, Burmese and Khmer.
fn has_no_blanks(letter: char) -> bool {
    matches!(letter,
        '\u{e00}'..='\u{eff}' | '\u{1000}'..='\u{109f}' | '\u{1780}'..='\u{17ff}'
        | '\u{2e80}'..='\u{9fff}' | '\u{ac00}'..='\u{d7af}' | '\u{f900}'..='\u{faff}'
        | '\u{ff66}'..='\u{ff9d}' | '\u{20000}'..='\u{3ffff}')
}
