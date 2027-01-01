//! Changing one issue and its relations together.

use nonlinear_wire::{Change, Edit, Field, What};
use serde_json::{Value, json};

use crate::edit::{Purpose, edit_in};
use crate::issues::{clean_area, outside_area, outside_label, touch};
use crate::label_names::parse_label;
use crate::labels::Labels;
use crate::relations::{RELATIONS, set_relations};
use crate::sizes::changed_at_once;
use crate::store::newest_event;
use crate::undo_rules::{Way, way};
use crate::{CoreError, Ctx, Store, Tx};

impl Store {
    /// Changes fields and relations of an issue as one step. Gives back the
    /// events in this issue's history that can take it back, none if nothing changed.
    ///
    /// Each pair gives the IDs to add and remove, for blockers, related issues and duplicates in that order.
    /// Whoever asks has to be allowed to change this issue. For the ones that block it,
    /// nothing is needed: it is this one that is held up.
    pub fn edit_issue(
        &self,
        ctx: &Ctx,
        id: &str,
        changes: &[Change],
        links: [(&[String], &[String]); 3],
        outside: bool,
    ) -> Result<Vec<i64>, CoreError> {
        let mut edits = [Edit {
            what: What::Issue(id.into()),
            changes: changes.to_vec(),
        }];
        self.write(ctx, "edit", &(id, changes, links, outside), |tx| {
            // All of it together, as for other edits.
            changed_at_once(
                changes.len()
                    + links
                        .iter()
                        .map(|(on, off)| on.len() + off.len())
                        .sum::<usize>(),
            )?;
            let since = newest_event(tx.conn)?;
            let issue = crate::access::find_to_change(tx, id)?;
            // A project role can change the order or labels alone. It never
            // gives extra rights to change an issue's links or mark its text.
            if outside || links.iter().any(|(on, off)| !on.is_empty() || !off.is_empty()) {
                crate::access::may_change(tx, &issue)?;
            }
            if outside {
                if !changes
                    .iter()
                    .any(|change| matches!(change.field, Field::Title | Field::Description))
                {
                    return Err(CoreError::Invalid(
                        "Say which title or description came from outside.".into(),
                    ));
                }
                for change in &mut edits[0].changes {
                    match change.field {
                        Field::Area => {
                            if let Some(area) = clean_area(change.to.as_str())? {
                                change.to = json!(outside_area(tx.conn, issue.team, area)?);
                            }
                        }
                        Field::Labels => {
                            if let Some(add) = change.to["add"].as_array() {
                                let labels = Labels::of_team(tx.conn, issue.team)?;
                                for name in add.iter().filter_map(|v| v.as_str()) {
                                    outside_label(&labels, &parse_label(name)?)?;
                                }
                            }
                        }
                        _ => {}
                    }
                }
            }
            edit_in(tx, &edits, Purpose::Change)?;
            let marked = outside && set_outside(tx, issue.id, true, changes)?;
            for (kind, (on, off)) in RELATIONS.into_iter().zip(links) {
                set_relations(tx, &issue, kind, on, off)?;
            }
            // Each link also has a line on the other issue. A claim that ended
            // with this edit has a line here but can't take the edit back.
            let mut statement = tx.conn.prepare(
                "SELECT id, kind FROM events WHERE id > ?1 AND issue_id = ?2 ORDER BY id",
            )?;
            let mut rows = statement.query([since, issue.id])?;
            let mut events = Vec::new();
            while let Some(row) = rows.next()? {
                if !matches!(way(&row.get::<_, String>(1)?), Way::None | Way::Never) {
                    events.push(row.get(0)?);
                }
            }
            // A second field can need its own warning even if no value changed.
            if outside
                && !marked
                && (!events.is_empty() || needs_confirmation(tx, issue.id, changes)?)
                && tx.conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM events WHERE issue_id=?1 AND kind='issue.outside')",
                    [issue.id],
                    |row| row.get::<_, bool>(0),
                )?
            {
                confirm_outside(tx, issue.id, true, changes)?;
            }
            Ok(events)
        })
    }
}

fn needs_confirmation(tx: &Tx, issue: i64, changes: &[Change]) -> Result<bool, CoreError> {
    // A mark on earlier words doesn't cover the ones there now.
    let mut marks = tx.conn.prepare(
        "SELECT step FROM events WHERE issue_id=?1 AND kind='issue.outside' AND op='edit'
         AND after ->> ?2 = 1 AND id > coalesce((
             SELECT max(id) FROM events WHERE issue_id=?1 AND kind='issue.' || ?2
         ), 0)",
    )?;
    'fields: for change in changes {
        if !matches!(change.field, Field::Title | Field::Description) {
            continue;
        }
        let mut rows = marks.query((issue, crate::edit_events::name_of(change.field)))?;
        while let Some(row) = rows.next()? {
            if crate::undo_rules::last_about(tx.conn, row.get(0)?, i64::MAX, None)?
                .is_some_and(|(_, holds)| holds)
            {
                continue 'fields;
            }
        }
        return Ok(true);
    }
    Ok(false)
}

// An unchanged text has no event of its own. Remember which field was marked
// without making another copy of the words.
fn warning(outside: bool, changes: &[Change]) -> Value {
    let mut mark = json!({"outside":outside});
    for change in changes {
        if matches!(change.field, Field::Title | Field::Description) {
            mark[crate::edit_events::name_of(change.field)] = json!(true);
        }
    }
    mark
}

pub(crate) fn confirm_outside(
    tx: &Tx,
    issue: i64,
    outside: bool,
    changes: &[Change],
) -> Result<(), CoreError> {
    let mut same = warning(outside, changes);
    same["with"] = json!(true);
    tx.event("issue.outside", Some(issue), same.clone(), same)
}

/// Only a change of the mark itself gets a line of its own.
pub(crate) fn set_outside(
    tx: &Tx,
    issue: i64,
    outside: bool,
    changes: &[Change],
) -> Result<bool, CoreError> {
    if tx.conn.execute(
        "UPDATE issues SET outside = ?2 WHERE id = ?1 AND outside <> ?2",
        (issue, outside),
    )? == 0
    {
        return Ok(false);
    }
    touch(tx, issue)?;
    let side = |marked| {
        if marked {
            warning(true, changes)
        } else {
            json!(null)
        }
    };
    tx.event("issue.outside", Some(issue), side(!outside), side(outside))?;
    Ok(true)
}
