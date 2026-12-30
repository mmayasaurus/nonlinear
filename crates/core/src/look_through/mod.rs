//! A look at the text itself, without asking a service or opening a file.

mod forms;
mod named;

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Kind {
    Key,
    Password,
}

/// Byte offsets in the original text. The end is just past the last letter.
#[derive(Debug, PartialEq, Eq)]
pub struct Found {
    pub from: usize,
    pub to: usize,
    pub kind: Kind,
    pub why: String,
}

/// It knows the forms on its list, no more. A password without a label,
/// an unfamiliar key or a disguised value can pass. A match can be harmless.
/// Nothing here checks whether a key works.
pub fn keys_only(text: &str) -> Vec<Found> {
    matches(text)
        .into_iter()
        .map(|m| Found {
            from: m.from,
            to: m.to,
            kind: m.kind,
            why: m.form.to_owned(),
        })
        .collect()
}

pub(crate) struct Hit {
    pub from: usize,
    to: usize,
    kind: Kind,
    pub form: &'static str,
}

pub(crate) fn matches(text: &str) -> Vec<Hit> {
    let mut hits = Vec::new();
    forms::find(text, &mut hits);
    // Keep the whole of two overlapping matches, even if neither covers the other.
    hits.sort_by_key(|hit| {
        (
            hit.from,
            std::cmp::Reverse(hit.to),
            hit.kind == Kind::Password,
        )
    });
    hits.dedup_by(|later, first| {
        if later.from >= first.to {
            return false;
        }
        first.to = first.to.max(later.to);
        true
    });
    hits
}
