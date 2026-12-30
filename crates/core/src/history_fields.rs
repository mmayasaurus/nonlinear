//! What a change to a field reads like in the history, one side of it at a time.

use rusqlite::{Connection, OptionalExtension};
use serde_json::{Value, json};

use crate::edit_forms::flag;
use crate::history::{label_names, one};
use crate::lines::words_of;
use crate::views::shown;
use crate::{Actor, CoreError, Field};

/// The words for a field's value, if there is something that can be read. Numbers of the
/// database stand for names of today.
pub(crate) fn field_words(
    conn: &Connection,
    field: Field,
    value: &Value,
) -> Result<Option<String>, CoreError> {
    let text = || value.as_str().map(str::to_owned);
    let list = |value: &Value| {
        let texts: Vec<&str> = value.as_array()?.iter().filter_map(Value::as_str).collect();
        (!texts.is_empty()).then(|| texts.join(", "))
    };
    let either = |yes: &'static str, no: &'static str| {
        let words = value.as_bool().map(|is| if is { yes } else { no });
        words.map(str::to_owned)
    };
    Ok(match field {
        Field::Title
        | Field::Description
        | Field::Type
        | Field::Area
        | Field::DueOn
        | Field::Parent
        | Field::ProofLevel
        | Field::Name
        | Field::Goal
        | Field::Color
        | Field::StartsOn
        | Field::Health
        | Field::Agreement
        | Field::ShownName
        | Field::State
        | Field::Group
        | Field::Portrait
        | Field::Family
        | Field::Strengths
        | Field::Account
        | Field::Text
        | Field::CheckAgainOn
        | Field::Body => text().filter(|text| !text.trim().is_empty()),
        Field::Priority => value.as_u64().map(|priority| {
            let words = match priority {
                1 => "Urgent",
                2 => "High",
                3 => "Medium",
                4 => "Low",
                _ => "No priority",
            };
            words.to_owned()
        }),
        Field::Estimate => value.as_f64().map(|estimate| estimate.to_string()),
        Field::Project => match value.as_i64() {
            Some(id) => one(
                conn,
                "SELECT iif(emptied_at IS NULL, name, 'a project that was removed for good')
                 FROM projects WHERE id = ?1",
                id,
            )?,
            None => None,
        },
        Field::Touches | Field::Repos => list(value),
        // What came on after, and what came off before.
        Field::Owners => people(conn, &value["add"])?,
        Field::Labels => label_names(conn, &value["add"])?,
        Field::DoneMeans => words_of(value),
        Field::NotStuck => value["reason"].as_str().map(str::to_owned),
        Field::Lead | Field::Orchestrator | Field::CheckedBy => people(conn, &json!([value]))?,
        Field::Position => value.as_u64().map(|place| format!("Place {}", place + 1)),
        Field::Teams => Some(list(value).unwrap_or_else(|| "Every team".into())),
        Field::ProofRules => value
            .as_object()
            .filter(|rules| !rules.is_empty())
            .map(|rules| {
                let rule = |(kind, level): (&String, &Value)| {
                    let kind = if kind == "*" { "everything else" } else { kind };
                    format!("{kind}: {}", level.as_str().unwrap_or_default())
                };
                rules.iter().map(rule).collect::<Vec<_>>().join(", ")
            }),
        Field::Flagged => {
            let there = flag(value).is_some_and(|(there, _)| there);
            there.then(|| "Flagged".to_owned())
        }
        Field::Hidden => either("Hidden", "Shown"),
        Field::AgentsCheck => either(
            "Agents check each other's work",
            "The owner does the checks",
        ),
        Field::OwnChecks => either(
            "An agent may check its own work",
            "Another agent must check the work",
        ),
        Field::PickOne => either("One label at most", "Any number of labels"),
        // The status has its name beside it, and a place in a column says nothing.
        Field::Status | Field::Order => None,
    })
}

/// The names of people as the history keeps them.
pub(crate) fn people(conn: &Connection, kept: &Value) -> Result<Option<String>, CoreError> {
    let mut names = Vec::new();
    for person in kept.as_array().into_iter().flatten() {
        names.extend(match person {
            Value::Number(id) => Some(name_of(conn, id.as_i64())?),
            Value::String(owner) => Some(owner.clone()),
            _ => None,
        });
    }
    Ok((!names.is_empty()).then(|| names.join(", ")))
}

fn name_of(conn: &Connection, crew: Option<i64>) -> Result<String, CoreError> {
    shown(conn, Actor::Crew(crew.unwrap_or_default()).author()?)
}

/// Whether somebody outside wrote a comment.
pub(crate) fn comment_is_outside(conn: &Connection, id: Option<i64>) -> Result<bool, CoreError> {
    let sql = "SELECT outside FROM comments WHERE id = ?1";
    let outside = conn.query_row(sql, [id], |r| r.get(0)).optional()?;
    Ok(outside.unwrap_or(false))
}
