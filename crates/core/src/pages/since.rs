//! What others changed on a page since the owner read it. A reading is a version and the places changed
//! since then that they have seen, under `page.read.NUMBER` in the settings. Everything else is worked
//! out when somebody asks, and never stands in the page.
use std::collections::{BTreeMap, BTreeSet};
use std::ops::Range;

use nonlinear_wire::{PageHow, PageMark, PageReading, PageSince, PlaceSince, hex};
use rusqlite::{Connection, params};
use sha2::{Digest, Sha256};
use similar::{Algorithm, DiffOp, capture_diff_slices};

use super::compare::Side;
use super::suggest::{Hunk, Marked, hunks, marks_between, set, setting, text_of, with, writers_of};
use super::write::{Version, conflicts, put_in, version};
use super::{join, pieces, tree::find};
use crate::{Actor, CoreError, Ctx, Store, Tx, views::shown};

/// The owner, as they stand in the history.
const ME: &str = "owner";

fn key(page: i64) -> String {
    format!("page.read.{page}")
}

fn only_the_owner(ctx: &Ctx) -> Result<(), CoreError> {
    if ctx.actor == Actor::Owner {
        return Ok(());
    }
    Err(CoreError::Forbidden(
        "Only the owner’s window can track which changes the owner has read.".into(),
    ))
}

/// A version on the way to the page, without its text.
struct Step {
    version: u32,
    /// Who wrote in it besides the owner.
    others: Vec<String>,
    at: i64,
    /// Nobody else did, or the owner accepted what it says. So none of it is news to them.
    is_mine: bool,
    /// The owner made this version, and had the page in front of them then.
    was_there: bool,
    /// The owner suggested this, and somebody else gave it other words and had it accepted. So both wrote it.
    shared: Option<i64>,
}

/// From this version back to `since`, without those that only gave the page another name. Suggestions
/// and what wasn't taken are on no such way.
fn steps(c: &Connection, page: i64, since: u32, to: u32) -> Result<Vec<Step>, CoreError> {
    let mut q = c.prepare_cached(
        "WITH RECURSIVE way(version,author,at,how,previous) AS (
           SELECT version,author,at,how,previous FROM page_versions WHERE page_id=?1 AND version=?3 AND version>?2
           UNION ALL
           SELECT v.version,v.author,v.at,v.how,v.previous FROM page_versions v JOIN way ON v.version=way.previous
           WHERE v.page_id=?1 AND v.version>?2)
         SELECT version,author,at,how FROM way",
    )?;
    let mut rows = q.query(params![page, since, to])?;
    let mut all = Vec::new();
    while let Some(r) = rows.next()? {
        let (author, how): (String, String) = (r.get(1)?, r.get(3)?);
        let (writers, accepted_by, suggestion) =
            match how.starts_with('{').then(|| serde_json::from_str(&how)) {
                Some(Ok(PageHow::Renamed { .. })) => continue,
                // Its author stands at it, and somebody else can have given it other words.
                Some(Ok(PageHow::Accepted { by, suggestion })) => {
                    (writers_of(c, suggestion)?, Some(by), Some(suggestion))
                }
                _ => (Vec::new(), None, None),
            };
        let is_by_owner = author == ME;
        let mut others: Vec<String> = std::iter::once(author).chain(writers).collect();
        others.retain(|who| who != ME);
        others.sort_unstable();
        others.dedup();
        all.push(Step {
            version: r.get(0)?,
            is_mine: others.is_empty() || accepted_by.as_deref() == Some(ME),
            was_there: accepted_by
                .as_deref()
                .map_or(others.is_empty(), |by| by == ME),
            shared: suggestion.filter(|_| {
                is_by_owner && !others.is_empty() && accepted_by.as_deref() != Some(ME)
            }),
            others,
            at: r.get(2)?,
        });
    }
    all.reverse();
    Ok(all)
}

