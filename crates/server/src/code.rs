//! Worktree comparisons and edits. Git supplies names and committed blobs. The only
//! working files we read ourselves come through the issue's fence.

use std::collections::{BTreeMap, HashSet};
use std::io::{ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use base64::{Engine, engine::general_purpose::STANDARD};
use nonlinear_core::code::{
    Fenced, find_lines, holds_passwords, inside, may_be_quoted, quote, side,
};
use nonlinear_core::{Actor, CoreError, Ctx, scratch_folder};
use nonlinear_wire::{
    Against, CodeChange, CodeFile, CodeFolder, CodeHow, CodeKind, CodeLook, CodeSide, CodeSpot,
    Found, NotePlace, NoteState, NoteView, NotesOf, PinnedTo, QuotedCode, WindowOp,
};
use serde_json::{Value, json};

use crate::door::App;
use crate::git::{Git, object_id};
use crate::refusal::Refusal;
use crate::work::can_count;

const LIST: u64 = 64 * 1024 * 1024;
/// So much of a text is shown, and of a picture.
const BYTES: usize = 1024 * 1024;
const PICTURE: u64 = 8 * 1024 * 1024;
const FILES: usize = 2000;
/// How long the window waits for all of git's answers together.
const LONGEST: Duration = Duration::from_secs(10);

fn unavailable() -> Refusal {
    Refusal::invalid(
        "Couldn’t read the work folder. Check that it’s still there and that Git can open it.",
    )
}

const NO_ROOM: &str = "Couldn’t compare the files because Nonlinear couldn’t write to its data folder. Make sure its disk is connected and has free space, then try again.";

const LINKED: &str = "This file has more than one name. Saving here would leave the other names pointing to the old version.";

fn missing() -> Refusal {
    Refusal::invalid("This file isn’t available. Choose another file or check the work folder.")
}

pub(crate) fn folder(app: &App, id: &str, n: &str) -> Result<Fenced, Refusal> {
    if app.is_only_looked_at() || app.is_practice() {
        return Err(Refusal::forbidden(
            "Open this issue in your current copy to see its files.",
        ));
    }
    let root = app.store.code_root(id, n)?;
    root.open(app.settings.watching.user.as_deref())
        .map_err(|_| unavailable())
}

pub(crate) fn read(app: &App, op: WindowOp) -> Result<Value, Refusal> {
    match op {
        WindowOp::CodeLook {
            id,
            folder: n,
            against,
        } => Folder::at(app, &folder(app, &id, &n)?)?.look(app, against),
        WindowOp::CodeFile {
            id,
            folder: n,
            against,
            path,
            was,
            anyway,
        } => {
            let root = folder(app, &id, &n)?;
            // A rename may have changed since the window listed the files. Place notes by
            // the same two names that we used to read the text.
            let (mut file, was) =
                Folder::at(app, &root)?.file(against, &path, was.as_deref(), anyway)?;
            file.notes = in_file(app, &id, &n, &root, [Some(&*path), was.as_deref()], &file)?;
            Ok(json!(file))
        }
        WindowOp::CodeTree { id, folder: n } => Folder::at(app, &folder(app, &id, &n)?)?.tree(),
        _ => Err(missing()),
    }
}

/// Use exactly the comparison and visibility rules of the Changes page.
pub(crate) fn uncommitted(
    app: &App,
    root: &Fenced,
    budget: Option<&nonlinear_core::TurnBudget>,
) -> Result<Vec<String>, Refusal> {
    let folder = Folder::limited(app, root, budget)?;
    let (base, _) = folder.base(Against::LastCommit)?;
    let mut said = Said::default();
    let changes = folder.changes(&base, &[], &mut said)?;
    Ok(changes
        .files
        .into_keys()
        .filter(|name| !changes.hidden.contains(name))
        .map(str::to_owned)
        .collect())
}

/// What a file was called before, and what happened to it.
struct Changes<'a> {
    files: BTreeMap<&'a str, (Option<&'a str>, CodeHow)>,
    hidden: HashSet<&'a str>,
}

/// What git answers, kept for as long as the names in it are used.
#[derive(Default)]
struct Said {
    saved: Vec<u8>,
    unstaged: Vec<u8>,
    new: Vec<u8>,
}

/// One question about a work folder. All of it together takes no longer than one answer may.
struct Folder<'a> {
    root: &'a Fenced,
    /// Nonlinear's own folder.
    data: &'a Path,
    git: Git<'a>,
    begun: Instant,
    until: Instant,
    list: u64,
    /// How the repository writes the names of commits.
    format: String,
    index: PathBuf,
    /// Nothing before the first commit.
    head: Option<String>,
    /// The whole name of the branch. Nothing if a commit is checked out by itself.
    branch: Option<String>,
}

