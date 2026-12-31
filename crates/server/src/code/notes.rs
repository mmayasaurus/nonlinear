//! Notes on lines. The store has the words that were marked, and only the disk says where they are now.

use super::*;

/// The same for whoever writes a note and for whoever says where one belongs.
fn refused() -> Refusal {
    Refusal::invalid(
        "This file may hold passwords, so notes can’t quote it. Write a comment on the issue instead.",
    )
}

/// The folder that a note is shown in: its own one, or if that has gone, the newest one that is there.
fn shown_in<'f>(app: &App, id: &str, n: &str, folders: &'f [CodeFolder]) -> Option<&'f CodeFolder> {
    let is_there = |f: &&CodeFolder| folder(app, id, &f.n).is_ok();
    let own = folders.iter().find(|f| f.n == n).filter(is_there);
    own.or_else(|| folders.iter().find(is_there))
}

/// The text of a file as it is on the disk, as the window shows it. Nothing if it isn't there.
fn now(root: &Fenced, path: &str) -> Result<Option<String>, Refusal> {
    let mut bytes = Vec::new();
    match root.file(path) {
        Ok(file) => file.take(BYTES as u64 + 1).read_to_end(&mut bytes),
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(missing()),
    }
    .map_err(|_| missing())?;
    if holds_passwords(path, &bytes) {
        return Err(refused());
    }
    let (text, _) = as_text(bytes)
        .map_err(|()| Refusal::invalid("This file isn’t text, so a note can’t quote it."))?;
    Ok(Some(text))
}

/// What files are called now, by the names that they had when the work began, as far as git knows it.
fn renamed(app: &App, root: &Fenced, until: Instant) -> Option<BTreeMap<String, String>> {
    let mut at = Folder::at(app, root).ok()?;
    at.until = at.until.min(until);
    let (base, _) = at.base(Against::Start).ok()?;
    let mut said = Said::default();
    let changes = at.changes(&base, &[], &mut said).ok()?;
    let all = changes.files.iter();
    let all = all.filter(|(name, _)| !changes.hidden.contains(*name));
    Some(
        all.filter_map(|(name, (was, _))| Some(((*was)?.to_owned(), (*name).to_owned())))
            .collect(),
    )
}

/// The lines that a new note is about. A window has marked them, and sends what it showed. For
/// anybody else they are read here.
pub(crate) fn lines_of(app: &App, ctx: &Ctx, spot: &CodeSpot) -> Result<CodeSpot, CoreError> {
    // Before anything is opened. The store says the same once more, after its look for an earlier answer.
    app.store.may_see_code(ctx.actor, &spot.issue)?;
    // What was refused is for the store to say, if it hasn't answered the same request before.
    read_lines(app, ctx, spot).map_err(|refusal| CoreError::Invalid(refusal.message))
}

fn read_lines(app: &App, ctx: &Ctx, spot: &CodeSpot) -> Result<CodeSpot, Refusal> {
    let mut spot = spot.clone();
    let folders = app.store.code_folders(&spot.issue)?;
    if spot.folder.is_empty() {
        let me = app.store.whoami(ctx)?.name;
        let own = folders
            .iter()
            .find(|f| me.as_ref().is_some_and(|me| f.crew.contains(me)));
        let own = own.or(folders.first()).ok_or_else(|| {
            Refusal::invalid(
                "This issue has no Git work folder yet. Claim the issue and start work in a Git folder.",
            )
        })?;
        spot.folder.clone_from(&own.n);
    }
    let root = folder(app, &spot.issue, &spot.folder)?;
    let at = Folder::at(app, &root)?;
    let (base, _) = at.base(Against::Start)?;
    // A key that was moved over another file is known only from what git has saved.
    let mut said = Said::default();
    let changes = at.changes(&base, &[&spot.path], &mut said)?;
    let text = now(&root, &spot.path)?;
    if changes.hidden.contains(&*spot.path) {
        return Err(refused());
    }
    if ctx.actor == Actor::Owner && spot.quote != QuotedCode::default() {
        return Ok(spot);
    }
    if spot.side == CodeSide::Before {
        return Err(Refusal::invalid("Choose lines that are in the file now."));
    }
    let text = text.ok_or_else(|| {
        Refusal::invalid(
            "This file isn’t in the work folder. Use a path relative to the repository root.",
        )
    })?;
    spot.quote = quote(&text, spot.from, spot.to)?;
    Ok(spot)
}

fn place(note: i64, spot: &CodeSpot, text: &str) -> NotePlace {
    let (at, found) = find_lines(&spot.quote, spot.seen.as_ref(), text, spot.from);
    let (from, to) = at.unwrap_or((spot.from, spot.to));
    NotePlace {
        note,
        side: spot.side,
        from,
        to,
        found,
    }
}

