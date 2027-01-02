//! How the value of each field is written in an edit. Looked at before anything else, so
//! that a slip is told as what it is, and never as if somebody had changed something.

use std::collections::BTreeMap;

use jiff::civil::Date;
use nonlinear_wire::{CanvasLink, CanvasPick};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use crate::lines::Line;
use crate::stuck::Stuck;
use crate::team_settings::WhoLine;
use crate::{CoreError, Field, Had, Ms};

/// How much proof something can need.
pub(crate) const LEVELS: [&str; 3] = ["checks", "agent", "owner"];
/// How far along a project can be.
pub(crate) const STATES: [&str; 5] = ["planned", "started", "paused", "completed", "canceled"];

/// Which of the two values of a change it is.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Side {
    From,
    To,
}

/// What is put on something and what is taken off.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Diff {
    #[serde(default)]
    pub add: Vec<Value>,
    #[serde(default)]
    pub remove: Vec<Value>,
}

/// A status, and for one that finishes an issue also when that was.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct StatusThen {
    pub status: i64,
    pub finished_at: Option<Ms>,
}

/// A status as somebody saw it, with who had the issue then. Nobody, if that is `null`.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct StatusSeen {
    pub status: i64,
    // It has to be there, or this is no such form.
    #[serde(deserialize_with = "Option::deserialize")]
    pub had: Option<Had>,
}

/// The owner's flag, and since when it is there.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
struct FlagThen {
    flagged_at: Ms,
}

/// What was seen of a group, including the mark of who would lose which labels.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct GroupSeen {
    #[serde(default)]
    pick_one: Option<bool>,
    #[serde(default)]
    group: Option<String>,
    pub issues: u64,
    pub projects: u64,
    pub mark: Option<String>,
}

impl GroupSeen {
    /// What was seen of the field itself.
    pub(crate) fn value(&self, field: Field) -> Value {
        match field {
            Field::Group => json!(self.group),
            _ => json!(self.pick_one),
        }
    }
}

/// Reads an object as one of these. A list is never read as one.
pub(crate) fn object<T: DeserializeOwned>(value: &Value) -> Option<T> {
    let object = value.is_object().then(|| value.clone())?;
    serde_json::from_value(object).ok()
}

/// The type of a number of reviews as `team_settings::tidied` saves it: “Docs” and “docs” are one.
fn as_saved(one: &nonlinear_wire::ReviewNumber) -> Option<String> {
    crate::issues::clean_type(one.kind.as_deref())
        .ok()
        .flatten()
}

/// A status in either form.
pub(crate) fn status(value: &Value) -> Option<StatusThen> {
    match number(value) {
        Some(status) => Some(StatusThen {
            status,
            finished_at: None,
        }),
        None => object(value),
    }
}

/// A status as somebody saw it: in either form, or with who had the issue.
pub(crate) fn status_seen(value: &Value) -> Option<StatusThen> {
    let with_who = || {
        let seen: StatusSeen = object(value)?;
        number(&json!(seen.status))?;
        Some(StatusThen {
            status: seen.status,
            finished_at: None,
        })
    };
    status(value).or_else(with_who)
}

/// Who had an issue when somebody saw its status, if they say so. Whoever only says the
/// status saw nobody.
pub(crate) fn had(seen: &Value) -> Option<Had> {
    object::<StatusSeen>(seen)?.had
}

/// The owner's flag in either form: whether it is there, and since when if that was said.
pub(crate) fn flag(value: &Value) -> Option<(bool, Option<Ms>)> {
    match value.as_bool() {
        Some(there) => Some((there, None)),
        None => object(value).map(|then: FlagThen| (true, Some(then.flagged_at))),
    }
}

/// The same as an edit takes it back.
pub(crate) fn flag_value(flagged_at: Option<Ms>) -> Value {
    match flagged_at {
        None => json!(false),
        Some(at) => json!({ "flagged_at": at }),
    }
}

/// The number of something in the database. They begin at 1.
fn number(value: &Value) -> Option<i64> {
    value.as_i64().filter(|number| *number > 0)
}

/// The lines of "done means".
pub(crate) fn lines(value: &Value) -> Option<Vec<Line>> {
    value.as_array()?.iter().map(object).collect()
}

/// A list of texts.
pub(crate) fn texts(value: &Value) -> Option<Vec<String>> {
    let each = value.as_array()?.iter();
    each.map(|text| text.as_str().map(str::to_owned)).collect()
}

