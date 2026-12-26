//! Finding what an edit is about, and reading and writing its columns.

use rusqlite::types::{Value as Stored, ValueRef};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::edit_events::Said;
use crate::edit_rules::Kind;
use crate::issues::{Found, find_issue};
use crate::{CoreError, Field, Tx, What};

/// Something that is edited.
pub(crate) struct Thing {
    pub kind: Kind,
    /// The number of its row.
    pub id: i64,
    /// The team it belongs to, if it is one team's.
    pub team: Option<i64>,
    /// What a sentence calls it: an issue's ID, or what it is and its name.
    pub name: String,
    /// The issue it is on, if it is on one.
    pub issue: Option<i64>,
}

impl Thing {
    /// Finds it, unless it is in the trash.
    pub(crate) fn find(conn: &Connection, what: &What) -> Result<Thing, CoreError> {
        match what {
            What::Issue(id) => {
                let issue = find_issue(conn, id)?;
                Ok(Thing {
                    kind: Kind::Issue,
                    id: issue.id,
                    team: Some(issue.team),
                    name: issue.name,
                    issue: Some(issue.id),
                })
            }
            What::Project(id) => {
                let sql = "SELECT projects.name, team_id,
                               coalesce(projects.trashed_at, teams.trashed_at) IS NOT NULL
                           FROM projects JOIN teams ON teams.id = team_id WHERE projects.id = ?1";
                let named = |name: &str| format!("the project \"{name}\"");
                Thing::by_number(conn, Kind::Project, *id, sql, named)
            }
            _ => Err(CoreError::Internal("not built yet".into())),
        }
    }

    /// One that has a number. The query gives its name, its team and whether it is in the
    /// trash.
    fn by_number(
        conn: &Connection,
        kind: Kind,
        id: i64,
        sql: &str,
        named: impl Fn(&str) -> String,
    ) -> Result<Thing, CoreError> {
        let found: Option<(String, Option<i64>, bool)> = conn
            .query_row(sql, [id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .optional()?;
        let (name, team, trashed) = found.ok_or_else(|| {
            CoreError::NotFound(format!("There is no {} number {id}.", kind.word()))
        })?;
        let name = named(&name);
        if trashed {
            return Err(CoreError::NotFound(format!(
                "{} is in the trash.",
                begin(&name)
            )));
        }
        Ok(Thing {
            kind,
            id,
            team,
            name,
            issue: None,
        })
    }

    /// The same as an issue, for what is only about issues.
    pub(crate) fn as_issue(&self) -> Found {
        Found {
            id: self.id,
            team: self.team.unwrap_or_default(),
            name: self.name.clone(),
        }
    }

    /// An event about it.
    pub(crate) fn said(&self) -> Said {
        match self.kind {
            Kind::Issue => Said::of_issue(self.id),
            Kind::Project => Said::of("project", self.id),
            Kind::Team => Said::of("team", self.id),
            Kind::Status => Said::of("status", self.id),
            Kind::Label => Said::of("label", self.id),
            Kind::Crew => Said::of("crew", self.id),
            Kind::Fact => Said::of("brain", self.id),
            Kind::Comment => Said::of("comment", self.id).on_issue(self.issue.unwrap_or_default()),
        }
    }

    /// The table with its row.
    fn table(&self) -> &'static str {
        match self.kind {
            Kind::Issue => "issues",
            Kind::Project => "projects",
            Kind::Team => "teams",
            Kind::Status => "statuses",
            Kind::Label => "labels",
            Kind::Crew => "crew",
            Kind::Fact => "brain",
            Kind::Comment => "comments",
        }
    }

    /// What stands in one of its columns.
    pub(crate) fn column(
        &self,
        conn: &Connection,
        column: &'static str,
    ) -> Result<Value, CoreError> {
        let sql = format!("SELECT {column} FROM {} WHERE id = ?1", self.table());
        Ok(conn.query_row(&sql, [self.id], |r| {
            Ok(match r.get_ref(0)? {
                ValueRef::Null | ValueRef::Blob(_) => Value::Null,
                ValueRef::Integer(number) => json!(number),
                ValueRef::Real(number) => json!(number),
                ValueRef::Text(_) => json!(r.get::<_, String>(0)?),
            })
        })?)
    }

    /// Puts something there, and says in the history what it was and what it is, if that
    /// is something else.
    pub(crate) fn set_column(
        &self,
        tx: &Tx,
        event: &str,
        field: Field,
        column: &'static str,
        to: Value,
    ) -> Result<bool, CoreError> {
        let before = self.column(tx.conn, column)?;
        if same(&before, &to) {
            return Ok(false);
        }
        self.store(tx, column, &to)?;
        self.said().field(field, before, to).save(tx, event)?;
        Ok(true)
    }

    /// Only puts it there.
    pub(crate) fn store(&self, tx: &Tx, column: &'static str, to: &Value) -> Result<(), CoreError> {
        let stored = match to {
            Value::Null => Stored::Null,
            Value::Bool(yes) => Stored::Integer((*yes).into()),
            Value::Number(number) => match number.as_i64() {
                Some(number) => Stored::Integer(number),
                None => Stored::Real(number.as_f64().unwrap_or_default()),
            },
            Value::String(text) => Stored::Text(text.clone()),
            list => Stored::Text(list.to_string()),
        };
        let sql = format!("UPDATE {} SET {column} = ?1 WHERE id = ?2", self.table());
        tx.conn.execute(&sql, params![stored, self.id])?;
        Ok(())
    }
}

/// The same words as a sentence begins.
fn begin(words: &str) -> String {
    let mut letters = words.chars();
    let first = letters.next().into_iter().flat_map(char::to_uppercase);
    first.chain(letters).collect()
}

/// Whether two values say the same. `2` and `2.0` do.
pub(crate) fn same(one: &Value, other: &Value) -> bool {
    match (one.as_f64(), other.as_f64()) {
        (Some(one), Some(other)) => one == other,
        _ => one == other,
    }
}
