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

/// The text of a file as it is on the disk, or its beginning. Nothing if it isn't there.
fn now(root: &Fenced, path: &str) -> Result<Option<String>, Refusal> {
    let mut bytes = Vec::new();
    match root.file(path) {
        Ok(file) => file.take(BYTES as u64).read_to_end(&mut bytes),
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(missing()),
    }
    .map_err(|_| missing())?;
    if holds_passwords(path, &bytes) {
        return Err(refused());
    }
    Ok(Some(String::from_utf8_lossy(&bytes).into_owned()))
}

/// What the file is called now, if git knows that it has another name.
fn renamed(app: &App, root: &Fenced, path: &str) -> Option<String> {
    let at = Folder::at(app, root).ok()?;
    let (base, _) = at.base(Against::Start).ok()?;
    let mut said = Said::default();
    let changes = at.changes(&base, &[], &mut said).ok()?;
    let mut all = changes.files.iter();
    all.find(|(name, (was, _))| *was == Some(path) && !changes.hidden.contains(*name))
        .map(|(name, _)| (*name).to_owned())
}

/// The lines that a new note is about. A window has marked them, and sends what it showed. For
/// anybody else they are read here.
pub(crate) fn lines_of(app: &App, ctx: &Ctx, spot: &CodeSpot) -> Result<CodeSpot, Refusal> {
    let mut spot = spot.clone();
    let folders = app.store.code_folders(&spot.issue)?;
    if spot.folder.is_empty() {
        let me = app.store.whoami(ctx)?.name;
        let own = folders
            .iter()
            .find(|f| me.as_ref().is_some_and(|me| f.crew.contains(me)));
        let own = own.or(folders.first()).ok_or_else(|| {
            Refusal::invalid(
                "Nobody has worked on this issue in a Git folder yet. Claim it and start there first.",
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
            "This file isn’t in the work folder. Give its path from the top of the repository.",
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
    names: [Option<&str>; 2],
    file: &CodeFile,
) -> Result<Vec<NotePlace>, Refusal> {
    if !matches!(file.kind, CodeKind::Text | CodeKind::Generated) {
        return Ok(Vec::new());
    }
    let mut places = Vec::new();
    let mut folders = None;
    for note in app.store.notes(Actor::Owner, NotesOf::Issue(id.into()))? {
        let PinnedTo::Lines(spot) = note.pin else {
            continue;
        };
        if !names.contains(&Some(&spot.path)) {
            continue;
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

/// Says of each note on code where its lines are now. What can't be read stays as it was saved: a
/// note is never held back for the disk.
pub(crate) fn find_all(app: &App, notes: &mut [NoteView]) {
    if app.is_only_looked_at() || app.is_practice() {
        return;
    }
    let until = Instant::now() + LONGEST;
    let mut folders: BTreeMap<String, Vec<CodeFolder>> = BTreeMap::new();
    // By issue, folder and name, with the name that it has now.
    let mut texts: BTreeMap<[String; 3], Option<(String, String)>> = BTreeMap::new();
    for note in notes {
        let PinnedTo::Lines(spot) = &mut note.pin else {
            continue;
        };
        // Lines of the version before the work don't move.
        if note.state == NoteState::Settled
            || spot.side == CodeSide::Before
            || Instant::now() >= until
        {
            continue;
        }
        let its = folders
            .entry(spot.issue.clone())
            .or_insert_with(|| app.store.code_folders(&spot.issue).unwrap_or_default());
        let Some(its) = shown_in(app, &spot.issue, &spot.folder, its) else {
            continue;
        };
        let key = [spot.issue.clone(), its.n.clone(), spot.path.clone()];
        let text = texts.entry(key).or_insert_with(|| {
            let root = folder(app, &spot.issue, &its.n).ok()?;
            if let Some(text) = now(&root, &spot.path).ok()? {
                return Some((spot.path.clone(), text));
            }
            match renamed(app, &root, &spot.path) {
                Some(path) => now(&root, &path).ok()?.map(|text| (path, text)),
                None => Some((spot.path.clone(), String::new())),
            }
        });
        let Some((path, text)) = text else { continue };
        let there = place(note.id, spot, text);
        spot.path.clone_from(path);
        spot.folder.clone_from(&its.n);
        (spot.from, spot.to) = (there.from, there.to);
        note.found = there.found;
    }
}
