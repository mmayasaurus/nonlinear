//! Questions for the owner: asking, answering, passing an answer on, and
//! telling whoever asked.
//!
//! A question is open while `closed_at` is empty. An answer that an agent
//! passes on is always kept apart from the owner's own, by `reported_by`.

use rusqlite::{Connection, OptionalExtension, Params, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::brain;
use crate::issues::{Found, find_issue, issue_name, optional, touch};
use crate::store::SYSTEM;
use crate::{Actor, CoreError, Ctx, Ms, Store, Tx};

/// The answer of a report that doesn't say what was said.
const ANSWERED_IN_CHAT: &str = "Answered in chat";

/// A question to ask.
#[derive(Debug, Clone, Serialize)]
pub struct NewAsk {
    /// The issue's ID.
    pub issue: String,
    pub question: String,
    pub choices: Vec<String>,
    /// What the agent would choose. One of the choices, if there are any.
    pub pick: Option<String>,
    pub reason: Option<String>,
    /// What the agent is doing while it waits.
    pub meanwhile: Option<String>,
}

/// A question as it is read back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AskView {
    pub id: i64,
    /// The issue's ID. One of Nonlinear's own notices has none.
    pub issue: Option<String>,
    /// Who asked.
    pub crew: Option<String>,
    pub question: String,
    pub choices: Vec<String>,
    pub pick: Option<String>,
    pub asked_at: Ms,
    /// Empty while the question is open.
    pub answer: Option<String>,
    /// The agent that passed the answer on. Empty for the owner's own.
    pub reported_by: Option<String>,
}

/// A question as a change needs it.
struct Question {
    id: i64,
    /// Never one that is in the trash.
    issue: Option<Found>,
    crew: Option<i64>,
    question: String,
    answer: Option<String>,
    reported_by: Option<i64>,
    /// The decision that the answer saved.
    decision: Option<i64>,
    open: bool,
}

impl Question {
    fn issue_id(&self) -> Option<i64> {
        self.issue.as_ref().map(|issue| issue.id)
    }
}

/// Something the asker hasn't heard yet.
struct News {
    ask: i64,
    issue: i64,
    /// The issue's ID.
    name: String,
    /// The question is open again. Otherwise it has an answer.
    reopened: bool,
}

