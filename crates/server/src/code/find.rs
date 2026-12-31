//! Each answer does a short stretch of work. The window asks for another
//! only while the same search is open. No thread waits for a window.
use std::collections::HashMap;
use std::sync::Mutex;

use nonlinear_core::code::CodePattern;
use nonlinear_wire::{CodeHits, CodeQuery};
use uuid::Uuid;

use super::*;

const SEARCH_BYTES: u64 = 5 * 1024 * 1024;

#[derive(Default)]
pub(crate) struct Searches(Mutex<HashMap<Uuid, Search>>);

struct Search {
    id: String,
    folder: String,
    root: Fenced,
    query: CodeQuery,
    pattern: CodePattern,
    paths: Vec<String>,
    file: Option<Reading>,
    hidden: u32,
    found: usize,
    last: Instant,
}

struct Reading {
    path: String,
    text: String,
    offset: usize,
    line: u32,
}

impl Searches {
    pub(crate) fn part(
        &self,
        app: &App,
        id: String,
        n: String,
        query: CodeQuery,
        next: Option<Uuid>,
    ) -> Result<Value, Refusal> {
        let resumed = {
            let mut pending = self.0.lock().map_err(|_| Refusal::crashed())?;
            pending.retain(|_, s| s.last.elapsed() < Duration::from_secs(30));
            next.and_then(|token| pending.remove(&token))
        };
        let mut search = if next.is_some() {
            let one = resumed
                .filter(|s| s.id == id && s.folder == n && s.query == query)
                .ok_or_else(|| {
                    Refusal::invalid("This search ended. Type what you want to find again.")
                })?;
            if folder(app, &id, &n)?.path() != one.root.path() {
                return Err(unavailable());
            }
            one
        } else {
            Search::new(app, id, n, query)?
        };
        let mut page = search.read()?;
        if search.paths.is_empty() && search.file.is_none() {
            page.total = Some(search.found);
        } else {
            let token = Uuid::new_v4();
            page.next = Some(token);
            search.last = Instant::now();
            let mut pending = self.0.lock().map_err(|_| Refusal::crashed())?;
            // Only abandoned cursors need bounding. A live search can
            // always keep reading, however many results it has.
            if pending.len() >= 16
                && let Some((&old, _)) = pending.iter().min_by_key(|(_, s)| s.last)
            {
                pending.remove(&old);
            }
            pending.insert(token, search);
        }
        Ok(json!(page))
    }
}

impl Search {
    fn new(app: &App, id: String, n: String, query: CodeQuery) -> Result<Self, Refusal> {
        let pattern = CodePattern::new(&query).map_err(Refusal::invalid)?;
        let root = folder(app, &id, &n)?;
        let here = Folder::at(app, &root)?;
        let base = here.base(Against::Start)?.0;
        let mut said = Said::default();
        let changes = here.changes(&base, &[], &mut said)?;
        let list = here.names(&["--cached", "--others"])?;
        let ignored = here.names(&["--cached", "--ignored"])?;
        let ignored: HashSet<_> = paths(&ignored).collect();
        let mut hidden = 0;
        let mut names = Vec::new();
        for path in paths(&list) {
            let changed = changes.files.contains_key(path);
            if (!changed && query.changed)
                || ignored.contains(path)
                || !can_count(Path::new(path))
                || !pattern.includes(path)
            {
                continue;
            }
            if changes.hidden.contains(path) || holds_passwords(path, &[]) {
                hidden += 1;
                continue;
            }
            names.push((!changed, path));
        }
        names.sort_unstable();
        names.dedup();
        let paths = names.into_iter().rev().map(|(_, p)| p.to_owned()).collect();
        Ok(Self {
            id,
            folder: n,
            root,
            query,
            pattern,
            paths,
            file: None,
            hidden,
            found: 0,
            last: Instant::now(),
        })
    }

    fn read(&mut self) -> Result<CodeHits, Refusal> {
        self.root.check().map_err(|_| unavailable())?;
        let mut page = CodeHits::default();
        let begun = Instant::now();
        let names_only = self.query.words.is_empty();
        let mut bytes = Vec::new();
        while page.hits.len() < 100 && begun.elapsed() < Duration::from_millis(75) {
            if let Some(file) = &mut self.file {
                let rest = &file.text[file.offset..];
                if rest.is_empty() {
                    self.file = None;
                    continue;
                }
                let line = rest.split_inclusive('\n').next().unwrap_or(rest);
                file.offset += line.len();
                file.line += 1;
                let line = line
                    .strip_suffix('\n')
                    .map_or(line, |s| s.strip_suffix('\r').unwrap_or(s));
                if let Some(hit) = self.pattern.hit(&file.path, Some(file.line), line) {
                    page.hits.push(hit);
                }
                continue;
            }
            let Some(path) = self.paths.pop() else { break };
            let Ok(file) = self.root.file(&path) else {
                continue;
            };
            if !names_only && !file.metadata().is_ok_and(|info| info.len() <= SEARCH_BYTES) {
                continue;
            }
            bytes.clear();
            let limit = if names_only { 4096 } else { SEARCH_BYTES + 1 };
            if file.take(limit).read_to_end(&mut bytes).is_err()
                || bytes.len() as u64 > SEARCH_BYTES
                || bytes.contains(&0)
            {
                continue;
            }
            if holds_passwords(&path, &bytes) {
                self.hidden += 1;
                continue;
            }
            // The last character of the sample can straddle byte 4096.
            if let Err(why) = std::str::from_utf8(&bytes)
                && !(names_only && bytes.len() == 4096 && why.error_len().is_none())
            {
                continue;
            }
            if let Some(hit) = self.pattern.hit(&path, None, &path) {
                page.hits.push(hit);
            }
            if !names_only && let Ok(text) = String::from_utf8(std::mem::take(&mut bytes)) {
                self.file = Some(Reading {
                    path,
                    text,
                    offset: 0,
                    line: 0,
                });
            }
        }
        self.root.check().map_err(|_| unavailable())?;
        self.found += page.hits.len();
        page.hidden = self.hidden;
        Ok(page)
    }
}
