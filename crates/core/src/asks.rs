//! Questions for the owner: asking, answering and passing an answer on.
//! `notices.rs` tells whoever asked.
//!
//! A question is open while `closed_at` is empty. An answer that an agent
//! passes on is always kept apart from the owner's own, by `reported_by`.

use std::collections::HashSet;

use rusqlite::{Connection, OptionalExtension, Params, params};
use serde_json::{Value, json};

use crate::access::{find_to_change, in_the_team};
use crate::brain;
use crate::crew::{SHIFTS, Spot};
use crate::error::given_back;
use crate::inbox::{self, About};
use crate::issues::{Found, breaks_line, issue_name, optional, quoted, touch};
use crate::name_folders;
use crate::notices::open_again;
use crate::sizes::{ATTACH, CHOICES, LINE, LONG, NAME, SHORTER, at_most, at_most_if_any};
use crate::store::SYSTEM;
use crate::{Actor, AskView, CoreError, Ctx, InboxKind, Ms, NewAsk, Store, Tx};
use nonlinear_wire::{is_invisible, quoted_choice};

/// Open questions and notices that the owner can see.
pub(crate) const OPEN: &str =
    "a.closed_at IS NULL AND i.trashed_at IS NULL AND t.trashed_at IS NULL";

/// The answer of a report that doesn't say what was said.
const ANSWERED_IN_CHAT: &str = "Answered in chat";

/// What stands in the place of an answer to a question that isn't needed any more.
const NOT_NEEDED: &str = "Not needed any more";

/// How much of a question a list of them shows, in characters.
const START_LIMIT: usize = 80;

// For how long "Waiting on you" still shows what doesn't wait any more. These two are
// meant to become settings of the owner's, so no other place may hold the numbers: not
// a query, not a page, and not a sentence that somebody reads.

/// A question that was answered, or a notice that was closed, stays in sight for a day:
/// long enough to see what became of it, and gone by the next morning.
const ANSWERED_STAYS: Ms = 24 * 60 * 60_000;
/// An answer that an agent passed on stays in sight for a week, as long as the owner says
/// nothing to it: nobody but the owner can say that it isn't what they said.
const PASSED_ON_STAYS: Ms = 7 * 24 * 60 * 60_000;

/// A question as a change needs it.
struct Question {
    id: i64,
    /// Never one that is in the trash.
    issue: Option<Found>,
    crew: Option<i64>,
    question: String,
    choices: Vec<String>,
    answer: Option<String>,
    reported_by: Option<i64>,
    /// The decision that the answer saved.
    decision: Option<i64>,
    open: bool,
    /// It was closed because it isn't needed any more. Then `answer` was never one.
    withdrawn: bool,
    /// It is open again, and the asker hasn't heard that yet.
    unheard: bool,
    /// When it was last answered or reopened, or 0.
    changed: Ms,
}

impl Question {
    /// The time of a change made now. Always later than the one before, even
    /// within a millisecond, so that a notice of the earlier one can't pass for
    /// a notice of this one.
    fn change_time(&self, now: Ms) -> Ms {
        now.max(self.changed + 1)
    }

