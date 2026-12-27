//! The hooks of Nonlinear in the settings of the AI programs: where they can be, whether
//! they are there, and putting them in or taking them away once the owner has seen the lines
//! and said yes.
//!
//! Those files hold other things of the owner's. So only the lines of Nonlinear ever leave
//! this file, and a file that changed since the owner looked isn't written.

use std::fs::{self, File, OpenOptions, Permissions};
use std::io::{self, ErrorKind, Read, Write};
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};

use axum::http::StatusCode;
use jiff::Timestamp;
use nonlinear_core::{Account, CoreError, Ctx, HookSign, Ms, Store};
use nonlinear_wire::{
    AiProgram, HookChange, HookDoes, HookPlace, HookedPart, hex, hook_groups, is_readable_line,
    name_key,
};
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::programs::{Places, is_same, name_of, stays};
use crate::refusal::Refusal;
use crate::splice::{self, Changed, Odd};

/// How large a file of settings is that anybody looks into.
const MOST: u64 = 4 * 1024 * 1024;

/// What stands for a file that isn't there, where otherwise its mark is.
const NO_FILE: &str = "no file";

/// What the name of a copy ends with, before its time.
const COPY: &str = "before-nonlinear";

/// One file that hooks can be in.
#[derive(Debug, Clone)]
struct Place {
    id: String,
    name: String,
    program: AiProgram,
    part: HookedPart,
    file: PathBuf,
    /// Whose sessions read it. Whoever has no account runs on the usual sign-in.
    account: Account,
}

/// What hooks need to know besides the places: the `non` that they run, and the data folder
/// if that one doesn't find it by itself.
struct Hooks<'a> {
    places: &'a Places,
    data: Option<&'a str>,
}

/// A file as it was read.
struct Seen {
    /// Where it really is, if there is one: it can be a link.
    file: PathBuf,
    /// Nothing if there is no file yet.
    text: Option<String>,
}

/// The files that hooks can be in, and how it is with each.
pub(crate) fn list(
    places: &Places,
    store: &Store,
    data: Option<&str>,
) -> Result<Vec<HookPlace>, CoreError> {
    let hooks = Hooks { places, data };
    let all = all(places, &store.accounts()?);
    let (signs, since) = (store.hook_signs()?, store.hooks_added()?);
    let mut shown: Vec<(HookPlace, Option<Ms>)> = Vec::new();
    for place in &all {
        let (there, trouble) = match hooks.look(place) {
            Ok(there) => (Some(there), None),
            Err(Odd(why)) => (None, Some(why)),
        };
        let added = there.as_ref().is_some_and(|there| there.missing == 0);
        let outdated = there.is_some_and(|there| there.outdated > 0);
        let sign = newest_sign(place, &signs, since.get(&place.id).copied());
        let shows = HookPlace {
            id: place.id.clone(),
            name: place.name.clone(),
            program: place.program,
            part: place.part,
            file: as_read(places, &place.file),
            added,
            outdated,
            last_sign: None,
            trouble,
        };
        shown.push((shows, sign.filter(|_| added)));
    }
    // A sign says which program and which account it is from. If two files are for the same,
    // nobody can tell which of them worked, and the owner may still have to approve one.
    let from = |place: &Place| (place.program, place.account.id);
    let clear = |nth: usize| {
        let same = |(other, (shows, _)): &(usize, &(HookPlace, Option<Ms>))| {
            *other != nth && shows.added && from(&all[*other]) == from(&all[nth])
        };
        !shown.iter().enumerate().any(|one| same(&one))
    };
    let clear: Vec<bool> = (0..shown.len()).map(clear).collect();
    let with_signs = shown
        .into_iter()
        .zip(clear)
        .map(|((mut shows, sign), clear)| {
            shows.last_sign = sign.filter(|_| clear);
            shows
        });
    Ok(with_signs.collect())
}

/// What a change would do to one file. Nothing is written.
pub(crate) fn show(
    places: &Places,
    store: &Store,
    data: Option<&str>,
    id: &str,
    does: HookDoes,
) -> Result<HookChange, Refusal> {
    let place = find(places, store, id)?;
    let (read, changed) = Hooks { places, data }.plan(&place, does)?;
    Ok(HookChange {
        file: as_read(places, &place.file),
        lines: changed.lines,
        moves: changed.moves,
        seen: mark(read.text.as_deref()),
    })
}