/// What is kept. Before anything is, the newest version that the owner wrote or checked counts: they
/// had that in front of them. Nothing if they never had any.
fn reading(c: &Connection, page: i64) -> Result<Option<PageReading>, CoreError> {
    if let Some(kept) = setting(c, &key(page))? {
        return Ok(Some(serde_json::from_str(&kept)?));
    }
    let (now, checked): (u32, Option<u32>) = c.query_row(
        "SELECT current_version,CASE WHEN checked_by='owner' THEN checked_version END FROM pages WHERE id=?1",
        [page],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let mine = (steps(c, page, 0, now)?.iter())
        .rev()
        .find(|step| step.was_there)
        .map(|step| step.version);
    let Some(number) = mine.max(checked) else {
        return Ok(None);
    };
    Ok(Some(PageReading {
        version: number,
        at: version(c, page, Some(number))?.at,
        seen: vec![],
    }))
}

/// Before the owner's words become the page. Without a reading their newest version is taken for one,
/// and this one would hide what others changed before it.
pub(super) fn keep_reading(tx: &Tx, page: i64) -> Result<(), CoreError> {
    if tx.ctx.actor == Actor::Owner
        && setting(tx.conn, &key(page))?.is_none()
        && let Some(read) = reading(tx.conn, page)?
    {
        set(tx.conn, &key(page), Some(&serde_json::to_string(&read)?))?;
    }
    Ok(())
}

struct Place {
    hunk: Hunk,
    /// One of several new ones side by side: which passage, and where its own pieces begin and end.
    beside: Option<(usize, Range<usize>)>,
    says: PlaceSince,
}

struct Changed {
    /// The page as it was read, with what the owner wrote since.
    was: String,
    now: Version,
    places: Vec<Place>,
}

/// What one of them, or the owner, changed in one go.
struct Run<'s> {
    step: &'s Step,
    /// By passage, what each of its pieces was and what it became.
    passages: Vec<Vec<PageMark>>,
}

/// Everybody else who wrote in a passage, the last one first, and when that was.
type Who<'s> = (Vec<&'s str>, i64);

/// The passages that differ, with the pieces in them.
fn passages(was: &str, now: &str) -> Vec<(Hunk, Vec<Marked<usize>>)> {
    let found = hunks(was, now).0;
    let near = |at: usize, in_new: bool| {
        let far = |(_, hunk): &(usize, &Hunk)| {
            let range = if in_new { &hunk.now } else { &hunk.was };
            // Where one ends the next one can begin, and what stands there belongs to that.
            let is_in = range.contains(&at);
            (
                !is_in,
                range.start.saturating_sub(at) + at.saturating_sub(range.end),
            )
        };
        found.iter().enumerate().min_by_key(far).map(|(i, _)| i)
    };
    let mut marks: Vec<Vec<_>> = found.iter().map(|_| Vec::new()).collect();
    for one in marks_between(was, now, near) {
        marks[one.of].push(one);
    }
    // One without a piece is only blank lines.
    (found.into_iter().zip(marks))
        .filter(|(_, marks)| !marks.is_empty())
        .collect()
}

/// What some pieces say, and all that they said before, back through each change of them, and who made
/// those changes, the last one first.
fn traced<'s, 'm>(
    runs: &'m [Run<'s>],
    marks: &[&'m PageMark],
) -> (BTreeSet<&'m str>, Vec<&'s Step>) {
    let mut words: BTreeSet<&str> = (marks.iter())
        .filter_map(|mark| mark.now.as_deref().or(mark.was.as_deref()))
        .collect();
    let mut found = Vec::new();
    for run in runs.iter().rev() {
        for marks in &run.passages {
            let is_it = |mark: &PageMark| {
                let said = mark.now.as_deref().or(mark.was.as_deref());
                said.is_some_and(|said| words.contains(said))
            };
            if marks.iter().any(is_it) {
                words.extend(marks.iter().filter_map(|mark| mark.was.as_deref()));
                found.push(run.step);
            }
        }
    }
    (words, found)
}