    fn issue_id(&self) -> Option<i64> {
        self.issue.as_ref().map(|issue| issue.id)
    }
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
        // Before the change, which makes everyone else wait.
        let choices = fits(&new).and_then(|()| clean_choices(&new.choices));
        let id = self.write(ctx, "ask", &new, |tx| {
            let choices = choices?;
            let issue = find_to_change(tx, &new.issue)?;
            if new.question.trim().is_empty() {
                return Err(CoreError::Invalid("A question can't be empty.".into()));
            }
            let pick = clean_pick(new.pick.as_deref(), &choices)?;
            let choices_json = serde_json::to_string(&choices)?;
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
                        choices_json,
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
                     asked_at, session_id)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    issue.id,
                    crew,
                    new.question,
                    choices_json,
                    pick,
                    new.reason,
                    new.meanwhile,
                    tx.now,
                    tx.ctx.session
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
            inbox::tell(tx, InboxKind::Asked, About::issue(issue.id).ask(id))?;
            Ok(id)
        })?;
        // A later shift that asks the same open question again hears its answer too,
        // while leaving the earlier shift's own delivery intact.
        // An answer can come in between, or Nonlinear can begin to go back to a backup and then
        // stay after all. So the shift is noted whatever the question is by now: it was given
        // the number, and hears what became of it.
        if let Some(session) = ctx.session.as_deref() {
            let needs = self.read(|conn| {
                Ok(conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM asks
                     WHERE id = ?1 AND crew_id = ?2 AND session_id IS NOT ?3
                       AND NOT EXISTS(
                           SELECT 1 FROM ask_shifts WHERE ask_id = ?1 AND session_id = ?3))",
                    params![id, crew, session],
                    |r| r.get::<_, bool>(0),
                )?)
            })?;
            if needs {
                self.without_history(|tx| {
                    let filled = tx.conn.execute(
                        "UPDATE asks SET session_id = ?1
                         WHERE id = ?2 AND crew_id = ?3 AND session_id IS NULL",
                        params![session, id, crew],
                    )?;
                    if filled == 0 {
                        tx.conn.execute(
                            "INSERT OR IGNORE INTO ask_shifts(ask_id, session_id)
                             SELECT id, ?1 FROM asks
                             WHERE id = ?2 AND crew_id = ?3 AND session_id IS NOT ?1",
                            params![session, id, crew],
                        )?;
                    }
                    Ok(())
                })?;
            }
        }
        Ok(id)
    }

    /// The questions that wait for an answer, oldest first.
    pub fn open_asks(&self) -> Result<Vec<AskView>, CoreError> {
        self.read(|conn| {
            views(conn, OPEN, []).map(|found| found.into_iter().map(|(view, _)| view).collect())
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
        // Which question is about a folder never changes, so it can be looked up before.
        let folder = self.read(|conn| name_folders::answered(conn, ask, answer))?;
        if let Some((folder, counts)) = folder {
            return self.answer_name_folder(ctx, folder, counts, None);
        }
        self.write(ctx, "answer", &(ask, answer), |tx| {
            answer_in(tx, ask, answer)
        })
    }

    /// Passes on an answer that the owner gave an agent in chat, and gives back
    /// the question it answered. `issue` is a question's number, or the ID of an
    /// issue on which the agent has asked one question only. The answer is kept
    /// as the agent's report, never as the owner's own.
    pub fn report_answer(
        &self,
        ctx: &Ctx,
        issue: &str,
        answer: Option<&str>,
    ) -> Result<AskView, CoreError> {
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
            at_most_if_any(LONG, answer, "An answer", SHORTER)?;
            let question = meant(tx, issue, crew)?;
            let ask = question.id;
            let Some(issue) = &question.issue else {
                return Err(CoreError::Invalid(format!(
                    "Question {ask} is Nonlinear's own notice to the owner, so only the owner \
                     can close it."
                )));
            };
            if !question.open {
                return Err(CoreError::Invalid(format!(
                    "Question {ask} is already answered, so there's nothing to pass on."
                )));
            }
            if question.unheard {
                return Err(CoreError::Invalid(open_again(&[&issue.name])));
            }
            let words = answer.filter(|words| !words.trim().is_empty());
            let words = words.map(|words| chosen(&question.choices, words));
            if words.is_none() && question.crew != Some(crew) {
                return Err(CoreError::Invalid(format!(
                    "Only the agent that asked question {ask} can pass an answer on without \
                     saying what it was. Give the owner's answer in words."
                )));
            }
            let decision = match words {
                Some(words) => save_decision(tx, &question, words)?,
                None => None,
            };
            let answer = words.unwrap_or(ANSWERED_IN_CHAT);
            let at = question.change_time(tx.now);
            tx.conn.execute(
                "UPDATE asks SET answer = ?1, answered_at = ?2, reported_by = ?3,
                     closed_at = ?2, tell_reporter = NULL, decision_id = ?4
                 WHERE id = ?5",
                params![answer, at, crew, decision, ask],
            )?;
            whoever_asked_hears(tx, &question)?;
            record(
                tx,
                "ask.report",
                &question,
                Value::Null,
                json!({
                    "ask": ask,
                    "answer": answer,
                    "reported_by": crew,
                    "decision": decision,
                }),
            )?;
            // It needs no answer any more, but the owner should see what they are said to
            // have said.
            inbox::question_is_over(tx, ask)?;
            inbox::tell(tx, InboxKind::Reported, About::issue(issue.id).ask(ask))?;
            let found = views(tx.conn, "a.id = ?1", [ask])?.pop();
            found.map(|(view, _)| view).ok_or_else(|| no_question(ask))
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
            let question = find(tx, ask)?;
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
                     closed_at = NULL, told_at = NULL, decision_id = NULL, reopened_at = ?1,
                     tell_reporter = iif(crew_id = reported_by, NULL, reported_by)
                 WHERE id = ?2",
                [question.change_time(tx.now), ask],
            )?;
            tx.conn.execute(
                "UPDATE ask_shifts SET told_at = NULL WHERE ask_id = ?1",
                [ask],
            )?;
            inbox::question_waits_again(tx, ask)?;
            record(
                tx,
                "ask.reopen",
                &question,
                json!({
                    "ask": ask,
                    "answer": question.answer,
                    "reported_by": reporter,
                    "decision": question.decision,
                }),
                json!({ "ask": ask }),
            )
        })
    }

    /// The question isn't needed any more: the agent that asked takes it back, or the owner says
    /// so. Nobody waits for it then, no decision is saved, and it can still be answered later.
    pub fn ask_not_needed(&self, ctx: &Ctx, ask: i64) -> Result<(), CoreError> {
        self.write(ctx, "ask_not_needed", &ask, |tx| {
            let question = find(tx, ask)?;
            let Some(asker) = question.crew else {
                return Err(CoreError::Invalid(format!(
                    "Question {ask} is Nonlinear's own notice. Close it in \"Waiting on you\"."
                )));
            };
            if !matches!(ctx.actor, Actor::Owner) && ctx.actor != Actor::Crew(asker) {
                return Err(CoreError::Forbidden(format!(
                    "Only the owner and the agent that asked question {ask} can take it back."
                )));
            }
            if !question.open {
                if question.withdrawn {
                    return Ok(());
                }
                return Err(CoreError::Invalid(format!(
                    "Question {ask} already has an answer, so it doesn't wait any more."
                )));
            }
            tx.conn.execute(
                "UPDATE asks SET answer = ?1, answered_at = ?2, closed_at = ?2, reported_by = NULL,
                     tell_reporter = NULL, withdrawn_by = ?3
                 WHERE id = ?4",
                params![
                    NOT_NEEDED,
                    question.change_time(tx.now),
                    ctx.actor.author()?,
                    ask
                ],
            )?;
            whoever_asked_hears(tx, &question)?;
            inbox::question_is_over(tx, ask)?;
            record(
                tx,
                "ask.withdraw",
                &question,
                Value::Null,
                json!({ "ask": ask, "question": question.question }),
            )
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
            add_notice(tx, text)
        })
    }
}

