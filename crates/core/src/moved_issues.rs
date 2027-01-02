//! Moving issues to another team. Each gets a number of the new team, and the ID it had
//! goes on meaning it: nothing else ever gets that number.

use std::collections::BTreeMap;

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::board::{above, place_before, top_of};
use crate::claims::{
    NEEDS_CHECK, end_by_a_move, end_in_another_team, ends_in_another_team, status_kind,
    team_prefix, was_shown,
};
use crate::edit::now;
use crate::edit_events::name_of;
use crate::edit_issue::set_proof_level;
use crate::inbox;
use crate::issues::{Found, find_issue, issue_name, proof_level, touch};
use crate::label_names::in_group;
use crate::labels::{
    Labels, On, Worn, one_shows, own_level, own_looks, owner_comes_along, put_on, take_off,
    those_that_show,
};
use crate::prefs::take_drafts_along;
use crate::retired::owned_by_somebody_here;
use crate::sizes::changed_at_once;
use crate::store::newest_event;
use crate::stuck::set_stuck;
use crate::teams::{finishes, first_status, status_numbered, team_id};
use crate::things::Thing;
use crate::undo::{Event, value_words};
use crate::undo_rules::events_of_step;
use crate::{
    Actor, ChangedSince, CoreError, Ctx, Field, Had, MovedIssue, MovedToTeam, Ms, Store, Tx, What,
};

impl Store {
    /// Moves issues to the team with this prefix, all of them or none, and says what each
    /// is called there and what stayed behind. One that is there already stays as it is
    /// and isn't in the answer. That also has the numbers of the events that can be taken
    /// back. Owner only.
    ///
    /// The claim on an issue ends if its agent may not work in that team. `had` says who had
    /// each of the issues when they were shown to the owner, by the IDs in `ids`. If an issue
    /// whose claim would end has somebody else by now, or the same agent with a later claim,
    /// nothing is moved, and the refusal says who has it, as for a move by hand.
    pub fn move_to_team(
        &self,
        ctx: &Ctx,
        ids: &[String],
        team: &str,
        had: &BTreeMap<String, Had>,
    ) -> Result<MovedToTeam, CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner moves an issue to another team. Leave a comment if it belongs \
                 there."
                    .into(),
            ));
        }
        changed_at_once(ids.len())?;
        self.write(ctx, "move_to_team", &(ids, team, had), |tx| {
            let since = newest_event(tx.conn)?;
            let team = team_id(tx.conn, team)?;
            let mut moved = Vec::new();
            for id in ids {
                // One that is named twice is there by the second time.
                let issue = find_issue(tx.conn, id)?;
                if issue.team != team {
                    let one = move_one(tx, &issue, team, had.get(id))
                        .map_err(|error| crate::edit::asked_as(error, &What::Issue(id.clone())))?;
                    moved.push(one);
                }
            }
            Ok(MovedToTeam {
                events: events_of_step(tx.conn, since)?,
                issues: moved,
            })
        })
    }
}

