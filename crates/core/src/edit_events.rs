//! How the history keeps a change that can be taken back.
//!
//! Both sides of such an event have `fields`, with the same names in it: those of
//! `Field`, each with its value as an edit takes it. So the way back is an edit that
//! says, for each of them, `from` what is after and `to` what is before.

use nonlinear_wire::Field;
use rusqlite::{Connection, params};
use serde_json::{Map, Value, json};

use crate::{CoreError, Tx};

/// What an event says, on its two sides.
pub(crate) struct Said {
    issue: Option<i64>,
    before: Map<String, Value>,
    after: Map<String, Value>,
}

impl Said {
    /// Of an issue, by the database's number.
    pub(crate) fn of_issue(issue: i64) -> Said {
        Said {
            issue: Some(issue),
            before: Map::new(),
            after: Map::new(),
        }
    }

    /// Of something else, whose number stands under this name on both sides.
    pub(crate) fn of(name: &str, id: i64) -> Said {
        let mut said = Said::of_issue(0).note(name, json!(id), json!(id));
        said.issue = None;
        said
    }

    /// Files it under an issue as well.
    pub(crate) fn on_issue(mut self, issue: i64) -> Said {
        self.issue = Some(issue);
        self
    }

    /// Something for whoever reads the history. It is never put back.
    pub(crate) fn note(mut self, name: &str, before: Value, after: Value) -> Said {
        self.before.insert(name.into(), before);
        self.after.insert(name.into(), after);
        self
    }

    /// A field and its values, as an edit takes them.
    pub(crate) fn field(mut self, field: Field, before: Value, after: Value) -> Said {
        let name = name_of(field);
        for (side, value) in [(&mut self.before, before), (&mut self.after, after)] {
            let fields = side.entry("fields").or_insert_with(|| json!({}));
            fields[&name] = value;
        }
        self
    }

    pub(crate) fn save(self, tx: &Tx, kind: &str) -> Result<(), CoreError> {
        tx.event(kind, self.issue, self.before.into(), self.after.into())
    }
}

/// A field's name as it is written in an edit.
pub(crate) fn name_of(field: Field) -> String {
    match json!(field) {
        Value::String(name) => name,
        other => other.to_string(),
    }
}

/// The events after this one that can be taken back, in their order.
pub(crate) fn can_be_taken_back(conn: &Connection, after: i64) -> Result<Vec<i64>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id FROM events WHERE id > ?1 AND after -> 'fields' IS NOT NULL ORDER BY id",
    )?;
    let events = statement
        .query_map(params![after], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(events)
}
