//! A brief: everything needed to start on an issue, in about a page. This is
//! how it is put together and kept short. `brief_parts.rs` says what is in it.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, PoisonError};

use nonlinear_wire::hides_in;
use rusqlite::{Connection, params};

use crate::brief_parts;
use crate::claims::quiet_before;
use crate::issues::{breaks_line, find_issue};
use crate::sizes::{NAME, at_most_if_any};
use crate::views::issue_view_for;
use crate::{Actor, CoreError, Ctx, Store};

/// Only event and version numbers, never copies of what was read. A restart can mean having to
/// read an edited issue again. A claim, a list or another session's look says nothing
/// about which words this agent read.
type Reader = (i64, Option<String>);
type Readings = Arc<Mutex<ReadByShift>>;

#[derive(Default)]
pub(crate) struct ReadByShift {
    issues: BTreeMap<i64, Seen>,
    pub(crate) files: BTreeMap<i64, u32>,
}

pub(crate) enum Shift {
    Began(i64, String),
    Ended(String),
}

#[derive(Default, Clone, Copy)]
pub(crate) struct Seen {
    pub issue: i64,
    pub lines: i64,
}

impl Seen {
    fn note(&mut self, at: i64, part: Option<&str>) {
        if part != Some("done-means") {
            self.issue = self.issue.max(at);
        }
        if part != Some("issue") {
            self.lines = self.lines.max(at);
        }
    }
}

#[derive(Default)]
pub(crate) struct Read(Mutex<BTreeMap<Reader, Readings>>);

impl Read {
    pub(crate) fn at(&self, crew: i64, ctx: &Ctx, issue: i64) -> Seen {
        let read = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        read.get(&(crew, ctx.session.clone()))
            .and_then(|lines| {
                lines
                    .lock()
                    .unwrap_or_else(PoisonError::into_inner)
                    .issues
                    .get(&issue)
                    .copied()
            })
            .unwrap_or_default()
    }

    // Take the session's own list before reading. If a slow reader finishes
    // after sign-off, it can only write to the list that was put away.
    pub(crate) fn begin(
        &self,
        conn: &Connection,
        ctx: &Ctx,
    ) -> Result<Option<Readings>, CoreError> {
        let Actor::Crew(crew) = ctx.actor else {
            return Ok(None);
        };
        let mut readers = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let key = (crew, ctx.session.clone());
        if let Some(read) = readers.get(&key) {
            return Ok(Some(read.clone()));
        }
        if let Some(session) = &ctx.session && !conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM sessions WHERE id = ?1 AND crew_id = ?2 AND ended_at IS NULL)",
            rusqlite::params![session, crew], |row| row.get::<_, bool>(0),
        )? {
            return Ok(None);
        }
        Ok(Some(readers.entry(key).or_default().clone()))
    }

    pub(crate) fn note(
        conn: &Connection,
        read: Option<Readings>,
        issue: i64,
        part: Option<&str>,
    ) -> Result<(), CoreError> {
        if let Some(read) = read {
            let at = crate::store::newest_event(conn)?;
            read.lock()
                .unwrap_or_else(PoisonError::into_inner)
                .issues
                .entry(issue)
                .or_default()
                .note(at, part);
        }
        Ok(())
    }

    /// No reader can see a new session and start a separate list in the
    /// moment between saving it and handing it the earlier readings.
    pub(crate) fn save(
        &self,
        shifts: Vec<Shift>,
        commit: impl FnOnce() -> rusqlite::Result<()>,
    ) -> rusqlite::Result<()> {
        if shifts.is_empty() {
            return commit();
        }
        let mut readers = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        commit()?;
        for shift in shifts {
            match shift {
                Shift::Began(crew, session) => {
                    if let Some(read) = readers.remove(&(crew, None)) {
                        readers.insert((crew, Some(session)), read);
                    }
                }
                Shift::Ended(session) => readers.retain(|(_, id), _| id.as_ref() != Some(&session)),
            }
        }
        Ok(())
    }
}