/// Everybody else who wrote in some pieces, the last one first, and when that was. Where nothing leads
/// to anybody, it can have been any of them.
fn who_wrote<'s>(runs: &[Run<'s>], marks: &[&PageMark]) -> Who<'s> {
    let (_, mut found) = traced(runs, marks);
    found.retain(|step| !step.is_mine);
    if found.is_empty() {
        found = (runs.iter().rev().map(|run| run.step))
            .filter(|step| !step.is_mine)
            .collect();
    }
    let mut who: Vec<&str> = Vec::new();
    for one in found.iter().flat_map(|step| &step.others) {
        if !who.contains(&one.as_str()) {
            who.push(one);
        }
    }
    (who, found.first().map_or(0, |step| step.at))
}

/// What a passage was as somebody read it, with what the owner changed in it since. Where the owner
/// wrote in the very words that are new to them, it stays as it was read: then all of it is marked, and
/// this says that some of theirs isn't in it.
fn read_with_mine(was: &str, mine: &str, read: &str) -> (String, bool) {
    let cut = |text: &str| -> Vec<String> {
        let mut all: Vec<String> = Vec::new();
        let mut last = None;
        for letter in text.chars() {
            let kind = (letter.is_alphanumeric(), letter.is_whitespace());
            match all.last_mut() {
                Some(word) if last == Some(kind) && kind.0 => word.push(letter),
                _ => all.push(letter.into()),
            }
            last = Some(kind);
        }
        all
    };
    let [was, mine, read] = [was, mine, read].map(cut);
    let ops = |to: &[String]| {
        capture_diff_slices(Algorithm::Myers, &was, to)
            .into_iter()
            .filter(|op| !matches!(op, DiffOp::Equal { .. }))
            .map(|op| (op.old_range(), op.new_range()))
            .collect::<Vec<_>>()
    };
    let theirs = ops(&read);
    let meets =
        |a: &Range<usize>| (theirs.iter()).any(|(b, _)| a.start <= b.end && b.start <= a.end);
    let (dropped, apart): (Vec<_>, Vec<_>) = ops(&mine).into_iter().partition(|(at, _)| meets(at));
    let mut all: Vec<(Range<usize>, &[String])> = (apart.into_iter())
        .map(|(at, to)| (at, &mine[to]))
        .chain(
            theirs
                .iter()
                .map(|(at, to)| (at.clone(), &read[to.clone()])),
        )
        .collect();
    all.sort_by_key(|(at, _)| at.start);
    let (mut text, mut from) = (String::new(), 0);
    for (at, to) in all {
        text.extend(was[from..at.start].iter().chain(to).map(String::as_str));
        from = at.end;
    }
    text.extend(was[from..].iter().map(String::as_str));
    (text, !dropped.is_empty())
}

/// Whether a word would go with these pieces that the owner once put there. `said`: all that they said
/// before.
fn takes_mine_along(runs: &[Run], said: &BTreeSet<&str>, marks: &[PageMark]) -> bool {
    let added = |mark: &PageMark| -> BTreeSet<String> {
        let words = |text: &Option<String>| -> BTreeSet<String> {
            (text.as_deref().unwrap_or_default())
                .split(|letter: char| !letter.is_alphanumeric())
                .filter(|word| !word.is_empty())
                .map(Into::into)
                .collect()
        };
        &words(&mark.now) - &words(&mark.was)
    };
    let new: BTreeSet<String> = marks.iter().flat_map(added).collect();
    (runs.iter().filter(|run| run.step.is_mine))
        .flat_map(|run| run.passages.iter().flatten())
        .filter(|mark| mark.now.as_deref().is_some_and(|now| said.contains(now)))
        .any(|mark| !added(mark).is_disjoint(&new))
}

/// What the owner wrote in words that others had changed.
#[derive(Default)]
struct Mixed {
    /// What those pieces said then.
    words: BTreeSet<String>,
    /// It can be anywhere.
    everywhere: bool,
}

