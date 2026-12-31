//! Passages of a text, and the order of hits among those the reader may see.

mod cache;
pub(crate) use cache::Pdfs;
pub use cache::{Cache, Cached};
mod index;
pub(crate) use index::Index;
mod join;
mod map;
mod meaning;
mod order;
mod search;
mod settings;
pub(crate) mod sources;

pub use meaning::{Meaning, Numbers, Prepared, WIDTH, Work};
pub use search::Search;
pub(crate) use search::brief_pages;
pub use settings::Finding;
pub(crate) use settings::settings;
mod passages;

pub use join::{Found, Size, Why, join};
pub use order::{Counted, WordHit, by_words};
pub use passages::{Passage, for_numbers, passages};

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Kind {
    Issue,
    Comment,
    Decision,
    File,
    Page,
    Note,
    Code,
    Chat,
    Fact,
    CodeNote,
}

/// The bytes from `from` up to (but not including) `to` in this version.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Ref {
    pub kind: Kind,
    pub id: i64,
    pub version: i64,
    pub from: u32,
    pub to: u32,
}