impl<'a> Folder<'a> {
    fn at(app: &'a App, root: &'a Fenced) -> Result<Self, Refusal> {
        Self::limited(app, root, None)
    }

    fn limited(
        app: &'a App,
        root: &'a Fenced,
        budget: Option<&nonlinear_core::TurnBudget>,
    ) -> Result<Self, Refusal> {
        let how = &app.settings.watching;
        let begun = Instant::now();
        let mut at = Folder {
            root,
            data: app.store.dir(),
            git: Git {
                program: &how.git,
                patience: how.patience,
                worktree: root.path(),
            },
            begun,
            until: budget
                .map_or(begun + LONGEST, |b| b.until)
                .min(begun + how.patience.min(LONGEST)),
            // Split what is left between the git questions, including the index refresh.
            list: budget.map_or(LIST, |b| b.bytes / 8),
            format: String::new(),
            index: PathBuf::new(),
            head: None,
            branch: None,
        };
        if !at.git.can_start() {
            return Err(unavailable());
        }
        let info = at.ask(&[
            "rev-parse",
            "--is-inside-work-tree",
            "--show-prefix",
            "--show-object-format",
            "--git-path",
            "index",
            "--revs-only",
            "HEAD^{commit}",
        ])?;
        // Nothing stands before the names of its files, or it isn't the top of this worktree.
        let info = str::from_utf8(&info).ok();
        let mut parts = info
            .and_then(|s| s.strip_prefix("true\n\n"))
            .ok_or_else(unavailable)?
            .lines();
        at.format = parts
            .next()
            .filter(|v| matches!(*v, "sha1" | "sha256"))
            .ok_or_else(unavailable)?
            .into();
        at.index = root.path().join(parts.next().ok_or_else(unavailable)?);
        at.head = parts
            .next()
            .map(|s| object_id(s.as_bytes()).ok_or_else(unavailable))
            .transpose()?
            .map(str::to_owned);
        if parts.next().is_some() {
            return Err(unavailable());
        }
        if budget.is_some() {
            return Ok(at);
        }
        let branch = at.git.read(&["symbolic-ref", "-q", "HEAD"], 4096, at.until);
        at.branch = branch
            .and_then(|name| String::from_utf8(name).ok())
            .map(|name| name.trim_end().to_owned());
        Ok(at)
    }

    fn ask(&self, args: &[&str]) -> Result<Vec<u8>, Refusal> {
        self.git
            .read(args, self.list, self.until)
            .ok_or_else(|| self.no_answer())
    }

    fn names(&self, args: &[&str]) -> Result<Vec<u8>, Refusal> {
        self.git
            .names(args, self.list, self.until)
            .ok_or_else(|| self.no_answer())
    }

    fn no_answer(&self) -> Refusal {
        if Instant::now() < self.until {
            return unavailable();
        }
        Refusal::invalid(
            "Git took too long to compare this folder. Nonlinear will try again in a moment.",
        )
    }

    fn still_there(&self) -> Result<(), Refusal> {
        self.root.check().map_err(|_| unavailable())
    }

    fn tree(&self) -> Result<Value, Refusal> {
        let list = self.names(&["--cached", "--others"])?;
        let mut names: Vec<_> = paths(&list)
            .filter(|name| can_count(Path::new(name)))
            .collect();
        names.sort_unstable();
        names.dedup();
        self.still_there()?;
        Ok(json!(names))
    }

    fn look(&self, app: &App, against: Against) -> Result<Value, Refusal> {
        let (base, compared_with) = self.base(against)?;
        let mut said = Said::default();
        let Changes {
            files: changes,
            hidden,
        } = self.changes(&base, &[], &mut said)?;
        let branch = self.branch.as_deref().map(|name| {
            let short = name.strip_prefix("refs/heads/").unwrap_or(name);
            short.to_owned()
        });
        let more = u32::try_from(changes.len().saturating_sub(FILES)).unwrap_or(u32::MAX);
        let files = changes.into_iter().take(FILES).map(|(name, (was, how))| {
            let hidden = hidden.contains(name);
            CodeChange {
                path: name.into(),
                // Also if it is hidden: it can be so for this name alone, and the window has to
                // say it when it asks for the file.
                was: was.map(str::to_owned),
                how: (!hidden).then_some(how),
                at: (!hidden).then(|| self.root.written(name)).flatten(),
            }
        });
        let files = files.collect();
        self.still_there()?;
        Ok(json!(CodeLook {
            head: self.head.clone(),
            branch,
            compared_with,
            files,
            more,
            at: app.store.now(),
            took_ms: u32::try_from(self.begun.elapsed().as_millis()).unwrap_or(u32::MAX),
        }))
    }

