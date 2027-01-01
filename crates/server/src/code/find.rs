//! Each answer does a short stretch of work. The window asks for another
//! only while the same search is open. No thread waits for a window.
use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;

use nonlinear_core::code::CodePattern;
use nonlinear_wire::{CodeHit, CodeHits, CodeQuery};
use uuid::Uuid;

use super::*;

const PAGE: usize = 100;
const AHEAD: usize = 2_000;
const SEARCH_BYTES: u64 = 5 * 1024 * 1024;

#[derive(Default)]
pub(crate) struct Searches(Mutex<HashMap<Uuid, Search>>);

struct Search {
    id: String,
    folder: String,
    root: Fenced,
    query: CodeQuery,
    pattern: CodePattern,
    paths: VecDeque<String>,
    names_left: usize,
    recent: VecDeque<CodeHit>,
    sent: usize,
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
        offset: Option<usize>,
    ) -> Result<Value, Refusal> {
        let resumed = {
            let mut pending = self.0.lock().map_err(|_| Refusal::crashed())?;
            pending.retain(|_, s| s.last.elapsed() < Duration::from_secs(30));
            next.and_then(|token| pending.remove(&token))
        };
        let scrolling = offset.is_some();
        let offset = offset.or_else(|| resumed.as_ref().map(|s| s.sent));
        let mut restarted = false;
        // A pause or a long scroll back can outlive the cache.
        let mut search = match resumed {
            Some(one) if one.id != id || one.folder != n || one.query != query => {
                return Err(unavailable());
            }
            Some(one) if offset.unwrap_or_default() >= one.first() => {
                if folder(app, &id, &n)?.path() != one.root.path() {
                    return Err(unavailable());
                }
                one
            }
            _ if next.is_some() && offset.is_none() => {
                return Err(Refusal::invalid(
                    "This search ended. Type what you want to find again.",
                ));
            }
            _ => {
                restarted = next.is_some() || offset.unwrap_or_default() > 0;
                Search::new(app, id, n, query)?
            }
        };
        // A rebuilt search has a new ordering. Begin at its first hit so
        // the window can find its old top line, even if the list shrank.
        let mut page = search.read(if restarted {
            0
        } else {
            offset.unwrap_or_default()
        })?;
        page.restarted = restarted;
        // A window can scroll back after reaching the end. A sequential
        // reader without offsets still stops on a null next token.
        if page.total.is_none() || search.sent < search.found || (scrolling && search.found > PAGE)
        {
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
        let paths: VecDeque<_> = names.into_iter().map(|(_, p)| p.to_owned()).collect();
        Ok(Self {
            id,
            folder: n,
            root,
            query,
            pattern,
            names_left: paths.len(),
            paths,
            recent: VecDeque::new(),
            sent: 0,
            file: None,
            hidden,
            found: 0,
            last: Instant::now(),
        })
    }

    fn first(&self) -> usize {
        self.found - self.recent.len()
    }

    fn add(&mut self, hit: CodeHit) {
        self.found += 1;
        self.recent.push_back(hit);
        if self.recent.len() > AHEAD + 1 + 5 * PAGE {
            self.recent.pop_front();
        }
    }

    fn read(&mut self, offset: usize) -> Result<CodeHits, Refusal> {
        self.root.check().map_err(|_| unavailable())?;
        let begun = Instant::now();
        let mut bytes = Vec::new();
        // Count ahead for the footer, within the same time budget as a page.
        while self.found <= offset.saturating_add(AHEAD)
            && begun.elapsed() < Duration::from_millis(75)
        {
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
                    self.add(hit);
                }
                continue;
            }
            let Some(path) = self.paths.pop_front() else {
                break;
            };
            // Every file name precedes every line. During the first pass
            // move paths to the back for the line search, sampling only
            // matching names to check for private or binary content.
            let name = self.names_left > 0;
            let hit = if name {
                self.names_left -= 1;
                let hit = self.pattern.hit(&path, None, &path);
                if hit.is_none() {
                    self.paths.push_back(path);
                    continue;
                }
                hit
            } else {
                None
            };
            let file = match self.root.file(&path) {
                Ok(file) => file,
                Err(e) if e.kind() == ErrorKind::TooManyLinks => {
                    // Only the name, so the owner can choose another app.
                    if let Some(hit) = hit {
                        self.add(hit);
                    }
                    continue;
                }
                Err(_) => continue,
            };
            if !name && !file.metadata().is_ok_and(|info| info.len() <= SEARCH_BYTES) {
                continue;
            }
            bytes.clear();
            let limit = if name { 4096 } else { SEARCH_BYTES + 1 };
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
            if let Some(hit) = hit {
                // The last character of the sample can straddle byte 4096.
                if let Err(why) = std::str::from_utf8(&bytes)
                    && !(bytes.len() == 4096 && why.error_len().is_none())
                {
                    continue;
                }
                self.add(hit);
                if !self.query.words.is_empty() {
                    self.paths.push_back(path);
                }
            } else if let Ok(text) = String::from_utf8(std::mem::take(&mut bytes)) {
                self.file = Some(Reading {
                    path,
                    text,
                    offset: 0,
                    line: 0,
                });
            }
        }
        self.root.check().map_err(|_| unavailable())?;
        let hits: Vec<_> = self
            .recent
            .iter()
            .skip(offset - self.first())
            .take(PAGE - offset % PAGE)
            .cloned()
            .collect();
        self.sent = offset + hits.len();
        Ok(CodeHits {
            hits,
            hidden: self.hidden,
            counted: self.found,
            restarted: false,
            total: (self.paths.is_empty() && self.file.is_none()).then_some(self.found),
            next: None,
        })
    }
}
