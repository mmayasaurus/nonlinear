//! What others changed on a page since the owner read it. A reading is a version and the places changed
//! since then that they have seen, under `page.read.NUMBER` in the settings. Everything else is worked
//! out when somebody asks, and never stands in the page.
use std::collections::{BTreeMap, BTreeSet};

use nonlinear_wire::{PageHow, PageReading, PageSince, PlaceSince, hex};
use rusqlite::{Connection, params};
use sha2::{Digest, Sha256};

use super::compare::Side;
use super::suggest::{Hunk, hunks, marks_between, set, setting, with};
use super::write::{Version, version};
use super::{join, tree::find};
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
        "Only the owner’s window keeps what was read.".into(),
    ))
}

/// A version on the way to the page, without its text.
struct Step {
    version: u32,
    author: String,
    at: i64,
    /// The owner wrote it, or accepted what it says, so they had it in front of them.
    is_mine: bool,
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
        let accepted_by = match how.starts_with('{').then(|| serde_json::from_str(&how)) {
            Some(Ok(PageHow::Renamed { .. })) => continue,
            Some(Ok(PageHow::Accepted { by, .. })) => Some(by),
            _ => None,
        };
        all.push(Step {
            version: r.get(0)?,
            is_mine: author == ME || accepted_by.as_deref() == Some(ME),
            author,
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
        .find(|step| step.is_mine)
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
    says: PlaceSince,
}

struct Changed {
    /// The page as it was read, with what the owner wrote since.
    was: String,
    now: Version,
    places: Vec<Place>,
}

/// What others changed between two versions. What the owner changed meanwhile goes into the text that
/// was read, by the join of every save. So it is never among the places, and where both wrote, the
/// owner has seen what stood there.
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
    let mut before = base.text.clone();
    // The ends of each run of the owner or of the others, and who it was.
    let mut loaded = vec![base];
    let mut by_others: Vec<(usize, &Step)> = Vec::new();
    for (i, step) in steps.iter().enumerate() {
        if (steps.get(i + 1)).is_some_and(|next| {
            next.is_mine == step.is_mine && (step.is_mine || next.author == step.author)
        }) {
            continue;
        }
        let end = version(c, page, Some(step.version))?;
        if step.is_mine {
            was = if was == before {
                end.text.clone()
            } else {
                join(&before, &end.text, &was).text
            };
        } else {
            by_others.push((loaded.len(), step));
        }
        before = end.text.clone();
        loaded.push(end);
    }
    if was == now.text {
        return Ok(nothing(now));
    }
    let found = hunks(&was, &now.text).0;
    let near = |at: usize, in_new: bool| {
        let far = |(_, hunk): &(usize, &Hunk)| {
            let range = if in_new { &hunk.now } else { &hunk.was };
            range.start.saturating_sub(at) + at.saturating_sub(range.end)
        };
        found.iter().enumerate().min_by_key(far).map(|(i, _)| i)
    };
    let mut marks: BTreeMap<usize, Vec<_>> = BTreeMap::new();
    for (i, mark, part) in marks_between(&was, &now.text, near) {
        marks.entry(i).or_default().push((mark, part));
    }
    let last_of = |author: &str| {
        by_others
            .iter()
            .rev()
            .find(|(_, step)| step.author == author)
    };
    // Who took it out: the first of them whose version hasn't got it any more.
    let took = |words: &str| {
        let words = words.trim();
        (by_others.iter())
            .find(|(i, _)| loaded[i - 1].text.contains(words) && !loaded[*i].text.contains(words))
    };
    let was_mine = |words: &str| {
        loaded.iter().rev().any(|v| {
            (Side::of(&v.text).parts.iter().zip(&v.writers))
                .any(|(part, by)| part.words == words && by == ME)
        })
    };
    let mut places = Vec::new();
    let mut keys: BTreeMap<String, u32> = BTreeMap::new();
    for (i, hunk) in found.iter().enumerate() {
        let (old, new) = (&was[hunk.was.clone()], &now.text[hunk.now.clone()]);
        let its = marks.remove(&i).unwrap_or_default();
        let wrote = (its.iter())
            .filter_map(|(_, part)| now.writers.get((*part)?))
            .find_map(|by| last_of(by));
        let Some((_, step)) = wrote.or_else(|| took(old)).or(by_others.last()) else {
            continue;
        };
        let sum = hex(&Sha256::digest(format!("{old}\0{new}").as_bytes()));
        let sum = &sum[..16];
        let count = keys.entry(sum.to_owned()).or_default();
        *count += 1;
        let is_gone = !its.is_empty() && its.iter().all(|(mark, _)| mark.now.is_none());
        places.push(Place {
            hunk: hunk.clone(),
            says: PlaceSince {
                key: if *count == 1 {
                    sum.to_owned()
                } else {
                    format!("{sum}-{count}")
                },
                by: shown(c, step.author.clone())?,
                at: step.at,
                // What was only carried to another place is still there.
                took_out: is_gone
                    && !now.text.contains(old.trim())
                    && (its.iter()).any(|(mark, _)| mark.was.as_deref().is_some_and(was_mine)),
                marks: its.into_iter().map(|(mark, _)| mark).collect(),
            },
        });
    }
    Ok(Changed { was, now, places })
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
    let back = these
        .iter()
        .map(|p| (&p.hunk.now, &all.was[p.hunk.was.clone()]));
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
                .filter(|place| !read.seen.contains(&place.key))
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
            "That version was never the page.".into(),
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
            if seen.len() == keys.len() {
                all
            } else {
                PageReading { seen, ..read }
            }
        }
        None => all,
    };
    set(c, &key(page), Some(&serde_json::to_string(&now)?))
}
