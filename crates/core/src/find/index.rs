//! Keep the last search's cuts and normalized words in memory. A lookup starts
//! with live sources and their rights, never with a list from this index.
use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};

use sha2::{Digest, Sha256};

use super::{Kind, Ref, search::cut_source, sources::Source};
use crate::search::words;

pub(super) struct Column {
    pub length: u32,
    text: String,
}

impl Column {
    pub fn new(text: &str) -> Self {
        let tokens = words(&crate::code::folded(text));
        Self {
            length: tokens.len() as u32,
            text: surrounded(&tokens),
        }
    }

    pub fn count(&self, term: &str) -> u32 {
        if term.is_empty() || self.length == 0 {
            return 0;
        }
        // Advance one word boundary at a time. In “a a a” the phrase “a a”
        // occurs twice, and adjacent matches share a boundary too.
        let mut rest = self.text.as_str();
        let mut count = 0u32;
        while let Some(at) = rest.find(term) {
            count += 1;
            rest = &rest[at + 1..];
        }
        count
    }
}

// A token never contains a space. The same boundaries work for whole words
// and quoted phrases, without a String allocation for every stored token.
pub(super) fn surrounded(tokens: &[String]) -> String {
    if tokens.is_empty() {
        return String::new();
    }
    format!(" {} ", tokens.join(" "))
}

pub(super) struct Part {
    pub at: Ref,
    pub print: [u8; 32],
    pub body: Column,
}

pub(super) struct Section {
    pub heading_offsets: Vec<usize>,
    pub headings: Arc<[Arc<str>]>,
    pub titles: Vec<Column>,
    pub parts: Vec<Part>,
}

pub(super) struct Document {
    pub name: Column,
    pub sections: Vec<Section>,
    signature: [u8; 32],
}

impl Document {
    fn cut(source: &Source, size: usize, signature: [u8; 32]) -> Self {
        let mut sections: Vec<Section> = Vec::new();
        for p in cut_source(source, size) {
            let part = Part {
                at: p.at,
                print: p.print,
                body: Column::new(&p.text),
            };
            if let Some(section) = sections.last_mut()
                && Arc::ptr_eq(&section.headings, &p.heading)
            {
                section.parts.push(part);
            } else {
                sections.push(Section {
                    titles: p.heading.iter().map(|h| Column::new(h)).collect(),
                    headings: p.heading,
                    heading_offsets: p.heading_offsets,
                    parts: vec![part],
                });
            }
        }
        Self {
            name: Column::new(&source.name),
            sections,
            signature,
        }
    }
}

type Documents = HashMap<(Kind, i64), Arc<Document>>;

#[derive(Default)]
pub(crate) struct Index(Mutex<Arc<Documents>>);

impl Index {
    pub(crate) fn clear(&self) {
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = Arc::default();
    }

    pub(super) fn read(
        &self,
        load: impl FnOnce() -> Result<Vec<Source>, crate::CoreError>,
        size: usize,
        full: bool,
    ) -> Result<Vec<(Source, Arc<Document>)>, crate::CoreError> {
        let before = self
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone();
        let sources = load()?;
        // Visibility belongs to this snapshot alone. A narrower read must not
        // evict everything only the other readers can see.
        let mut next = if full {
            Documents::with_capacity(sources.len())
        } else {
            (*before).clone()
        };
        let mut visible = Vec::with_capacity(sources.len());
        for source in sources {
            // A version alone isn't enough. A custom field or file availability
            // can change the searchable text without changing that number.
            let key = (source.kind, source.id);
            let signature = Sha256::new_with_prefix(size.to_le_bytes())
                .chain_update(source.version.to_le_bytes())
                .chain_update(source.name.len().to_le_bytes())
                .chain_update(&source.name)
                .chain_update(source.file_hash.as_deref().unwrap_or(&source.body))
                .finalize()
                .into();
            let doc = before
                .get(&key)
                .filter(|doc| doc.signature == signature)
                .cloned()
                .unwrap_or_else(|| Arc::new(Document::cut(&source, size, signature)));
            next.insert(key, doc.clone());
            visible.push((source, doc));
        }
        let mut current = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        // A late search can't put back words after emptying the Trash.
        if Arc::ptr_eq(&before, &current) {
            *current = Arc::new(next);
        }
        Ok(visible)
    }
}