/// Each shift that asked hears what became of its question, but not the one that did it itself.
fn whoever_asked_hears(tx: &Tx, question: &Question) -> Result<(), CoreError> {
    let same_crew = matches!(tx.ctx.actor, Actor::Crew(crew) if question.crew == Some(crew));
    let mine = asked_here(tx, question.id)?;
    let knows = |by: Option<&str>| {
        same_crew
            && mine
                .as_ref()
                .is_none_or(|mine| mine.iter().any(|one| one.by.as_deref() == by))
    };
    tx.conn.execute(
        "UPDATE asks SET told_at = iif(?1, ?2, NULL) WHERE id = ?3",
        params![knows(None), tx.now, question.id],
    )?;
    let mut later = tx
        .conn
        .prepare("SELECT session_id FROM ask_shifts WHERE ask_id = ?1")?;
    let later = later
        .query_map([question.id], |r| r.get(0))?
        .collect::<Result<Vec<String>, _>>()?;
    for shift in later {
        tx.conn.execute(
            "UPDATE ask_shifts SET told_at = iif(?1, ?2, NULL)
             WHERE ask_id = ?3 AND session_id = ?4",
            params![knows(Some(&shift)), tx.now, question.id, shift],
        )?;
    }
    Ok(())
}

/// Adds one of Nonlinear's own notices to the owner.
pub(crate) fn add_notice(tx: &Tx, text: &str) -> Result<(), CoreError> {
    add_notice_of(tx, text, tx.now)
}

