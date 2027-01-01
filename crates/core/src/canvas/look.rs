//! How the screens of a project look. Every value has a name, and a screen uses it by that name, so
//! another color changes all screens at once. It is a field of the project like any other.
use nonlinear_wire::{LookValue, ProjectLook};
use rusqlite::{Connection, OptionalExtension};
use std::collections::HashSet;

use super::{get, html::is_a_color};
use crate::{Actor, CoreError, Store};

/// More than this nobody finds anything in, and it goes into every screen.
const MOST: usize = 60;

/// The name of a value, as it stands behind `--`.
pub(crate) fn is_a_name(name: &str) -> bool {
    (1..=40).contains(&name.len())
        && name.starts_with(|c: char| c.is_ascii_lowercase())
        && name
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

pub(super) fn is_a_length(value: &str) -> bool {
    let number = value.trim_end_matches(|c: char| c.is_ascii_alphabetic() || c == '%');
    let unit = &value[number.len()..];
    number
        .parse::<f64>()
        .is_ok_and(|n| n.is_finite() && n >= 0.)
        && (matches!(unit, "px" | "rem" | "em" | "%") || (number == "0" && unit.is_empty()))
}

/// The names of fonts go into CSS as they are.
fn is_a_font(value: &str) -> bool {
    !value.trim().is_empty()
        && value.len() <= 200
        && value
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, ' ' | ',' | '-' | '\'' | '"' | '_' | '.'))
        && value.matches('"').count() % 2 == 0
        && value.matches('\'').count() % 2 == 0
}

type IsFine = fn(&str) -> bool;

pub(crate) fn check(look: &ProjectLook) -> Result<(), CoreError> {
    let wrong = |what: String| Err(CoreError::Invalid(what));
    let one = |name: &str, seen: &mut HashSet<String>| {
        if !is_a_name(name) {
            return wrong(format!(
                "Start the name with a lowercase letter. Use up to 40 lowercase letters, digits, \
                 or hyphens, as in accent-soft. Rename this value\n{}",
                nonlinear_wire::quoted("", name)
            ));
        }
        if !seen.insert(name.into()) {
            return wrong(format!("Two values are called {name}. Rename one of them."));
        }
        Ok(())
    };
    let mut seen = HashSet::new();
    for color in &look.colors {
        one(&color.name, &mut seen)?;
        for value in [&color.light, &color.dark] {
            if !value.starts_with('#') || !is_a_color(value) {
                return wrong(format!("Write the color {} like #2c4a86.", color.name));
            }
        }
    }
    let lists: [(&Vec<LookValue>, IsFine, &str); 3] = [
        (
            &look.fonts,
            is_a_font,
            "a list of fonts, like Inter, sans-serif",
        ),
        (&look.sizes, is_a_length, "a size, like 16px"),
        (&look.corners, is_a_length, "a size, like 12px"),
    ];
    for (values, is_fine, wanted) in lists {
        let mut seen = HashSet::new();
        for LookValue { name, value } in values {
            one(name, &mut seen)?;
            if !is_fine(value) {
                return wrong(format!("Give {name} {wanted}."));
            }
        }
    }
    let count = look.colors.len() + look.fonts.len() + look.sizes.len() + look.corners.len();
    if count > MOST {
        return wrong(format!(
            "Use up to {MOST} values for this project’s screen styles."
        ));
    }
    Ok(())
}

impl Store {
    /// The look that the screens of a canvas go by.
    pub fn canvas_look(&self, actor: Actor, canvas: i64) -> Result<Option<ProjectLook>, CoreError> {
        self.read(|conn| of_project(conn, get(conn, actor, canvas)?.project))
    }
}

pub(super) fn of_project(
    conn: &Connection,
    project: Option<i64>,
) -> Result<Option<ProjectLook>, CoreError> {
    let Some(project) = project else {
        return Ok(None);
    };
    let look: Option<Option<String>> = conn
        .query_row("SELECT look FROM projects WHERE id=?1", [project], |r| {
            r.get(0)
        })
        .optional()?;
    Ok(look
        .flatten()
        .map(|look| serde_json::from_str(&look))
        .transpose()?)
}
