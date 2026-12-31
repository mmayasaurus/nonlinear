//! Finds the lines that a note is about again after the file has changed. It only ever gets texts, and
//! says "sure" of nothing that could be another place.

use nonlinear_wire::{CodeSide, Found, QuotedCode};
use similar::{Algorithm, capture_diff_slices, diff_ratio};

use crate::CoreError;

/// So many lines above and below go along.
const AROUND: usize = 3;
/// So many lines one note can be about.
pub const MOST: usize = 200;
/// The same in bytes: one line of a generated file can be a whole program.
const BYTES: usize = 64 * 1024;
/// So many letters say by themselves which lines are meant. A bracket on a line of its own doesn't.
const TELLING: usize = 20;
/// As much has to be the same for a guess.
const ALIKE: f32 = 0.6;

pub fn quote(text: &str, from: u32, to: u32) -> Result<QuotedCode, CoreError> {
    let lines: Vec<&str> = text.lines().collect();
    let (from, to) = (from as usize, to as usize);
    if from == 0 || to < from || to > lines.len() {
        return Err(CoreError::Invalid(format!(
            "This file has {}. Choose lines that are in it.",
            nonlinear_wire::counted(lines.len(), "line")
        )));
    }
    let quoted = QuotedCode {
        lines: lines[from - 1..to].join("\n"),
        above: lines[(from - 1).saturating_sub(AROUND)..from - 1].join("\n"),
        below: lines[to..lines.len().min(to + AROUND)].join("\n"),
    };
    fits(&quoted)?;
    Ok(quoted)
}

/// Whether a note may quote this. A key can be anywhere in a file that says nothing of one at its beginning.
pub fn may_be_quoted(path: &str, quote: &QuotedCode) -> Result<(), CoreError> {
    fits(quote)?;
    let all = [&quote.above, &quote.lines, &quote.below];
    let mut lines = all.into_iter().flat_map(|text| text.lines());
    if !super::inside(path)
        || super::holds_passwords(path, &[])
        || lines.any(|line| super::holds_passwords(path, line.as_bytes()))
    {
        return Err(CoreError::Invalid(
            "This file may hold passwords, so notes can’t quote it. Write a comment on the issue instead."
                .into(),
        ));
    }
    Ok(())
}

fn fits(quote: &QuotedCode) -> Result<(), CoreError> {
    let around = |text: &str| text.len() > BYTES || text.split('\n').count() > AROUND;
    if quote.lines.split('\n').count() > MOST
        || quote.lines.len() > BYTES
        || around(&quote.above)
        || around(&quote.below)
    {
        return Err(CoreError::Invalid(format!(
            "A note can be about up to {MOST} lines. Choose fewer lines."
        )));
    }
    Ok(())
}

/// Where the lines are in this text, counted from 1. It begins with the first words each time, so that small
/// errors never add up. `seen` counts only where those leave a doubt.
pub fn find_lines(
    first: &QuotedCode,
    seen: Option<&QuotedCode>,
    text: &str,
    near: u32,
) -> (Option<(u32, u32)>, Found) {
    let text: Vec<&str> = text.lines().map(str::trim_end).collect();
    let near = (near as usize).saturating_sub(1);
    let by_first = place(first, &text, near);
    if let Some((_, true)) = by_first {
        return said(by_first);
    }
    let by_seen = seen.and_then(|seen| place(seen, &text, near));
    said(by_seen.filter(|(_, sure)| *sure).or(by_first).or(by_seen))
}

type Place = ((usize, usize), bool);

fn said(place: Option<Place>) -> (Option<(u32, u32)>, Found) {
    let number = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
    match place {
        Some(((from, to), sure)) => (
            Some((number(from + 1), number(to))),
            if sure { Found::Sure } else { Found::Guess },
        ),
        None => (None, Found::Lost),
    }
}

/// From where up to which line, and whether that is sure.
fn place(quote: &QuotedCode, text: &[&str], near: usize) -> Option<Place> {
    // An empty line is a line too, so not `lines`, which leaves one out at the end.
    fn all(text: &str) -> Vec<&str> {
        text.split('\n').map(str::trim_end).collect()
    }
    fn around(text: &str) -> Vec<&str> {
        if text.is_empty() {
            Vec::new()
        } else {
            all(text)
        }
    }
    let lines = all(&quote.lines);
    let (above, below) = (around(&quote.above), around(&quote.below));
    if let Some(place) = exactly(&lines, &above, &below, text, near) {
        return Some(place);
    }
    match between(&above, &below, lines.len(), text) {
        Some((from, to)) if from == to => None,
        Some(at) => Some((at, false)),
        None => alike(&lines, text, near).map(|at| (at, false)),
    }
}

fn exactly(
    lines: &[&str],
    above: &[&str],
    below: &[&str],
    text: &[&str],
    near: usize,
) -> Option<Place> {
    let fits = |at: usize| {
        let over = above.iter().rev().zip(text[..at].iter().rev());
        let under = below.iter().zip(&text[at + lines.len()..]);
        over.chain(under)
            .filter(|(one, other)| one == other)
            .count()
    };
    let all: Vec<(usize, usize)> = text
        .windows(lines.len())
        .enumerate()
        .filter(|(_, window)| *window == lines)
        .map(|(at, _)| (fits(at), at))
        .collect();
    let most = all.iter().map(|(fit, _)| *fit).max()?;
    let best: Vec<usize> = all
        .iter()
        .filter(|(fit, _)| *fit == most)
        .map(|(_, at)| *at)
        .collect();
    let at = *best.iter().min_by_key(|at| at.abs_diff(near))?;
    let whole = most == above.len() + below.len();
    let sure = match all.len() {
        // The one that was meant can be gone, and this one can always have been another.
        1 => whole || letters(lines) >= TELLING,
        _ => whole && best.len() == 1,
    };
    Some(((at, at + lines.len()), sure))
}

