//! Moving issues to another team. Each gets a number of the new team, and the ID it had
//! goes on meaning it: nothing else ever gets that number.

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::json;

use crate::board::{above, top_of};
use crate::claims::end_in_another_team;
use crate::issues::{Found, find_issue, touch};
use crate::label_names::in_group;
use crate::labels::{Labels, On, Worn, put_on, take_off};
use crate::prefs::take_drafts_along;
use crate::sizes::changed_at_once;
use crate::teams::{first_status, team_id};
use crate::{Actor, CoreError, Ctx, MovedIssue, Store, Tx};

impl Store {
    /// Moves issues to the team with this prefix, all of them or none, and says what each
    /// is called there and what stayed behind. One that is there already stays as it is
    /// and isn't in the answer. Owner only.
    pub fn move_to_team(
        &self,
        ctx: &Ctx,
        ids: &[String],
        team: &str,
    ) -> Result<Vec<MovedIssue>, CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner moves an issue to another team. Leave a comment if it belongs \
                 there."
                    .into(),
            ));
        }
        changed_at_once(ids.len())?;
        self.write(ctx, "move_to_team", &(ids, team), |tx| {
            let team = team_id(tx.conn, team)?;
            let mut moved = Vec::new();
            for id in ids {
                // One that is named twice is there by the second time.
                let issue = find_issue(tx.conn, id)?;
                if issue.team != team {
                    moved.push(move_one(tx, &issue, team)?);
                }
            }
            Ok(moved)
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

fn move_one(tx: &Tx, issue: &Found, team: i64) -> Result<MovedIssue, CoreError> {
    let (number, id) = number_in(tx, issue, team)?;
    // Before the move: whoever loses it began under the old ID.
    end_in_another_team(tx, issue, team, &id)?;

    let (kind, status, order, project, left_project): (
        String,
        i64,
        f64,
        Option<i64>,
        Option<String>,
    ) = tx.conn.query_row(
        "SELECT statuses.kind, status_id, board_order, project_id, projects.name
         FROM issues JOIN statuses ON statuses.id = status_id
         LEFT JOIN projects ON projects.id = project_id WHERE issues.id = ?1",
        [issue.id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
    )?;
    let there = first_status(tx.conn, team, &kind)?;
    let new_status = there.id;
    let new_order = top_of(tx.conn, new_status)?;
    let labels = take_labels(tx, issue, team)?;
    let was_below = above(tx.conn, issue.id)?;
    tx.conn.execute(
        "UPDATE issues SET team_id = ?1, number = ?2, status_id = ?3, board_order = ?4,
             project_id = NULL WHERE id = ?5",
        params![team, number, new_status, new_order, issue.id],
    )?;
    tx.conn.execute(
        "INSERT INTO issue_aliases(old, issue_id) VALUES(?1, ?2)",
        params![issue.name, issue.id],
    )?;
    touch(tx, issue.id)?;
    take_drafts_along(tx, &issue.name, &id)?;
    // All that is needed to put it back.
    tx.event(
        "issue.team",
        Some(issue.id),
        json!({
            "issue": issue.name, "team": issue.team, "status": status, "order": order,
            "above": was_below, "project": project, "labels": labels.before,
        }),
        json!({
            "issue": id, "team": team, "status": new_status, "order": new_order,
            "above": above(tx.conn, issue.id)?, "project": null, "labels": labels.after,
        }),
    )?;
    Ok(MovedIssue {
        from: issue.name.clone(),
        to: id,
        left_project,
        left_labels: labels.left,
        hidden_status: there.hidden.then_some(there.name),
    })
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
        if comes.iter().any(|(_, other)| other.key == worn.key) {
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

fn shown_label(conn: &Connection, label: i64) -> Result<String, CoreError> {
    let sql = "SELECT grp, name FROM labels WHERE id = ?1";
    let (group, name): (Option<String>, String) =
        conn.query_row(sql, [label], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(in_group(group.as_deref(), &name))
}