/// Does it, if the file is still the one that the owner has seen.
pub(crate) fn change(
    places: &Places,
    store: &Store,
    data: Option<&str>,
    ctx: &Ctx,
    (id, does, seen): (&str, HookDoes, &str),
) -> Result<(), Refusal> {
    let place = find(places, store, id)?;
    let (read, changed) = Hooks { places, data }.plan(&place, does)?;
    if mark(read.text.as_deref()) != seen {
        return Err(changed_meanwhile());
    }
    if changed.lines.is_empty() {
        return Ok(());
    }
    write(&read, &changed.text, seen).map_err(|why| match why {
        NotWritten::Changed => changed_meanwhile(),
        // Its words can have the path of the file in them, and nothing of what is in it.
        NotWritten::Failed(error) => Refusal::new(
            StatusCode::BAD_GATEWAY,
            format!(
                "The file couldn't be written, so nothing was changed. Check that the disk has \
                 room and that you're allowed to change the file, then try again. Details: {error}"
            ),
        ),
    })?;
    let added = does == HookDoes::Add;
    store
        .note_hooks(ctx, &place.id, &place.name, added)
        .map_err(|why| {
            let done = if added {
                "The hooks are in the file"
            } else {
                "The hooks are out of the file"
            };
            let why = Refusal::from(why);
            Refusal {
                message: format!("{done}, but Nonlinear couldn't note that. {}", why.message),
                ..why
            }
        })
}

fn changed_meanwhile() -> Refusal {
    Refusal::new(
        StatusCode::CONFLICT,
        "The file has changed since you looked at it, so nothing was written. Look at the lines \
         again, then say yes to those.",
    )
}

// ---- Where they can be ----

/// Every file that hooks can be in, whose folder there is or whose program.
fn all(places: &Places, accounts: &[Account]) -> Vec<Place> {
    let mut all = Vec::new();
    let mut add = |id: &str, name: &str, part, folder: PathBuf, account: &Account| {
        let file = match account.program {
            AiProgram::Claude => "settings.json",
            AiProgram::Codex => "hooks.json",
            AiProgram::Antigravity => return,
        };
        all.push(Place {
            id: id.into(),
            name: name.into(),
            program: account.program,
            part,
            file: folder.join(file),
            account: account.clone(),
        });
    };
    for account in accounts {
        if let (Some(id), Some(folder)) = (account.id, places.folder_of(account)) {
            let id = format!("account-{id}");
            add(&id, &account.label, HookedPart::Terminal, folder, account);
            continue;
        }
        match account.program {
            AiProgram::Claude => {
                let folder = places.claude.clone();
                let folder = folder.unwrap_or_else(|| places.home.join(".claude"));
                if folder.is_dir() || places.has(AiProgram::Claude) {
                    add("claude", "Claude", HookedPart::Terminal, folder, account);
                }
            }
            AiProgram::Codex => {
                let usual = places.home.join(".codex");
                match places.codex.clone().filter(|own| !is_same(own, &usual)) {
                    Some(own) => {
                        if usual.is_dir() {
                            add(
                                "codex-app",
                                "Codex, the app",
                                HookedPart::App,
                                usual,
                                account,
                            );
                        }
                        let name = "Codex, in Terminal";
                        add("codex", name, HookedPart::Terminal, own, account);
                    }
                    // One file for both, and one approval.
                    None if usual.is_dir() || places.has(AiProgram::Codex) => {
                        let part = match places.has(AiProgram::Codex) {
                            true => HookedPart::Terminal,
                            false => HookedPart::App,
                        };
                        add("codex", "Codex", part, usual, account);
                    }
                    None => {}
                }
            }
            AiProgram::Antigravity => {}
        }
    }
    all
}

fn find(places: &Places, store: &Store, id: &str) -> Result<Place, Refusal> {
    let all = all(places, &store.accounts()?);
    all.into_iter().find(|place| place.id == id).ok_or_else(|| {
        Refusal::new(
            StatusCode::NOT_FOUND,
            "Nonlinear knows no such place for hooks. Look at the list again.",
        )
    })
}

/// When a hook last spoke for a place, since hooks were put into it.
fn newest_sign(place: &Place, signs: &[HookSign], since: Option<Ms>) -> Option<Ms> {
    let of_it = |sign: &&HookSign| {
        let account = match &sign.account {
            Some(label) => name_key(label) == name_key(&place.account.label),
            None => place.account.id.is_none(),
        };
        sign.program == place.program.word() && account
    };
    let newest = signs.iter().filter(of_it).map(|sign| sign.at).max()?;
    since.is_none_or(|since| newest >= since).then_some(newest)
}