/// The text that was read, after the owner has changed `before` to `mine`. Where both wrote, and nobody
/// can say what of it is whose, it stays as it was read and `mixed` says so.
fn goes_on(before: &str, mine: &str, read: String, mixed: &mut Mixed) -> String {
    if read == before {
        return mine.to_owned();
    }
    let joined = join(before, mine, &read);
    let mut text = joined.text;
    let mut places = conflicts(&text, joined.places, &read);
    // From below, so that the lines above stay right.
    places.sort_by_key(|place| std::cmp::Reverse(place.line));
    for place in places {
        // What the owner took out as a whole is out.
        let Some(now) = &place.now else { continue };
        // What somebody else has just put there is no part of what was read.
        let (to, is_mixed) = place.text.map_or((String::new(), true), |read| {
            read_with_mine(place.was.as_deref().unwrap_or_default(), now, &read)
        });
        if is_mixed {
            // Somebody can put it together with what stands beside it, or cut it in two.
            (mixed.words).extend(
                Side::of(now)
                    .parts
                    .iter()
                    .map(|part| part.words.trim().to_owned()),
            );
            mixed.words.insert(now.trim().to_owned());
        }
        if !put_in(&mut text, place.line, now, &to) {
            mixed.everywhere = true;
            return read;
        }
    }
    text
}

/// The words of a version that the owner wrote, by its pieces.
fn words_of_mine(of: &Version) -> BTreeSet<String> {
    (Side::of(&of.text).parts.iter().zip(&of.writers))
        .filter(|(_, by)| *by == ME)
        .map(|(part, _)| part.words.to_owned())
        .collect()
}

/// The page with only what the owner suggested, of a suggestion that somebody else gave other words.
fn my_share(
    c: &Connection,
    page: i64,
    suggestion: i64,
    before: &Version,
    end: &Version,
    mixed: &mut Mixed,
) -> Result<String, CoreError> {
    // From its first words on: what the owner took out with them, and who wrote over theirs.
    let mut all = vec![version(c, page, Some(text_of(c, suggestion)?))?];
    while let Some(one) = all.last()
        && one.how == super::suggest::SUGGESTED
    {
        all.push(version(c, page, Some(one.previous))?);
    }
    all.reverse();
    let mut mine = BTreeSet::new();
    let mut taken_out = BTreeSet::new();
    for pair in all.windows(2) {
        let [was, now] = pair else { continue };
        for (_, marks) in passages(&was.text, &now.text) {
            for PageMark { was, now: new, .. } in marks.into_iter().map(|one| one.mark) {
                match (was, new) {
                    (Some(was), None) if now.author == ME => {
                        taken_out.insert(was);
                    }
                    (Some(was), Some(new))
                        if now.author != ME
                            && (mine.contains(&was) || mixed.words.contains(&was)) =>
                    {
                        mixed.words.insert(new);
                    }
                    _ => {}
                }
            }
        }
        mine = words_of_mine(now);
    }
    let found = passages(&before.text, &end.text);
    let is_mine = |marks: &[Marked<usize>]| {
        (marks.iter()).all(|one| match one.part {
            Some(part) => end.writers.get(part).is_some_and(|by| by == ME),
            None => (one.mark.was.as_ref()).is_some_and(|was| taken_out.contains(was)),
        })
    };
    let changes = (found.iter())
        .filter(|(_, marks)| is_mine(marks))
        .map(|(hunk, _)| (&hunk.was, &end.text[hunk.now.clone()]));
    Ok(with(&before.text, changes))
}

