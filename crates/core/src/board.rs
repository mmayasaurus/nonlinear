//! Which status an issue is in and where it stands in that column, when somebody says
//! so by hand.

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::claims;
use crate::edit_events::Said;
use crate::edit_issue::set_proof_level;
use crate::issues::{find_issue, issue_name, proof_level};
use crate::store::{SYSTEM, newest_event};
use crate::teams::{Status, Way, finishes, put_in, status_to_choose};
use crate::undo_rules::events_of_step;
use crate::{Actor, CoreError, Ctx, Field, Had, Store, Tx, What};

impl Store {
    /// Puts an issue into the column of a status, right below the issue `after`, or at
    /// the top. This is what dragging a card does. `from` is the status in which the asker
    /// saw it: if somebody has moved it on since then, nothing happens. Gives back what
    /// `edit` does. Owner only.
    ///
    /// `had` is who had the issue when the asker saw it, or nobody. If the move would end
    /// the claim of somebody else, nothing happens either, and the refusal says who has it.
    pub fn place(
        &self,
        ctx: &Ctx,
        id: &str,
        from: i64,
        status: i64,
        after: Option<&str>,
        had: Option<&Had>,
    ) -> Result<Vec<i64>, CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner puts issues in order. Set the priority, or leave a comment.".into(),
            ));
        }
        self.write(ctx, "place", &(id, from, status, after, had), |tx| {
            let since = newest_event(tx.conn)?;
            let issue = find_issue(tx.conn, id)?;
            let now = status_of(tx.conn, issue.id)?;
            let moved = |name: &str, now: i64| CoreError::Changed {
                what: name.to_owned(),
                field: Field::Status,
                now: json!(now),
                asked: Some(What::Issue(id.to_owned())),
            };
            if now != from {
                return Err(moved(&issue.name, now));
            }
            let to = status_to_choose(tx.conn, &issue, status)?;
            claims::as_it_was_shown(tx.conn, issue.id, &to, had)
                .map_err(|error| crate::edit::asked_as(error, &What::Issue(id.to_owned())))?;
            let after = after.map(|id| find_issue(tx.conn, id)).transpose()?;
            if let Some(after) = &after {
                if after.id == issue.id {
                    return Err(CoreError::Invalid(format!(
                        "{} can't stand below itself.",
                        issue.name
                    )));
                }
                let there = status_of(tx.conn, after.id)?;
                // Somebody moved it while the card was on its way.
                if there != to.id {
                    return Err(moved(&after.name, there));
                }
            }
            let below = after.map(|after| after.id);
            let Some(order) = room_below(tx, to.id, issue.id, below)? else {
                // It stands there already.
                return Ok(Vec::new());
            };
            if now == to.id {
                set_order(tx, issue.id, order)?;
            } else {
                let way = Way {
                    order: Some(order),
                    ..Way::default()
                };
                by_hand(tx, issue.id, &to, way)?;
            }
            events_of_step(tx.conn, since)
        })
    }
}

fn status_of(conn: &Connection, issue: i64) -> Result<i64, CoreError> {
    let sql = "SELECT status_id FROM issues WHERE id = ?1";
    Ok(conn.query_row(sql, [issue], |r| r.get(0))?)
}

/// The place at the top of a status's column. Every issue that gets this status goes
/// there, whatever gave it that, unless somebody said where it should stand.
pub(crate) fn top_of(conn: &Connection, status: i64) -> Result<f64, CoreError> {
    let sql = "SELECT coalesce(min(board_order) - 1, 0) FROM issues WHERE status_id = ?1";
    Ok(conn.query_row(sql, [status], |r| r.get(0))?)
}

/// Gives an issue another status because somebody says so, and not because of what was
/// done on it. This ends its claim, unless it is still being worked on there.
pub(crate) fn by_hand(tx: &Tx, issue: i64, to: &Status, way: Way) -> Result<(), CoreError> {
    if status_of(tx.conn, issue)? == to.id {
        return Ok(());
    }
    // Before the move, so that ending the claim can't move it again.
    claims::end_by_a_move(tx, issue, to)?;
    // Only a move by hand back to open work counts as a failed check.
    let sent_back = !way.back
        && !finishes(&to.kind)
        && to.kind != claims::NEEDS_CHECK
        && claims::status_kind(tx.conn, issue)? == claims::NEEDS_CHECK;
    put_in(tx, issue, to, way)?;
    if sent_back && proof_level(tx.conn, issue)? == "checks" {
        set_proof_level(tx, issue, &json!("agent"))?;
    }
    Ok(())
}

