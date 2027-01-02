//! Teams and their statuses.

use rusqlite::{Connection, OptionalExtension, Params, params};
use serde_json::{Value, json};

use crate::board::{above, top_of};
use crate::claims::{self, Ending};
use crate::crew::readable_name;
use crate::edit_events::Said;
use crate::inbox::{self, About};
use crate::issues::Found;
use crate::put_back::first_number;
use crate::retired::owned_by_somebody_here;
use crate::sizes::at_most;
use crate::stuck::stuck_now;
use crate::things::{Thing, begin};
use crate::{Actor, CoreError, Ctx, Field, InboxKind, MadeLike, Ms, Store, Tx, What};

const PREFIX_LIMIT: usize = 7;

/// How much proof an issue needs, by its type. `*` is every other type.
pub(crate) const PROOF_RULES: &str = r#"{"*":"agent","chore":"checks","docs":"checks"}"#;

pub(crate) use nonlinear_wire::STATUSES;

/// The kinds of status that finish an issue. An issue of any other kind is open.
const FINISHED: [&str; 3] = ["done", "canceled", "duplicate"];

/// Whether a kind of status finishes an issue.
pub(crate) fn finishes(kind: &str) -> bool {
    FINISHED.contains(&kind)
}

/// SQL that holds for an open issue, given the column with its status's kind.
pub(crate) fn open_condition(kind_column: &str) -> String {
    let finished = FINISHED.map(|kind| format!("'{kind}'")).join(", ");
    format!("{kind_column} NOT IN ({finished})")
}

/// A status an issue can be moved to.
pub(crate) struct Status {
    pub outside: bool,
    pub id: i64,
    pub name: String,
    pub kind: String,
    pub hidden: bool,
}

/// How an issue is moved to a status, apart from where.
#[derive(Default)]
pub(crate) struct Way {
    /// Whoever moves it isn't stuck on it any more. One that is finished never is.
    pub unstick: bool,
    /// Its place in the column. Without one it goes to the top.
    pub order: Option<f64>,
    /// When it was finished, if that was earlier than now.
    pub finished_at: Option<Ms>,
    /// An undo puts back the start of the previous visit.
    pub status_since: Option<Ms>,
    /// A new choice on the board can count as a failed check.
    pub by_hand: bool,
    /// The number of the pull request that moves it, if one does. The history says so.
    pub pull: Option<u32>,
    /// Only a claim has ended. Nobody has said anything about the work with it, and the history
    /// keeps that apart from a status that somebody chose.
    pub let_go: bool,
}

impl Store {
    /// Adds a team with its statuses and gives back its id. Owner only.
    pub fn add_team(&self, ctx: &Ctx, prefix: &str, name: &str) -> Result<i64, CoreError> {
        may_add_team(ctx)?;
        self.write(ctx, "add_team", &(prefix, name), |tx| {
            let id = insert_team(tx, prefix, name)?;
            for (position, (status, kind, hidden)) in (0_i64..).zip(STATUSES) {
                tx.conn.execute(
                    "INSERT INTO statuses(team_id, name, kind, position, hidden)
                     VALUES(?1, ?2, ?3, ?4, ?5)",
                    params![id, status, kind, position, hidden],
                )?;
            }
            Ok(id)
        })
    }

    /// Begins a team with another team's settings. Owner only.
    pub fn add_team_like(
        &self,
        ctx: &Ctx,
        prefix: &str,
        name: &str,
        like: &str,
    ) -> Result<MadeLike, CoreError> {
        may_add_team(ctx)?;
        self.write(ctx, "add_team_like", &(prefix, name, like), |tx| {
            let source = team_id(tx.conn, like)?;
            let team = insert_team(tx, prefix, name)?;
            let who_checks = crate::team_settings::copy_settings(tx, source, team)?;
            let mut took = vec!["Statuses".into()];
            if crate::label_settings::copy_labels(tx, source, team)? > 0 {
                took.push("Labels".into());
            }
            took.push("Proof rules".into());
            if who_checks {
                took.push("Who checks, by type of work".into());
            }
            Ok(MadeLike {
                team,
                took,
                left: vec!["Repositories".into(), "People".into(), "Permissions".into()],
            })
        })
    }
}

// Checked before the write because a repeated request never reaches the change.
fn may_add_team(ctx: &Ctx) -> Result<(), CoreError> {
    if ctx.actor != Actor::Owner {
        return Err(CoreError::Forbidden(
            "Only the owner can add a team.".into(),
        ));
    }
    Ok(())
}