impl Store {
    /// Puts a question to the owner and gives back its number. Asking the very
    /// same thing again while it is open gives back the first one's number.
    pub fn ask(&self, ctx: &Ctx, new: NewAsk) -> Result<i64, CoreError> {
        // Checked here because a repeated request never reaches the change.
        let crew = match ctx.actor {
            Actor::Crew(id) => id,
            Actor::Owner => {
                return Err(CoreError::Forbidden(
                    "Questions are how agents ask you, so there's nothing for you to ask here. \
                     Comment on the issue instead."
                        .into(),
                ));
            }
            Actor::ReadOnly | Actor::System => {
                return Err(CoreError::Forbidden(
                    "Only a crew member can ask a question.".into(),
                ));
            }
        };
        self.write(ctx, "ask", &new, |tx| {
            let issue = find_issue(tx.conn, &new.issue)?;
            if new.question.trim().is_empty() {
                return Err(CoreError::Invalid("A question can't be empty.".into()));
            }
            let choices = clean_choices(&new.choices)?;
            let pick = clean_pick(new.pick.as_deref(), &choices)?;
            let choices = serde_json::to_string(&choices)?;
            let same: Option<i64> = tx
                .conn
                .query_row(
                    "SELECT id FROM asks
                     WHERE issue_id = ?1 AND crew_id = ?2 AND question = ?3 AND choices = ?4
                       AND pick IS ?5 AND reason IS ?6 AND meanwhile IS ?7
                       AND closed_at IS NULL",
                    params![
                        issue.id,
                        crew,
                        new.question,
                        choices,
                        pick,
                        new.reason,
                        new.meanwhile
                    ],
                    |r| r.get(0),
                )
                .optional()?;
            if let Some(id) = same {
                return Ok(id);
            }
            tx.conn.execute(
                "INSERT INTO asks(issue_id, crew_id, question, choices, pick, reason, meanwhile,
                     asked_at)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    issue.id,
                    crew,
                    new.question,
                    choices,
                    pick,
                    new.reason,
                    new.meanwhile,
                    tx.now
                ],
            )?;
            let id = tx.conn.last_insert_rowid();
            touch(tx, issue.id)?;
            tx.event(
                "ask.new",
                Some(issue.id),
                Value::Null,
                json!({ "ask": id, "crew": crew, "question": new.question }),
            )?;
            Ok(id)
        })
    }

    /// The questions that wait for an answer, oldest first.
    pub fn open_asks(&self) -> Result<Vec<AskView>, CoreError> {
        self.read(|conn| {
            views(
                conn,
                "a.closed_at IS NULL AND i.trashed_at IS NULL AND t.trashed_at IS NULL",
                [],
            )
        })
    }

    /// The owner's own answer. It also replaces an earlier one, whoever gave it.
    pub fn answer(&self, ctx: &Ctx, ask: i64, answer: &str) -> Result<(), CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can answer a question. If the owner answered you in chat, pass \
                 the answer on, and it's kept as your report."
                    .into(),
            ));
        }
        self.write(ctx, "answer", &(ask, answer), |tx| {
            if answer.trim().is_empty() {
                return Err(CoreError::Invalid("An answer can't be empty.".into()));
            }
            let question = find(tx.conn, ask)?;
            if !question.open
                && question.reported_by.is_none()
                && question.answer.as_deref() == Some(answer)
            {
                return Ok(());
            }
            if let Some(decision) = question.decision {
                brain::trash(tx, question.issue_id(), decision)?;
            }
            let decision = save_decision(tx, &question, answer)?;
            tx.conn.execute(
                "UPDATE asks SET answer = ?1, answered_at = ?2, reported_by = NULL,
                     closed_at = ?2, told_at = NULL, decision_id = ?3
                 WHERE id = ?4",
                params![answer, tx.now, decision, ask],
            )?;
            record(
                tx,
                "ask.answer",
                &question,
                json!({
                    "ask": ask,
                    "answer": question.answer,
                    "reported_by": question.reported_by,
                }),
                json!({ "ask": ask, "answer": answer }),
            )
        })
    }

    /// Passes on an answer that the owner gave an agent in chat. `issue` is an
    /// issue's ID, or a question's number. The answer is kept as the agent's
    /// report, never as the owner's own.
    pub fn report_answer(
        &self,
        ctx: &Ctx,
        issue: &str,
        answer: Option<&str>,
    ) -> Result<(), CoreError> {
        let crew = match ctx.actor {
            Actor::Crew(id) => id,
            Actor::Owner => {
                return Err(CoreError::Forbidden(
                    "You're the owner, so answer the question itself.".into(),
                ));
            }
            Actor::ReadOnly | Actor::System => {
                return Err(CoreError::Forbidden(
                    "Only a crew member can pass an answer on.".into(),
                ));
            }
        };
        self.write(ctx, "report_answer", &(issue, answer), |tx| {
            let question = meant(tx.conn, issue, crew)?;
            let ask = question.id;
            if question.issue.is_none() {
                return Err(CoreError::Invalid(format!(
                    "Question {ask} is Nonlinear's own notice to the owner, so only the owner \
                     can close it."
                )));
            }
            if !question.open {
                return Err(CoreError::Invalid(format!(
                    "Question {ask} is already answered, so there's nothing to pass on."
                )));
            }
            let words = answer.filter(|words| !words.trim().is_empty());
            let decision = match words {
                Some(words) => save_decision(tx, &question, words)?,
                None => None,
            };
            let answer = words.unwrap_or(ANSWERED_IN_CHAT);
            // An asker that passes it on itself has heard it.
            let told = (question.crew == Some(crew)).then_some(tx.now);
            tx.conn.execute(
                "UPDATE asks SET answer = ?1, answered_at = ?2, reported_by = ?3,
                     closed_at = ?2, told_at = ?4, decision_id = ?5
                 WHERE id = ?6",
                params![answer, tx.now, crew, told, decision, ask],
            )?;
            record(
                tx,
                "ask.report",
                &question,
                Value::Null,
                json!({ "ask": ask, "answer": answer, "reported_by": crew }),
            )
        })
    }

    /// The owner says that a reported answer isn't what they said. The question
    /// is open again, and the decision it made goes to the trash.
    pub fn reject_report(&self, ctx: &Ctx, ask: i64) -> Result<(), CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can say that an answer isn't what they said.".into(),
            ));
        }
        self.write(ctx, "reject_report", &ask, |tx| {
            let question = find(tx.conn, ask)?;
            let Some(reporter) = question.reported_by else {
                return Err(CoreError::Invalid(format!(
                    "Question {ask} has no answer that was passed on by an agent, so there's \
                     nothing to reject. To change an answer of your own, answer it again."
                )));
            };
            if let Some(decision) = question.decision {
                brain::trash(tx, question.issue_id(), decision)?;
            }
            tx.conn.execute(
                "UPDATE asks SET answer = NULL, answered_at = NULL, reported_by = NULL,
                     closed_at = NULL, told_at = NULL, decision_id = NULL, reopened_at = ?1
                 WHERE id = ?2",
                [tx.now, ask],
            )?;
            record(
                tx,
                "ask.reopen",
                &question,
                json!({ "ask": ask, "answer": question.answer, "reported_by": reporter }),
                json!({ "ask": ask }),
            )
        })
    }

    /// One line about what a crew member's questions have come to since it was
    /// last told, which counts as telling it. Every reply asks, so nothing is
    /// written unless something is due.
    pub fn notice_for(&self, crew: i64) -> Result<Option<String>, CoreError> {
        if self.read(|conn| news(conn, crew))?.is_empty() {
            return Ok(None);
        }
        self.write(&SYSTEM, "notice_for", &crew, |tx| {
            // Looked up again: another reply may have delivered it just now.
            let news = news(tx.conn, crew)?;
            if news.is_empty() {
                return Ok(None);
            }
            for one in &news {
                tx.conn.execute(
                    "UPDATE asks SET told_at = ?1 WHERE id = ?2",
                    [tx.now, one.ask],
                )?;
                tx.event(
                    "ask.told",
                    Some(one.issue),
                    Value::Null,
                    json!({ "ask": one.ask, "crew": crew }),
                )?;
            }
            Ok(Some(line(&news)))
        })
    }

    /// Nonlinear's own question to the owner, about no issue. The same words
    /// aren't asked again while they are open.
    pub fn system_notice(&self, text: &str) -> Result<(), CoreError> {
        self.write(&SYSTEM, "system_notice", &text, |tx| {
            if text.trim().is_empty() {
                return Err(CoreError::Invalid("A question can't be empty.".into()));
            }
            let open: bool = tx.conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM asks
                     WHERE issue_id IS NULL AND crew_id IS NULL AND question = ?1
                       AND closed_at IS NULL)",
                [text],
                |r| r.get(0),
            )?;
            if open {
                return Ok(());
            }
            tx.conn.execute(
                "INSERT INTO asks(question, asked_at) VALUES(?1, ?2)",
                params![text, tx.now],
            )?;
            let id = tx.conn.last_insert_rowid();
            tx.event(
                "ask.new",
                None,
                Value::Null,
                json!({ "ask": id, "question": text }),
            )
        })
    }
}