/// The same with the time of what it is about, if that was found earlier.
pub(crate) fn add_notice_of(tx: &Tx, text: &str, at: Ms) -> Result<(), CoreError> {
    add_notice_returning_id(tx, text, at).map(drop)
}

pub(crate) fn add_notice_returning_id(tx: &Tx, text: &str, at: Ms) -> Result<i64, CoreError> {
    tx.conn.execute(
        "INSERT INTO asks(question, asked_at) VALUES(?1, ?2)",
        params![text, at],
    )?;
    let id = tx.conn.last_insert_rowid();
    tx.event(
        "ask.new",
        None,
        Value::Null,
        json!({ "ask": id, "question": text }),
    )?;
    // Nonlinear says this itself, whoever's request set it off.
    inbox::tell_anyway(tx, InboxKind::FromNonlinear, About::notice(id))?;
    Ok(id)
}

/// Closes one of Nonlinear's own notices, because it is no longer so. That is
/// Nonlinear's own doing, whoever's request set it off: the owner hasn't said
/// anything to it. So it is over as well.
pub(crate) fn close_notice(tx: &Tx, ask: i64, answer: &'static str) -> Result<(), CoreError> {
    let tx = Tx {
        ctx: &SYSTEM,
        ..*tx
    };
    tx.conn.execute(
        "UPDATE asks SET answer = ?1, answered_at = ?2, closed_at = ?2, told_at = ?2, tell_reporter = NULL,
             closed_itself = 1
         WHERE id = ?3",
        params![answer, tx.now, ask],
    )?;
    inbox::question_is_over(&tx, ask)?;
    tx.event(
        "ask.answer",
        None,
        json!({ "ask": ask }),
        json!({ "ask": ask, "answer": answer }),
    )
}

/// Notes that what the owner closed a notice about is over, so that their closing
/// says nothing about the next time. Whoever asked a question notes in `told_at`
/// that they have heard the answer, and here that is Nonlinear.
pub(crate) fn notice_over(tx: &Tx, ask: i64) -> Result<(), CoreError> {
    let tx = Tx {
        ctx: &SYSTEM,
        ..*tx
    };
    tx.conn.execute(
        "UPDATE asks SET told_at = ?1 WHERE id = ?2",
        params![tx.now, ask],
    )?;
    tx.event("ask.over", None, Value::Null, json!({ "ask": ask }))
}

/// Refuses a question with a text that is too long.
fn fits(new: &NewAsk) -> Result<(), CoreError> {
    at_most(LONG, &new.question, "A question", ATTACH)?;
    for (text, what) in [
        (&new.pick, "A pick"),
        (&new.reason, "A reason"),
        (&new.meanwhile, "What you do meanwhile"),
    ] {
        at_most_if_any(LONG, text.as_deref(), what, SHORTER)?;
    }
    Ok(())
}

/// What a choice is answered with: its first line. The lines after it explain it.
pub(crate) fn first_line(choice: &str) -> &str {
    choice.split(breaks_line).next().unwrap_or(choice).trim()
}

/// A choice as it is kept: its first line, and below it the explanation if there is one,
/// both without what is empty around them, and with ordinary line breaks whatever it came
/// with. So the same choice from somewhere that writes them otherwise is the same choice.
fn clean_choice(given: &str) -> Option<String> {
    let given = optional(Some(given))?;
    let given = given.replace("\r\n", "\n").replace(breaks_line, "\n");
    // Nothing is empty before it, so it begins where the choice does.
    let first = first_line(&given);
    let explained = given.get(first.len()..)?.trim();
    Some(if explained.is_empty() {
        first.to_owned()
    } else {
        format!("{first}\n{explained}")
    })
}

