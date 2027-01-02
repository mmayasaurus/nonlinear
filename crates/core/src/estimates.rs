//! Estimates on the scale of a team. The scale is asked only when somebody chooses a new one:
//! whatever is there already stays, also in another team.
use nonlinear_wire::{Estimates, Scale};
use rusqlite::Connection;

use crate::CoreError;

pub(crate) fn of_team(conn: &Connection, team: i64) -> Result<Estimates, CoreError> {
    let kept: String = conn
        .prepare_cached("SELECT estimates FROM teams WHERE id = ?1")?
        .query_row([team], |r| r.get(0))?;
    Ok(serde_json::from_str(&kept)?)
}

pub(crate) fn are_off(conn: &Connection, team: i64) -> Result<bool, CoreError> {
    Ok(of_team(conn, team)?.scale == Scale::Off)
}

/// Refuses a number that isn't on the team's scale, and names the steps.
pub(crate) fn can_be_chosen(conn: &Connection, team: i64, size: f64) -> Result<(), CoreError> {
    let estimates = of_team(conn, team)?;
    if estimates.allows(size) {
        return Ok(());
    }
    Err(CoreError::Invalid(format!(
        "{size} isn’t on this team’s scale. Use {}.",
        estimates.steps_in_words()
    )))
}

/// An estimate as the team writes it. Nothing if there is none or the team hides them.
pub(crate) fn shown(team: &str, size: Option<f64>) -> Option<String> {
    let estimates: Estimates = serde_json::from_str(team).unwrap_or_default();
    size.filter(|_| estimates.scale != Scale::Off)
        .map(|size| estimates.name(size))
}

/// A team's setting, for the history.
pub(crate) fn in_words(estimates: &Estimates) -> String {
    match estimates.scale {
        Scale::Off => return "Off".into(),
        Scale::Any => "Any number".into(),
        _ => {
            let steps = estimates.steps();
            let names: Vec<_> = steps.iter().map(|&size| estimates.name(size)).collect();
            names.join(", ")
        }
    }
    .to_owned()
        + &match estimates.split_above {
            Some(most) => format!(" · Suggest splitting issues above {}", estimates.name(most)),
            None => String::new(),
        }
}
