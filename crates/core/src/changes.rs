//! Saying that something changed, and what.
//!
//! Only names are told, never contents: whoever hears that `ABC-12` changed asks
//! for its row. So one that missed something never drifts. It asks again from the
//! last event it saw.

use std::collections::BTreeSet;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, Mutex, PoisonError};

use rusqlite::{Connection, params};

use crate::overlaps::with_the_same_files;
use crate::store::newest_event;
use crate::{Changes, CoreError, Part, Store};

/// How many issues are named at once. With more it is quicker to load all of them.
const NAMED: usize = 500;

// ---- That something changed ----

type Tell = dyn Fn(i64) + Send + Sync;

/// Whoever wants to be told, and what they have been told of.
pub(crate) struct News {
    /// The newest event that is saved. Only changed by whoever has the writer.
    newest: AtomicI64,
    tells: Mutex<Vec<Arc<Tell>>>,
}

impl News {
    pub(crate) fn since(newest: i64) -> News {
        News {
            newest: AtomicI64::new(newest),
            tells: Mutex::default(),
        }
    }

    /// Notes what is the newest event now that a change is saved, and gives it back
    /// if there was none before that is as new.
    pub(crate) fn saved(&self, newest: i64) -> Option<i64> {
        (self.newest.swap(newest, Ordering::SeqCst) < newest).then_some(newest)
    }

    /// Tells everybody, if there is something to tell. Only once the writer is free.
    pub(crate) fn tell(&self, newest: Option<i64>) {
        let Some(newest) = newest else {
            return;
        };
        // Copied, so that whoever is told can ask to be told of more.
        let tells = self.tells.lock().unwrap_or_else(PoisonError::into_inner);
        let all = tells.clone();
        drop(tells);
        for tell in all {
            // What was saved is saved. A mistake in one who only listens must not make
            // it look as if it wasn't, nor keep it from the others.
            let _ = catch_unwind(AssertUnwindSafe(|| tell(newest)));
        }
    }
}

impl Store {
    /// Calls `tell` with the number of the newest event after each change, once it is
    /// saved. Each `tell` that was given is called. Signs of life change nothing, and
    /// neither does what was refused.
    ///
    /// Whoever made the change waits until `tell` returns, so it has to be quick. They
    /// may also hold a lock of their own until then, so it must not wait for any. It
    /// may read, and write too, which is told in turn. When several change something
    /// at once, the numbers can come in any order. If it needs the store, give it a
    /// `Weak` one: with an `Arc` the store would hold on to itself, and never close.
    pub fn when_changed(&self, tell: Box<dyn Fn(i64) + Send + Sync>) {
        let mut tells = self
            .news
            .tells
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        tells.push(tell.into());
    }
}

// ---- What changed ----

/// The rows that an event changes besides that of its own issue.
enum Others {
    None,
    /// The parent's, which counts what is below it, and those of the issues that
    /// this one blocks.
    Tied,
    /// Those that somebody works on and that touch the same files.
    SameFiles,
    /// Those with a crew member's name in them.
    Named,
}

/// What an event of this kind changes for whoever shows it. Its own issue, if it has
/// one, always counts as changed. Nothing if the kind isn't known.
fn changed_by(kind: &str) -> Option<(&'static [Part], Others)> {
    Some(match kind {
        "attachment.add" | "check.fail" | "check.pass" | "claim.override" | "comment.add"
        | "handoff.add" | "issue.label" | "issue.proof_level" | "issue.relate" | "issue.stuck"
        | "proof.add" => (&[], Others::None),
        "issue.create" | "issue.status" => (&[], Others::Tied),
        "claim.end" | "claim.start" => (&[], Others::SameFiles),
        "team.add" | "status.rename" => (&[Part::Teams], Others::None),
        "label.create" => (&[Part::Labels], Others::None),
        "crew.add" | "crew.key" | "session.clear" | "session.continue" | "session.end"
        | "session.lapse" | "session.run" | "session.run_end" | "session.start"
        | "session.take_over" => (&[Part::Crew], Others::None),
        // The name is also on what they lead, wrote and asked.
        "crew.rename" => (
            &[Part::Projects, Part::Crew, Part::Brain, Part::Asks],
            Others::Named,
        ),
        "brain.add" | "brain.trash" => (&[Part::Brain], Others::None),
        "ask.answer" | "ask.new" | "ask.over" | "ask.reopen" | "ask.report" | "ask.told" => {
            (&[Part::Asks], Others::None)
        }
        "backup.not_copied" | "backup.second_folder" => (&[Part::Backups], Others::None),
        "pref.set" => (&[Part::Prefs], Others::None),
        // Nothing of these is shown.
        "claim.ask_handoff" | "clock.gap" | "requests.forget" | "session.watch" => {
            (&[], Others::None)
        }
        _ => return None,
    })
}