/// The choices trimmed, in the order given, each of them there once.
fn clean_choices(given: &[String]) -> Result<Vec<&str>, CoreError> {
    let mut choices = Vec::new();
    for choice in given {
        let choice = optional(Some(choice))
            .ok_or_else(|| CoreError::Invalid("A choice can't be empty.".into()))?;
        if choices.contains(&choice) {
            return Err(CoreError::Invalid(format!(
                "The choice \"{choice}\" is there twice."
            )));
        }
        choices.push(choice);
    }
    Ok(choices)
}

/// With choices, a pick is one of them, trimmed as they are. Without, it is any
/// text, as given.
fn clean_pick<'a>(pick: Option<&'a str>, choices: &[&str]) -> Result<Option<&'a str>, CoreError> {
    let Some(pick) = pick else {
        return Ok(None);
    };
    if choices.is_empty() {
        return Ok(Some(pick));
    }
    let pick = pick.trim();
    if !choices.contains(&pick) {
        return Err(CoreError::Invalid(format!(
            "The pick has to be one of the choices: \"{}\".",
            choices.join("\", \"")
        )));
    }
    Ok(Some(pick))
}

/// All the questions about an issue, oldest first.
pub(crate) fn of_issue(conn: &Connection, issue: i64) -> Result<Vec<AskView>, CoreError> {
    views(conn, "a.issue_id = ?1", [issue])
}

