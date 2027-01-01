//! What stays when something is removed from the trash for good loses its ties to that: an
//! issue its project, its parent, its label or what holds it up, and a project its label. That
//! changes what stays, so each of them says so in its own history, as it does when somebody
//! takes the tie away. Only numbers stand there, and no word of what was removed.

use std::collections::{BTreeMap, HashSet};

use nonlinear_wire::Field;
use rusqlite::{Params, Row};
use serde_json::{Value, json};

use crate::edit_events::Said;
use crate::labels::note_swap;
use crate::{CoreError, Tx};

/// What is removed: the numbers of each kind, as a list in JSON.
pub(crate) struct Gone {
    pub issues: String,
    pub projects: String,
    pub labels: String,
    pub templates: String,
    pub automations: String,
    pub fields: String,
    pub views: String,
}

/// An issue's ID, for a table that is called like this in the query.
fn id_of(issue: &str) -> String {
    format!("(SELECT prefix FROM teams WHERE teams.id = {issue}.team_id) || '-' || {issue}.number")
}

fn all<T>(
    tx: &Tx,
    sql: &str,
    lists: impl Params,
    read: impl FnMut(&Row) -> rusqlite::Result<T>,
) -> Result<Vec<T>, CoreError> {
    let mut statement = tx.conn.prepare(sql)?;
    let rows = statement.query_map(lists, read)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

// A later edit can have removed the reference. Check both sides of every save.
fn clear_saves<T: serde::de::DeserializeOwned>(
    tx: &Tx,
    sql: &str,
    remove: impl Fn(Option<i64>, &mut T) -> Result<bool, CoreError>,
) -> Result<(), CoreError> {
    let mut saves = tx.conn.prepare(sql)?;
    let mut rows = saves.query([])?;
    let mut cleared = Vec::new();
    while let Some(row) = rows.next()? {
        for column in [2, 3] {
            if let Some(body) = row.get::<_, Option<String>>(column)?
                && remove(row.get(1)?, &mut serde_json::from_str(&body)?)?
            {
                cleared.push(row.get::<_, i64>(0)?);
                break;
            }
        }
    }
    crate::emptying::blank(
        tx.conn,
        "id IN (SELECT value FROM json_each(?2))",
        serde_json::to_string(&cleared)?,
    )
}

impl Gone {
    /// For before any of the rows goes.
    pub(crate) fn note_what_stays_without_it(&self, tx: &Tx) -> Result<(), CoreError> {
        self.templates(tx)?;
        self.saved_views(tx)?;
        self.automations(tx)?;
        self.projects(tx)?;
        self.parents(tx)?;
        self.relations(tx)?;
        self.labels(tx)
    }

    fn automations(&self, tx: &Tx) -> Result<(), CoreError> {
        if self.fields == "[]" {
            return Ok(());
        }
        let fields: HashSet<i64> = serde_json::from_str(&self.fields)?;
        let remove = |_: Option<i64>, rule: &mut Value| {
            let mut changed = false;
            if let Some(conditions) = rule["only_if"].as_array_mut() {
                conditions.retain(|c| {
                    let gone = c["by"]["own"]
                        .as_i64()
                        .is_some_and(|id| fields.contains(&id));
                    changed |= gone;
                    !gone
                });
            }
            if let Some(actions) = rule["then"].as_array_mut() {
                actions.retain(|action| {
                    let set = &action["set"];
                    let gone = set["field"] == "own"
                        && set["to"].as_object().is_some_and(|map| {
                            map.keys()
                                .any(|key| key.parse::<i64>().is_ok_and(|id| fields.contains(&id)))
                        });
                    changed |= gone;
                    !gone
                });
            }
            Ok(changed)
        };
        let rules = all(
            tx,
            "SELECT id,body FROM automations WHERE emptied_at IS NULL AND id NOT IN (SELECT value FROM json_each(?1))",
            [&self.automations],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)),
        )?;
        for (id, body) in rules {
            let mut rule: Value = serde_json::from_str(&body)?;
            if remove(None, &mut rule)? {
                // Losing a condition could make the rule apply to more issues.
                rule["on"] = json!(false);
                rule["why"] = json!(
                    "A custom field was removed. Review the automation before turning it back on."
                );
                rule["stopped_at"] = json!(tx.now);
                tx.conn.execute(
                    "UPDATE automations SET body=?1, switched_on=0 WHERE id=?2",
                    (serde_json::to_string(&rule)?, id),
                )?;
            }
        }
        clear_saves(
            tx,
            "SELECT id,NULL,before -> '$.value',after -> '$.value'
                         FROM events WHERE kind='automation.save'",
            remove,
        )
    }

    // A filter can keep the value of a field. A label filter keeps numbers,
    // but grouping by labels keeps the group's name.
    fn saved_views(&self, tx: &Tx) -> Result<(), CoreError> {
        if self.labels == "[]" && self.fields == "[]" {
            return Ok(());
        }
        let labels: HashSet<i64> = serde_json::from_str(&self.labels)?;
        let fields: HashSet<i64> = serde_json::from_str(&self.fields)?;
        let groups = all(tx,
            "SELECT DISTINCT grp FROM labels WHERE id IN (SELECT value FROM json_each(?1)) AND grp IS NOT NULL
             EXCEPT SELECT grp FROM labels WHERE emptied_at IS NULL AND id NOT IN (SELECT value FROM json_each(?1))",
            [&self.labels], |r| r.get::<_,String>(0))?;
        let removed = |by: &Value| {
            by.as_str()
                .and_then(|s| s.strip_prefix("own "))
                .and_then(|id| id.parse::<i64>().ok())
                .is_some_and(|id| fields.contains(&id))
        };
        let clean = |view: &mut Value| {
            let mut changed = false;
            if let Some(filters) = view.get_mut("filter").and_then(Value::as_array_mut) {
                filters.retain_mut(|filter| {
                    if removed(&filter["by"]) {
                        changed = true;
                        return false;
                    }
                    if filter["by"] == "label"
                        && let Some(any) = filter.get_mut("any").and_then(Value::as_array_mut)
                    {
                        let before = any.len();
                        any.retain(|v| !v.as_i64().is_some_and(|id| labels.contains(&id)));
                        if before != any.len() {
                            changed = true;
                            return !any.is_empty();
                        }
                    }
                    true
                });
            }
            for key in ["groupBy", "sortBy"] {
                if removed(&view[key])
                    || (key == "groupBy"
                        && view[key]["labels"]
                            .as_str()
                            .is_some_and(|s| groups.iter().any(|g| g == s)))
                {
                    view[key] = Value::Null;
                    changed = true;
                }
            }
            changed
        };
        let views = all(
            tx,
            "SELECT id,view FROM saved_views WHERE emptied_at IS NULL AND id NOT IN (SELECT value FROM json_each(?1))",
            [&self.views],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)),
        )?;
        for (id, body) in views {
            let mut view = serde_json::from_str(&body)?;
            if clean(&mut view) {
                tx.conn.execute(
                    "UPDATE saved_views SET view=?1, bell_matches=NULL, bell_due=NULL, bell_day=NULL, revision=revision+1 WHERE id=?2",
                    (view.to_string(), id),
                )?;
            }
        }
        clear_saves(
            tx,
            "SELECT id, NULL, before -> '$.saved.view', after -> '$.saved.view'
             FROM events WHERE kind='view.save'",
            |_, view| Ok(clean(view)),
        )
    }

    // A template keeps label names, scoped to its team, and a project number.
    fn templates(&self, tx: &Tx) -> Result<(), CoreError> {
        use crate::label_names::{label_key, parse_label};
        use nonlinear_wire::IssueShape;
        if self.labels == "[]" && self.projects == "[]" {
            return Ok(());
        }
        let projects: HashSet<i64> = serde_json::from_str(&self.projects)?;
        let labels = all(
            tx,
            "SELECT team_id, grp, name FROM labels WHERE id IN (SELECT value FROM json_each(?1))",
            [&self.labels],
            |r| {
                Ok((
                    r.get::<_, Option<i64>>(0)?,
                    label_key(
                        r.get::<_, Option<String>>(1)?.as_deref(),
                        &r.get::<_, String>(2)?,
                    ),
                ))
            },
        )?;
        let remove = |team: Option<i64>, shape: &mut IssueShape| -> Result<bool, CoreError> {
            let project = shape.project.is_some_and(|id| projects.contains(&id));
            if project {
                shape.project = None;
            }
            let before = shape.labels.len();
            let mut kept = Vec::new();
            for name in &shape.labels {
                let key = parse_label(name)?.key;
                if !labels
                    .iter()
                    .any(|(scope, gone)| (scope.is_none() || *scope == team) && *gone == key)
                {
                    kept.push(name.clone());
                }
            }
            shape.labels = kept;
            Ok(project || before != shape.labels.len())
        };
        let templates = all(
            tx,
            "SELECT id, team_id, body FROM templates WHERE emptied_at IS NULL AND id NOT IN (SELECT value FROM json_each(?1))",
            [&self.templates],
            |r| Ok((r.get::<_, i64>(0)?, r.get(1)?, r.get::<_, String>(2)?)),
        )?;
        for (id, team, body) in templates {
            let mut shape = serde_json::from_str(&body)?;
            if remove(team, &mut shape)? {
                tx.conn.execute(
                    "UPDATE templates SET body=?1 WHERE id=?2",
                    (serde_json::to_string(&shape)?, id),
                )?;
            }
        }
        clear_saves(
            tx,
            "SELECT e.id, t.team_id, e.before -> '$.value.shape', e.after -> '$.value.shape'
             FROM events e JOIN templates t ON t.id = e.after ->> 'template'
             WHERE e.kind='template.save'",
            remove,
        )
    }

    /// An issue that was in the trash before its project is there by itself. It stays, and is
    /// in no project any more.
    fn projects(&self, tx: &Tx) -> Result<(), CoreError> {
        let sql = "SELECT id, project_id FROM issues
                   WHERE project_id IN (SELECT value FROM json_each(?1))
                     AND id NOT IN (SELECT value FROM json_each(?2)) ORDER BY id";
        let stay: Vec<(i64, i64)> = all(tx, sql, [&self.projects, &self.issues], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?;
        for (issue, project) in stay {
            tx.conn
                .execute("UPDATE issues SET project_id = NULL WHERE id = ?1", [issue])?;
            Said::of_issue(issue)
                .field(Field::Project, json!(project), Value::Null)
                .save(tx, "issue.project")?;
        }
        Ok(())
    }

    fn parents(&self, tx: &Tx) -> Result<(), CoreError> {
        let sql = format!(
            "SELECT below.id, {} FROM issues below JOIN issues above ON above.id = below.parent_id
             WHERE above.id IN (SELECT value FROM json_each(?1))
               AND below.id NOT IN (SELECT value FROM json_each(?1)) ORDER BY below.id",
            id_of("above")
        );
        let stay: Vec<(i64, String)> =
            all(tx, &sql, [&self.issues], |r| Ok((r.get(0)?, r.get(1)?)))?;
        for (issue, parent) in stay {
            Said::of_issue(issue)
                .field(Field::Parent, json!(parent), Value::Null)
                .save(tx, "issue.parent")?;
        }
        Ok(())
    }

    fn relations(&self, tx: &Tx) -> Result<(), CoreError> {
        let sql = format!(
            "WITH gone(id) AS (SELECT value FROM json_each(?1))
             SELECT one.id, other.id, {}, kind, {}, one.id IN (SELECT id FROM gone)
             FROM relations
             JOIN issues one ON one.id = from_id JOIN issues other ON other.id = to_id
             WHERE (one.id IN (SELECT id FROM gone)) <> (other.id IN (SELECT id FROM gone))
             ORDER BY relations.rowid",
            id_of("one"),
            id_of("other")
        );
        let ties: Vec<(i64, Value)> = all(tx, &sql, [&self.issues], |r| {
            let (from, kind, to): (String, String, String) = (r.get(2)?, r.get(3)?, r.get(4)?);
            let stays = if r.get(5)? { r.get(1)? } else { r.get(0)? };
            Ok((stays, json!({ "from": from, "kind": kind, "to": to })))
        })?;
        for (issue, tie) in ties {
            tx.event("issue.unrelate", Some(issue), tie, Value::Null)?;
        }
        Ok(())
    }

    fn labels(&self, tx: &Tx) -> Result<(), CoreError> {
        for (table, column, gone, event) in [
            ("issue_labels", "issue_id", &self.issues, "issue.label"),
            (
                "project_labels",
                "project_id",
                &self.projects,
                "project.labels",
            ),
        ] {
            let sql = format!(
                "SELECT {column}, label_id FROM {table}
                 WHERE label_id IN (SELECT value FROM json_each(?1))
                   AND {column} NOT IN (SELECT value FROM json_each(?2)) ORDER BY id"
            );
            let worn: Vec<(i64, i64)> = all(tx, &sql, [&self.labels, gone], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })?;
            let mut off: BTreeMap<i64, Vec<i64>> = BTreeMap::new();
            for (of, label) in worn {
                off.entry(of).or_default().push(label);
            }
            for (of, labels) in off {
                let said = match event {
                    "issue.label" => Said::of_issue(of),
                    _ => Said::of("project", of),
                };
                note_swap(said, &[], &labels).save(tx, event)?;
            }
        }
        Ok(())
    }
}