/// What others changed between two versions. What the owner changed meanwhile goes into the text that
/// was read, so it is never among the places. When in doubt a change is marked.
fn changed(c: &Connection, page: i64, since: u32, to: u32) -> Result<Changed, CoreError> {
    let now = version(c, page, Some(to))?;
    let steps = steps(c, page, since, to)?;
    let nothing = |now: Version| Changed {
        was: now.text.clone(),
        now,
        places: vec![],
    };
    // Most often nobody else was here, and then no text is read or compared.
    if steps.iter().all(|step| step.is_mine) {
        return Ok(nothing(now));
    }
    let mut before = version(c, page, Some(since))?;
    let mut was = before.text.clone();
    let mut mixed = Mixed::default();
    // One after the other of the same people is one run.
    let ends: Vec<&Step> = (steps.iter().enumerate())
        .filter(|(i, step)| {
            (steps.get(i + 1)).is_none_or(|next| {
                next.is_mine != step.is_mine
                    || (!step.is_mine && next.others != step.others)
                    || step.shared.is_some()
                    || next.shared.is_some()
            })
        })
        .map(|(_, step)| step)
        .collect();
    let of_others = || ends.iter().filter(|step| !step.is_mine);
    let is_one = of_others().all(|step| {
        step.others.len() == 1 && Some(&step.others) == of_others().next().map(|one| &one.others)
    });
    // Only if several wrote anybody has to ask who it was.
    let is_alone =
        is_one && of_others().count() == ends.len() && steps.iter().all(|s| s.shared.is_none());
    let mut runs = Vec::new();
    // A page can have very many versions, and all of its text stands in each. So only two are here at once.
    for &step in &ends {
        let end = version(c, page, Some(step.version))?;
        if let Some(suggestion) = step.shared {
            let mine = my_share(c, page, suggestion, &before, &end, &mut mixed)?;
            was = goes_on(&before.text, &mine, was, &mut mixed);
            before.text = mine;
        } else if step.is_mine {
            was = goes_on(&before.text, &end.text, was, &mut mixed);
        }
        let passages = if is_alone {
            Vec::new()
        } else {
            (passages(&before.text, &end.text).into_iter())
                .map(|(_, marks)| marks.into_iter().map(|one| one.mark).collect())
                .collect()
        };
        runs.push(Run { step, passages });
        before = end;
    }
    if was == now.text {
        return Ok(nothing(now));
    }
    let cuts = pieces(&now.text);
    let parts: Vec<Range<usize>> = (Side::from_pieces(&now.text, &cuts).parts.iter())
        .map(|part| {
            let from = cuts[part.piece as usize].from;
            from..from + part.words.len()
        })
        .collect();
    let all = passages(&was, &now.text);
    // Most changes take nothing out, and then nobody asks who wrote that.
    let mut mine = BTreeSet::new();
    let is_gone = |marks: &[Marked<usize>]| marks.iter().all(|one| one.mark.now.is_none());
    if all.iter().any(|(_, marks)| is_gone(marks)) {
        for number in std::iter::once(since).chain(ends.iter().map(|step| step.version)) {
            mine.append(&mut words_of_mine(&version(c, page, Some(number))?));
        }
    }
    let was_mine = |words: &str| mine.contains(words);
    let mut found = Vec::new();
    for (hunk, marks) in all {
        let took_out = is_gone(&marks)
            && (marks.iter())
                .any(|one| !one.moved && one.mark.was.as_deref().is_some_and(was_mine));
        // New pieces side by side can be of several people, and then each has a place of its own.
        let is_new =
            was[hunk.was.clone()].trim().is_empty() && marks.iter().all(|one| one.part.is_some());
        let mut each: Vec<(Range<usize>, Vec<PageMark>, Who)> = Vec::new();
        if is_new && !is_one {
            for Marked { mark, part, .. } in &marks {
                let who = who_wrote(&runs, &[mark]);
                let part = part.map_or(hunk.now.clone(), |part| parts[part].clone());
                match each.last_mut() {
                    Some((at, marks, by)) if by.0 == who.0 => {
                        at.end = part.end;
                        marks.push(mark.clone());
                    }
                    _ => each.push((part, vec![mark.clone()], who)),
                }
            }
        }
        if each.len() > 1 {
            let group = found.len();
            found.extend(
                (each.into_iter()).map(|(at, marks, who)| {
                    (hunk.clone(), Some((group, at)), marks, who, took_out)
                }),
            );
        } else {
            let marks: Vec<_> = marks.into_iter().map(|one| one.mark).collect();
            let who = who_wrote(&runs, &marks.iter().collect::<Vec<_>>());
            found.push((hunk, None, marks, who, took_out));
        }
    }
    // What it was and is, and what stands beside it: the same change elsewhere is another one.
    let keys = (found.iter())
        .map(|(Hunk { was: old, now: all }, beside, ..)| {
            let new = beside.as_ref().map_or(all, |(_, at)| at);
            let line = |text: &str| text.trim().to_owned();
            let above = now.text[..new.start].trim_end().lines().next_back();
            let below = now.text[new.end..].trim_start().lines().next();
            let says = [
                &was[old.clone()],
                &now.text[new.clone()],
                &above.map(line).unwrap_or_default(),
                &below.map(line).unwrap_or_default(),
            ]
            .join("\0");
            hex(&Sha256::digest(says.as_bytes()))[..16].to_owned()
        })
        .collect();
    let places = (found.into_iter().zip(numbered(keys)))
        .map(|((hunk, beside, marks, (by, at), took_out), key)| {
            let (said, _) = traced(&runs, &marks.iter().collect::<Vec<_>>());
            let overwritten = marks.iter().any(|mark| mark.now.is_some())
                && (mixed.everywhere
                    || said.iter().any(|said| mixed.words.contains(said.trim()))
                    || takes_mine_along(&runs, &said, &marks));
            Ok(Place {
                hunk,
                beside,
                says: PlaceSince {
                    key,
                    by: by
                        .into_iter()
                        .map(|who| shown(c, who.to_owned()))
                        .collect::<Result<_, _>>()?,
                    at,
                    took_out,
                    overwritten,
                    marks,
                },
            })
        })
        .collect::<Result<Vec<_>, CoreError>>()?;
    Ok(Changed { was, now, places })
}