/// A brief stays under this many words, as far as it may be shortened.
const WORD_LIMIT: usize = 1500;
/// What may be left out still gets this many words, however long the rest is.
const LEAST_SHARED: usize = 400;

/// What may be left out, in the order in which room is given.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Share {
    /// A rule of the owner's.
    Rule,
    /// What an agent passed on as decided here. The owner hasn't confirmed it.
    Reported,
    /// A paragraph of the project's working agreement. The first that doesn't
    /// fit ends it, so that it never has a gap.
    Agreement,
    Handoff,
    Decision,
    Fact,
    Page,
    Related,
    Nearby,
    Said,
}

const SHARES: [Share; 10] = [
    Share::Rule,
    Share::Reported,
    Share::Agreement,
    Share::Handoff,
    Share::Decision,
    Share::Fact,
    Share::Page,
    Share::Related,
    Share::Nearby,
    Share::Said,
];

/// One thing a part says.
pub(crate) struct Entry {
    text: String,
    /// Empty for what is never left out.
    share: Option<Share>,
    /// The line of the shared brain that it is, by its number.
    fact: Option<i64>,
}

impl Entry {
    pub(crate) fn whole(text: String) -> Entry {
        Entry {
            text,
            share: None,
            fact: None,
        }
    }

    pub(crate) fn shared(share: Share, text: String) -> Entry {
        Entry {
            text,
            share: Some(share),
            fact: None,
        }
    }

    /// It is this line of the shared brain.
    pub(crate) fn of_fact(mut self, fact: i64) -> Entry {
        self.fact = Some(fact);
        self
    }
}

/// One part of a brief.
pub(crate) struct Part {
    /// What `--part` calls it.
    pub name: &'static str,
    pub heading: &'static str,
    /// What it says when there is nothing in it.
    pub empty: &'static str,
    pub entries: Vec<Entry>,
}

impl Store {
    /// The brief of an issue, as Markdown. `part` gives that part alone, whole.
    ///
    /// For an agent, each line of the shared brain that is in it is used from now on: when
    /// and by whom is noted on the line, both in one step and outside of the history, as
    /// signs of life are.
    pub fn brief(&self, ctx: &Ctx, id: &str, part: Option<&str>) -> Result<String, CoreError> {
        self.brief_with_meaning(ctx, id, part, None)
    }

    /// The model runs before the read transaction. If the issue changed in
    /// the meantime, use just the words of the title that is there now.
    pub fn brief_with_meaning(
        &self,
        ctx: &Ctx,
        id: &str,
        part: Option<&str>,
        meaning: Option<(&str, &crate::find::Meaning)>,
    ) -> Result<String, CoreError> {
        let (brief, held) = self.brief_with_its_lines(ctx, id, part, meaning)?;
        if let Actor::Crew(crew) = ctx.actor
            && !held.is_empty()
        {
            // The brief matters more than the note that it was read.
            let _ = self.without_history(|tx| {
                tx.conn.execute(
                    "UPDATE brain SET last_used_at = ?1, last_used_by = ?2
                     WHERE id IN (SELECT value FROM json_each(?3))",
                    params![
                        tx.now,
                        Actor::Crew(crew).author()?,
                        serde_json::to_string(&held)?
                    ],
                )?;
                Ok(())
            });
        }
        Ok(brief)
    }

    /// The same, and nothing is noted: for a backup that is only looked into, where
    /// nothing changes.
    pub fn look_at_brief(
        &self,
        ctx: &Ctx,
        id: &str,
        part: Option<&str>,
    ) -> Result<String, CoreError> {
        Ok(self.brief_with_its_lines(ctx, id, part, None)?.0)
    }