/// The choices trimmed, in the order given, each of them there once. Two are the same if
/// their first lines are, whatever explains them.
pub(crate) fn clean_choices(given: &[String]) -> Result<Vec<String>, CoreError> {
    let mut choices = Vec::new();
    let mut seen = HashSet::new();
    for choice in given {
        at_most(LINE, choice, "A choice with what explains it", SHORTER)?;
        let choice = clean_choice(choice)
            .ok_or_else(|| CoreError::Invalid("A choice can't be empty.".into()))?;
        let unseen = |c: char| c.is_whitespace() || is_invisible(c);
        if first_line(&choice).chars().all(unseen) {
            return Err(CoreError::Invalid(
                "The first line of a choice has nothing in it that can be seen. That line is \
                 what the owner chooses."
                    .into(),
            ));
        }
        if !seen.insert(first_line(&choice).to_owned()) {
            return Err(CoreError::Invalid(format!(
                "The choice \"{}\" is there twice.",
                given_back(first_line(&choice))
            )));
        }
        if choices.len() == CHOICES {
            return Err(CoreError::Invalid(format!(
                "Offer up to {CHOICES} choices. Include the best options."
            )));
        }
        choices.push(choice);
    }
    Ok(choices)
}

/// With choices, a pick is the first line of one of them. Without, it is any text, as
/// given.
fn clean_pick<'a>(
    pick: Option<&'a str>,
    choices: &'a [String],
) -> Result<Option<&'a str>, CoreError> {
    let Some(pick) = pick else {
        return Ok(None);
    };
    if choices.is_empty() {
        return Ok(Some(pick));
    }
    let mut firsts = choices.iter().map(|choice| first_line(choice));
    match firsts.find(|first| *first == first_line(pick.trim())) {
        Some(first) => Ok(Some(first)),
        None => {
            let firsts: Vec<&str> = choices.iter().map(|choice| first_line(choice)).collect();
            Err(CoreError::Invalid(format!(
                "The pick has to be one of the choices: \"{}\".",
                given_back(&firsts.join("\", \""))
            )))
        }
    }
}

/// An answer that is one of the choices word for word, with what explains it, is that
/// choice: its first line. Anything else is the answer as it was given.
fn chosen<'a>(choices: &[String], answer: &'a str) -> &'a str {
    let whole = clean_choice(answer);
    match choices
        .iter()
        .find(|choice| Some(*choice) == whole.as_ref())
    {
        Some(_) => first_line(answer.trim()),
        None => answer,
    }
}

/// All the questions about an issue, oldest first, and whether one is open.
pub(crate) fn of_issue(conn: &Connection, issue: i64) -> Result<(Vec<AskView>, bool), CoreError> {
    let found = views(conn, "a.issue_id = ?1", [issue])?;
    let waiting = found.iter().any(|(_, open)| *open);
    Ok((found.into_iter().map(|(view, _)| view).collect(), waiting))
}

/// What "Waiting on you" shows, oldest first: the questions and notices that are open,
/// what agents passed on lately, and what was answered or closed lately. For how long
/// each stays is `PASSED_ON_STAYS` and `ANSWERED_STAYS`.
pub(crate) fn for_the_owner(conn: &Connection, now: Ms) -> Result<Vec<AskView>, CoreError> {
    // The second half is for the index, which knows only what is closed.
    let found = views(
        conn,
        "(a.closed_at IS NULL OR (a.closed_at IS NOT NULL
              AND a.closed_at >= iif(a.reported_by IS NULL, ?1, ?2)))
          AND i.trashed_at IS NULL AND t.trashed_at IS NULL AND NOT EXISTS(SELECT 1 FROM snoozed z WHERE z.whose='owner' AND z.issue_id=i.id AND z.woke_at IS NULL)",
        [now - ANSWERED_STAYS, now - PASSED_ON_STAYS],
    )?;
    Ok(found.into_iter().map(|(view, _)| view).collect())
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