impl Store {
    /// Which issues and which other parts changed after this event. It names whatever
    /// may look different now, so sometimes one that doesn't.
    ///
    /// What changes by the clock alone isn't in here: when an agent was last heard
    /// from, that its program only runs, and that an issue was finished long ago.
    pub fn changes_since(&self, at: i64) -> Result<Changes, CoreError> {
        self.read(|conn| {
            let newest = newest_event(conn)?;
            let everything = Changes {
                at: newest,
                issues: Vec::new(),
                parts: Part::ALL.to_vec(),
                too_many: true,
            };
            // A number from other data, such as what was there before a backup was
            // restored. What it stood for isn't known here.
            if at > newest {
                return Ok(everything);
            }
            let mut parts = BTreeSet::new();
            let mut issues = BTreeSet::new();
            let (mut tied, mut same_files, mut named) = (Vec::new(), Vec::new(), Vec::new());
            let mut statement = conn.prepare(
                "SELECT DISTINCT kind, issue_id, iif(kind = 'crew.rename', after ->> 'crew', NULL)
                 FROM events WHERE id > ?1",
            )?;
            let mut rows = statement.query([at])?;
            while let Some(row) = rows.next()? {
                let (kind, issue): (String, Option<i64>) = (row.get(0)?, row.get(1)?);
                let Some((changed, others)) = changed_by(&kind) else {
                    return Ok(everything);
                };
                parts.extend(changed);
                issues.extend(issue);
                match others {
                    Others::None => {}
                    Others::Tied => tied.extend(issue),
                    Others::SameFiles => same_files.extend(issue),
                    Others::Named => named.extend(row.get::<_, Option<i64>>(2)?),
                }
            }
            // Before anything more is looked up for them.
            if issues.len() <= NAMED {
                issues.extend(tied_to(conn, &tied)?);
                issues.extend(with_the_same_files(conn, &same_files)?);
                issues.extend(with_their_name(conn, &named)?);
            }
            let too_many = issues.len() > NAMED;
            if too_many {
                issues.clear();
            }
            Ok(Changes {
                at: newest,
                issues: ids(conn, &issues)?,
                parts: parts.into_iter().collect(),
                too_many,
            })
        })
    }
}

/// The parents of these issues, and those that they block.
fn tied_to(conn: &Connection, issues: &[i64]) -> Result<Vec<i64>, CoreError> {
    numbers(
        conn,
        "SELECT issues.parent_id FROM json_each(?1) these
         CROSS JOIN issues ON issues.id = these.value WHERE issues.parent_id IS NOT NULL
         UNION
         SELECT relations.to_id FROM json_each(?1) these
         CROSS JOIN relations ON relations.from_id = these.value AND relations.kind = 'blocks'",
        issues,
    )
}

/// The issues that these crew members have now, or own.
fn with_their_name(conn: &Connection, crew: &[i64]) -> Result<Vec<i64>, CoreError> {
    if crew.is_empty() {
        return Ok(Vec::new());
    }
    // A claim that hasn't ended belongs to a session that hasn't either.
    numbers(
        conn,
        "SELECT claims.issue_id FROM json_each(?1) these
         CROSS JOIN sessions ON sessions.crew_id = these.value AND sessions.ended_at IS NULL
         CROSS JOIN claims ON claims.session_id = sessions.id AND claims.ended_at IS NULL
         UNION
         SELECT issue_id FROM issue_owners WHERE crew_id IN (SELECT value FROM json_each(?1))",
        crew,
    )
}

/// The numbers that a query gives for a list of numbers.
fn numbers(conn: &Connection, sql: &str, these: &[i64]) -> Result<Vec<i64>, CoreError> {
    let these = serde_json::to_string(these)?;
    let mut statement = conn.prepare(sql)?;
    let found = statement
        .query_map([these], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(found)
}

/// The IDs of issues, by team and number, those in the trash too.
fn ids(conn: &Connection, issues: &BTreeSet<i64>) -> Result<Vec<String>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT teams.prefix || '-' || issues.number FROM json_each(?1) these
         CROSS JOIN issues ON issues.id = these.value
         JOIN teams ON teams.id = issues.team_id
         ORDER BY teams.prefix, issues.number",
    )?;
    let ids = statement
        .query_map(params![serde_json::to_string(issues)?], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(ids)
}