/// The id of the team with this prefix, in any capitals.
pub(crate) fn team_id(conn: &Connection, prefix: &str) -> Result<i64, CoreError> {
    at_most(
        PREFIX_LIMIT,
        prefix,
        "A team's prefix",
        "It is what an issue's ID begins with.",
    )?;
    let found: Option<(i64, String, bool, bool)> = conn
        .query_row(
            "SELECT id, prefix, trashed_at IS NOT NULL, emptied_at IS NOT NULL FROM teams
             WHERE prefix = ?1",
            [prefix],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()?;
    Err(CoreError::NotFound(match found {
        Some((id, _, false, _)) => return Ok(id),
        Some((_, prefix, true, false)) => format!("The team {prefix} is in Trash."),
        Some((_, prefix, ..)) => format!("The team {prefix} was permanently removed."),
        None => format!("There is no team with the prefix \"{prefix}\"."),
    }))
}

/// An empty list means all teams. A limit to a team in the trash still counts.
pub(crate) fn limits_for(conn: &Connection, actor: Actor) -> Result<Vec<(i64, String)>, CoreError> {
    let Actor::Crew(crew) = actor else {
        return Ok(Vec::new());
    };
    let mut q =
        conn.prepare("SELECT id,prefix FROM teams JOIN crew_teams ON team_id=id WHERE crew_id=?1")?;
    Ok(q.query_map([crew], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?)
}

/// A restricted caller gets shared fields and templates even when the
/// requested team is hidden or unknown.
pub(crate) fn listed<T>(
    conn: &Connection,
    actor: Actor,
    team: Option<&str>,
    read: impl FnOnce(Option<i64>) -> Result<Vec<T>, CoreError>,
    prefix: impl Fn(&T) -> Option<&str>,
) -> Result<Vec<T>, CoreError> {
    let teams = limits_for(conn, actor)?;
    if teams.is_empty() {
        return read(team.map(|t| team_id(conn, t)).transpose()?);
    }
    let mut rows = read(None)?;
    rows.retain(|row| {
        prefix(row).is_none_or(|p| {
            team.is_none_or(|t| t.eq_ignore_ascii_case(p))
                && teams.iter().any(|(_, name)| name == p)
        })
    });
    Ok(rows)
}

/// All active teams open to the agent, including an agent with no team restriction.
pub(crate) fn available(
    conn: &Connection,
    crew: Option<i64>,
) -> Result<Vec<(i64, String)>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id, prefix FROM teams
         WHERE trashed_at IS NULL
           AND (EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?1 AND team_id = teams.id)
                OR NOT EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?1))
         ORDER BY prefix",
    )?;
    let teams: Vec<(i64, String)> = statement
        .query_map([crew], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    Ok(teams)
}

/// The one team that whoever asks can work in. With several nobody can tell
/// which is meant, so this never guesses.
pub(crate) fn only_team(conn: &Connection, actor: Actor) -> Result<i64, CoreError> {
    let crew = match actor {
        Actor::Crew(id) => Some(id),
        _ => None,
    };
    let teams = available(conn, crew)?;
    let why = match teams.as_slice() {
        [(only, _)] => return Ok(*only),
        [] => {
            let any: bool = conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM teams WHERE trashed_at IS NULL)",
                [],
                |r| r.get(0),
            )?;
            let had_one: bool = conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM teams WHERE trashed_at IS NOT NULL
                     AND emptied_at IS NULL)",
                [],
                |r| r.get(0),
            )?;
            if any {
                "Every team you work in is in Trash. Name another one.".into()
            } else if had_one {
                "All teams are in Trash. The owner must restore a team or add one.".into()
            } else {
                "No teams yet. The owner must add a team first.".into()
            }
        }
        several => {
            let prefixes: Vec<&str> = several.iter().map(|(_, prefix)| prefix.as_str()).collect();
            format!(
                "Say which team this is for, because there are several: {}.",
                prefixes.join(", ")
            )
        }
    };
    Err(CoreError::Invalid(why))
}

/// The kinds that a status can have, as a refusal lists them.
fn kinds() -> String {
    let choices: Vec<&str> = STATUSES
        .iter()
        .filter(|(_, _, hidden)| !hidden)
        .map(|(_, known, _)| *known)
        .collect();
    choices.join(", ")
}