    /// A brief, and the numbers of the lines of the shared brain that are in it. What was
    /// left out to keep it short isn't.
    fn brief_with_its_lines(
        &self,
        ctx: &Ctx,
        id: &str,
        part: Option<&str>,
        meaning: Option<(&str, &crate::find::Meaning)>,
    ) -> Result<(String, Vec<i64>), CoreError> {
        at_most_if_any(
            NAME,
            part,
            "The name of a part",
            "Leave it out to get the whole brief.",
        )?;
        self.read(|conn| {
            let read = self.read.begin(conn, ctx)?;
            let issue = find_issue(conn, id)?;
            let quiet_before = quiet_before(conn, self.now(), self.limits())?;
            let view = issue_view_for(
                self,
                conn,
                issue.id,
                quiet_before,
                ctx.actor,
                crate::named_in::For::Brief,
            )?;
            let gap = self.limits().gap;
            let meaning =
                meaning.and_then(|(title, answer)| (title == view.title).then_some(answer));
            let parts = brief_parts::parts(conn, ctx, self, gap, (&issue, &view), part, meaning)?;
            let (text, held) = if let Some(name) = part {
                let Some(one) = parts.iter().find(|part| part.name == name) else {
                    let names: Vec<&str> = parts.iter().map(|part| part.name).collect();
                    return Err(CoreError::Invalid(format!(
                        "A brief has no part called \"{name}\". Choose one of: {}.",
                        names.join(", ")
                    )));
                };
                let all = vec![true; one.entries.len()];
                (written(one, &all), one.held(&all))
            } else {
                let (text, taken) = shortened(&parts, &issue.name);
                let held = parts.iter().zip(&taken);
                let held = held.flat_map(|(part, taken)| part.held(taken)).collect();
                (text, held)
            };
            // Neither of these two parts is ever shortened. Take their marks from
            // this very read, before any newer edit can count.
            if matches!(part, None | Some("issue" | "done-means")) {
                Read::note(conn, read, issue.id, part)?;
            }
            Ok((shown_safely(&text), held))
        })
    }
}

impl Part {
    /// The lines of the shared brain among the entries that are taken.
    fn held(&self, taken: &[bool]) -> Vec<i64> {
        let taken = self.entries.iter().zip(taken).filter(|(_, taken)| **taken);
        taken.filter_map(|(entry, _)| entry.fact).collect()
    }
}

/// The text with every character that could hide or reorder what is around it,
/// or that carries words nobody sees, shown as `�`. Line breaks, tabs and flags
/// stay.
pub(crate) fn shown_safely(text: &str) -> String {
    hides_in(text)
        .into_iter()
        .map(|(c, odd)| {
            // Tabs and line breaks are control characters that a brief needs.
            if !odd || c == '\t' || breaks_line(c) {
                c
            } else {
                '\u{fffd}'
            }
        })
        .collect()
}

fn words(text: &str) -> usize {
    text.split_whitespace().count()
}

/// The whole brief. When it is too long, what doesn't fit is left out, and the
/// brief ends by saying how to see it.
fn shortened(parts: &[Part], id: &str) -> (String, Vec<Vec<bool>>) {
    let all: Vec<Vec<bool>> = parts.iter().map(|p| vec![true; p.entries.len()]).collect();
    let text = whole(parts, &all, id);
    if words(&text) < WORD_LIMIT {
        return (text, all);
    }
    let fits = fitting(parts, id);
    (whole(parts, &fits, id), fits)
}