/// Two that nobody can tell from each other count together: `1/2` and `2/2`.
fn numbered(keys: Vec<String>) -> Vec<String> {
    let mut all: BTreeMap<String, (usize, usize)> = BTreeMap::new();
    for key in &keys {
        all.entry(key.clone()).or_default().1 += 1;
    }
    (keys.into_iter())
        .map(|key| match all.get_mut(&key) {
            Some((nth, count)) if *count > 1 => {
                *nth += 1;
                format!("{key}-{nth}/{count}")
            }
            _ => key,
        })
        .collect()
}

/// Whether this one was seen. Of several that are the same each has to be: which of them it was that
/// stood there, nobody can say any more.
fn is_seen(seen: &[String], key: &str) -> bool {
    let Some((sum, count)) = key.split_once('-') else {
        return seen.iter().any(|one| one == key);
    };
    let all: usize = (count.split_once('/').and_then(|(_, all)| all.parse().ok())).unwrap_or(1);
    (1..=all).all(|nth| seen.contains(&format!("{sum}-{nth}/{all}")))
}

/// Puts these places back as they were, and leaves everything else. Nothing if one of them isn't there
/// any more.
pub(super) fn without(
    c: &Connection,
    page: i64,
    now: &Version,
    since: u32,
    places: &[String],
) -> Result<Option<String>, CoreError> {
    let all = changed(c, page, since, now.number)?;
    let these: Vec<_> = (all.places.iter())
        .filter(|place| places.contains(&place.says.key))
        .collect();
    if these.len() != places.iter().collect::<BTreeSet<_>>().len() {
        return Ok(None);
    }
    if these.iter().any(|place| place.says.overwritten) {
        return Err(CoreError::Invalid(
            "You’ve edited the same passage since then. Undoing this change would remove your edits too. Edit the page or open Versions to restore an earlier version.".into(),
        ));
    }
    let mut back: Vec<(Range<usize>, &str)> = Vec::new();
    for place in &these {
        let Some((group, at)) = &place.beside else {
            back.push((place.hunk.now.clone(), &all.was[place.hunk.was.clone()]));
            continue;
        };
        // Of several new ones side by side, with the blank lines that only these need.
        let beside: Vec<_> = (all.places.iter())
            .filter_map(|other| {
                let (its, range) = other.beside.as_ref()?;
                (its == group).then_some((range, places.contains(&other.says.key)))
            })
            .collect();
        let stays = |(_, goes): &&(&Range<usize>, bool)| !goes;
        let above = beside
            .iter()
            .filter(stays)
            .rfind(|(other, _)| other.start < at.start);
        let below = beside
            .iter()
            .filter(stays)
            .find(|(other, _)| other.start > at.start);
        let mut was = "";
        let from = match (above, below) {
            (None, None) => {
                was = &all.was[place.hunk.was.clone()];
                place.hunk.now.clone()
            }
            (Some((above, _)), None) => {
                above.end..beside.last().map_or(at.end, |(last, _)| last.end)
            }
            (_, Some((below, _))) => {
                let first = (beside.iter()).find(|(other, goes)| {
                    *goes && above.is_none_or(|(above, _)| other.start > above.start)
                });
                first.map_or(at.start, |(first, _)| first.start)..below.start
            }
        };
        // Those that go together are one stretch, and the first of them says it.
        if back.last().is_none_or(|(last, _)| *last != from) {
            back.push((from, was));
        }
    }
    let back = back.iter().map(|(at, was)| (at, *was));
    Ok(Some(with(&all.now.text, back)))
}