/// A day, written in the one way that sorts and compares as it should. Years before 0 have
/// a sign and more digits, and would be sorted the wrong way round.
pub(crate) fn is_day(value: &Value) -> bool {
    value.as_str().is_some_and(|text| {
        text.parse::<Date>()
            .is_ok_and(|date| date.year() >= 0 && date.to_string() == text)
    })
}

fn one_of(value: &Value, choices: &[&str]) -> bool {
    value.as_str().is_some_and(|text| choices.contains(&text))
}

/// Refuses a value that isn't written as its field is, and says how that would be.
pub(crate) fn fits(field: Field, value: &Value, side: Side) -> Result<(), CoreError> {
    let none = value.is_null();
    let name = |value: &Value| value.is_string() || number(value).is_some();
    let is_from = side == Side::From;
    let (fits, wanted) = match field {
        Field::Title
        | Field::Description
        | Field::Name
        | Field::Goal
        | Field::Agreement
        | Field::Family
        | Field::Strengths
        | Field::Text
        | Field::Body => (value.is_string(), "a text"),
        Field::Type
        | Field::Area
        | Field::Color
        | Field::Health
        | Field::ShownName
        | Field::OrchestratorFace
        | Field::OrchestratorModel
        | Field::Portrait
        | Field::Account => (none || value.is_string(), "a text, or null for none"),
        Field::OrchestratorTuning => (
            value.is_object(),
            "an object with the model settings, or {} for none",
        ),
        Field::Status if is_from => (status_seen(value).is_some(), "the number of a status"),
        Field::Status => (status(value).is_some(), "the number of a status"),
        Field::Picked => (
            none || object::<CanvasPick>(value).is_some(),
            "written as {\"thing\": 3, \"name\": \"...\", \"why\": \"\"}, or null for none",
        ),
        Field::Links => (
            is_from && none
                || object::<Diff>(value).is_some_and(|diff| {
                    let mut all = diff.add.iter().chain(&diff.remove);
                    all.all(|link| object::<CanvasLink>(link).is_some())
                }),
            "written as {\"add\": [...], \"remove\": [...]}, with links such as \
             {\"to\": {\"issue\": \"...\"}, \"thing\": null}",
        ),
        Field::Look => (
            none || object::<nonlinear_wire::ProjectLook>(value).is_some(),
            "written as {\"colors\": [...], \"fonts\": [...], \"sizes\": [...], \"corners\": [...]}, or null for none",
        ),
        Field::Priority => (
            value.as_u64().is_some_and(|priority| priority <= 4),
            "a number from 0 to 4: 1 is urgent, 4 is low and 0 is none",
        ),
        Field::Own => (
            value.is_object(),
            "a JSON object with field numbers as keys",
        ),
        Field::Estimate => (
            none || value.as_f64().is_some_and(|estimate| estimate >= 0.0),
            "a number from 0 up, or null for none",
        ),
        Field::Reviewers => (
            none || object::<nonlinear_wire::Reviewers>(value).is_some_and(|list| {
                let mut projects = std::collections::HashSet::new();
                list.rules.iter().all(|rule| {
                    rule.count > 0
                        && projects.insert(rule.project)
                        && rule.project.is_none_or(|id| id > 0)
                        && rule.order.iter().all(|who| match who {
                            nonlinear_wire::Reviewer::Agent(id) => *id > 0,
                            nonlinear_wire::Reviewer::Account(_) => true,
                            nonlinear_wire::Reviewer::Model {
                                place,
                                name,
                                effort,
                            } => {
                                !matches!(place, nonlinear_wire::ChatPlace::Brought {})
                                    && crate::chats::model_name(name).is_ok()
                                    && effort.as_ref().is_none_or(crate::chat_tuning::fits_effort)
                            }
                        })
                }) && list.numbers.iter().enumerate().all(|(at, one)| {
                    (one.project.is_some() || one.kind.is_some())
                        && one.project.is_none_or(|id| id > 0)
                        && (one.kind.is_none() || as_saved(one).is_some_and(|kind| kind != "*"))
                        && list.numbers[..at].iter().all(|other| {
                            (other.project, as_saved(other)) != (one.project, as_saved(one))
                        })
                })
            }),
            "one list per project or team, each with a positive number of reviews, and one \
             number for each project or type of work that differs",
        ),
        Field::Estimates => (
            object::<nonlinear_wire::Estimates>(value).is_some_and(|estimates| {
                estimates
                    .split_above
                    .is_none_or(|most| most.is_finite() && most > 0.0)
            }),
            "written as {\"scale\": \"fibonacci\", \"longer\": false, \"zero\": false, \
             \"split_above\": null}, with off, any, fibonacci, doubling, even or shirts",
        ),
        Field::DueOn | Field::StartsOn | Field::CheckAgainOn => (
            none || is_day(value),
            "a day such as 2026-12-31, or null for none",
        ),
        Field::Cycle => (none || number(value).is_some(), "a cycle number or null"),
        Field::Cycles => (
            none || object::<nonlinear_wire::CycleSettings>(value)
                .is_some_and(|s| s.weeks > 0 && s.weekday < 7 && s.ahead > 0),
            "a weekday, positive whole numbers of weeks and cycles ahead, and whether unfinished issues move on",
        ),
        Field::Project => (
            none || number(value).is_some(),
            "the number of a project, or null for none",
        ),
        Field::Milestone => (
            none || number(value).is_some(),
            "the number of a milestone, or null for none",
        ),
        Field::WaitsFor => (
            is_from && none
                || object::<Diff>(value).is_some_and(|diff| {
                    let mut all = diff.add.iter().chain(&diff.remove);
                    all.all(|project| number(project).is_some())
                }),
            "written as {\"add\": [...], \"remove\": [...]}, with the projects' numbers",
        ),
        Field::Parent => (none || value.is_string(), "an issue's ID, or null for none"),
        Field::ProofLevel => (
            none || one_of(value, &LEVELS),
            "checks, agent or owner, or null to go by the team's rules",
        ),
        Field::Touches | Field::Repos | Field::Teams => (texts(value).is_some(), "a list of texts"),
        Field::Owners => (
            is_from && none
                || object::<Diff>(value)
                    .is_some_and(|diff| diff.add.iter().chain(&diff.remove).all(name)),
            "written as {\"add\": [...], \"remove\": [...]}, with names",
        ),
        Field::Labels => (
            is_from && none
                || object::<Diff>(value)
                    .is_some_and(|diff| diff.add.iter().chain(&diff.remove).all(name)),
            "written as {\"add\": [...], \"remove\": [...]}, with the labels' numbers",
        ),
        Field::DoneMeans => (
            lines(value).is_some(),
            "a list, and each line in it written as {\"id\": 1, \"text\": \"...\"}",
        ),
        Field::Order => (value.is_number(), "a number"),
        Field::Position => (value.is_u64(), "a number from 0 up"),
        Field::Flagged => (flag(value).is_some(), "true or false"),
        Field::RelatedByName | Field::Hidden => (value.is_boolean(), "true or false"),
        Field::WhoChecks => (
            object::<WhoLine>(value).is_some(),
            "written as {\"project\": null, \"type\": null, \"issues\": \"owner\", \"pulls\": null}, \
             with other_kind, any_other, owner or nobody",
        ),
        Field::NotStuck => (
            none || value.is_string() || object::<Stuck>(value).is_some(),
            "why it is stuck, or null if it isn't",
        ),
        Field::Lead | Field::Orchestrator | Field::CheckedBy => {
            (none || name(value), "somebody's name, or null for nobody")
        }
        Field::State => (
            one_of(value, &STATES),
            "planned, started, paused, completed or canceled",
        ),
        Field::ProofRules => (
            object::<BTreeMap<String, String>>(value)
                .is_some_and(|rules| rules.values().all(|l| LEVELS.contains(&l.as_str()))),
            "a level for each type: checks, agent or owner",
        ),
        Field::Group => (
            none || value.is_string()
                || is_from
                    && object::<GroupSeen>(value).is_some_and(|seen| seen.pick_one.is_none()),
            "a group's name, or null for none",
        ),
        Field::PickOne => (
            value.is_boolean()
                || is_from
                    && object::<GroupSeen>(value)
                        .is_some_and(|seen| seen.pick_one.is_some() && seen.group.is_none()),
            "true or false",
        ),
    };
    if fits {
        return Ok(());
    }
    Err(CoreError::InvalidField {
        field,
        message: match field {
            Field::Own => format!("For custom fields, use {wanted}."),
            _ => format!("The {} has to be {wanted}.", field.called()),
        },
    })
}
