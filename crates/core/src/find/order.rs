use crate::search::{all_typed, any_of, words};

use super::Ref;

/// One visible passage, including those with no matches. Count its name
/// and headings once in the length, five times in each frequency.
pub struct Counted {
    pub at: Ref,
    pub length: u32,
    /// In the order of any_of, then one extra count for each multi-word
    /// piece of all_typed (e.g. "one-two" needs a phrase match too).
    pub times: Vec<u32>,
    /// Both this passage and the question have numbers from the same model.
    pub meaning_ready: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WordHit {
    pub at: Ref,
    pub all: bool,
    pub meaning_ready: bool,
}

/// BM25 as in the trial. FTS5's own order takes hidden rows into account.
pub fn by_words(asked: &str, seen: &[Counted], share: f32) -> Vec<WordHit> {
    // A word from words() has neither quotes nor blanks. Repeats in a
    // phrase can fill all_typed before any_of runs out of room.
    let count = |text: &str| any_of(&words(text)).map_or(0, |any| any.split(" OR ").count());
    let n = count(&asked.replace('\0', ""));
    if n == 0 || seen.is_empty() {
        return Vec::new();
    }
    let typed = all_typed(asked);
    let required = count(&typed.join(" "));
    let phrases = typed.iter().filter(|piece| words(piece).len() > 1).count();
    let mut counts = vec![0; n];
    let mut length = 0.0;
    for row in seen {
        length += f64::from(row.length);
        for (count, &times) in counts.iter_mut().zip(&row.times) {
            *count += usize::from(times > 0);
        }
    }
    let mean = if length == 0.0 {
        1.0
    } else {
        length / seen.len() as f64
    };
    let weights: Vec<_> = counts
        .into_iter()
        .map(|count| {
            (((seen.len() - count) as f64 + 0.5) / (count as f64 + 0.5))
                .ln()
                .max(1e-6)
        })
        .collect();
    let total: f64 = weights.iter().sum();
    let mut hits = Vec::new();
    for row in seen {
        let mut weight = 0.0;
        let mut score = 0.0;
        let k = 1.2 * (0.25 + 0.75 * f64::from(row.length) / mean);
        for (&rare, &times) in weights.iter().zip(&row.times) {
            if times > 0 {
                let times = f64::from(times);
                weight += rare;
                score += rare * times * 2.2 / (times + k);
            }
        }
        let all = required > 0
            && row.times.get(..required).is_some_and(|t| !t.contains(&0))
            && row
                .times
                .get(n..n + phrases)
                .is_some_and(|t| !t.contains(&0));
        if all || weight > 0.0 && (weight / total) as f32 >= share {
            hits.push((
                (score * 1e9).round(),
                WordHit {
                    at: row.at,
                    all,
                    meaning_ready: row.meaning_ready,
                },
            ));
        }
    }
    hits.sort_unstable_by(|(a, x), (b, y)| b.total_cmp(a).then(x.at.cmp(&y.at)));
    hits.into_iter().map(|(_, hit)| hit).collect()
}