/// Whether a crew member waits for an answer on an issue.
pub(crate) fn waits(conn: &Connection, issue: i64, crew: i64) -> Result<bool, CoreError> {
    Ok(conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM asks
             WHERE issue_id = ?1 AND crew_id = ?2 AND closed_at IS NULL)",
        [issue, crew],
        |r| r.get(0),
    )?)
}

/// The questions that fit a condition, oldest first.
fn views(
    conn: &Connection,
    condition: &str,
    values: impl Params,
) -> Result<Vec<AskView>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT a.id, t.prefix || '-' || i.number, c.name, a.question, a.choices, a.pick,
             a.asked_at, a.answer, r.name
         FROM asks a
         LEFT JOIN issues i ON i.id = a.issue_id
         LEFT JOIN teams t ON t.id = i.team_id
         LEFT JOIN crew c ON c.id = a.crew_id
         LEFT JOIN crew r ON r.id = a.reported_by
         WHERE {condition}
         ORDER BY a.id"
    ))?;
    let rows = statement.query_map(values, |r| {
        let view = AskView {
            id: r.get(0)?,
            issue: r.get(1)?,
            crew: r.get(2)?,
            question: r.get(3)?,
            choices: Vec::new(),
            pick: r.get(5)?,
            asked_at: r.get(6)?,
            answer: r.get(7)?,
            reported_by: r.get(8)?,
        };
        Ok((view, r.get::<_, String>(4)?))
    })?;
    let mut views = Vec::new();
    for row in rows {
        let (mut view, choices) = row?;
        view.choices = serde_json::from_str(&choices)?;
        views.push(view);
    }
    Ok(views)
}

/// A question by its number. One about an issue in the trash is out of reach.
fn find(conn: &Connection, ask: i64) -> Result<Question, CoreError> {
    let (mut question, issue) = conn
        .query_row(
            "SELECT issue_id, crew_id, question, answer, reported_by, decision_id,
                 closed_at IS NULL
             FROM asks WHERE id = ?1",
            [ask],
            |r| {
                let question = Question {
                    id: ask,
                    issue: None,
                    crew: r.get(1)?,
                    question: r.get(2)?,
                    answer: r.get(3)?,
                    reported_by: r.get(4)?,
                    decision: r.get(5)?,
                    open: r.get(6)?,
                };
                Ok((question, r.get::<_, Option<i64>>(0)?))
            },
        )
        .optional()?
        .ok_or_else(|| no_question(ask))?;
    if let Some(issue) = issue {
        question.issue = Some(find_issue(conn, &issue_name(conn, issue)?)?);
    }
    Ok(question)
}

fn no_question(number: impl std::fmt::Display) -> CoreError {
    CoreError::NotFound(format!("There's no question {number}."))
}