/// The team's first status of a kind. One that is hidden only counts if there is no
/// other.
pub(crate) fn first_status(conn: &Connection, team: i64, kind: &str) -> Result<Status, CoreError> {
    known_kind(kind)?;
    status_where(
        conn,
        "team_id = ?1 AND kind = ?2 ORDER BY hidden, position, id LIMIT 1",
        params![team, kind],
    )?
    .ok_or_else(|| CoreError::Invalid(format!("This team has no status of the kind \"{kind}\".")))
}

/// A plan stays out of the working queue whenever the team has a place for it.
pub(crate) fn for_plan(conn: &Connection, team: i64) -> Result<Status, CoreError> {
    status_where(
        conn,
        "team_id=?1 AND NOT hidden AND kind IN ('backlog','triage','todo')
         ORDER BY CASE kind WHEN 'backlog' THEN 1 WHEN 'triage' THEN 2 ELSE 3 END, position, id LIMIT 1",
        [team],
    )?
    .ok_or_else(|| CoreError::Invalid("Couldn’t create the sub-issues. Go to Team settings > Statuses and show Backlog, Triage or To do.".into()))
}

pub(crate) fn known_kind(kind: &str) -> Result<(), CoreError> {
    if STATUSES.iter().any(|(_, known, _)| *known == kind) {
        return Ok(());
    }
    Err(CoreError::Invalid(format!(
        "There is no kind of status called \"{kind}\". Choose one of: {}.",
        kinds()
    )))
}

fn status_where(
    conn: &Connection,
    condition: &'static str,
    values: impl Params,
) -> Result<Option<Status>, CoreError> {
    Ok(conn
        .query_row(
            &format!("SELECT id, name, kind, hidden, EXISTS(SELECT 1 FROM imported_ids WHERE kind='status' AND ours=statuses.id) FROM statuses WHERE trashed_at IS NULL AND {condition}"),
            values,
            |r| {
                Ok(Status {
                    outside:r.get(4)?,
                    id: r.get(0)?,
                    name: r.get(1)?,
                    kind: r.get(2)?,
                    hidden: r.get(3)?,
                })
            },
        )
        .optional()?)
}

/// The status with this number, whatever it is.
pub(crate) fn status_numbered(conn: &Connection, status: i64) -> Result<Status, CoreError> {
    status_where(conn, "id = ?1", [status])?
        .ok_or_else(|| CoreError::NotFound(format!("There is no status number {status}.")))
}

/// The status with this number, if somebody can choose it for an issue: it is one of
/// its team's, and it shows. One that the issue is in already is fine too.
pub(crate) fn status_to_choose(
    conn: &Connection,
    issue: &Found,
    status: i64,
) -> Result<Status, CoreError> {
    let of_a_team = Thing::find(conn, &What::Status(status))?;
    if of_a_team.team != Some(issue.team) {
        return Err(of_another_team(&of_a_team, &issue.name));
    }
    let status = status_numbered(conn, status)?;
    let there: bool = conn.query_row(
        "SELECT status_id = ?1 FROM issues WHERE id = ?2",
        params![status.id, issue.id],
        |r| r.get(0),
    )?;
    if !there {
        shows(&status)?;
    }
    Ok(status)
}

/// The refusal for something that belongs to one team and that an issue of another one is
/// to get.
pub(crate) fn of_another_team(thing: &Thing, issue: &str) -> CoreError {
    CoreError::NotFound(format!(
        "{} belongs to another team than {issue}.",
        begin(&thing.name)
    ))
}

/// The id of the status a new issue starts in.
pub(crate) fn starting_status(conn: &Connection, team: i64) -> Result<i64, CoreError> {
    Ok(first_status(conn, team, "todo")?.id)
}

/// Refuses a status that the team has hidden, because nobody can choose that one. A rule
/// that moves an issue doesn't ask this.
pub(crate) fn shows(status: &Status) -> Result<(), CoreError> {
    if status.hidden {
        return Err(CoreError::Invalid(format!(
            "The status \"{}\" is hidden, so an issue can't be moved to it. Show it again first.",
            if status.outside {
                nonlinear_wire::status_word(&status.kind)
            } else {
                &status.name
            }
        )));
    }
    Ok(())
}

/// Moves an issue to its team's first status of a kind, and ends its claim if
/// that finishes it. An issue that is there already is left alone.
pub(crate) fn move_to(tx: &Tx, issue: i64, kind: &str) -> Result<(), CoreError> {
    move_issue(tx, issue, kind, Way::default())
}