/// A path with `~` for the home folder.
fn as_read(places: &Places, file: &Path) -> String {
    match file.strip_prefix(&places.home) {
        Ok(rest) => format!("~/{}", rest.display()),
        Err(_) => file.display().to_string(),
    }
}

// ---- What changes ----

impl Hooks<'_> {
    fn groups(&self, program: AiProgram) -> Result<Vec<(&'static str, Value)>, Odd> {
        let odd = |why: &str| Odd(why.into());
        let non = self.places.non.as_deref();
        let non = non.filter(|non| non.is_file()).ok_or_else(|| {
            odd(
                "The command `non` isn't beside this Nonlinear, and the hooks run it. Install \
                 Nonlinear again.",
            )
        })?;
        if !stays(non) {
            return Err(odd(
                "Nonlinear runs from a place that the Mac makes anew each time. Move it to the \
                 folder Applications, start it from there, and look again.",
            ));
        }
        let non = non.to_str().filter(|non| is_readable_line(non));
        let non = non.ok_or_else(|| {
            odd(
                "The path of Nonlinear has characters in it that can't stand in a command. Move \
                 it to the folder Applications.",
            )
        })?;
        Ok(hook_groups(program, non, self.data))
    }

    fn look(&self, place: &Place) -> Result<splice::There, Odd> {
        let groups = self.groups(place.program)?;
        match read(place)?.text {
            Some(text) => splice::look(&text, place.program, &groups),
            None => Ok(splice::There {
                missing: groups.len(),
                ..splice::There::default()
            }),
        }
    }

    fn plan(&self, place: &Place, does: HookDoes) -> Result<(Seen, Changed), Refusal> {
        let no =
            |Odd(why)| Refusal::new(StatusCode::CONFLICT, format!("{why} Nothing was changed."));
        let read = read(place).map_err(no)?;
        let text = read.text.as_deref();
        let changed = match does {
            HookDoes::TakeAway => match text {
                Some(text) => splice::take_away(text, place.program).map_err(no)?,
                None => nothing(""),
            },
            HookDoes::Add => {
                let groups = self.groups(place.program).map_err(no)?;
                let there = text.map(|text| splice::look(text, place.program, &groups));
                let there = there.transpose().map_err(no)?.unwrap_or_default();
                if there.outdated > 0 && !there.fits {
                    return Err(no(Odd(
                        "There are hooks of another Nonlinear in it, or of this one from before it \
                         was moved, and these can't take their places one by one. Take those away \
                         first, then add these."
                            .into(),
                    )));
                }
                let changed = splice::add(text, place.program, &groups).map_err(no)?;
                // What has to come back when they are taken away again. If some of ours are
                // there already, that depends on how they are written, and nobody can say.
                let before = match text {
                    Some(text) if there.missing == groups.len() && there.outdated == 0 => {
                        Some(text.to_owned())
                    }
                    Some(text) if there.missing == there.outdated => {
                        Some(splice::take_away(text, place.program).map_err(no)?.text)
                    }
                    _ => None,
                };
                is_sure(place.program, before.as_deref(), &changed, &groups)?;
                changed
            }
        };
        Ok((read, changed))
    }
}

