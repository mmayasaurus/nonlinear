//! Telling an agent what its questions have come to.
//!
//! Looking and marking are two steps, because a reply can get lost on its way:
//! a notice may be heard twice, and is never lost.

use std::collections::BTreeMap;

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::sizes::NEWS;
use crate::store::SYSTEM;
use crate::{CoreError, Ms, Notice, NoticeAsk, Store};

/// Something the asker hasn't heard yet.
struct News {
    about: NoticeAsk,
    /// The issue's ID.
    name: String,
    /// The question is open again. Otherwise it has an answer.
    reopened: bool,
}

impl Store {
    /// What a crew member hasn't heard about its questions, if anything. It only
    /// looks: call `told` once the agent has really got the line.
    ///
    /// Every reply asks this. A failure means "no notice", and must never fail
    /// the reply that the notice would go with.
    pub fn notice_for(&self, crew: i64) -> Result<Option<Notice>, CoreError> {
        let news = self.read(|conn| news(conn, crew))?;
        if news.is_empty() {
            return Ok(None);
        }
        Ok(Some(Notice {
            line: line(&news),
            asks: news.into_iter().map(|one| one.about).collect(),
        }))
    }

    /// Marks a notice as heard. A question that has changed since the notice was
    /// made stays due, and so does one that someone else asked.
    pub fn told(&self, crew: i64, notice: &Notice) -> Result<(), CoreError> {
        let mut asks: BTreeMap<(i64, Ms), &NoticeAsk> = BTreeMap::new();
        for about in &notice.asks {
            asks.insert((about.ask, about.changed_at), about);
            if asks.len() > NEWS {
                return Err(CoreError::Invalid(format!(
                    "A notice is about {NEWS} questions at most. Give back the one you got."
                )));
            }
        }
        // Looked at first, so that nothing is written when nothing is left.
        let left = self.read(|conn| {
            for about in asks.values() {
                if untold(conn, crew, about)?.is_some() {
                    return Ok(true);
                }
            }
            Ok(false)
        })?;
        if !left {
            return Ok(());
        }
        self.write(&SYSTEM, "told", &(crew, notice), |tx| {
            for about in asks.values() {
                // Looked up again: it may have been marked or changed just now.
                let Some(issue) = untold(tx.conn, crew, about)? else {
                    continue;
                };
                tx.conn.execute(
                    "UPDATE asks SET told_at = ?1 WHERE id = ?2",
                    [tx.now, about.ask],
                )?;
                tx.event(
                    "ask.told",
                    Some(issue),
                    Value::Null,
                    json!({ "ask": about.ask, "crew": crew }),
                )?;
            }
            Ok(())
        })
    }
}

/// The issue of a question that still waits to be marked: the crew member asked
/// it, that change is its latest, and it hasn't heard of it.
fn untold(conn: &Connection, crew: i64, about: &NoticeAsk) -> Result<Option<i64>, CoreError> {
    Ok(conn
        .query_row(
            "SELECT issue_id FROM asks
             WHERE id = ?1 AND crew_id = ?2 AND told_at IS NULL
               AND iif(closed_at IS NULL, reopened_at, answered_at) = ?3",
            params![about.ask, crew, about.changed_at],
            |r| r.get(0),
        )
        .optional()?)
}

/// What a crew member hasn't heard, oldest question first. Never more than can be
/// marked at once: the rest comes with the next notice. Nothing is said about an
/// issue while it is in the trash, nor about a question that has no time of when it
/// changed: a notice is marked by that.
fn news(conn: &Connection, crew: i64) -> Result<Vec<News>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT a.id, iif(a.closed_at IS NULL, a.reopened_at, a.answered_at),
             t.prefix || '-' || i.number, a.closed_at IS NULL
         FROM asks a
         JOIN issues i ON i.id = a.issue_id
         JOIN teams t ON t.id = i.team_id
         WHERE a.crew_id = ?1 AND a.told_at IS NULL
           AND iif(a.closed_at IS NULL, a.reopened_at, a.answered_at) IS NOT NULL
           AND i.trashed_at IS NULL AND t.trashed_at IS NULL
         ORDER BY a.id",
    )?;
    let news = statement
        .query_map([crew], |r| {
            Ok(News {
                about: NoticeAsk {
                    ask: r.get(0)?,
                    changed_at: r.get(1)?,
                },
                name: r.get(2)?,
                reopened: r.get(3)?,
            })
        })?
        .take(NEWS)
        .collect::<Result<_, _>>()?;
    Ok(news)
}

/// The news as one line: answers first, each issue named once.
fn line(news: &[News]) -> String {
    let names = |reopened: bool| {
        let mut names: Vec<&str> = Vec::new();
        for one in news.iter().filter(|one| one.reopened == reopened) {
            if !names.contains(&one.name.as_str()) {
                names.push(&one.name);
            }
        }
        names
    };
    let mut parts = Vec::new();
    let (answered, reopened) = (names(false), names(true));
    if !answered.is_empty() {
        parts.push(format!(
            "Answered: {}. {}",
            answered.join(", "),
            run(&answered)
        ));
    }
    if !reopened.is_empty() {
        parts.push(open_again(&reopened));
    }
    parts.join(" ")
}

/// Says that the questions on these issues are open again.
pub(crate) fn open_again(names: &[&str]) -> String {
    format!(
        "Open again: {}. The owner says that isn't what they said. {}",
        names.join(", "),
        run(names)
    )
}

/// What to do about them.
fn run(names: &[&str]) -> String {
    match names {
        [only] => format!("Run `non view {only}`."),
        _ => "Run `non view` with each ID.".into(),
    }
}