/// Moves an issue on to wait to be checked. Whoever did it isn't stuck on it
/// any more.
pub(crate) fn hand_to_checkers(tx: &Tx, issue: i64) -> Result<(), CoreError> {
    let way = Way {
        unstick: true,
        ..Way::default()
    };
    move_issue(tx, issue, claims::NEEDS_CHECK, way)
}

/// Moves an issue to its team's first status of a kind, in this way.
pub(crate) fn move_issue(tx: &Tx, issue: i64, kind: &str, way: Way) -> Result<(), CoreError> {
    let team: i64 =
        tx.conn
            .query_row("SELECT team_id FROM issues WHERE id = ?1", [issue], |r| {
                r.get(0)
            })?;
    put_in(tx, issue, &first_status(tx.conn, team, kind)?, way)
}

/// Gives an issue a status, and ends its claim if that finishes it. Nothing else does,
/// apart from moving it to another team. One that has this status already is left alone.
pub(crate) fn put_in(tx: &Tx, issue: i64, to: &Status, way: Way) -> Result<(), CoreError> {
    let (from, from_name, from_kind, from_order, was_finished, since): (
        i64,
        String,
        String,
        f64,
        Option<Ms>,
        Ms,
    ) = tx.conn.query_row(
        "SELECT statuses.id, statuses.name, statuses.kind, issues.board_order,
             issues.finished_at, issues.status_since
         FROM issues JOIN statuses ON statuses.id = issues.status_id
         WHERE issues.id = ?1",
        [issue],
        |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
            ))
        },
    )?;
    if to.id == from {
        return Ok(());
    }
    // An automatic status change isn't a decision to wake a snoozed issue.
    if from_kind == "triage"
        && to.kind != "triage"
        && let Some(away) = crate::snooze::snoozed(tx.conn, issue, tx.now)?
        && !tx
            .call
            .is_some_and(|call| matches!(call.op, "automation_run" | "undo_automation"))
        && !tx.conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM events WHERE step=?1 AND issue_id=?2
             AND kind='issue.status' AND op='automation_run')",
            (tx.call.and_then(|call| call.undoes), issue),
            |row| row.get::<_, bool>(0),
        )?
    {
        crate::snooze::put_away(tx, issue, Some(&away), None)?;
    }
    // Moving work back by hand counts as a failed check.
    if way.by_hand
        && from_kind == claims::NEEDS_CHECK
        && to.kind != claims::NEEDS_CHECK
        && !finishes(&to.kind)
        && crate::proof::ask_for_a_checker(tx.conn, issue)?
    {
        crate::edit_issue::set_proof_level(tx, issue, &json!("agent"))?;
    }
    if finishes(&from_kind) && !finishes(&to.kind) {
        owned_by_somebody_here(tx, issue)?;
    }
    // From one "done" to another, such as "Released", it stays finished since the first one.
    let status_since = way.status_since.unwrap_or(tx.now);
    let stays = was_finished.filter(|_| from_kind == to.kind);
    let finished = finishes(&to.kind).then(|| way.finished_at.or(stays).unwrap_or(tx.now));
    let order = match way.order {
        Some(order) => order,
        None => top_of(tx.conn, to.id)?,
    };
    // A finished issue isn't stuck.
    let unstick = way.unstick || finished.is_some();
    let stuck = stuck_now(tx.conn, issue)?.filter(|_| unstick);
    let was_below = above(tx.conn, issue)?;
    tx.conn.execute(
        "UPDATE issues SET status_id = ?1, status_since = ?7, board_order = ?6, finished_at = ?2, updated_at = ?3,
             stuck_reason = iif(?5, NULL, stuck_reason),
             stuck_at = iif(?5, NULL, stuck_at),
             stuck_by = iif(?5, NULL, stuck_by)
         WHERE id = ?4",
        params![to.id, finished, tx.now, issue, unstick, order, status_since],
    )?;
    let mut said = Said::of_issue(issue)
        .note("status", json!(from_name), json!(to.name))
        .note("kind", json!(from_kind), json!(to.kind))
        .note("column", json!(from), json!(to.id))
        .note("status_since", json!(since), json!(status_since))
        .note("above", json!(was_below), json!(above(tx.conn, issue)?))
        .field(
            Field::Status,
            status_value(from, was_finished),
            status_value(to.id, finished),
        )
        .field(Field::Order, json!(from_order), json!(order));
    if let Some(pull) = way.pull {
        said = said.note("pull", Value::Null, json!(pull));
    }
    if way.let_go {
        said = said.note("let_go", Value::Null, json!(true));
    }
    if let Some(stuck) = stuck {
        said = said.field(Field::NotStuck, json!(stuck), Value::Null);
    }
    said.save(tx, "issue.status")?;
    if from_kind == claims::NEEDS_CHECK && to.kind != claims::NEEDS_CHECK {
        inbox::check_is_over(tx, issue)?;
    }
    // A pull request has its own line about the merge.
    if way.pull.is_none() && to.kind == "done" && !finishes(&from_kind) {
        let said = inbox::said_in_this_change(tx, issue)?;
        let about = About::issue(issue).comment(said);
        inbox::tell(tx, InboxKind::Finished, about)?;
    }
    if finished.is_some()
        && let Some(claim) = claims::holder(tx.conn, issue)?
    {
        claims::end(tx, &claim, Ending::Finished, None)?;
    }
    Ok(())
}

