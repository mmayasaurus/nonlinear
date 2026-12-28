//! Changing one issue together with the issues that it waits for. Whoever asks for both
//! gets both or neither.

use nonlinear_wire::{Change, Edit, Field, What};
use serde_json::json;

use crate::edit::{Purpose, edit_in};
use crate::issues::find_issue;
use crate::relations::set_blockers;
use crate::sizes::changed_at_once;
use crate::store::newest_event;
use crate::{CoreError, Ctx, Store};

impl Store {
    /// Changes fields of an issue, and which issues block it, as one step. Gives back the
    /// numbers of the events that this left in the issue's own history, none if all of it
    /// was so already.
    ///
    /// Whoever asks has to be allowed to change this issue. For the ones that block it,
    /// nothing is needed: it is this one that is held up.
    pub fn edit_issue(
        &self,
        ctx: &Ctx,
        id: &str,
        changes: &[Change],
        blocked_by: &[String],
        not_blocked_by: &[String],
        outside: bool,
    ) -> Result<Vec<i64>, CoreError> {
        let edits = [Edit {
            what: What::Issue(id.into()),
            changes: changes.to_vec(),
        }];
        self.write(
            ctx,
            "edit",
            &(&edits, blocked_by, not_blocked_by, outside),
            |tx| {
                // All of it together, as for other edits.
                changed_at_once(changes.len() + blocked_by.len() + not_blocked_by.len())?;
                let since = newest_event(tx.conn)?;
                // Also without any change to a field, because it refuses whoever may not.
                edit_in(tx, &edits, Purpose::Change)?;
                let issue = find_issue(tx.conn, id)?;
                if outside {
                    if !changes
                        .iter()
                        .any(|change| matches!(change.field, Field::Title | Field::Description))
                    {
                        return Err(CoreError::Invalid(
                            "Say which title or description came from outside.".into(),
                        ));
                    }
                    // The history keeps the old words too. Later edits mustn't clear their warning.
                    if tx.conn.execute(
                        "UPDATE issues SET outside = 1 WHERE id = ?1 AND NOT outside",
                        [issue.id],
                    )? > 0
                    {
                        crate::issues::touch(tx, issue.id)?;
                        tx.event(
                            "issue.outside",
                            Some(issue.id),
                            json!(null),
                            json!({"outside":true}),
                        )?;
                    }
                }
                set_blockers(tx, &issue, blocked_by, not_blocked_by)?;
                let mut statement = tx
                    .conn
                    .prepare("SELECT id FROM events WHERE id > ?1 AND issue_id = ?2 ORDER BY id")?;
                let events = statement
                    .query_map([since, issue.id], |r| r.get(0))?
                    .collect::<Result<_, _>>()?;
                Ok(events)
            },
        )
    }
}