impl Store {
    /// What others changed on a page since the owner read it, or since `read`.
    pub fn page_since(
        &self,
        ctx: &Ctx,
        page: i64,
        read: Option<&PageReading>,
    ) -> Result<PageSince, CoreError> {
        only_the_owner(ctx)?;
        self.read(|c| {
            find(c, ctx, page, self.now(), false)?;
            let now = version(c, page, None)?;
            let read = match read {
                // Going back to a backup can have left a window with a number from after it.
                Some(read) if read.version <= now.number => Some(read.clone()),
                _ => reading(c, page)?,
            };
            let places = match &read {
                None => vec![],
                Some(read) => (changed(c, page, read.version, now.number)?
                    .places
                    .into_iter())
                .map(|place| place.says)
                .filter(|place| !is_seen(&read.seen, &place.key))
                .collect(),
            };
            Ok(PageSince {
                version: now.number,
                sha: now.sha,
                read,
                places,
            })
        })
    }

    /// The owner had these places of this version in front of them. Once that is all of them, they
    /// have read the version. Another window can have been further already, and nothing goes back.
    pub fn saw_page(
        &self,
        ctx: &Ctx,
        page: i64,
        number: u32,
        places: &[String],
    ) -> Result<(), CoreError> {
        only_the_owner(ctx)?;
        self.without_history(|tx| saw(tx, ctx, page, number, places))
    }
}

fn saw(tx: &Tx, ctx: &Ctx, page: i64, number: u32, places: &[String]) -> Result<(), CoreError> {
    let c = tx.conn;
    find(c, ctx, page, tx.now, false)?;
    let shown = version(c, page, Some(number))?;
    if matches!(shown.how.as_str(), "not_taken" | super::suggest::SUGGESTED) {
        return Err(CoreError::Invalid(
            "That version was never the current version of the page.".into(),
        ));
    }
    let all = PageReading {
        version: number,
        at: tx.now,
        seen: vec![],
    };
    let now = match reading(c, page)? {
        Some(read) if read.version > number => return Ok(()),
        Some(read) => {
            let keys: Vec<String> = (changed(c, page, read.version, number)?.places.into_iter())
                .map(|place| place.says.key)
                .collect();
            let seen: Vec<String> = (keys.iter())
                .filter(|key| read.seen.contains(key) || places.contains(key))
                .cloned()
                .collect();
            // This can come late, and they have seen something of a newer version since.
            let newer = (read.seen.iter().filter(|key| !keys.contains(key)))
                .filter(|_| version(c, page, None).is_ok_and(|now| now.number > number))
                .cloned();
            let all_seen = keys.iter().all(|key| is_seen(&seen, key));
            let seen = if all_seen { vec![] } else { seen };
            PageReading {
                seen: seen.into_iter().chain(newer).collect(),
                ..if all_seen { all } else { read.clone() }
            }
        }
        None => all,
    };
    set(c, &key(page), Some(&serde_json::to_string(&now)?))
}