/// The card right above an issue in its column. The history says it beside each place: a
/// place is a number, and those mean nothing any more once the column is numbered anew.
pub(crate) fn above(conn: &Connection, issue: i64) -> Result<Option<i64>, CoreError> {
    let sql = "SELECT other.id FROM issues one JOIN issues other ON other.status_id = one.status_id
               WHERE one.id = ?1 AND (other.board_order, other.id) < (one.board_order, one.id)
               ORDER BY other.board_order DESC, other.id DESC LIMIT 1";
    Ok(conn.query_row(sql, [issue], |r| r.get(0)).optional()?)
}

/// Where in its column an issue stands, for a sentence.
pub(crate) fn place_in_words(conn: &Connection, issue: i64) -> Result<String, CoreError> {
    let sql = "SELECT other.id FROM issues one JOIN issues other ON other.status_id = one.status_id
               WHERE one.id = ?1 AND other.trashed_at IS NULL
                 AND (other.board_order, other.id) < (one.board_order, one.id)
               ORDER BY other.board_order DESC, other.id DESC LIMIT 1";
    let above: Option<i64> = conn.query_row(sql, [issue], |r| r.get(0)).optional()?;
    Ok(match above {
        Some(above) => format!("below {}", issue_name(conn, above)?),
        None => "at the top".into(),
    })
}

/// Whether a column was numbered anew after one event and before another, or before now.
/// Then the numbers from before and from after say nothing to each other.
fn numbered_anew(
    conn: &Connection,
    status: i64,
    after: i64,
    before: Option<i64>,
) -> Result<bool, CoreError> {
    let sql = "SELECT EXISTS(SELECT 1 FROM events WHERE kind = 'board.renumber' AND id > ?1
                   AND (?2 IS NULL OR id < ?2) AND after ->> 'status' = ?3)";
    Ok(conn.query_row(sql, params![after, before, status], |r| r.get(0))?)
}