/// The IDs that an issue had in other teams.
pub(crate) fn old_ids(conn: &Connection, issue: i64) -> Result<Vec<String>, CoreError> {
    let mut statement = conn.prepare("SELECT old FROM issue_aliases WHERE issue_id = ?1")?;
    let ids = statement
        .query_map([issue], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(ids)
}

/// The number of the issue that had this ID once, as it is written everywhere.
pub(crate) fn once_called(conn: &Connection, id: &str) -> Result<Option<i64>, CoreError> {
    let sql = "SELECT issue_id FROM issue_aliases WHERE old = ?1";
    Ok(conn.query_row(sql, [id], |r| r.get(0)).optional()?)
}

/// The number that an issue gets in a team: the one that it had there before, or else the
/// team's next one. With the ID that they make.
fn number_in(tx: &Tx, issue: &Found, team: i64) -> Result<(i64, String), CoreError> {
    let sql = "SELECT prefix FROM teams WHERE id = ?1";
    let prefix: String = tx.conn.query_row(sql, [team], |r| r.get(0))?;
    for old in old_ids(tx.conn, issue.id)? {
        let number = old.strip_prefix(&format!("{prefix}-")).map(str::parse);
        if let Some(Ok(number)) = number {
            tx.conn
                .execute("DELETE FROM issue_aliases WHERE old = ?1", [&old])?;
            return Ok((number, old));
        }
    }
    let number: i64 = tx.conn.query_row(
        "UPDATE teams SET next_number = next_number + 1 WHERE id = ?1
         RETURNING next_number - 1",
        [team],
        |r| r.get(0),
    )?;
    Ok((number, format!("{prefix}-{number}")))
}

pub(crate) fn move_one(
    tx: &Tx,
    issue: &Found,
    team: i64,
    had: Option<&Had>,
) -> Result<MovedIssue, CoreError> {
    // Before anything is written: the owner ends no claim that they weren't shown.
    if let Some(claim) = ends_in_another_team(tx.conn, issue.id, team)? {
        was_shown(tx.conn, &claim, had)?;
    }
    let (number, id) = number_in(tx, issue, team)?;
    // Before the move: whoever loses it began under the old ID.
    end_in_another_team(tx, issue, team, &id)?;

    let (kind, left_project, finished_at, status_since): (String, Option<String>, Option<Ms>, Ms) =
        tx.conn.query_row(
            "SELECT statuses.kind, projects.name, finished_at, status_since
             FROM issues JOIN statuses ON statuses.id = status_id
             LEFT JOIN projects ON projects.id = project_id WHERE issues.id = ?1",
            [issue.id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )?;
    let there = first_status(tx.conn, team, &kind)?;
    let labels = take_labels(tx, issue, team)?;
    let place = Place {
        team,
        number,
        id: &id,
        status: there.id,
        // It is of the same kind, so nothing was finished by this or opened again.
        finished_at,
        status_since,
        order: top_of(tx.conn, there.id)?,
        project: None,
        milestone: Thing::find(tx.conn, &What::Issue(issue.name.clone()))?
            .column(tx.conn, "milestone_id")?
            .as_i64(),
        cycle: None,
    };
    put_there(tx, issue, &place, [&labels.before, &labels.after])?;
    if kind == NEEDS_CHECK {
        check_after_move(tx, issue.id, &kind)?;
    }
    Ok(MovedIssue {
        from: issue.name.clone(),
        to: id,
        left_project,
        left_labels: labels.left,
        hidden_status: there.hidden.then_some(there.name),
    })
}

/// Where an issue goes.
struct Place<'a> {
    team: i64,
    /// Its number in that team, and the ID that they make.
    number: i64,
    id: &'a str,
    status: i64,
    finished_at: Option<Ms>,
    status_since: Ms,
    order: f64,
    project: Option<i64>,
    /// It shows again once the issue is back in the project of that one.
    milestone: Option<i64>,
    cycle: Option<i64>,
}

/// The status can stay the same while the new team lets agents check the work.
fn check_after_move(tx: &Tx, issue: i64, kind: &str) -> Result<(), CoreError> {
    if kind != NEEDS_CHECK
        || !crate::proof::only_the_owner_checks(tx, issue, &proof_level(tx.conn, issue)?)?
    {
        inbox::check_is_over(tx, issue)?;
    }
    Ok(())
}

/// Puts an issue there, and says so in the history. Its labels are changed already: those
/// that it had and those that it has.
fn put_there(tx: &Tx, issue: &Found, to: &Place, [had, has]: [&[i64]; 2]) -> Result<(), CoreError> {
    let (status, order, project, finished_at, since, cycle, milestone) =
        tx.conn.query_row(
            "SELECT status_id, board_order, project_id, finished_at, status_since, cycle_id, milestone_id FROM issues WHERE id = ?1",
            [issue.id],
            |r| Ok((
                r.get::<_, i64>(0)?, r.get::<_, f64>(1)?, r.get::<_, Option<i64>>(2)?,
                r.get::<_, Option<Ms>>(3)?, r.get::<_, Ms>(4)?, r.get::<_, Option<i64>>(5)?,
                r.get::<_, Option<i64>>(6)?,
            )),
        )?;
    let was_below = above(tx.conn, issue.id)?;
    // That stays as it is. It says what the label for the owner's own look had brought.
    let own_level = own_level(tx.conn, issue.id)?;
    let prior = crate::reviews::before_move(tx, issue.id)?;
    tx.conn.execute(
        "UPDATE issues SET team_id = ?1, number = ?2, status_id = ?3, board_order = ?4,
             project_id = ?5, finished_at = ?6, status_since = ?8, cycle_id = ?9, milestone_id = ?10 WHERE id = ?7",
        params![
            to.team,
            to.number,
            to.status,
            to.order,
            to.project,
            to.finished_at,
            issue.id,
            to.status_since,
            to.cycle,
            to.milestone
        ],
    )?;
    crate::reviews::keep(tx, issue.id, prior)?;
    tx.conn.execute(
        "INSERT INTO issue_aliases(old, issue_id) VALUES(?1, ?2)",
        params![issue.name, issue.id],
    )?;
    crate::pulls::issue_link_changed(tx, issue.id)?;
    crate::search::refresh_issue(tx.conn, issue.id)?;
    touch(tx, issue.id)?;
    // What the owner has begun to write for it goes along, there and back.
    take_drafts_along(tx, &issue.name, to.id)?;
    // All that is needed to put it back.
    tx.event(
        "issue.team",
        Some(issue.id),
        json!({
            "issue": issue.name, "team": issue.team, "status": status,
            "finished_at": finished_at, "status_since": since, "order": order,
            "above": was_below, "project": project, "milestone": milestone, "cycle": cycle, "labels": had, "own_level": own_level,
        }),
        json!({
            "issue": to.id, "team": to.team, "status": to.status,
            "finished_at": to.finished_at, "status_since": to.status_since, "order": to.order,
            "above": above(tx.conn, issue.id)?, "project": to.project, "milestone": to.milestone, "cycle": to.cycle, "labels": has,
            "own_level": own_level,
        }),
    )
}

// ---- And back ----

/// An issue that went back to the team that it came from.
pub(crate) struct Moving {
    /// The event that this took back.
    pub event: i64,
    pub moved: MovedIssue,
    /// What had been changed since then. Who did it isn't looked up yet.
    pub over: Vec<ChangedSince>,
}

/// Takes back a move to another team: its number, status, place, project and labels are
/// those that it had there.
pub(crate) fn move_back(tx: &Tx, event: &Event) -> Result<Moving, CoreError> {
    let conn = tx.conn;
    let issue = find_issue(conn, &issue_name(conn, event.issue.unwrap_or_default())?)?;
    let (then, since) = (&event.before, &event.after);
    let team = then["team"].as_i64().unwrap_or_default();
    let prefix = team_prefix(conn, team)?;
    if issue.team == team {
        return Err(CoreError::Invalid(format!(
            "{} is in the team {prefix} again already. What it lost on the way, such as its \
             project, has to be set by hand.",
            issue.name
        )));
    }
    // Refused if it is in the trash.
    Thing::find(conn, &What::Team(prefix))?;
    let cycle = then["cycle"].as_i64();
    if let Some(id) = cycle {
        crate::cycles::check(tx, Some(team), id, Some(issue.id))?;
    }
    let project = then["project"].as_i64();
    if let Some(project) = project {
        Thing::find(conn, &What::Project(project))?;
    }
    let status = then["status"].as_i64().unwrap_or_default();
    let expected = crate::teams::kind_before_move(conn, event.id)?;
    let status = status_numbered(conn, status)?;
    crate::teams::same_type(&status, &expected)?;
    let mut over = changed_there(conn, &issue, then, since)?;

    let (number, id) = number_in(tx, &issue, team)?;
    // Whoever had it before it was moved had it in that team.
    if !had_since_before(conn, issue.id, event.id)? {
        end_in_another_team(tx, &issue, team, &id)?;
    }
    end_by_a_move(tx, issue.id, &status)?;
    let kind = status_kind(conn, issue.id)?;
    if finishes(&kind) && !finishes(&status.kind) {
        owned_by_somebody_here(tx, issue.id)?;
    }
    // Whoever finished it once more in the other team did that at another time, and nobody is
    // asked about it. So that stays, unless the owner is asked about its status.
    let is_asked = over.iter().any(|one| one.field == Some(Field::Status));
    let can_stay = !is_asked && kind == status.kind;
    let (finished, since): (Option<Ms>, Ms) = conn.query_row(
        "SELECT finished_at, status_since FROM issues WHERE id = ?1",
        [issue.id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let finished_at = finishes(&status.kind).then(|| {
        let at = if can_stay && finished != event.after["finished_at"].as_i64() {
            finished
        } else {
            then["finished_at"].as_i64().or(finished)
        };
        at.unwrap_or(tx.now)
    });
    let status_since = if can_stay
        && event.after["status_since"]
            .as_i64()
            .is_some_and(|at| at != since)
    {
        since
    } else {
        then["status_since"].as_i64().unwrap_or(tx.now)
    };
    let order = then["order"].as_f64().unwrap_or_default();
    // One that was removed for good meanwhile stays away. A move from before this was noted left it as it was.
    let milestone: Option<i64> = conn.query_row(
        "SELECT iif(?2, (SELECT id FROM milestones WHERE id = ?3 AND emptied_at IS NULL), milestone_id)
         FROM issues WHERE id = ?1",
        params![issue.id, then.get("milestone").is_some(), then["milestone"].as_i64()],
        |r| r.get(0),
    )?;
    let place = Place {
        team,
        number,
        id: &id,
        status: status.id,
        finished_at,
        status_since,
        order: place_before(tx, issue.id, event.id, status.id, order)?,
        project,
        milestone,
        cycle,
    };
    let had = numbers(&then["labels"]);
    let looks = own_looks(conn, issue.id)?;
    let labels = put_back_labels(tx, &issue, team, &had)?;
    let level = level_of_the_label(conn, issue.id, &looks, event)?;
    if let Some([now, back]) = &level {
        let words = |level| value_words(conn, Field::ProofLevel, level);
        over.push(ChangedSince {
            what: issue.name.clone(),
            field: Some(Field::ProofLevel),
            called: Field::ProofLevel.called().into(),
            now: words(now)?,
            back: words(back)?,
            by: None,
            at: None,
            also: None,
        });
    }
    if finishes(&status.kind) {
        // A finished issue isn't stuck. That has an event of its own, so that whoever takes this
        // back has the reason again. It comes first, because on the way there the issue has to
        // be open again before it can be stuck.
        set_stuck(tx, issue.id, None)?;
    }
    put_there(tx, &issue, &place, [&labels.before, &labels.after])?;
    // In an event of its own, so that whoever takes this back has the other level again.
    if let Some([_, back]) = &level {
        set_proof_level(tx, issue.id, back)?;
    }
    if kind == NEEDS_CHECK {
        check_after_move(tx, issue.id, &status.kind)?;
    }
    Ok(Moving {
        event: event.id,
        moved: MovedIssue {
            from: issue.name,
            to: id,
            left_project: None,
            left_labels: labels.left,
            hidden_status: None,
        },
        over,
    })
}

/// What becomes of an issue's own level when the label for the owner's own look has just come
/// back with a move, or gone: the one that it has, and the one that it gets. Nothing if it stays.
/// `had` are the ones that it had until now. If they were all in the trash, nobody saw one, so the
/// first one that shows counts as one that comes.
fn level_of_the_label(
    conn: &Connection,
    issue: i64,
    had: &[Worn],
    event: &Event,
) -> Result<Option<[Value; 2]>, CoreError> {
    let has = own_looks(conn, issue)?;
    let shows_again = !one_shows(had) && one_shows(&has);
    let now = json!(own_level(conn, issue)?);
    let back = match (!had.is_empty() && !shows_again, !has.is_empty()) {
        (false, true) if owner_comes_along(conn, issue, event, &has)? => json!("owner"),
        // It came with the label, or the issue would have had it then.
        (true, false) if now == "owner" => match event.before.get("own_level") {
            Some(level) => level.clone(),
            None => return Ok(None),
        },
        _ => return Ok(None),
    };
    Ok((now != back).then_some([now, back]))
}

/// Whether somebody has an issue who had it when this event happened.
fn had_since_before(conn: &Connection, issue: i64, event: i64) -> Result<bool, CoreError> {
    let sql = "SELECT EXISTS(SELECT 1 FROM claims
                   WHERE issue_id = ?1 AND ended_at IS NULL AND after_event < ?2)";
    Ok(conn.query_row(sql, [issue, event], |r| r.get(0))?)
}

fn numbers(list: &Value) -> Vec<i64> {
    let each = list.as_array().into_iter().flatten();
    each.filter_map(Value::as_i64).collect()
}

/// What somebody has changed on an issue since it went to another team, and what going
/// back would write over.
fn changed_there(
    conn: &Connection,
    issue: &Found,
    then: &Value,
    since: &Value,
) -> Result<Vec<ChangedSince>, CoreError> {
    let one = |field: Option<Field>, called: &str, now, back| ChangedSince {
        what: issue.name.clone(),
        field,
        called: called.into(),
        now,
        back,
        by: None,
        at: None,
        also: None,
    };
    if since["team"] != json!(issue.team) {
        let team = |team: &Value| team_prefix(conn, team.as_i64().unwrap_or_default());
        let (now, back) = (team_prefix(conn, issue.team)?, team(&then["team"])?);
        return Ok(vec![one(None, "team", Some(now), Some(back))]);
    }
    let its = Thing::find(conn, &What::Issue(issue.name.clone()))?;
    let back = status_numbered(conn, then["status"].as_i64().unwrap_or_default())?;
    // Going back would make something else of it: open, or finished in another way.
    let turns = status_kind(conn, issue.id)? != back.kind;
    let mut over = Vec::new();
    for field in [
        Field::Status,
        Field::Project,
        Field::Milestone,
        Field::Cycle,
        Field::Labels,
    ] {
        let name = name_of(field);
        let now = match field {
            // That of another project doesn't show, and would be lost all the same.
            Field::Milestone if since.get(&name).is_none() => continue,
            Field::Milestone => its.column(conn, "milestone_id")?,
            _ => now(conn, &its, field)?,
        };
        // A finished one has the time beside it.
        let is = now.get("status").unwrap_or(&now);
        let was = match field {
            // Only those that show are asked for.
            Field::Labels => json!(those_that_show(conn, &numbers(&since[&name]))?),
            _ => since[&name].clone(),
        };
        // Somebody gave it the same status once more, at another time. A move from before the
        // history kept that time can't say so.
        let once_more = turns
            && field == Field::Status
            && since
                .get("finished_at")
                .is_some_and(|at| at.as_i64() != now["finished_at"].as_i64());
        if *is != was || once_more {
            let words = |value: &Value| value_words(conn, field, value);
            let (now, back) = (words(&now)?, words(&then[&name])?);
            over.push(one(Some(field), field.called(), now, back));
        }
    }
    Ok(over)
}

/// What became of an issue's labels.
struct Taken {
    /// Their numbers, in the order in which they were put on.
    before: Vec<i64>,
    after: Vec<i64>,
    /// Those that stayed behind, as they are shown.
    left: Vec<String>,
}

/// Gives an issue the labels of its new team that are like the ones it has. Those for
/// every team stay. Of a group with one label at most, the one that was put on last comes
/// along.
fn take_labels(tx: &Tx, issue: &Found, team: i64) -> Result<Taken, CoreError> {
    let on = On::Issue(issue.id);
    let has = Labels::on(tx.conn, on, issue.team)?.worn;
    let mut theirs = Labels::of_team(tx.conn, team)?;
    let mut comes: Vec<(i64, &Worn)> = Vec::new();
    let mut left = Vec::new();
    for worn in has.iter().rev() {
        let like = match worn.everywhere {
            true => Some(worn.id),
            // A rule goes by this one, so it is made if the team has none like it.
            false if worn.shows && worn.is_own_look() => Some(theirs.own_look(tx, team)?),
            false => theirs.known.get(&worn.key).copied().filter(|_| worn.shows),
        };
        // A label in the trash takes no visible label's place, in either order.
        if worn.shows
            && comes
                .iter()
                .any(|(_, other)| other.shows && other.key == worn.key)
        {
            continue;
        }
        let mut others = comes.iter().filter(|(_, other)| other.shows);
        let no_room =
            theirs.one_at_most(&worn.key) && others.any(|(_, other)| other.key.0 == worn.key.0);
        match like {
            Some(id) if !(worn.shows && no_room) => comes.push((id, worn)),
            _ if worn.shows => left.push(shown_label(tx.conn, worn.id)?),
            _ => {}
        }
    }
    comes.reverse();
    left.reverse();
    for worn in &has {
        take_off(tx.conn, on, worn.id)?;
    }
    for (label, _) in &comes {
        put_on(tx.conn, on, *label)?;
    }
    Ok(Taken {
        before: has.iter().map(|worn| worn.id).collect(),
        after: comes.iter().map(|(label, _)| *label).collect(),
        left,
    })
}

/// Gives an issue exactly the labels that it had in a team. Of a group that allows only one
/// by now, it is the one that was put on last.
fn put_back_labels(tx: &Tx, issue: &Found, team: i64, had: &[i64]) -> Result<Taken, CoreError> {
    let on = On::Issue(issue.id);
    let before: Vec<i64> = Labels::on(tx.conn, on, issue.team)?
        .worn
        .iter()
        .map(|worn| worn.id)
        .collect();
    for label in &before {
        take_off(tx.conn, on, *label)?;
    }
    let theirs = Labels::of_team(tx.conn, team)?;
    let (after, no_room) = theirs.with_room_for(had);
    for label in &after {
        put_on(tx.conn, on, *label)?;
    }
    let left = no_room.iter().map(|label| shown_label(tx.conn, *label));
    Ok(Taken {
        left: left.collect::<Result<_, _>>()?,
        before,
        after,
    })
}

fn shown_label(conn: &Connection, label: i64) -> Result<String, CoreError> {
    let sql = "SELECT grp, name FROM labels WHERE id = ?1";
    let (group, name): (Option<String>, String) =
        conn.query_row(sql, [label], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(in_group(group.as_deref(), &name))
}