    fn file(
        &self,
        against: Against,
        path: &str,
        was: Option<&str>,
        anyway: bool,
    ) -> Result<(CodeFile, Option<String>), Refusal> {
        let (base, _) = self.base(against)?;
        let mut said = Said::default();
        // Whatever the page names: only what git calls changed here is opened.
        let mut of = vec![path];
        of.extend(was);
        let changes = self.changes(&base, &of, &mut said)?;
        let (was, how) = *changes.files.get(path).ok_or_else(missing)?;
        if !anyway && changes.hidden.contains(path) {
            return Ok((empty(CodeKind::Hidden), None));
        }
        let old = was.unwrap_or(path);
        let before = self.saved_text(&base, old)?;
        let now = match self.root.file(path) {
            Ok(file) => {
                let mut bytes = Vec::new();
                file.take(PICTURE + 1)
                    .read_to_end(&mut bytes)
                    .map_err(|_| missing())?;
                Some(bytes)
            }
            Err(e) if e.kind() == ErrorKind::NotFound && how == CodeHow::Gone => None,
            Err(e) if e.kind() == ErrorKind::TooManyLinks => {
                return Err(Refusal {
                    detail: json!("multiple_links"),
                    ..Refusal::forbidden(LINKED)
                });
            }
            Err(_) => return Err(missing()),
        };
        let text = |side: &Option<Vec<u8>>| holds_passwords(path, side.as_deref().unwrap_or(&[]));
        if !anyway && (text(&before) || text(&now)) {
            return Ok((empty(CodeKind::Hidden), None));
        }
        let mark = self.ask(&["check-attr", "-z", "linguist-generated", "--", path])?;
        self.still_there()?;
        let marked = mark.ends_with(b"\0set\0") || mark.ends_with(b"\0true\0");
        Ok((show(path, old, before, now, marked), was.map(str::to_owned)))
    }

