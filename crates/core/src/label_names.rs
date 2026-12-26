//! How a label is written: on one line, as a name or as a group and a name.

use std::collections::HashMap;

use nonlinear_wire::name_key;

use crate::CoreError;
use crate::issues::breaks_line;
use crate::sizes::{LABEL, LABELS, SHORTER, at_most};

/// The label that means the owner checks the work in person.
pub(crate) const OWNER_CHECKS: &str = "I want to see it";

/// A label as someone wrote it.
pub(crate) struct Label<'a> {
    pub written: &'a str,
    pub group: Option<&'a str>,
    pub name: &'a str,
    pub key: LabelKey,
}

/// A label's group, if it has one, and its name, in the form names are compared
/// in. Compared here because SQLite only ignores capitals in plain English
/// letters.
pub(crate) type LabelKey = (Option<String>, String);

pub(crate) fn label_key(group: Option<&str>, name: &str) -> LabelKey {
    (group.map(name_key), name_key(name))
}

pub(crate) fn parse_label(written: &str) -> Result<Label<'_>, CoreError> {
    at_most(LABEL, written, "A label", SHORTER)?;
    let (group, name) = match written.split_once('›') {
        Some((group, name)) => (Some(group.trim()), name.trim()),
        None => (None, written.trim()),
    };
    // A part that shows as nothing is as good as missing.
    let blank = |part: &str| name_key(part).is_empty();
    if blank(name)
        || group.is_some_and(blank)
        || name.contains('›')
        || written.chars().any(breaks_line)
    {
        return Err(not_a_label(written));
    }
    Ok(Label {
        written,
        group,
        name,
        key: label_key(group, name),
    })
}

fn not_a_label(written: &str) -> CoreError {
    CoreError::Invalid(format!(
        "\"{written}\" isn't a label. Write it on one line, as Name or as Group › Name."
    ))
}

/// The two parts of a label that were given one by one, each as it is stored.
pub(crate) fn clean_label<'a>(
    group: Option<&'a str>,
    name: &'a str,
) -> Result<(Option<&'a str>, &'a str), CoreError> {
    let (group, name) = (group.map(str::trim), name.trim());
    let written = in_group(group, name);
    let read = parse_label(&written)?;
    // Written together they have to come apart where they were put together.
    if (read.group, read.name) != (group, name) {
        return Err(not_a_label(&written));
    }
    Ok((group, name))
}

/// A label as it is shown.
pub(crate) fn in_group(group: Option<&str>, name: &str) -> String {
    match group {
        Some(group) => format!("{group} › {name}"),
        None => name.to_owned(),
    }
}

/// Whether that is the label for the owner's own look.
pub(crate) fn own_look(group: Option<&str>, name: &str) -> bool {
    label_key(group, name) == label_key(None, OWNER_CHECKS)
}

/// The labels someone wrote, each of them once: spelled as at first, and in the
/// place where it is last, because the last one of a pick-one group stays.
pub(crate) fn parse_labels(written: &[String]) -> Result<Vec<Label<'_>>, CoreError> {
    let mut found: HashMap<LabelKey, (usize, Label)> = HashMap::new();
    for (place, written) in written.iter().enumerate() {
        let label = parse_label(written)?;
        found
            .entry(label.key.clone())
            .and_modify(|(last, _)| *last = place)
            .or_insert((place, label));
        if found.len() > LABELS {
            return Err(CoreError::Invalid(format!(
                "An issue can have {LABELS} labels at most. Leave out the ones that matter least."
            )));
        }
    }
    let mut found: Vec<(usize, Label)> = found.into_values().collect();
    found.sort_by_key(|(last, _)| *last);
    Ok(found.into_iter().map(|(_, label)| label).collect())
}
