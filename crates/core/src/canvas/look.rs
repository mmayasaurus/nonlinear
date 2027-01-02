//! How the screens of a project look. Every value has a name, and a screen uses it by that name, so
//! another color changes all screens at once. It is a field of the project like any other.
use nonlinear_wire::{LookValue, ProjectLook};
use rusqlite::{Connection, OptionalExtension};
use std::collections::HashSet;

use super::{css, get, html};
use crate::{Actor, CoreError, Store};

/// Only the bytes the window sent. Neither reader opens a file or follows a link.
pub fn read_styles(
    css: &str,
    part: Option<&str>,
    look: Option<&ProjectLook>,
) -> Result<nonlinear_wire::StylesRead, CoreError> {
    let mut out = nonlinear_wire::StylesRead::default();
    if let Some(look) = look {
        check(look)?;
        let rest = "To see all values, run `non canvas look <canvas-number>`.";
        out.text = Some(look.in_short(rest));
    }
    css::variables(css, &mut out)?;
    if let Some(part) = part {
        let (html, left) = html::read_part(part)?;
        out.html = Some(html);
        out.left_out.extend(left);
    }
    Ok(out)
}

/// The name of a value, as it stands behind `--`.
pub(crate) fn is_a_name(name: &str) -> bool {
    name.starts_with(|c: char| c.is_ascii_lowercase()) && is_a_suffix(name)
}

/// After a prefix, a scale can use numbers, as in --space-2.
pub(super) fn is_a_suffix(name: &str) -> bool {
    (1..=40).contains(&name.len())
        && !name.starts_with('-')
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

/// The names of fonts go into CSS as they are, so each quotation mark has to end in there: one of the
/// other kind can stand inside of it, and counting them isn't enough.
fn is_a_font(value: &str) -> bool {
    let mut open = None;
    for c in value.chars().filter(|c| matches!(c, '\'' | '"')) {
        match open {
            None => open = Some(c),
            Some(mark) if mark == c => open = None,
            Some(_) => (),
        }
    }
    open.is_none()
        && !value.trim().is_empty()
        && value.len() <= 200
        && value
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, ' ' | ',' | '-' | '\'' | '"' | '_' | '.'))
}

type IsFine = fn(&str) -> bool;

pub(crate) fn check(look: &ProjectLook) -> Result<(), CoreError> {
    let wrong = |what: String| Err(CoreError::Invalid(what));
    let one = |name: &str, key: String, seen: &mut HashSet<String>| {
        if !is_a_suffix(name) || (key == name && !is_a_name(name)) {
            return wrong(format!(
                "Rename this value. Use up to 40 lowercase letters, digits or hyphens. \
                 Start color names with a letter and other names with a letter or digit.\n{}",
                nonlinear_wire::quoted("", name)
            ));
        }
        if !seen.insert(key) {
            return wrong(format!("Two values are called {name}. Rename one of them."));
        }
        Ok(())
    };
    let mut seen = HashSet::new();
    for color in &look.colors {
        one(&color.name, color.name.clone(), &mut seen)?;
        for value in
            std::iter::once(&color.light).chain((!color.dark.is_empty()).then_some(&color.dark))
        {
            if !value.starts_with('#') || !html::is_a_color(value) {
                return wrong(format!("Write the color {} like #2c4a86.", color.name));
            }
        }
    }
    let lists: [(&[LookValue], &str, IsFine, &str); 7] = [
        (
            &look.fonts,
            "font-",
            is_a_font,
            "Enter a list of fonts for {name}, such as Inter, sans-serif.",
        ),
        (
            &look.sizes,
            "size-",
            is_a_length,
            "Enter a text size for {name}, such as 16px.",
        ),
        (
            &look.corners,
            "corner-",
            is_a_length,
            "Enter a corner radius for {name}, such as 12px.",
        ),
        (
            &look.spacing,
            "space-",
            is_a_length,
            "Enter a spacing value for {name}, such as 8px.",
        ),
        (
            &look.shadows,
            "shadow-",
            css::shadow,
            "Enter a shadow for {name}, such as 0 4px 12px #0002.",
        ),
        (
            &look.logos,
            "logo-",
            html::is_a_picture,
            "Choose a PNG, JPEG, GIF or WebP picture for {name}.",
        ),
        (
            &look.parts,
            "part:",
            |value| !value.is_empty() && html::may_be_saved(value).is_ok(),
            "Preview the HTML for {name} and correct any problems.",
        ),
    ];
    for (values, prefix, is_fine, wanted) in lists {
        for item in values {
            let name = &item.name;
            one(name, format!("{prefix}{name}"), &mut seen)?;
            if !is_fine(&item.value) || item.dark.as_deref().is_some_and(|value| !is_fine(value)) {
                return wrong(wanted.replace("{name}", name));
            }
        }
    }
    Ok(())
}

impl Store {
    /// The look that the screens of a canvas go by.
    pub fn canvas_look(&self, actor: Actor, canvas: i64) -> Result<Option<ProjectLook>, CoreError> {
        self.read(|conn| of_project(conn, get(conn, actor, canvas)?.project))
    }
}

pub(crate) fn of_project(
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
