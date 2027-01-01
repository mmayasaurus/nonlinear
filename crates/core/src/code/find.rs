//! One compiled pattern for a search, on disk and in file names.
use nonlinear_wire::{CodeHit, CodeQuery};
use regex::{Regex, RegexBuilder};

pub struct CodePattern {
    words: Regex,
    only: Option<Regex>,
}

impl CodePattern {
    pub fn new(query: &CodeQuery) -> Result<Self, &'static str> {
        let source = if query.pattern {
            query.words.clone()
        } else {
            regex::escape(&query.words)
        };
        let words = RegexBuilder::new(&source).case_insensitive(!query.case).build()
            .map_err(|_| "Can’t read this pattern. Check the brackets and backslashes, or turn off Pattern.")?;
        let only = query
            .only
            .as_ref()
            .map(|filter| {
                let path = regex::escape(filter)
                    .replace(r"\*", ".*")
                    .replace(r"\?", ".");
                let path = if filter.contains(['*', '?']) {
                    format!("^{path}$")
                } else {
                    path
                };
                RegexBuilder::new(&path)
                    .case_insensitive(!query.case)
                    .build()
                    .map_err(|_| "Can’t read the file filter. Try a shorter path.")
            })
            .transpose()?;
        Ok(Self { words, only })
    }

    pub fn includes(&self, path: &str) -> bool {
        self.only.as_ref().is_none_or(|only| only.is_match(path))
    }

    pub fn hit(&self, path: &str, line: Option<u32>, text: &str) -> Option<CodeHit> {
        if self.words.as_str().is_empty() {
            return Some(CodeHit {
                path: path.into(),
                line,
                text: text.into(),
                at: Vec::new(),
            });
        }
        let mut hits = self.words.find_iter(text);
        let first = hits.next()?;
        let start = if line.is_some() {
            text.floor_char_boundary(first.start().saturating_sub(100))
        } else {
            0
        };
        let end = if line.is_some() {
            text.ceil_char_boundary((first.start() + 220).min(text.len()))
        } else {
            text.len()
        };
        let mut at = Vec::new();
        let mut pos = start;
        let mut offset = 0;
        for found in std::iter::once(first).chain(hits) {
            if found.start() >= end {
                break;
            }
            let from = offset + text[pos..found.start()].encode_utf16().count() as u32;
            pos = found.end().min(end);
            offset = from + text[found.start()..pos].encode_utf16().count() as u32;
            if offset > from {
                at.push((from, offset));
            }
            if pos == end {
                break;
            }
        }
        Some(CodeHit {
            path: path.to_owned(),
            line,
            text: text[start..end].to_owned(),
            at,
        })
    }
}
