//! What happened, as a person reads it. The history keeps numbers of the database,
//! so that a new name never rewrites it. Here they are names again.

use rusqlite::{Connection, OptionalExtension, Params, params};
use serde_json::Value;

use crate::clock::span;
use crate::error::given_back;
use crate::issues::{OUTSIDE, find_issue};
use crate::sizes::at_once;
use crate::views::{Text, shown};
use crate::{CoreError, HistoryLine, Ms, Store};

/// What can be read, and whether somebody outside wrote any of it.
type Said = (Option<String>, bool);

/// Stands for a file that is in the trash.
const TRASHED_FILE: &str = "a file that is in the trash";

impl Store {
    /// What happened to an issue, or without one everything that did, the newest
    /// first. `before` is the number of an event: only what came before that one is
    /// given.
    pub fn history(
        &self,
        issue: Option<&str>,
        before: Option<i64>,
        limit: u32,
    ) -> Result<Vec<HistoryLine>, CoreError> {
        at_once(limit as usize, "lines of the history")?;
        self.read(|conn| {
            let before = before.unwrap_or(i64::MAX);
            let columns = "SELECT events.id, at, actor, kind, before, after,
                               coalesce(outside, 0), prefix || '-' || number
                           FROM events
                           LEFT JOIN issues ON issues.id = issue_id
                           LEFT JOIN teams ON teams.id = team_id";
            let last = "ORDER BY events.id DESC LIMIT";
            match issue {
                Some(issue) => {
                    let issue = find_issue(conn, issue)?.id;
                    let sql = format!("{columns} WHERE issue_id = ?1 AND events.id < ?2 {last} ?3");
                    lines(conn, &sql, params![issue, before, limit])
                }
                None => {
                    let sql = format!("{columns} WHERE events.id < ?1 {last} ?2");
                    lines(conn, &sql, params![before, limit])
                }
            }
        })
    }
}

fn lines(conn: &Connection, sql: &str, values: impl Params) -> Result<Vec<HistoryLine>, CoreError> {
    let mut statement = conn.prepare(sql)?;
    let mut rows = statement.query(values)?;
    let mut lines = Vec::new();
    while let Some(row) = rows.next()? {
        let what: String = row.get(3)?;
        // One that can't be read must not keep the others from being shown.
        let side = |stored: String| serde_json::from_str(&stored).unwrap_or(Value::Null);
        let (before, after) = (side(row.get(4)?), side(row.get(5)?));
        let issue_is_outside: bool = row.get(6)?;
        let (before, was_outside) = words(conn, &what, &before, issue_is_outside)?;
        let (after, is_outside) = words(conn, &what, &after, issue_is_outside)?;
        lines.push(HistoryLine {
            event: row.get(0)?,
            at: row.get(1)?,
            by: shown(conn, row.get(2)?)?,
            issue: row.get(7)?,
            outside: was_outside || is_outside,
            what,
            before: before.map(|text| given_back(&text)),
            after: after.map(|text| given_back(&text)),
            // Nothing can be undone yet. What can be is decided where undoing is.
            can_undo: false,
        });
    }
    Ok(lines)
}

