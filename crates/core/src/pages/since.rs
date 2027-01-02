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
use super::suggest::{Hunk, Marked, hunks, marks_between, set, setting, with, writers_of};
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
        let (writers, accepted_by) = match how.starts_with('{').then(|| serde_json::from_str(&how))
        {
            Some(Ok(PageHow::Renamed { .. })) => continue,
            // Its author stands at it, and somebody else can have given it other words.
            Some(Ok(PageHow::Accepted { by, suggestion })) => {
                (writers_of(c, suggestion)?, Some(by))
            }
            _ => (Vec::new(), None),
        };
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
            range.start.saturating_sub(at) + at.saturating_sub(range.end)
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

/// Everybody else who wrote in some pieces, the last one first, and when that was. From what stands
/// there now back through each change of it. Where that leads nowhere, it can have been any of them.
fn who_wrote<'s>(runs: &[Run<'s>], marks: &[&PageMark]) -> Who<'s> {
    let mut words: BTreeSet<&str> = (marks.iter())
        .filter_map(|mark| mark.now.as_deref().or(mark.was.as_deref()))
        .collect();
    let mut found: Vec<&Step> = Vec::new();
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
/// wrote in the very words that are new to them, it stays as it was read: then all of it is marked.
fn read_with_mine(was: &str, mine: &str, read: &str) -> String {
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
    let mut all: Vec<(Range<usize>, &[String])> = (ops(&mine).into_iter())
        .filter(|(at, _)| !meets(at))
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
    text
}

/// The text that was read, after the owner has changed `before` to `mine`. `None`: where both wrote,
/// nobody can say what of it is whose.
fn goes_on(before: &str, mine: &str, read: &str) -> Option<String> {
    if read == before {
        return Some(mine.to_owned());
    }
    let joined = join(before, mine, read);
    let mut text = joined.text;
    let mut places = conflicts(&text, joined.places, read);
    // From below, so that the lines above stay right.
    places.sort_by_key(|place| std::cmp::Reverse(place.line));
    for place in places {
        // What the owner took out as a whole is out.
        let Some(now) = &place.now else { continue };
        let to = place.text.map_or_else(String::new, |read| {
            read_with_mine(place.was.as_deref().unwrap_or_default(), now, &read)
        });
        if !put_in(&mut text, place.line, now, &to) {
            return None;
        }
    }
    Some(text)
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
    let base = version(c, page, Some(since))?;
    let mut was = base.text.clone();
    let mut loaded = vec![base];
    // One after the other of the same people is one run.
    let ends: Vec<&Step> = (steps.iter().enumerate())
        .filter(|(i, step)| {
            (steps.get(i + 1)).is_none_or(|next| {
                next.is_mine != step.is_mine || (!step.is_mine && next.others != step.others)
            })
        })
        .map(|(_, step)| step)
        .collect();
    let of_others = || ends.iter().filter(|step| !step.is_mine);
    let is_one = of_others().all(|step| {
        step.others.len() == 1 && Some(&step.others) == of_others().next().map(|one| &one.others)
    });
    let mut runs = Vec::new();
    for &step in &ends {
        let end = version(c, page, Some(step.version))?;
        let before = loaded.last().map_or("", |v| v.text.as_str());
        if step.is_mine
            && let Some(text) = goes_on(before, &end.text, &was)
        {
            was = text;
        }
        // Only if there are several of them anybody has to ask who it was.
        let passages = if is_one {
            Vec::new()
        } else {
            (passages(before, &end.text).into_iter())
                .map(|(_, marks)| marks.into_iter().map(|one| one.mark).collect())
                .collect()
        };
        runs.push(Run { step, passages });
        loaded.push(end);
    }
    if was == now.text {
        return Ok(nothing(now));
    }
    let was_mine = |words: &str| {
        loaded.iter().rev().any(|v| {
            (Side::of(&v.text).parts.iter().zip(&v.writers))
                .any(|(part, by)| part.words == words && by == ME)
        })
    };
    let cuts = pieces(&now.text);
    let parts: Vec<Range<usize>> = (Side::from_pieces(&now.text, &cuts).parts.iter())
        .map(|part| {
            let from = cuts[part.piece as usize].from;
            from..from + part.words.len()
        })
        .collect();
    let mut found = Vec::new();
    for (hunk, marks) in passages(&was, &now.text) {
        let gone = marks.iter().all(|one| one.mark.now.is_none());
        let took_out = gone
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
            if keys.iter().all(|key| is_seen(&seen, key)) {
                all
            } else {
                PageReading { seen, ..read }
            }
        }
        None => all,
    };
    set(c, &key(page), Some(&serde_json::to_string(&now)?))
}