/// Whether an issue still stands where an event put it. `order` is the number that it got
/// there.
pub(crate) fn stands_there(
    conn: &Connection,
    issue: i64,
    event: i64,
    order: f64,
) -> Result<bool, CoreError> {
    let (now, status): (f64, i64) = conn.query_row(
        "SELECT board_order, status_id FROM issues WHERE id = ?1",
        [issue],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let (column, below): (Option<i64>, Option<i64>) = conn.query_row(
        "SELECT after ->> 'column', after ->> 'above' FROM events WHERE id = ?1",
        [event],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if column != Some(status) {
        return Ok(false);
    }
    if !numbered_anew(conn, status, event, None)? {
        return Ok(now == order);
    }
    // What gave it its place: this event, or one that came later. A move to another team
    // has the number beside the fields.
    let (last, place): (i64, f64) = conn.query_row(
        "SELECT id, coalesce(after -> 'fields' ->> 'order', after ->> 'order') AS place
         FROM events WHERE issue_id = ?1 AND place IS NOT NULL ORDER BY id DESC LIMIT 1",
        [issue],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if !numbered_anew(conn, status, event, Some(last))? {
        // Nobody put it anywhere else, or it was brought back here.
        return Ok(place == order);
    }
    Ok(above(conn, issue)? == below)
}

/// The place that an issue goes back to if this event is taken back: the number that it had
/// in that column, or if the column was numbered anew since, the place below the card that
/// it stood below. If that one is somewhere else by now, it is the top.
pub(crate) fn place_before(
    tx: &Tx,
    issue: i64,
    event: i64,
    status: i64,
    order: f64,
) -> Result<f64, CoreError> {
    if !numbered_anew(tx.conn, status, event, None)? {
        return Ok(order);
    }
    let sql = "SELECT before ->> 'above' FROM events WHERE id = ?1";
    let above = tx.conn.query_row(sql, [event], |r| r.get(0))?;
    match room_below(tx, status, issue, above)? {
        Some(order) => Ok(order),
        None => {
            let sql = "SELECT board_order FROM issues WHERE id = ?1";
            Ok(tx.conn.query_row(sql, [issue], |r| r.get(0))?)
        }
    }
}

/// Puts an issue at exactly this place in its column.
pub(crate) fn set_order(tx: &Tx, issue: i64, order: f64) -> Result<(), CoreError> {
    let sql = "SELECT board_order FROM issues WHERE id = ?1";
    let before: f64 = tx.conn.query_row(sql, [issue], |r| r.get(0))?;
    if before == order {
        return Ok(());
    }
    let column = json!(status_of(tx.conn, issue)?);
    let was_below = above(tx.conn, issue)?;
    // `updated_at` stays: nothing about the issue itself is new.
    tx.conn.execute(
        "UPDATE issues SET board_order = ?1 WHERE id = ?2",
        params![order, issue],
    )?;
    Said::of_issue(issue)
        .note("column", column.clone(), column)
        .note("above", json!(was_below), json!(above(tx.conn, issue)?))
        .field(Field::Order, json!(before), json!(order))
        .save(tx, "issue.order")
}

/// The number that puts an issue right below another one in a column, or at its top, also
/// if the other one isn't in that column.
/// Nothing if it stands there already. If there is no number left between the two, the
/// column is numbered anew first.
fn room_below(
    tx: &Tx,
    status: i64,
    issue: i64,
    after: Option<i64>,
) -> Result<Option<f64>, CoreError> {
    match look_below(tx.conn, status, issue, after)? {
        Room::Here => Ok(None),
        Room::At(order) => Ok(Some(order)),
        Room::None => {
            number_anew(tx, status)?;
            match look_below(tx.conn, status, issue, after)? {
                Room::Here => Ok(None),
                Room::At(order) => Ok(Some(order)),
                Room::None => Err(CoreError::Internal(format!(
                    "There is no room below {} in its column, so nothing was saved. This is a \
                     bug in Nonlinear.",
                    after.map_or(Ok("nothing".into()), |id| issue_name(tx.conn, id))?
                ))),
            }
        }
    }
}

enum Room {
    /// The issue stands there already.
    Here,
    At(f64),
    None,
}

fn look_below(
    conn: &Connection,
    status: i64,
    issue: i64,
    after: Option<i64>,
) -> Result<Room, CoreError> {
    let place = |id: i64| -> Result<Option<f64>, CoreError> {
        let sql = "SELECT board_order FROM issues WHERE id = ?1 AND status_id = ?2";
        Ok(conn.query_row(sql, [id, status], |r| r.get(0)).optional()?)
    };
    let mine = place(issue)?;
    let above = after.map(place).transpose()?.flatten();
    // The first of the others that doesn't stand above it. Those in the trash count
    // too: they come back to where they were.
    let below: Option<f64> = conn.query_row(
        "SELECT min(board_order) FROM issues
         WHERE status_id = ?1 AND id <> ?2 AND id IS NOT ?3 AND (?4 IS NULL OR board_order >= ?4)",
        params![status, issue, after, above],
        |r| r.get(0),
    )?;
    let is_below = |order: f64| above.is_none_or(|above| above < order);
    let is_above = |order: f64| below.is_none_or(|below| order < below);
    if mine.is_some_and(|mine| is_below(mine) && is_above(mine)) {
        return Ok(Room::Here);
    }
    let order = match (above, below) {
        (None, None) => 0.0,
        (None, Some(below)) => below - 1.0,
        (Some(above), None) => above + 1.0,
        (Some(above), Some(below)) => f64::midpoint(above, below),
    };
    // Between two numbers that are next to each other there is no third.
    Ok(if is_below(order) && is_above(order) {
        Room::At(order)
    } else {
        Room::None
    })
}

/// Numbers a column anew, in the order it has. That is Nonlinear's own doing, and one
/// event for all of its issues.
fn number_anew(tx: &Tx, status: i64) -> Result<(), CoreError> {
    let tx = Tx {
        ctx: &SYSTEM,
        ..*tx
    };
    tx.conn.execute(
        "UPDATE issues SET board_order = anew.place
         FROM (SELECT id, row_number() OVER (ORDER BY board_order, id) AS place
               FROM issues WHERE status_id = ?1) anew
         WHERE issues.id = anew.id",
        [status],
    )?;
    tx.event(
        "board.renumber",
        None,
        Value::Null,
        json!({ "status": status }),
    )
}