    /// Everything that differs from `base`, saved in git or not. With `of`, only check these files on disk.
    fn changes<'s>(
        &self,
        base: &str,
        of: &[&str],
        said: &'s mut Said,
    ) -> Result<Changes<'s>, Refusal> {
        // Git compares only what it has saved. A comparison with the disk can start a clean
        // filter that the repository names, even with outside programs turned off.
        let mut args = vec![
            "--literal-pathspecs",
            "diff",
            "--cached",
            "--raw",
            "--no-abbrev",
            "--no-ext-diff",
            "--no-textconv",
            "--ignore-submodules=all",
            "-M",
            "-z",
        ];
        if !base.is_empty() {
            args.push(base);
        }
        args.push("--");
        // Git needs both names to recognize a rename. The page may have seen an older list.
        said.saved = self.ask(&args)?;
        let scratch = scratch_folder(self.data).map_err(|_| Refusal::invalid(NO_ROOM))?;
        self.git
            .make_empty(scratch.path(), &self.format, self.until)
            .ok_or_else(|| self.no_answer())?;
        said.unstaged = self
            .git
            .unstaged(scratch.path(), &self.index, of, self.list, self.until)
            .ok_or_else(|| self.no_answer())?;
        let mut args = vec!["--others", "--"];
        args.extend(of);
        said.new = self.names(&args)?;
        self.still_there()?;

        let mut changes = BTreeMap::new();
        let mut secrets = HashSet::new();
        let mut staged = Vec::new();
        let mut fields = said.saved.split(|b| *b == 0);
        while let Some(meta) = fields.next().filter(|m| !m.is_empty()) {
            let mut info = meta.rsplit(|b| *b == b' ');
            let kind = info.next().and_then(|s| s.first());
            let new = info.next().ok_or_else(unavailable)?;
            let old = info.next().ok_or_else(unavailable)?;
            let first = fields.next().ok_or_else(unavailable)?;
            let (name, was, how) = match kind.ok_or_else(unavailable)? {
                b'R' => {
                    let name = fields.next().ok_or_else(unavailable)?;
                    (name, name_of(first), CodeHow::Renamed)
                }
                b'D' => (first, None, CodeHow::Gone),
                b'A' => (first, None, CodeHow::New),
                b'U' => (first, None, CodeHow::Unfinished),
                _ => (first, None, CodeHow::Changed),
            };
            if let Some(name) = name_of(name) {
                // Moving a key over a tracked file looks like a deletion and a modification.
                if how != CodeHow::New && hides(name, was) {
                    secrets.insert(old);
                }
                if how != CodeHow::Gone && !new.iter().all(|b| *b == b'0') {
                    staged.push((name, new));
                }
                changes.insert(name, (was, how));
            }
        }
        let mut pairs = said.unstaged.split(|b| *b == 0);
        while let Some(kind) = pairs.next().filter(|k| !k.is_empty()) {
            let Some(name) = name_of(pairs.next().ok_or_else(unavailable)?) else {
                continue;
            };
            if kind != b"D" {
                changes.entry(name).or_insert((None, CodeHow::Changed));
                continue;
            }
            // What is gone is what was there when the work began, by the name that it had then.
            match changes.remove(name) {
                Some((_, CodeHow::New)) => {}
                Some((Some(old), _)) => drop(changes.insert(old, (None, CodeHow::Gone))),
                _ => drop(changes.insert(name, (None, CodeHow::Gone))),
            }
        }
        for name in paths(&said.new).filter(|name| can_count(Path::new(name))) {
            let how = match changes.get(name) {
                Some(_) => CodeHow::Changed,
                None => CodeHow::New,
            };
            changes.insert(name, (None, how));
        }
        let mut hidden: HashSet<_> = changes
            .iter()
            .filter_map(|(&name, &(was, _))| hides(name, was).then_some(name))
            .collect();
        hidden.extend(
            staged
                .into_iter()
                .filter_map(|(name, blob)| secrets.contains(blob).then_some(name)),
        );
        Ok(Changes {
            files: changes,
            hidden,
        })
    }

    /// The text of a file as it was then. Nothing if there was none.
    fn saved_text(&self, base: &str, path: &str) -> Result<Option<Vec<u8>>, Refusal> {
        if base.is_empty() {
            return Ok(None);
        }
        let entry = self.ask(&["--literal-pathspecs", "ls-tree", "-z", base, "--", path])?;
        if entry.is_empty() {
            return Ok(None);
        }
        let tab = entry.iter().position(|b| *b == b'\t').ok_or_else(missing)?;
        // A link and another repository have no text.
        let (what, name) = (&entry[..tab], &entry[tab + 1..]);
        let blob = what
            .strip_prefix(b"100644 blob ")
            .or_else(|| what.strip_prefix(b"100755 blob "))
            .and_then(object_id)
            .ok_or_else(missing)?;
        if name.strip_suffix(&[0]) != Some(path.as_bytes()) {
            return Err(missing());
        }
        self.git
            .blob(blob, PICTURE, self.until)
            .map(Some)
            .ok_or_else(|| self.no_answer())
    }

    /// What everything is compared with, and how that is said.
    fn base(&self, against: Against) -> Result<(String, String), Refusal> {
        let Some(head) = &self.head else {
            return Ok((String::new(), "No commits yet".into()));
        };
        let last = || (head.clone(), "Compared with the last commit".into());
        if against == Against::LastCommit {
            return Ok(last());
        }
        // The main branch of this Mac is often older than the one that the work began from. With
        // all of them together, git finds the newest point that they share with this work.
        let mains = self.ask(&[
            "for-each-ref",
            "--format=%(refname)",
            "refs/heads/main",
            "refs/heads/master",
            "refs/remotes/origin/main",
            "refs/remotes/origin/master",
            "refs/remotes/origin/HEAD",
        ])?;
        let mains = String::from_utf8(mains).map_err(|_| unavailable())?;
        let is_here = |name: &&str| Some(*name) == self.branch.as_deref();
        let others: Vec<&str> = mains.lines().filter(|name| !is_here(name)).collect();
        if others.is_empty() && mains.lines().any(|name| is_here(&name)) {
            return Ok(last());
        }
        if !others.is_empty() {
            let mut args = vec!["merge-base", head];
            args.extend(others);
            if let Some(id) = self.git.read(&args, 80, self.until)
                && let Some(id) = object_id(id.trim_ascii_end())
            {
                return Ok((id.into(), "Compared with the main branch".into()));
            }
        }
        let first = self.ask(&["rev-list", "--first-parent", "--max-parents=0", head])?;
        let first = first.split(|b| *b == b'\n').next().and_then(object_id);
        let first = first.ok_or_else(unavailable)?.to_owned();
        Ok((first, "Compared with the first commit".into()))
    }
}

/// Whether a file may hold passwords, by its name now or before.
fn hides(name: &str, was: Option<&str>) -> bool {
    holds_passwords(name, &[]) || was.is_some_and(|old| holds_passwords(old, &[]))
}

fn name_of(bytes: &[u8]) -> Option<&str> {
    str::from_utf8(bytes).ok().filter(|name| inside(name))
}

