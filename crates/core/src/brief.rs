//! A brief: everything needed to start on an issue, in about a page. This is
//! how it is put together and kept short. `brief_parts.rs` says what is in it.

use crate::brief_parts;
use crate::claims::quiet_before;
use crate::issues::find_issue;
use crate::views::issue_view;
use crate::{CoreError, Ctx, Store};

/// A brief stays under this many words, as far as it may be shortened.
const WORD_LIMIT: usize = 1500;

/// One part of a brief.
pub(crate) struct Part {
    /// What `--part` calls it.
    pub name: &'static str,
    pub heading: &'static str,
    /// What it says when there is nothing in it.
    pub empty: &'static str,
    pub entries: Vec<String>,
}

/// The parts that can be shortened, the first to go first, each with how many of
/// its first entries stay. The others are never shortened.
const CUT: [(&str, usize); 6] = [
    ("nearby", 0),
    ("related", 0),
    ("learned", 0),
    ("decided", 0),
    ("handoff", 2),
    ("how", 0),
];

impl Store {
    /// The brief of an issue, as Markdown. `part` gives that part alone, whole.
    pub fn brief(&self, ctx: &Ctx, id: &str, part: Option<&str>) -> Result<String, CoreError> {
        self.read(|conn| {
            let issue = find_issue(conn, id)?;
            let quiet_before = quiet_before(conn, self.now(), self.limits())?;
            let view = issue_view(conn, issue.id, quiet_before)?;
            let gap = self.limits().gap;
            let parts = brief_parts::parts(conn, ctx, self.now(), gap, &issue, &view)?;
            let Some(name) = part else {
                return Ok(shortened(parts, &issue.name));
            };
            let Some(one) = parts.iter().find(|part| part.name == name) else {
                let names: Vec<&str> = parts.iter().map(|part| part.name).collect();
                return Err(CoreError::Invalid(format!(
                    "A brief has no part called \"{name}\". Choose one of: {}.",
                    names.join(", ")
                )));
            };
            Ok(written(one, 0))
        })
    }
}

/// The whole brief. When it is too long, whole entries are left out, the last
/// of a part first, and it ends by saying how to see them.
fn shortened(mut parts: Vec<Part>, id: &str) -> String {
    let mut left = vec![0; parts.len()];
    let mut text = whole(&parts, &left, id);
    for (name, keep) in CUT {
        let Some(at) = parts.iter().position(|part| part.name == name) else {
            continue;
        };
        while text.split_whitespace().count() >= WORD_LIMIT && parts[at].entries.len() > keep {
            parts[at].entries.pop();
            left[at] += 1;
            text = whole(&parts, &left, id);
        }
    }
    text
}

fn whole(parts: &[Part], left: &[usize], id: &str) -> String {
    let mut text: Vec<String> = parts
        .iter()
        .zip(left)
        .map(|(part, left)| written(part, *left))
        .collect();
    let missing: Vec<String> = parts
        .iter()
        .zip(left)
        .filter(|(_, left)| **left > 0)
        .map(|(part, left)| {
            let entries = if *left == 1 { "entry" } else { "entries" };
            format!(
                "- {}: {left} {entries}. Run: non brief {id} --part {}",
                part.heading, part.name
            )
        })
        .collect();
    if !missing.is_empty() {
        text.push(format!("Left out:\n{}", missing.join("\n")));
    }
    text.join("\n\n")
}

/// A part under its heading. `left` is how many of its entries aren't there.
fn written(part: &Part, left: usize) -> String {
    let body = match (part.entries.is_empty(), left) {
        (false, _) => part.entries.join("\n\n"),
        (true, 0) => part.empty.into(),
        (true, _) => "Left out to keep this short. See the end.".into(),
    };
    format!("## {}\n{body}", part.heading)
}
