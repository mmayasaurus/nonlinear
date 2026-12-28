//! Changing one issue and its relations together.

use nonlinear_wire::{Change, Edit, Field, What};
use serde_json::json;

use crate::edit::{Purpose, edit_in};
use crate::issues::{clean_area, find_issue, outside_area, outside_label, touch};
use crate::label_names::parse_label;
use crate::labels::Labels;
use crate::relations::{RELATIONS, set_relations};
use crate::sizes::changed_at_once;
use crate::store::newest_event;
use crate::{CoreError, Ctx, Store, Tx};

impl Store {
    /// Changes fields and relations of an issue as one step. Gives back the
    /// numbers of the events that this left in the issue's own history, none if all of it
    /// was so already.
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
            let issue = find_issue(tx.conn, id)?;
            if outside {
                crate::access::may_change(tx, &issue)?;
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
            let marked = outside && set_outside(tx, issue.id, true)?;
            for (kind, (on, off)) in RELATIONS.into_iter().zip(links) {
                set_relations(tx, &issue, kind, on, off)?;
            }
            let mut statement = tx
                .conn
                .prepare("SELECT id FROM events WHERE id > ?1 AND issue_id = ?2 ORDER BY id")?;
            let events: Vec<i64> = statement
                .query_map([since, issue.id], |r| r.get(0))?
                .collect::<Result<_, _>>()?;
            // Even an unchanged text can confirm an earlier mark. Keep each
            // confirmation for undo, without repeating the line in the history.
            if outside
                && !marked
                && tx.conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM events WHERE issue_id=?1 AND kind='issue.outside')",
                    [issue.id],
                    |row| row.get::<_, bool>(0),
                )?
            {
                confirm_outside(tx, issue.id)?;
            }
            Ok(events)
        })
    }
}

pub(crate) fn confirm_outside(tx: &Tx, issue: i64) -> Result<(), CoreError> {
    let same = json!({"with":true,"outside":true});
    tx.event("issue.outside", Some(issue), same.clone(), same)
}

/// Only a change of the mark itself gets a line of its own.
pub(crate) fn set_outside(tx: &Tx, issue: i64, outside: bool) -> Result<bool, CoreError> {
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
            json!({"outside":true})
        } else {
            json!(null)
        }
    };
    tx.event("issue.outside", Some(issue), side(!outside), side(outside))?;
    Ok(true)
}
