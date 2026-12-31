//! The owner and the crew as an edit names them.

use nonlinear_wire::name_key;
use rusqlite::{Connection, OptionalExtension};
use serde_json::{Value, json};

use crate::CoreError;
use crate::edit::Purpose;
use crate::error::given_back;

/// Who the owner is called.
const OWNER: &str = "owner";

/// Somebody who was named. Without a crew member's number it is the owner.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Person {
    pub crew: Option<i64>,
    /// As it is shown.
    pub name: String,
    pub retired: bool,
}

impl Person {
    /// As the history keeps them: a number, so that a new name changes nothing there.
    pub(crate) fn kept(&self) -> Value {
        match self.crew {
            Some(id) => json!(id),
            None => json!(OWNER),
        }
    }

    /// For what stays with somebody who is retired, such as a project that they lead. Nobody can
    /// choose them anew, but it can go back to them.
    pub(crate) fn chosen_for(self, purpose: Purpose) -> Result<Person, CoreError> {
        match purpose {
            Purpose::Change => self.can_be_chosen(),
            Purpose::TakeBack { .. } => Ok(self),
        }
    }

    /// Refuses somebody who isn't in the crew any more.
    pub(crate) fn can_be_chosen(self) -> Result<Person, CoreError> {
        if self.retired {
            return Err(CoreError::Invalid(format!(
                "\"{}\" isn't in the crew any more. Choose somebody else.",
                self.name
            )));
        }
        Ok(self)
    }
}

/// Who is meant: `owner`, a crew member's name, or its number, which is how the history
/// has it. Also those who are retired.
pub(crate) fn person(conn: &Connection, named: &Value) -> Result<Person, CoreError> {
    if named.as_str() == Some(OWNER) {
        return Ok(Person {
            crew: None,
            name: OWNER.into(),
            retired: false,
        });
    }
    let key = named.as_str().map(name_key);
    let found = conn
        .query_row(
            "SELECT id, name, trashed_at IS NOT NULL FROM crew WHERE id = ?1 OR name_key = ?2",
            (named.as_i64(), key),
            |r| {
                Ok(Person {
                    crew: Some(r.get(0)?),
                    name: r.get(1)?,
                    retired: r.get(2)?,
                })
            },
        )
        .optional()?;
    found.ok_or_else(|| {
        CoreError::Invalid(match named.as_str() {
            Some(name) => format!(
                "There's nobody called \"{}\" in the crew.",
                given_back(name)
            ),
            None => format!("There's no crew member number {named}."),
        })
    })
}

/// Keep names in templates and filters the same way the history keeps an author.
pub(crate) fn author(conn: &Connection, name: &str) -> Result<String, CoreError> {
    let who = person(conn, &json!(name))?;
    who.crew
        .map_or(crate::Actor::Owner, crate::Actor::Crew)
        .author()
}

/// The same, or nobody.
pub(crate) fn person_or_nobody(
    conn: &Connection,
    named: &Value,
) -> Result<Option<Person>, CoreError> {
    if named.is_null() {
        return Ok(None);
    }
    person(conn, named).map(Some)
}

/// A crew member or nobody.
pub(crate) fn crew_or_nobody(
    conn: &Connection,
    named: &Value,
) -> Result<Option<Person>, CoreError> {
    let person = person_or_nobody(conn, named)?;
    if person.as_ref().is_some_and(|person| person.crew.is_none()) {
        return Err(CoreError::Invalid(
            "Only a crew member can be chosen for that, not the owner.".into(),
        ));
    }
    Ok(person)
}