/// The questions that fit a condition, oldest first, each with whether it is
/// open.
pub(crate) fn views(
    conn: &Connection,
    condition: &'static str,
    values: impl Params,
) -> Result<Vec<(AskView, bool)>, CoreError> {
    // A reporter whose name can't be read is shown as it is stored, or its
    // answer would look like the owner's own.
    let mut statement = conn.prepare(&format!(
        "SELECT a.id, t.prefix || '-' || i.number, c.name, a.question, a.choices, a.pick,
             a.reason, a.meanwhile, a.asked_at, a.answer, a.answered_at,
             iif(a.reported_by IS NULL, NULL, coalesce(r.name, 'crew:' || a.reported_by)),
             a.reopened_at, a.closed_at IS NULL, a.closed_itself,
             iif(a.withdrawn_by = 'owner', 'owner', w.name)
         FROM asks a
         LEFT JOIN issues i ON i.id = a.issue_id
         LEFT JOIN teams t ON t.id = i.team_id
         LEFT JOIN crew c ON c.id = a.crew_id
         LEFT JOIN crew r ON r.id = a.reported_by
         LEFT JOIN crew w ON a.withdrawn_by = 'crew:' || w.id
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
            reason: r.get(6)?,
            meanwhile: r.get(7)?,
            asked_at: r.get(8)?,
            answer: r.get(9)?,
            answered_at: r.get(10)?,
            reported_by: r.get(11)?,
            reopened_at: r.get(12)?,
            folder: None,
            closed_itself: r.get(14)?,
            withdrawn_by: r.get(15)?,
        };
        Ok((view, r.get::<_, String>(4)?, r.get::<_, bool>(13)?))
    })?;
    let mut views = Vec::new();
    for row in rows {
        let (mut view, choices, open) = row?;
        view.choices = serde_json::from_str(&choices)?;
        views.push((view, open));
    }
    // Nobody asked these, and they have choices.
    let by_nobody = |view: &AskView| view.issue.is_none() && view.crew.is_none();
    let of_folders = |(view, _): &&mut (AskView, bool)| by_nobody(view) && !view.choices.is_empty();
    let about: Vec<_> = views.iter_mut().filter(of_folders).collect();
    if !about.is_empty() {
        let asks: Vec<i64> = about.iter().map(|(view, _)| view.id).collect();
        let mut folders = name_folders::of_asks(conn, &asks)?;
        for (view, _) in about {
            let its = folders.iter().position(|folder| folder.ask == view.id);
            view.folder = its.map(|at| folders.swap_remove(at));
        }
    }
    Ok(views)
}

/// A question by its number. One about an issue in the trash is out of reach.
fn find(tx: &Tx, ask: i64) -> Result<Question, CoreError> {
    let conn = tx.conn;
    let (mut question, issue, choices, nobody_heard) = conn
        .query_row(
            "SELECT issue_id, crew_id, question, answer, reported_by, decision_id,
                 closed_at IS NULL,
                 closed_at IS NULL AND reopened_at IS NOT NULL,
                 told_at IS NULL AND NOT EXISTS(
                     SELECT 1 FROM ask_shifts WHERE ask_id = asks.id AND told_at IS NOT NULL),
                 max(coalesce(answered_at, 0), coalesce(reopened_at, 0)), choices,
                 withdrawn_by IS NOT NULL
             FROM asks WHERE id = ?1",
            [ask],
            |r| {
                let question = Question {
                    id: ask,
                    issue: None,
                    crew: r.get(1)?,
                    question: r.get(2)?,
                    choices: Vec::new(),
                    answer: r.get(3)?,
                    reported_by: r.get(4)?,
                    decision: r.get(5)?,
                    open: r.get(6)?,
                    withdrawn: r.get(11)?,
                    // Whether it was opened again, for now.
                    unheard: r.get(7)?,
                    changed: r.get(9)?,
                };
                Ok((
                    question,
                    r.get::<_, Option<i64>>(0)?,
                    r.get::<_, String>(10)?,
                    r.get::<_, bool>(8)?,
                ))
            },
        )
        .optional()?
        .ok_or_else(|| no_question(ask))?;
    question.choices = serde_json::from_str(&choices)?;
    if let Some(issue) = issue {
        let name = issue_name(conn, issue)?;
        if let Actor::Crew(crew) = tx.ctx.actor
            && question.crew != Some(crew)
        {
            let (found, live) = crate::issues::known_issue(conn, &name)?;
            if !live {
                return Err(no_question(ask));
            }
            match in_the_team(tx, &found) {
                Err(CoreError::StandDown { .. }) => return Err(no_question(ask)),
                result => result?,
            }
            question.issue = Some(found);
        } else {
            question.issue = Some(find_to_change(tx, &name)?);
        }
    }
    if question.unheard {
        // Whoever asked it has to have heard that itself. For anybody else it is enough that
        // some shift that asked has.
        question.unheard = match asked_here(tx, ask)?.filter(|mine| !mine.is_empty()) {
            Some(mine) => mine.iter().any(|one| !one.told),
            None => nobody_heard,
        };
    }
    Ok(question)
}