/// A status as an edit takes it: its number, and for one that finishes an issue also
/// when that was.
pub(crate) fn status_value(status: i64, finished_at: Option<Ms>) -> Value {
    match finished_at {
        None => json!(status),
        Some(at) => json!({ "status": status, "finished_at": at }),
    }
}

pub(crate) fn clean_prefix(prefix: &str) -> Result<String, CoreError> {
    let starts_with_letter = prefix.starts_with(|c: char| c.is_ascii_alphabetic());
    if !starts_with_letter
        || prefix.len() > PREFIX_LIMIT
        || !prefix.chars().all(|c| c.is_ascii_alphanumeric())
    {
        return Err(CoreError::Invalid(
            "Use 1 to 7 letters or digits for the issue ID prefix. Start with a letter.".into(),
        ));
    }
    Ok(prefix.to_ascii_uppercase())
}

fn insert_team(tx: &Tx, prefix: &str, name: &str) -> Result<i64, CoreError> {
    let prefix = clean_prefix(prefix)?;
    let name = readable_name(name)?;
    let holder: Option<(bool, bool)> = tx
        .conn
        .query_row(
            "SELECT trashed_at IS NOT NULL, emptied_at IS NOT NULL FROM teams WHERE prefix = ?1",
            [&prefix],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    if let Some(holder) = holder {
        let place = match holder {
            // The history still has the IDs of its issues.
            (_, true) => ", which was permanently removed",
            (true, _) => ", which is in Trash",
            _ => "",
        };
        return Err(CoreError::Invalid(format!(
            "The prefix \"{prefix}\" is already used by a team{place}."
        )));
    }
    tx.conn.execute(
        "INSERT INTO teams(prefix, name, proof_rules, next_number) VALUES(?1, ?2, ?3, ?4)",
        params![prefix, name, PROOF_RULES, first_number(tx, &prefix)?],
    )?;
    let id = tx.conn.last_insert_rowid();
    tx.event(
        "team.add",
        None,
        Value::Null,
        json!({ "team": id, "prefix": prefix, "name": name }),
    )?;
    Ok(id)
}

/// A team move records the status number. Its type at the time is the one
/// before its first later change, or today's type if there hasn't been one.
pub(crate) fn kind_at(event: &str, side: &str) -> String {
    format!(
        "(SELECT coalesce((
        SELECT change.before ->> '$.fields.type' FROM events change
        WHERE change.kind GLOB 'status.*' AND change.kind='status.type'
          AND change.after ->> 'status'=statuses.id AND change.id>{event}.id
        ORDER BY change.id LIMIT 1), statuses.kind)
        FROM statuses WHERE statuses.id={event}.{side} ->> 'status')"
    )
}

/// A move between teams need not change the kind of an issue's status.
pub(crate) fn status_moved() -> String {
    format!(
        "(events.kind='issue.status' OR events.kind='issue.team' AND {} IS NOT {})",
        kind_at("events", "before"),
        kind_at("events", "after")
    )
}

pub(crate) fn kind_before_move(conn: &Connection, event: i64) -> Result<String, CoreError> {
    let sql = format!(
        "SELECT {} FROM events WHERE id=?1",
        kind_at("events", "before")
    );
    Ok(conn
        .prepare_cached(&sql)?
        .query_row([event], |r| r.get(0))?)
}

pub(crate) fn same_type(
    conn: &Connection,
    status: i64,
    expected: &str,
) -> Result<Status, CoreError> {
    let status = status_numbered(conn, status)?;
    if status.kind != expected {
        return Err(CoreError::Invalid(
            "The status type has changed. Check the team’s statuses before moving the issue back."
                .into(),
        ));
    }
    Ok(status)
}
