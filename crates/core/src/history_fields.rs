//! What a change to a field reads like in the history, one side of it at a time.

use nonlinear_wire::WhoChecks;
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
        | Field::OrchestratorFace
        | Field::OrchestratorModel
        | Field::State
        | Field::Group
        | Field::Portrait
        | Field::Family
        | Field::Strengths
        | Field::Account
        | Field::Text
        | Field::CheckAgainOn
        | Field::Body => text().filter(|text| !text.trim().is_empty()),
        Field::OrchestratorTuning => value
            .as_object()
            .filter(|settings| !settings.is_empty())
            .map(|settings| {
                settings
                    .iter()
                    .map(|(name, value)| match value.as_str() {
                        Some(text) => format!("{name}: {text}"),
                        None => format!("{name}: {value}"),
                    })
                    .collect::<Vec<_>>()
                    .join(", ")
            }),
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
        Field::Cycles => Some(if value.is_null() {
            "Off".to_owned()
        } else {
            let settings: nonlinear_wire::CycleSettings = serde_json::from_value(value.clone())?;
            let week = if settings.weeks == 1 { "week" } else { "weeks" };
            let weekday = [
                "Sunday",
                "Monday",
                "Tuesday",
                "Wednesday",
                "Thursday",
                "Friday",
                "Saturday",
            ]
            .get(usize::from(settings.weekday))
            .copied()
            .unwrap_or("Unknown day");
            let carry = if settings.carry {
                "Move unfinished issues"
            } else {
                "Leave unfinished issues"
            };
            format!(
                "{} {week}, starting on {weekday}, {} ahead · {carry}",
                settings.weeks, settings.ahead
            )
        }),
        Field::Cycle => match value.as_i64() {
            Some(id) => one(
                conn,
                "SELECT 'Cycle ' || number FROM cycles WHERE id=?1",
                id,
            )?,
            None => None,
        },
        Field::Estimate => value.as_f64().map(|estimate| estimate.to_string()),
        Field::Reviewers => serde_json::from_value::<nonlinear_wire::Reviewers>(value.clone())
            .ok()
            .map(|list| {
                list.rules
                    .iter()
                    .map(|rule| {
                        let scope = rule
                            .project
                            .map_or_else(|| "Team".to_string(), |id| format!("Project {id}"));
                        if rule.on {
                            format!(
                                "{scope} · Reviews required: {} · Reviewers listed: {}",
                                rule.count,
                                rule.order.len()
                            )
                        } else {
                            format!("{scope} · Off")
                        }
                    })
                    .chain(list.numbers.iter().map(|one| {
                        let project = one.project.map(|id| format!("Project {id}"));
                        let scope = [one.kind.clone(), project]
                            .into_iter()
                            .flatten()
                            .collect::<Vec<_>>()
                            .join(" in ");
                        format!("{scope} · Reviews required: {}", one.count)
                    }))
                    .collect::<Vec<_>>()
                    .join(", ")
            }),
        Field::Estimates => match serde_json::from_value(value.clone()) {
            Ok(estimates) => Some(crate::estimates::in_words(&estimates)),
            Err(_) => None,
        },
        Field::Project => match value.as_i64() {
            Some(id) => one(
                conn,
                "SELECT iif(emptied_at IS NULL, name, 'a project that was permanently removed')
                 FROM projects WHERE id = ?1",
                id,
            )?,
            None => None,
        },
        Field::Milestone => match value.as_i64() {
            Some(id) => one(
                conn,
                "SELECT iif(emptied_at IS NULL, name, 'a milestone that was permanently removed')
                 FROM milestones WHERE id = ?1",
                id,
            )?,
            None => None,
        },
        Field::WaitsFor => {
            let mut names = Vec::new();
            for id in value["add"].as_array().into_iter().flatten() {
                names.extend(field_words(conn, Field::Project, id)?);
            }
            (!names.is_empty()).then(|| names.join(", "))
        }
        Field::Picked => match (value["name"].as_str(), value["why"].as_str()) {
            (Some(name), Some("") | None) => Some(name.to_owned()),
            (Some(name), Some(why)) => Some(format!("{name}: {why}")),
            _ => None,
        },
        Field::Links => {
            let to = |link: &Value| match link["to"]["issue"].as_str() {
                Some(issue) => issue.to_owned(),
                None => "a chat".to_owned(),
            };
            let all: Vec<_> = value["add"]
                .as_array()
                .into_iter()
                .flatten()
                .map(to)
                .collect();
            (!all.is_empty()).then(|| all.join(", "))
        }
        Field::Look => {
            let text = |one: &Value, key: &str| one[key].as_str().unwrap_or_default().to_owned();
            let mut all = Vec::new();
            for color in value["colors"].as_array().into_iter().flatten() {
                let [name, light, dark] = ["name", "light", "dark"].map(|key| text(color, key));
                all.push(if dark.is_empty() {
                    format!("{name} {light} (no dark value)")
                } else {
                    format!("{name} {light} / {dark}")
                });
            }
            for kind in [
                "fonts", "sizes", "corners", "spacing", "shadows", "logos", "parts",
            ] {
                for one in value[kind].as_array().into_iter().flatten() {
                    let name = text(one, "name");
                    if matches!(kind, "logos" | "parts") {
                        let label = if kind == "logos" { "Logo" } else { "HTML part" };
                        all.push(format!("{label}: {name}"));
                    } else {
                        let dark = one["dark"]
                            .as_str()
                            .map_or_else(String::new, |v| format!(" / {v}"));
                        all.push(format!("{name} {}{dark}", text(one, "value")));
                    }
                }
            }
            (!all.is_empty()).then(|| all.join(", "))
        }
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
        Field::RelatedByName => either("Tied", "Named in"),
        Field::Hidden => either("Hidden", "Shown"),
        Field::WhoChecks => who_checks_words(conn, value)?,
        Field::PickOne => either("One label at most", "Any number of labels"),
        // The status has its name beside it, and a place in a column says nothing.
        Field::Own | Field::Status | Field::Order => None,
    })
}

/// One line of who checks an agent's work, as the history keeps it: where it is set, and
/// the choice as the page calls it. Nothing for a line that isn't there.
fn who_checks_words(conn: &Connection, line: &Value) -> Result<Option<String>, CoreError> {
    let choice = |side: &str| line[side].as_str().and_then(WhoChecks::of);
    let Some(issues) = choice("issues") else {
        return Ok(None);
    };
    let project = match line["project"].as_i64() {
        Some(id) => one(
            conn,
            "SELECT iif(emptied_at IS NULL, name, 'a project that was permanently removed')
             FROM projects WHERE id = ?1",
            id,
        )?,
        None => None,
    };
    let place = match (line["type"].as_str(), project) {
        (Some(kind), Some(project)) => format!("{kind} in {project}: "),
        (Some(kind), None) => format!("{kind}: "),
        (None, Some(project)) => format!("{project}: "),
        (None, None) => String::new(),
    };
    let pulls = choice("pulls").map(|pulls| format!(", pull requests: {}", pulls.called()));
    Ok(Some(format!(
        "{place}{}{}",
        issues.called(),
        pulls.unwrap_or_default()
    )))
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