fn no_question(number: impl std::fmt::Display) -> CoreError {
    CoreError::NotFound(format!("There's no question {number}."))
}

/// A shift that asked a question and is the one that speaks now.
struct AskedHere {
    /// Nothing for the shift that stands with the question itself.
    by: Option<String>,
    told: bool,
}

/// The shifts that asked this question and are the one that speaks: this very one, and those
/// that are over and were the same run, or at the same place. That is how an answer is
/// delivered, too. `None` if nobody says which shift speaks.
fn asked_here(tx: &Tx, ask: i64) -> Result<Option<Vec<AskedHere>>, CoreError> {
    let Some(session) = tx.ctx.session.as_deref() else {
        return Ok(None);
    };
    let here = tx
        .conn
        .query_row(
            &format!("SELECT * FROM {SHIFTS} WHERE id = ?1"),
            [session],
            Spot::from_shift,
        )
        .optional()?;
    let mut statement = tx.conn.prepare(&format!(
        "SELECT asked.by, asked.told, s.*
         FROM (SELECT NULL AS by, session_id, told_at IS NOT NULL AS told FROM asks WHERE id = ?1
               UNION ALL
               SELECT session_id, session_id, told_at IS NOT NULL FROM ask_shifts
               WHERE ask_id = ?1) asked
         JOIN {SHIFTS} s ON s.id = asked.session_id"
    ))?;
    let mut rows = statement.query([ask])?;
    let mut mine = Vec::new();
    while let Some(row) = rows.next()? {
        let is_over = row.get::<_, Option<String>>("shift")?.is_none();
        let is_mine = row.get::<_, String>("id")? == session
            || match &here {
                Some(here) if is_over => !here.awaits_its_program(row)? && here.was_at(row)?,
                _ => false,
            };
        if is_mine {
            mine.push(AskedHere {
                by: row.get("by")?,
                told: row.get("told")?,
            });
        }
    }
    Ok(Some(mine))
}

/// The question that a report is about. An issue's ID stands for the one
/// question the crew member ever asked there, so that a repeated or late report
/// can't land on another.
fn meant(tx: &Tx, given: &str, crew: i64) -> Result<Question, CoreError> {
    let given = given.trim();
    let instead = "Enter a question number or an issue ID.";
    at_most(NAME, given, "The number of a question", instead)?;
    if !given.is_empty() && given.bytes().all(|b| b.is_ascii_digit()) {
        return find(tx, given.parse().map_err(|_| no_question(given))?);
    }
    let (issue, live) = crate::issues::known_issue(tx.conn, given)?;
    if !live && let Some(ended) = crate::claims::ended_in_the_trash(tx, &issue)? {
        return Err(ended);
    }
    let name = &issue.name;
    let mut statement = tx.conn.prepare(
        "SELECT id, closed_at IS NULL FROM asks
         WHERE issue_id = ?1 AND crew_id = ?2 ORDER BY id",
    )?;
    let own: Vec<(i64, bool)> = statement
        .query_map([issue.id, crew], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    // An asker can still report its own answer after changing teams. Never
    // list the team's other questions to help it choose one.
    if let [(only, true)] = own.as_slice() {
        return find(tx, *only);
    }
    if !crate::access::in_team_or_holds(tx.conn, crew, &issue)? {
        let id = crate::issues::shown_id(given).unwrap_or_else(|| given.into());
        return Err(CoreError::NotFound(format!("There is no issue {id}.")));
    }
    if !live {
        return Err(CoreError::NotFound(crate::issues::why_hidden(
            tx.conn, issue.id, name,
        )?));
    }
    let why = match own.as_slice() {
        [] => format!("You haven't asked a question on {name}."),
        [(only, false)] => {
            format!("Your question on {name}, number {only}, is already answered.")
        }
        _ => format!("You've asked more than one question on {name}."),
    };
    let open = open_lines(tx.conn, issue.id)?;
    Err(CoreError::Invalid(if open.is_empty() {
        format!("{why} {name} has no open question.")
    } else {
        format!(
            "{why} Say which question you mean by repeating this with its number instead \
             of {name}:\n{}",
            open.join("\n")
        )
    }))
}

/// Each open question on an issue: its number and who asked, and on a line of its
/// own how it starts.
fn open_lines(conn: &Connection, issue: i64) -> Result<Vec<String>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT a.id, c.name, a.question
         FROM asks a JOIN crew c ON c.id = a.crew_id
         WHERE a.issue_id = ?1 AND a.closed_at IS NULL
         ORDER BY a.id",
    )?;
    let lines = statement
        .query_map([issue], |r| {
            let (id, asker): (i64, String) = (r.get(0)?, r.get(1)?);
            let question: String = r.get(2)?;
            Ok(format!(
                "Question {id}, asked by \"{asker}\":\n{}",
                quoted("", &start_of(&question))
            ))
        })?
        .collect::<Result<_, _>>()?;
    Ok(lines)
}