/// The question that a report is about. It is never a guess between two.
fn meant(conn: &Connection, given: &str, crew: i64) -> Result<Question, CoreError> {
    let given = given.trim();
    if !given.is_empty() && given.bytes().all(|b| b.is_ascii_digit()) {
        return find(conn, given.parse().map_err(|_| no_question(given))?);
    }
    let issue = find_issue(conn, given)?;
    let mut statement = conn.prepare(
        "SELECT a.id, a.crew_id = ?2, a.question, c.name
         FROM asks a JOIN crew c ON c.id = a.crew_id
         WHERE a.issue_id = ?1 AND a.closed_at IS NULL
         ORDER BY a.id",
    )?;
    let open: Vec<(i64, bool, String, String)> = statement
        .query_map([issue.id, crew], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })?
        .collect::<Result<_, _>>()?;
    let own: Vec<i64> = open.iter().filter(|q| q.1).map(|q| q.0).collect();
    let name = &issue.name;
    match (own.as_slice(), open.as_slice()) {
        ([only], _) => find(conn, *only),
        (_, [(only, ..)]) => find(conn, *only),
        (_, []) => Err(CoreError::Invalid(format!("{name} has no open question."))),
        _ => {
            let each: Vec<String> = open
                .iter()
                .map(|(id, _, question, asker)| {
                    format!("{id}: \"{question}\", asked by \"{asker}\"")
                })
                .collect();
            Err(CoreError::Invalid(format!(
                "{name} has more than one open question, so say which one by its number \
                 instead of {name}. {}.",
                each.join("; ")
            )))
        }
    }
}

/// Saves an answer as a decision, if the question is about an issue. Its text
/// makes sense on its own, and its author is whoever is giving the answer.
fn save_decision(tx: &Tx, question: &Question, answer: &str) -> Result<Option<i64>, CoreError> {
    let Some(issue) = &question.issue else {
        return Ok(None);
    };
    let project: Option<i64> = tx.conn.query_row(
        "SELECT project_id FROM issues WHERE id = ?1",
        [issue.id],
        |r| r.get(0),
    )?;
    let entry = brain::Entry {
        team: Some(issue.team),
        project,
        kind: "decision",
        text: &format!("{}\nAnswer: {answer}", question.question),
        source: Some(&issue.name),
        author: &tx.ctx.actor.author()?,
    };
    brain::add(tx, Some(issue.id), &entry).map(Some)
}

/// Writes a change to a question in the history, and marks its issue changed.
fn record(
    tx: &Tx,
    kind: &str,
    question: &Question,
    before: Value,
    after: Value,
) -> Result<(), CoreError> {
    if let Some(issue) = question.issue_id() {
        touch(tx, issue)?;
    }
    tx.event(kind, question.issue_id(), before, after)
}

/// What a crew member hasn't heard about its questions, oldest question first.
/// Nothing is said about an issue while it is in the trash.
fn news(conn: &Connection, crew: i64) -> Result<Vec<News>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT a.id, a.issue_id, t.prefix || '-' || i.number, a.closed_at IS NULL
         FROM asks a
         JOIN issues i ON i.id = a.issue_id
         JOIN teams t ON t.id = i.team_id
         WHERE a.crew_id = ?1 AND a.told_at IS NULL
           AND (a.closed_at IS NOT NULL OR a.reopened_at IS NOT NULL)
           AND i.trashed_at IS NULL AND t.trashed_at IS NULL
         ORDER BY a.id",
    )?;
    let news = statement
        .query_map([crew], |r| {
            Ok(News {
                ask: r.get(0)?,
                issue: r.get(1)?,
                name: r.get(2)?,
                reopened: r.get(3)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(news)
}

/// The news as one line: answers first, each issue named once.
fn line(news: &[News]) -> String {
    let kinds = [
        (false, "Answered", ""),
        (
            true,
            "Open again",
            " The owner says that isn't what they said.",
        ),
    ];
    let mut parts = Vec::new();
    for (reopened, start, why) in kinds {
        let mut names: Vec<&str> = Vec::new();
        for one in news.iter().filter(|one| one.reopened == reopened) {
            if !names.contains(&one.name.as_str()) {
                names.push(&one.name);
            }
        }
        let run = match names.as_slice() {
            [] => continue,
            [only] => format!("Run `non view {only}`."),
            _ => "Run `non view` with each ID.".into(),
        };
        parts.push(format!("{start}: {}.{why} {run}", names.join(", ")));
    }
    parts.join(" ")
}