/// What one side of an event of a kind says, if a person can read anything in it.
fn words(
    conn: &Connection,
    kind: &str,
    side: &Value,
    issue_is_outside: bool,
) -> Result<Said, CoreError> {
    let text = |key: &str| side[key].as_str().map(str::to_owned);
    let number = |key: &str| side[key].as_i64();
    let crew = || number("crew").map(|id| name_of(conn, id)).transpose();
    // What stands on the issue, and is from outside if that is.
    let its = |said: Option<String>, text: Text| {
        let outside = said.is_some() && text.is_outside(issue_is_outside);
        Ok((said, outside))
    };
    let ours = match kind {
        "issue.create" => return its(text("title"), Text::Own),
        "attachment.add" => return its(text("name"), Text::FileName),
        "crew.add" | "crew.rename" | "status.rename" => text("name"),
        "issue.status" => text("status").map(|status| match text("stuck") {
            Some(why) => format!("{status}, stuck: {why}"),
            None => status,
        }),
        "issue.stuck" => text("reason"),
        "issue.proof_level" => text("proof_level"),
        "issue.relate" => relation(side),
        "issue.label" => labels(conn, side)?,
        "label.create" => text("name").map(|name| in_group(text("group"), name)),
        "team.add" => text("name").zip(text("prefix")).map(|(name, prefix)| {
            // Both, because either is what somebody may know it by.
            format!("{name} ({prefix})")
        }),
        "claim.start" => crew()?.map(|name| match side["kind"].as_str() {
            Some("check") => format!("{name}, to check it"),
            _ => name,
        }),
        // Whose it was before, and why it ended after.
        "claim.end" => match text("reason") {
            Some(reason) => Some(ending(&reason, text("words"))),
            None => crew()?,
        },
        // Who was asked.
        "claim.ask_handoff" => number("claim")
            .map(|claim| crew_of_claim(conn, claim))
            .transpose()?
            .flatten(),
        "claim.override" => side["blocked_by"].as_array().and_then(|by| {
            let by: Vec<&str> = by.iter().filter_map(Value::as_str).collect();
            (!by.is_empty()).then(|| by.join(", "))
        }),
        "comment.add" | "check.fail" | "check.pass" => {
            return comment(conn, number("comment"), issue_is_outside);
        }
        "proof.add" => {
            return match number("line") {
                Some(line) => proof_of_line(conn, line, side, issue_is_outside),
                None => comment(conn, number("comment"), issue_is_outside),
            };
        }
        "handoff.add" => return handoff(conn, number("handoff"), issue_is_outside),
        "ask.new" => return Ok(asked(text("question"))),
        // What it was about.
        "ask.over" => {
            let ask =
                number("ask").map(|id| one(conn, "SELECT question FROM asks WHERE id = ?1", id));
            return Ok(asked(ask.transpose()?.flatten()));
        }
        "ask.answer" | "ask.reopen" | "ask.report" => text("answer"),
        "ask.told" | "crew.key" => crew()?,
        "brain.add" | "brain.trash" => number("brain")
            .map(|id| one(conn, "SELECT text FROM brain WHERE id = ?1", id))
            .transpose()?
            .flatten(),
        "session.continue" | "session.start" => text("program")
            .zip(text("folder"))
            .map(|(program, folder)| format!("{program} in {folder}")),
        "session.clear" | "session.end" | "session.lapse" | "session.run" | "session.run_end"
        | "session.take_over" => {
            place_of(conn, side)?.map(|(_, program, folder)| format!("{program} in {folder}"))
        }
        // Nonlinear does that by itself, so the line has to say whose files they are.
        "session.watch" => place_of(conn, side)?.zip(side["watched"].as_bool()).map(
            |((name, _, folder), watched)| {
                let how = if watched { "watched" } else { "not watched" };
                format!("{name} in {folder}, {how}")
            },
        ),
        "backup.second_folder" => text("folder"),
        "backup.not_copied" => number("first").zip(number("second")).map(not_copied),
        "clock.gap" => number("from").zip(number("to")).map(gap),
        "requests.forget" => number("replies").map(|replies| match replies {
            1 => "1 reply older than 7 days".into(),
            _ => format!("{replies} replies older than 7 days"),
        }),
        "pref.set" => text("pref"),
        // One that is newer than this program.
        _ => None,
    };
    Ok((ours, false))
}

/// What was asked. Nonlinear's own notices can name files of several issues, and their
/// text says which of those are from outside.
fn asked(question: Option<String>) -> Said {
    let mut lines = question.iter().flat_map(|question| question.lines());
    let outside = lines.any(|line| line == OUTSIDE);
    (question, outside)
}

/// How many files the last backup lacks, in the first folder and in the second.
fn not_copied((first, second): (i64, i64)) -> String {
    let files = |count: i64| match count {
        1 => "1 file wasn't copied".to_owned(),
        _ => format!("{count} files weren't copied"),
    };
    match (first, second) {
        (0, 0) => "Every file was copied".into(),
        (_, 0) => files(first),
        (0, _) => format!("{} to the second folder", files(second)),
        _ => format!(
            "{}, and {} to the second folder",
            files(first),
            files(second)
        ),
    }
}

/// How far the clock went at once. The Mac slept, Nonlinear didn't run, or the clock was
/// changed.
fn gap((from, to): (Ms, Ms)) -> String {
    let by = span(from.abs_diff(to));
    if to < from {
        format!("The clock went back by {by}.")
    } else {
        format!("The clock is {by} further on. That time doesn't count.")
    }
}

/// One text by the number of its row. Nothing if that is gone.
fn one(conn: &Connection, sql: &str, id: i64) -> Result<Option<String>, CoreError> {
    Ok(conn.query_row(sql, [id], |r| r.get(0)).optional()?)
}

fn name_of(conn: &Connection, crew: i64) -> Result<String, CoreError> {
    shown(conn, format!("crew:{crew}"))
}

fn crew_of_claim(conn: &Connection, claim: i64) -> Result<Option<String>, CoreError> {
    let sql = "SELECT 'crew:' || crew_id FROM claims WHERE id = ?1";
    one(conn, sql, claim)?
        .map(|crew| shown(conn, crew))
        .transpose()
}