/// The start of a question, on one line.
fn start_of(question: &str) -> String {
    let line = question.split_whitespace().collect::<Vec<_>>().join(" ");
    if line.chars().count() <= START_LIMIT {
        return line;
    }
    let mut start: String = line.chars().take(START_LIMIT - 1).collect();
    start.push('…');
    start
}

/// Saves an answer as a decision, if the question is about an issue. Its author
/// is whoever is giving the answer.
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
        text: &decision_text(question, answer),
        source: Some(&issue.name),
        author: &tx.ctx.actor.author()?,
    };
    brain::add(tx, Some(issue.id), &entry).map(Some)
}

/// The answer first, then what was asked with every line marked, so that
/// nothing an agent wrote can read as the answer.
fn decision_text(question: &Question, answer: &str) -> String {
    format!(
        "{answer}{}",
        question_end(&question.question, &question.choices)
    )
}

pub(crate) fn question_end(question: &str, choices: &[String]) -> String {
    let mut text = format!("\n\nThe question was:\n{}", quoted("", question));
    for choice in choices {
        text.push('\n');
        text.push_str(&quoted_choice(choice));
    }
    text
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
        crate::named_in::issue(tx.conn, issue)?;
    }
    tx.event(kind, question.issue_id(), before, after)
}

fn answer_in(tx: &Tx, ask: i64, answer: &str) -> Result<(), CoreError> {
    at_most(LONG, answer, "An answer", SHORTER)?;
    if answer.trim().is_empty() {
        return Err(CoreError::Invalid("An answer can't be empty.".into()));
    }
    let question = find(tx, ask)?;
    let answer = chosen(&question.choices, answer);
    if !question.open
        && !question.withdrawn
        && question.reported_by.is_none()
        && question.answer.as_deref() == Some(answer)
    {
        return Ok(());
    }
    if let Some(decision) = question.decision {
        brain::trash(tx, question.issue_id(), decision)?;
    }
    let decision = save_decision(tx, &question, answer)?;
    let at = question.change_time(tx.now);
    tx.conn.execute(
        "UPDATE asks SET answer = ?1, answered_at = ?2, reported_by = NULL, tell_reporter = NULL,
                     closed_at = ?2, told_at = NULL, decision_id = ?3, closed_itself = 0,
                     withdrawn_by = NULL
                 WHERE id = ?4",
        params![answer, at, decision, ask],
    )?;
    tx.conn.execute(
        "UPDATE ask_shifts SET told_at = NULL WHERE ask_id = ?1",
        [ask],
    )?;
    inbox::question_is_over(tx, ask)?;
    record(
        tx,
        "ask.answer",
        &question,
        json!({
            "ask": ask,
            "answer": question.answer.as_deref().filter(|_| !question.withdrawn),
            "reported_by": question.reported_by,
            "decision": question.decision,
        }),
        json!({ "ask": ask, "answer": answer, "decision": decision }),
    )
}