/// Where the notes on this file are in the two texts that the window gets with them.
pub(crate) fn in_file(
    app: &App,
    id: &str,
    n: &str,
    root: &Fenced,
    names: [Option<&str>; 2],
    file: &CodeFile,
) -> Result<Vec<NotePlace>, Refusal> {
    if !matches!(file.kind, CodeKind::Text | CodeKind::Generated) {
        return Ok(Vec::new());
    }
    let until = Instant::now() + LONGEST;
    let mut places = Vec::new();
    let mut folders = None;
    let mut names_now = None;
    for note in app.store.notes(Actor::Owner, NotesOf::Issue(id.into()))? {
        let PinnedTo::Lines(spot) = note.pin else {
            continue;
        };
        if !names.contains(&Some(&spot.path)) {
            // Compared with the last commit, nothing says any more that this file had another name.
            let is_gone =
                || matches!(root.file(&spot.path), Err(e) if e.kind() == ErrorKind::NotFound);
            if names[1].is_some() || !is_gone() {
                continue;
            }
            let known = names_now.get_or_insert_with(|| renamed(app, root, until));
            let known = known.as_ref().and_then(|all| all.get(&spot.path));
            if known.map(String::as_str) != names[0] {
                continue;
            }
        }
        if spot.folder != n {
            let folders: &mut Vec<CodeFolder> = match &mut folders {
                Some(folders) => folders,
                none => none.insert(app.store.code_folders(id)?),
            };
            if shown_in(app, id, &spot.folder, folders).is_none_or(|f| f.n != n) {
                continue;
            }
        }
        let text = side(spot.side, file.before.as_deref(), file.now.as_deref());
        places.push(place(note.id, &spot, text));
    }
    Ok(places)
}

/// What was looked up for one work folder, and is asked only once for all of its notes.
struct There {
    n: String,
    root: Fenced,
    names: Option<Option<BTreeMap<String, String>>>,
    /// By the name in the note, with the name now.
    texts: BTreeMap<String, Option<(String, String)>>,
}

impl There {
    fn text(&mut self, app: &App, path: &str, until: Instant) -> Option<&(String, String)> {
        if !self.texts.contains_key(path) {
            let text = match now(&self.root, path) {
                Ok(Some(text)) => Some((path.to_owned(), text)),
                Ok(None) => {
                    let root = &self.root;
                    let names = self.names.get_or_insert_with(|| renamed(app, root, until));
                    match names.as_ref().and_then(|all| all.get(path)) {
                        Some(name) => {
                            let text = now(root, name).ok().flatten();
                            text.map(|text| (name.clone(), text))
                        }
                        None => Some((path.to_owned(), String::new())),
                    }
                }
                Err(_) => None,
            };
            self.texts.insert(path.to_owned(), text);
        }
        self.texts.get(path).and_then(Option::as_ref)
    }
}

/// Says of each note on code where its lines are now. If the file can't be read, keep the
/// saved location but leave the owner a way to choose other lines.
pub(crate) fn find_all(app: &App, notes: &mut [NoteView]) {
    if app.is_only_looked_at() || app.is_practice() {
        return;
    }
    let until = Instant::now() + LONGEST;
    let mut folders: BTreeMap<String, Vec<CodeFolder>> = BTreeMap::new();
    // By issue and the folder that the note names.
    let mut all: BTreeMap<[String; 2], Option<There>> = BTreeMap::new();
    for note in notes {
        let PinnedTo::Lines(spot) = &mut note.pin else {
            continue;
        };
        // Lines of the version before the work don't move.
        if note.state == NoteState::Settled || spot.side == CodeSide::Before {
            continue;
        }
        note.found = Found::Lost;
        if Instant::now() >= until {
            continue;
        }
        let its = folders
            .entry(spot.issue.clone())
            .or_insert_with(|| app.store.code_folders(&spot.issue).unwrap_or_default());
        let there = all
            .entry([spot.issue.clone(), spot.folder.clone()])
            .or_insert_with(|| {
                let its = shown_in(app, &spot.issue, &spot.folder, its)?;
                Some(There {
                    root: folder(app, &spot.issue, &its.n).ok()?,
                    n: its.n.clone(),
                    names: None,
                    texts: BTreeMap::new(),
                })
            });
        let Some(there) = there else { continue };
        let n = there.n.clone();
        let Some((path, text)) = there.text(app, &spot.path, until) else {
            continue;
        };
        let now = place(note.id, spot, text);
        spot.path.clone_from(path);
        spot.folder = n;
        (spot.from, spot.to) = (now.from, now.to);
        note.found = now.found;
        if now.found == Found::Guess {
            note.now = quote(text, now.from, now.to)
                .ok()
                .filter(|lines| may_be_quoted(path, lines).is_ok());
        }
    }
}
