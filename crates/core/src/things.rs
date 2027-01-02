//! Finding what an edit is about, and reading and writing its columns.

use rusqlite::types::{Value as Stored, ValueRef};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::edit_events::Said;
use crate::edit_rules::Kind;
use crate::issues::{Found, find_issue};
use crate::teams::team_id;
use crate::{CoreError, Field, Tx, What};

/// Something that is edited.
#[derive(Clone)]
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
    /// Somebody of the crew whose row is known already, retired or not.
    pub(crate) fn crew(id: i64, name: &str) -> Thing {
        Thing {
            kind: Kind::Crew,
            id,
            team: None,
            name: format!("\"{name}\""),
            issue: None,
        }
    }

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
            What::Team(prefix) => {
                let id = team_id(conn, prefix)?;
                let sql = "SELECT prefix, id, trashed_at IS NOT NULL FROM teams WHERE id = ?1";
                let named = |prefix: &str| format!("the team {prefix}");
                Thing::by_number(conn, Kind::Team, id, sql, named)
            }
            What::Status(id) => {
                let sql = "SELECT statuses.name, team_id, teams.trashed_at IS NOT NULL OR statuses.trashed_at IS NOT NULL
                           FROM statuses JOIN teams ON teams.id = team_id WHERE statuses.id = ?1";
                let named = |name: &str| format!("the status \"{name}\"");
                Thing::by_number(conn, Kind::Status, *id, sql, named)
            }
            What::Label(id) => {
                let sql = "SELECT coalesce(grp || ' › ', '') || labels.name, team_id,
                               coalesce(labels.trashed_at, teams.trashed_at) IS NOT NULL
                           FROM labels LEFT JOIN teams ON teams.id = team_id WHERE labels.id = ?1";
                let named = |name: &str| format!("the label \"{name}\"");
                Thing::by_number(conn, Kind::Label, *id, sql, named)
            }
            What::Crew(id) => {
                let sql = "SELECT name, NULL, trashed_at IS NOT NULL FROM crew WHERE id = ?1";
                let named = |name: &str| format!("\"{name}\"");
                Thing::by_number(conn, Kind::Crew, *id, sql, named)
            }
            What::Fact(id) => {
                // One in the trash with its project or its team stays as it is.
                let sql = "SELECT '', brain.team_id, coalesce(brain.trashed_at,
                               projects.trashed_at, teams.trashed_at) IS NOT NULL
                           FROM brain LEFT JOIN projects ON projects.id = project_id
                           LEFT JOIN teams ON teams.id = coalesce(brain.team_id, projects.team_id)
                           WHERE brain.id = ?1";
                let named = |_: &str| format!("fact number {id}");
                Thing::by_number(conn, Kind::Fact, *id, sql, named)
            }
            What::Comment(id) => {
                let sql = "SELECT '', team_id, coalesce(comments.trashed_at, issues.trashed_at,
                               teams.trashed_at) IS NOT NULL
                           FROM comments JOIN issues ON issues.id = issue_id
                           JOIN teams ON teams.id = team_id WHERE comments.id = ?1";
                let named = |_: &str| format!("comment number {id}");
                let mut comment = Thing::by_number(conn, Kind::Comment, *id, sql, named)?;
                comment.issue = comment.column(conn, "issue_id")?.as_i64();
                Ok(comment)
            }
            What::Canvas(id) => {
                // What is above it can be in the trash, and an issue there takes it along.
                let sql = "SELECT c.title, t.id, coalesce(c.trashed_at, i.trashed_at,
                               p.trashed_at, t.trashed_at) IS NOT NULL
                           FROM canvases c LEFT JOIN issues i ON i.id = issue_id
                           LEFT JOIN projects p ON p.id = c.project_id
                           JOIN teams t ON t.id = coalesce(i.team_id, p.team_id) WHERE c.id = ?1";
                let named = |title: &str| format!("the canvas \"{title}\"");
                let mut canvas = Thing::by_number(conn, Kind::Canvas, *id, sql, named)?;
                canvas.issue = canvas.column(conn, "issue_id")?.as_i64();
                Ok(canvas)
            }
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
        let name = if matches!(kind, Kind::Status | Kind::Label | Kind::Project)
            && crate::imported::from_outside(conn, kind.word(), id)?
        {
            format!("the {} number {id}", kind.word())
        } else {
            named(&name)
        };
        if trashed && kind != Kind::Crew {
            let sql = format!(
                "SELECT emptied_at IS NOT NULL FROM {} WHERE id = ?1",
                kind.in_events().1
            );
            if conn.query_row(&sql, [id], |r| r.get(0))? {
                return Err(CoreError::NotFound(format!(
                    "{} number {id} was permanently removed.",
                    begin(kind.word())
                )));
            }
        }
        if trashed {
            return Err(CoreError::NotFound(match kind {
                Kind::Crew => format!("{name} isn't in the crew any more."),
                _ => format!("{} is in Trash.", begin(&name)),
            }));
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
        let (name, _) = self.kind.in_events();
        match self.kind {
            Kind::Issue => Said::of_issue(self.id),
            Kind::Comment => Said::of(name, self.id).on_issue(self.issue.unwrap_or_default()),
            Kind::Canvas => match self.issue {
                Some(issue) => Said::of(name, self.id).on_issue(issue),
                None => Said::of(name, self.id),
            },
            _ => Said::of(name, self.id),
        }
    }

    /// The table with its row.
    fn table(&self) -> &'static str {
        self.kind.in_events().1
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
pub(crate) fn begin(words: &str) -> String {
    let mut letters = words.chars();
    let first = letters.next().into_iter().flat_map(char::to_uppercase);
    first.chain(letters).collect()
}

/// Whether two values say the same to somebody who looks at them. `2` and `2.0` do. So do an
/// empty text and none: a field shows what isn't there as an empty text.
pub(crate) fn same(one: &Value, other: &Value) -> bool {
    let nothing = |value: &Value| value.is_null() || value.as_str() == Some("");
    match (one.as_f64(), other.as_f64()) {
        (Some(one), Some(other)) => one == other,
        _ => one == other || nothing(one) && nothing(other),
    }
}