/// What stands between the same neighbors now. So a note stays beside lines that were written anew, and
/// one whose lines were taken out goes to no others that only look like them.
fn between(above: &[&str], below: &[&str], long: usize, text: &[&str]) -> Option<(usize, usize)> {
    if above.is_empty() || below.is_empty() || letters(above).min(letters(below)) < TELLING / 2 {
        return None;
    }
    let mut found = None;
    for from in above.len()..text.len() {
        if text[from - above.len()..from] != *above {
            continue;
        }
        let last = (from + long * 2 + 2).min(text.len().saturating_sub(below.len()));
        let to = (from..=last).find(|to| text[*to..].starts_with(below));
        if let Some(to) = to
            && found.replace((from, to)).is_some()
        {
            // Two such places, so neither.
            return None;
        }
    }
    found
}

/// The piece that is most like the lines, between half and twice as long.
fn alike(lines: &[&str], text: &[&str], near: usize) -> Option<(usize, usize)> {
    use std::collections::HashMap;
    let quoted: Vec<&str> = lines.iter().flat_map(|line| words(line)).collect();
    if letters(lines) < TELLING / 2 || quoted.len() < 3 || text.is_empty() {
        return None;
    }
    let of: Vec<Vec<&str>> = text.iter().map(|line| words(line)).collect();
    let ratio = |from: usize, to: usize| {
        let piece: Vec<&str> = of[from..to].iter().flatten().copied().collect();
        let ops = capture_diff_slices(Algorithm::Myers, &quoted, &piece);
        diff_ratio(&ops, quoted.len(), piece.len())
    };
    // Comparing every piece would take long in a big file. How many words a piece shares, in whatever
    // order, says where it is worth it.
    let mut left: HashMap<&str, i64> = HashMap::new();
    for word in &quoted {
        *left.entry(word).or_default() += 1;
    }
    let long = lines.len().min(text.len());
    let (mut shared, mut size) = (0_i64, 0_usize);
    let mut tries: Vec<(i64, usize)> = Vec::new();
    for at in 0..text.len() {
        for word in &of[at] {
            size += 1;
            if let Some(n) = left.get_mut(word) {
                shared += i64::from(*n > 0);
                *n -= 1;
            }
        }
        if at >= long {
            for word in &of[at - long] {
                size -= 1;
                if let Some(n) = left.get_mut(word) {
                    *n += 1;
                    shared -= i64::from(*n > 0);
                }
            }
        }
        if at + 1 >= long {
            let whole = i64::try_from(quoted.len() + size).unwrap_or(i64::MAX);
            tries.push((shared * 2000 / whole, at + 1 - long));
        }
    }
    tries.sort_by_key(|(shared, at)| (-shared, at.abs_diff(near)));
    let mut best: Option<(f32, usize, usize)> = None;
    for (_, at) in tries.into_iter().take(3) {
        let (mut from, mut to) = (at, at + long);
        let mut now = ratio(from, to);
        loop {
            let longer = to - from < lines.len() * 2;
            let shorter = to - from > lines.len().div_ceil(2);
            let steps = [
                (longer && from > 0).then(|| (from - 1, to)),
                (longer && to < text.len()).then(|| (from, to + 1)),
                shorter.then(|| (from + 1, to)),
                shorter.then(|| (from, to - 1)),
            ];
            let next = steps
                .into_iter()
                .flatten()
                .map(|(from, to)| (ratio(from, to), from, to))
                .max_by(|one, other| one.0.total_cmp(&other.0));
            match next {
                Some((better, a, b)) if better > now => (now, from, to) = (better, a, b),
                _ => break,
            }
        }
        if best.is_none_or(|(than, ..)| now > than) {
            best = Some((now, from, to));
        }
    }
    best.filter(|(alike, ..)| *alike >= ALIKE)
        .map(|(_, from, to)| (from, to))
}

fn letters(lines: &[&str]) -> usize {
    let all = lines.iter().flat_map(|line| line.chars());
    all.filter(|c| c.is_alphanumeric()).count()
}

/// Names and numbers whole, and every other sign by itself.
fn words(line: &str) -> Vec<&str> {
    let mut words = Vec::new();
    let mut rest = line.trim();
    while let Some(first) = rest.chars().next() {
        let part = |c: char| c.is_alphanumeric() || c == '_';
        let end = if part(first) {
            rest.find(|c| !part(c)).unwrap_or(rest.len())
        } else {
            first.len_utf8()
        };
        words.push(&rest[..end]);
        rest = rest[end..].trim_start();
    }
    words
}

/// Which of the two texts of a comparison a note is about.
pub fn side<'t>(side: CodeSide, before: Option<&'t str>, now: Option<&'t str>) -> &'t str {
    match side {
        CodeSide::Before => before,
        CodeSide::Now => now,
    }
    .unwrap_or_default()
}

#[cfg(test)]
#[path = "lines_tests.rs"]
mod tests;