/// Which entries of each part fit: what is never left out, then whatever else
/// there is room for, one share after the other. Each entry is counted once.
/// The list of what was left out needs room too.
fn fitting(parts: &[Part], id: &str) -> Vec<Vec<bool>> {
    let mut taken: Vec<Vec<bool>> = parts
        .iter()
        .map(|part| part.entries.iter().map(|e| e.share.is_none()).collect())
        .collect();
    let mut total: usize = parts
        .iter()
        .zip(&taken)
        .map(|(part, taken)| words(&written(part, taken)))
        .sum();
    // When what is always there leaves less than the least that is shared, the
    // brief is over its length anyway, and the list comes on top.
    let least = total + LEAST_SHARED;
    let over = least >= WORD_LIMIT;
    let limit = if over { least } else { WORD_LIMIT - 1 };
    for share in SHARES {
        for (at_part, part) in parts.iter().enumerate() {
            for (at, entry) in part.entries.iter().enumerate() {
                if entry.share != Some(share) {
                    continue;
                }
                // The first entry of a part takes the place of the sentence
                // that says it was left out.
                let replaced = if taken[at_part].contains(&true) {
                    0
                } else {
                    words(LEFT_OUT)
                };
                let size = words(&entry.text);
                taken[at_part][at] = true;
                // As the list would be if this entry went in.
                let list = match left_out(parts, &taken, id) {
                    Some(list) if !over => words(&list),
                    _ => 0,
                };
                if total + size + list <= limit + replaced {
                    total = total + size - replaced;
                    continue;
                }
                taken[at_part][at] = false;
                if share == Share::Agreement {
                    break;
                }
            }
        }
    }
    taken
}

/// What a part says when all it holds was left out.
const LEFT_OUT: &str = "Left out to keep this short. See the end.";

fn whole(parts: &[Part], taken: &[Vec<bool>], id: &str) -> String {
    let mut text: Vec<String> = parts
        .iter()
        .zip(taken)
        .map(|(part, taken)| written(part, taken))
        .collect();
    text.extend(left_out(parts, taken, id));
    text.join("\n\n")
}

/// The list that says what was left out and how to see it, if anything was.
fn left_out(parts: &[Part], taken: &[Vec<bool>], id: &str) -> Option<String> {
    let missing: Vec<String> = parts
        .iter()
        .zip(taken)
        .filter_map(|(part, taken)| {
            let left = taken.iter().filter(|taken| !**taken).count();
            let entries = if left == 1 { "entry" } else { "entries" };
            (left > 0).then(|| {
                format!(
                    "- {}: {left} {entries}. Run: non brief {id} --part {}",
                    part.heading, part.name
                )
            })
        })
        .collect();
    (!missing.is_empty()).then(|| format!("Left out:\n{}", missing.join("\n")))
}

/// A part under its heading, with the entries that are taken.
fn written(part: &Part, taken: &[bool]) -> String {
    let entries: Vec<&str> = part
        .entries
        .iter()
        .zip(taken)
        .filter_map(|(entry, taken)| taken.then_some(entry.text.as_str()))
        .collect();
    let body = if !entries.is_empty() {
        entries.join("\n\n")
    } else if part.entries.is_empty() {
        part.empty.into()
    } else {
        LEFT_OUT.into()
    };
    format!("## {}\n{body}", part.heading)
}

#[cfg(test)]
mod read_tests {
    use super::*;
    use crate::testing::Bench;

    #[test]
    fn two_readers_can_finish_in_the_other_order() {
        let mut seen = Seen::default();
        seen.note(12, Some("issue"));
        seen.note(11, Some("done-means"));
        seen.note(10, None);
        assert_eq!((seen.issue, seen.lines), (12, 11));
    }

    #[test]
    fn the_readings_end_with_the_session() -> Result<(), CoreError> {
        let b = Bench::quick();
        let a = b.agent("agent-a", "one");
        let id = b.issue("One");
        let row = b.store.read(|c| Ok(find_issue(c, &id)?.id))?;
        b.store.brief(&a.ctx(), &id, None)?;
        assert!(b.store.read.at(a.id, &a.ctx(), row).lines > 0);
        let late = b.store.read(|conn| b.store.read.begin(conn, &a.ctx()))?;
        b.store.sign_off(&a.ctx())?;
        b.store.read(|conn| Read::note(conn, late, row, None))?;
        b.store.brief(&a.ctx(), &id, None)?;
        assert_eq!(b.store.read.at(a.id, &a.ctx(), row).lines, 0);
        Ok(())
    }
}