/// Whose session this is about, with which program, and where that is today: the
/// worktree if there is one.
fn place_of(
    conn: &Connection,
    side: &Value,
) -> Result<Option<(String, String, String)>, CoreError> {
    let found = conn
        .query_row(
            "SELECT 'crew:' || crew_id, program, coalesce(worktree, folder) FROM sessions
             WHERE id = ?1",
            [side["session"].as_str()],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    let Some((crew, program, place)) = found else {
        return Ok(None);
    };
    Ok(Some((shown(conn, crew)?, program, place)))
}

fn relation(side: &Value) -> Option<String> {
    let kind = match side["kind"].as_str()? {
        "blocks" => "blocks",
        "related" => "is related to",
        "duplicate" => "is a duplicate of",
        _ => return None,
    };
    let (from, to) = (side["from"].as_str()?, side["to"].as_str()?);
    Some(format!("{from} {kind} {to}"))
}

/// Labels by their names of today, also those in the trash.
fn labels(conn: &Connection, side: &Value) -> Result<Option<String>, CoreError> {
    let mut statement = conn.prepare("SELECT grp, name FROM labels WHERE id = ?1")?;
    let mut names = Vec::new();
    for id in side["labels"].as_array().into_iter().flatten() {
        let label = statement
            .query_row([id.as_i64()], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?;
        names.extend(label.map(|(group, name)| in_group(group, name)));
    }
    Ok((!names.is_empty()).then(|| names.join(", ")))
}

fn in_group(group: Option<String>, name: String) -> String {
    match group {
        Some(group) => format!("{group} › {name}"),
        None => name,
    }
}

/// Why a claim ended, and what the agent said about it.
fn ending(reason: &str, said: Option<String>) -> String {
    let why = match reason {
        "quiet" => "Nothing was heard for too long",
        "unclaimed" => "Let go",
        "signed off" => "Signed off",
        "taken over" | "lapsed" => "Started a new session",
        "owner" => "The owner ended it",
        "moved" => "The owner gave the issue to someone else",
        "finished" => "It was done",
        "waiting" => "Took something else while this waited for an answer",
        "checked" => "The check was over",
        other => other,
    };
    match said {
        Some(said) => format!("{why}: {said}"),
        None => why.into(),
    }
}

/// What a comment says. Nothing while it is in the trash. One that only came with a
/// file has the file's name.
fn comment(conn: &Connection, id: Option<i64>, issue_is_outside: bool) -> Result<Said, CoreError> {
    let found = conn
        .query_row(
            "SELECT body, attachment_id, outside FROM comments WHERE id = ?1 AND trashed_at IS NULL",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    let Some((body, file, outside)) = found else {
        return Ok((None, false));
    };
    let (said, name_is_outside) = with_file(conn, Some(body), file, issue_is_outside)?;
    Ok((said, outside || name_is_outside))
}

/// The proof of a line, if the line is met with it.
fn proof_of_line(
    conn: &Connection,
    line: i64,
    side: &Value,
    issue_is_outside: bool,
) -> Result<Said, CoreError> {
    let words = side["proof"].as_str().map(str::to_owned);
    let file = side["attachment"].as_i64();
    let (proof, outside) = with_file(conn, words, file, issue_is_outside)?;
    Ok((proof.map(|proof| format!("Line {line}: {proof}")), outside))
}

/// Words, and the name of the file that came with them. Only the name is looked at for
/// whether it is from outside.
fn with_file(
    conn: &Connection,
    words: Option<String>,
    file: Option<i64>,
    issue_is_outside: bool,
) -> Result<Said, CoreError> {
    let words = words.filter(|words| !words.trim().is_empty());
    let Some(file) = file else {
        return Ok((words, false));
    };
    let named = "SELECT name FROM attachments WHERE id = ?1 AND trashed_at IS NULL";
    let name = one(conn, named, file)?;
    let outside = name.is_some() && Text::FileName.is_outside(issue_is_outside);
    let name = name.unwrap_or_else(|| TRASHED_FILE.into());
    let said = match words {
        Some(words) => format!("{words} ({name})"),
        None => name,
    };
    Ok((Some(said), outside))
}

fn handoff(conn: &Connection, id: Option<i64>, issue_is_outside: bool) -> Result<Said, CoreError> {
    let parts: Option<[String; 4]> = conn
        .query_row(
            "SELECT tried, works, next, coalesce(branch, '') FROM handoffs WHERE id = ?1",
            [id],
            |r| Ok([r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?]),
        )
        .optional()?;
    let named = [
        ("Tried", Text::Note),
        ("Works", Text::Note),
        ("Next", Text::Note),
        ("Branch", Text::Branch),
    ];
    let mut said = Vec::new();
    let mut outside = false;
    for ((name, text), part) in named.into_iter().zip(parts.into_iter().flatten()) {
        if !part.trim().is_empty() {
            outside |= text.is_outside(issue_is_outside);
            said.push(format!("{name}: {part}"));
        }
    }
    Ok(((!said.is_empty()).then(|| said.join("\n")), outside))
}
