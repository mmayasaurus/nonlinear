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
    hidden: u32,
    found: usize,
    last: Instant,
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
        let mut search = if let Some(token) = next {
            let one = self
                .0
                .lock()
                .map_err(|_| Refusal::crashed())?
                .remove(&token)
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
        if !page.cut && !search.paths.is_empty() {
            let token = Uuid::new_v4();
            page.next = Some(token);
            search.last = Instant::now();
            let mut pending = self.0.lock().map_err(|_| Refusal::crashed())?;
            pending.retain(|_, s| s.last.elapsed() < Duration::from_secs(30));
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
            hidden,
            found: 0,
            last: Instant::now(),
        })
    }

    fn read(&mut self) -> Result<CodeHits, Refusal> {
        self.root.check().map_err(|_| unavailable())?;
        let mut page = CodeHits::default();
        let begun = Instant::now();
        let mut text = String::new();
        while let Some(path) = self.paths.pop() {
            if let Ok(file) = self.root.file(&path)
                && file.metadata().is_ok_and(|info| info.len() <= SEARCH_BYTES)
            {
                text.clear();
                if file
                    .take(SEARCH_BYTES + 1)
                    .read_to_string(&mut text)
                    .is_ok_and(|n| n as u64 <= SEARCH_BYTES)
                    && !text.contains('\0')
                {
                    if holds_passwords(&path, text.as_bytes()) {
                        self.hidden += 1;
                    } else {
                        if let Some(hit) = self.pattern.hit(&path, None, &path) {
                            page.hits.push(hit);
                        }
                        if !self.query.words.is_empty() {
                            for (i, line) in text.lines().enumerate() {
                                if let Some(hit) = self.pattern.hit(&path, Some(i as u32 + 1), line)
                                {
                                    page.hits.push(hit);
                                    if self.found + page.hits.len() > FILES {
                                        break;
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if self.found + page.hits.len() > FILES {
                page.hits.truncate(FILES - self.found);
                page.cut = true;
                break;
            }
            if page.hits.len() >= 100 || begun.elapsed() >= Duration::from_millis(75) {
                break;
            }
        }
        self.root.check().map_err(|_| unavailable())?;
        self.found += page.hits.len();
        page.hidden = self.hidden;
        Ok(page)
    }
}