/// Before hooks go in: every one is there then, none of somebody else has moved, and taking
/// ours away again gives back `before`. If not, that is a mistake here, and the file stays as
/// it is.
fn is_sure(
    program: AiProgram,
    before: Option<&str>,
    changed: &Changed,
    groups: &[(&'static str, Value)],
) -> Result<(), Refusal> {
    let there = splice::look(&changed.text, program, groups);
    let all = there.is_ok_and(|there| there.missing == 0 && there.outdated == 0);
    let back = before.is_none_or(|before| {
        splice::take_away(&changed.text, program).is_ok_and(|back| back.text == before)
    });
    if all && back && changed.moves == 0 {
        return Ok(());
    }
    Err(Refusal::new(
        StatusCode::INTERNAL_SERVER_ERROR,
        "Nonlinear couldn't work out safely how to change that file, so it left it alone. You \
         can put the hooks in yourself: `non hooks show` prints them.",
    ))
}

fn nothing(text: &str) -> Changed {
    Changed {
        text: text.into(),
        lines: Vec::new(),
        moves: 0,
    }
}

// ---- The file ----

/// The mark of a file as it is. It says nothing of what is in there.
fn mark(text: Option<&str>) -> String {
    text.map_or_else(
        || NO_FILE.into(),
        |text| hex(&Sha256::digest(text.as_bytes())),
    )
}

/// Reads a file of settings, wherever a link leads. No error of the system's is passed on
/// with a path in it.
fn read(place: &Place) -> Result<Seen, Odd> {
    let odd = |why: String| Odd(why);
    let name = name_of(place.program);
    let folder = place.file.parent().unwrap_or(&place.file);
    if !folder.is_dir() {
        return Err(odd(format!(
            "The folder for its settings isn't there yet. Start {name} once, then look again."
        )));
    }
    match fs::symlink_metadata(&place.file) {
        Err(error) if error.kind() == ErrorKind::NotFound => {
            return Ok(Seen {
                file: place.file.clone(),
                text: None,
            });
        }
        _ => {}
    }
    let unreadable = || {
        odd(
            "It can't be opened. Check that it is there and that you're allowed to read it, then \
             look again."
                .into(),
        )
    };
    let file = place.file.canonicalize().map_err(|_| unreadable())?;
    let about = file.metadata().map_err(|_| unreadable())?;
    if !about.is_file() {
        return Err(odd("It isn't an ordinary file.".into()));
    }
    if about.len() > MOST {
        return Err(odd("It is too large for a file of settings.".into()));
    }
    let mut text = String::new();
    let opened = File::open(&file).map_err(|_| unreadable())?;
    match opened.take(MOST).read_to_string(&mut text) {
        Ok(_) => Ok(Seen {
            file,
            text: Some(text),
        }),
        Err(error) if error.kind() == ErrorKind::InvalidData => {
            Err(odd("It isn't valid JSON: it isn't text at all.".into()))
        }
        Err(_) => Err(unreadable()),
    }
}

enum NotWritten {
    Changed,
    Failed(io::Error),
}

impl From<io::Error> for NotWritten {
    fn from(error: io::Error) -> Self {
        NotWritten::Failed(error)
    }
}

/// Puts the new text in the place of the old one, all of it or nothing, and keeps the old
/// one beside it. Whoever may read the file stays the same.
fn write(read: &Seen, text: &str, seen: &str) -> Result<(), NotWritten> {
    let folder = read
        .file
        .parent()
        .ok_or(ErrorKind::NotFound)
        .map_err(io::Error::from)?;
    let mode = match &read.text {
        Some(_) => read.file.metadata()?.permissions().mode() & 0o777,
        None => 0o600,
    };
    let mut new = tempfile::Builder::new()
        .prefix(".nonlinear-")
        .permissions(Permissions::from_mode(0o600))
        .tempfile_in(folder)?;
    new.write_all(text.as_bytes())?;
    new.as_file()
        .set_permissions(Permissions::from_mode(mode))?;
    new.as_file().sync_all()?;
    if let Some(before) = &read.text {
        keep(&read.file, before, mode)?;
    }
    // As late as it can be: its program may write into it whenever it likes.
    let now = match fs::read(&read.file) {
        Ok(bytes) => hex(&Sha256::digest(bytes)),
        Err(error) if error.kind() == ErrorKind::NotFound => NO_FILE.into(),
        Err(error) => return Err(error.into()),
    };
    if now != seen {
        return Err(NotWritten::Changed);
    }
    match read.text {
        Some(_) => new.persist(&read.file),
        // Never over one that somebody has made just now.
        None => new.persist_noclobber(&read.file),
    }
    .map_err(|error| match error.error.kind() {
        ErrorKind::AlreadyExists => NotWritten::Changed,
        _ => NotWritten::Failed(error.error),
    })?;
    // It is in place. Only a power cut right now could still undo it.
    let _ = File::open(folder).and_then(|folder| folder.sync_all());
    Ok(())
}

/// Keeps a file as it was, under a name that nothing has yet.
fn keep(file: &Path, text: &str, mode: u32) -> io::Result<()> {
    let time = Timestamp::now().strftime("%Y-%m-%dT%H-%M-%SZ").to_string();
    let name = file.file_name().unwrap_or_default().to_string_lossy();
    for nth in 1..100 {
        let more = if nth == 1 {
            String::new()
        } else {
            format!("-{nth}")
        };
        let copy = file.with_file_name(format!("{name}.{COPY}-{time}{more}"));
        let new = OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&copy);
        match new {
            Ok(mut new) => {
                new.write_all(text.as_bytes())?;
                new.set_permissions(Permissions::from_mode(mode))?;
                return new.sync_all();
            }
            Err(error) if error.kind() == ErrorKind::AlreadyExists => {}
            Err(error) => return Err(error),
        }
    }
    Err(ErrorKind::AlreadyExists.into())
}