fn paths(list: &[u8]) -> impl Iterator<Item = &str> {
    list.split(|b| *b == 0).filter_map(name_of)
}

fn empty(kind: CodeKind) -> CodeFile {
    CodeFile {
        kind,
        before: None,
        now: None,
        cut: false,
        notes: Vec::new(),
    }
}

/// The text of a file, as much of it as is shown, and whether that is only its beginning.
fn as_text(mut bytes: Vec<u8>) -> Result<(String, bool), ()> {
    let mut cut = false;
    if bytes.len() > BYTES {
        cut = true;
        bytes.truncate(BYTES);
        if let Err(e) = str::from_utf8(&bytes)
            && e.error_len().is_none()
        {
            bytes.truncate(e.valid_up_to());
        }
    }
    if bytes.contains(&0) {
        return Err(());
    }
    let mut s = String::from_utf8(bytes).map_err(|_| ())?;
    if let Some((end, _)) = s.match_indices('\n').nth(19_999)
        && end + 1 < s.len()
    {
        s.truncate(end + 1);
        cut = true;
    }
    Ok((s, cut))
}

fn show(
    path: &str,
    old: &str,
    before: Option<Vec<u8>>,
    now: Option<Vec<u8>>,
    marked: bool,
) -> CodeFile {
    let picture = |name: &str, bytes: &[u8]| match crate::kinds::opens_as(name, bytes)? {
        "jpg" => Some("jpeg"),
        kind @ ("png" | "gif" | "webp") => Some(kind),
        _ => None,
    };
    let sides = [(old, before.as_deref()), (path, now.as_deref())];
    if sides.iter().all(|(name, side)| {
        side.is_none_or(|b| b.len() as u64 <= PICTURE && picture(name, b).is_some())
    }) {
        let image = |name: &str, bytes: Vec<u8>| {
            Some(format!(
                "data:image/{};base64,{}",
                picture(name, &bytes)?,
                STANDARD.encode(bytes)
            ))
        };
        return CodeFile {
            kind: CodeKind::Picture,
            before: before.and_then(|b| image(old, b)),
            now: now.and_then(|b| image(path, b)),
            cut: false,
            notes: Vec::new(),
        };
    }
    let (Ok(before), Ok(now)) = (
        before.map(as_text).transpose(),
        now.map(as_text).transpose(),
    ) else {
        return empty(CodeKind::Other);
    };
    let cut = [&before, &now]
        .into_iter()
        .flatten()
        .any(|(_, is_cut)| *is_cut);
    let (before, now) = (before.map(|(text, _)| text), now.map(|(text, _)| text));
    let name = path.rsplit('/').next().unwrap_or_default();
    let first = now
        .as_ref()
        .or(before.as_ref())
        .and_then(|s| s.lines().next())
        .unwrap_or_default();
    let first = first.to_ascii_lowercase();
    let signs = [
        "@generated",
        "do not edit",
        "generated by",
        "auto-generated",
        "autogenerated",
        "automatically generated",
    ];
    let generated = marked
        || name.ends_with(".lock")
        || matches!(
            name,
            "package-lock.json" | "pnpm-lock.yaml" | "npm-shrinkwrap.json" | "go.sum"
        )
        || signs.iter().any(|sign| first.contains(sign));
    CodeFile {
        kind: if generated {
            CodeKind::Generated
        } else {
            CodeKind::Text
        },
        before,
        now,
        cut,
        notes: Vec::new(),
    }
}

/// One file of what an answer changed. The page names a path of the answer's own list, and nothing
/// of the folder as it is now is read.
pub(crate) fn of_turn(
    store: &nonlinear_core::Store,
    chat: i64,
    said: i64,
    path: &str,
) -> Result<CodeFile, Refusal> {
    let turn = store.turn_changed(chat, said)?;
    if !turn.files.iter().any(|file| file.path == path) {
        return Err(missing());
    }
    if hides(path, None) {
        return Ok(empty(CodeKind::Hidden));
    }
    let most = PICTURE.max(BYTES as u64) + 1;
    let before = store.state_bytes(turn.before, path, most)?;
    let now = store.state_bytes(turn.after, path, most)?;
    let secret = |side: &Option<Vec<u8>>| side.as_ref().is_some_and(|b| holds_passwords(path, b));
    if secret(&before) || secret(&now) {
        return Ok(empty(CodeKind::Hidden));
    }
    Ok(show(path, path, before, now, false))
}

mod notes;
use notes::in_file;
pub(crate) use notes::{find_all, lines_of};

mod live;
pub(crate) use live::follow;

pub(crate) mod commands;
pub(crate) mod find;
mod leads;
pub(crate) mod runs;
pub(crate) mod save;
