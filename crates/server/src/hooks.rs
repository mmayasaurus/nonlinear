//! The hooks of Nonlinear in the settings of the AI programs: where they can be, whether
//! they are there, and putting them in or taking them away once the owner has seen the lines
//! and said yes.
//!
//! Those files hold other things of the owner's. So only the lines of Nonlinear ever leave
//! this file, and a file that changed since the owner looked isn't written.

use std::path::{Path, PathBuf};

use axum::http::StatusCode;
use nonlinear_core::{Account, CoreError, Ctx, Ms, Store};
use nonlinear_wire::{
    AiProgram, HookChange, HookDoes, HookPlace, HookedPart, SettingsOf, hex, hook_groups,
    is_readable_line,
};
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::programs::{GONE, Places, is_own_folder, is_same, name_of, stays};
use crate::refusal::Refusal;
use crate::settings_file::{self, Kept, NotWritten, Seen, Unread};
use crate::splice::{self, Changed, Odd};

/// What stands for a file that isn't there, where otherwise its mark is.
const NO_FILE: &str = "no file";

/// One file that hooks can be in.
#[derive(Debug, Clone)]
struct Place {
    id: String,
    name: String,
    program: AiProgram,
    part: HookedPart,
    file: PathBuf,
    /// It is in the own folder of an account, which Nonlinear has made.
    of_an_account: bool,
}

/// What hooks need to know besides the places: the `non` that they run, and the data folder
/// if that one doesn't find it by itself.
struct Hooks<'a> {
    places: &'a Places,
    data: Option<&'a str>,
    stop: &'a std::sync::atomic::AtomicBool,
}

/// The files that hooks can be in, and how it is with each.
pub(crate) fn list(
    places: &Places,
    stop: &std::sync::atomic::AtomicBool,
    store: &Store,
    data: Option<&str>,
) -> Result<Vec<HookPlace>, CoreError> {
    let hooks = Hooks { places, data, stop };
    let all = all(places, &with_settings(store)?);
    let (signs, since) = (store.hook_signs()?, store.hooks_added()?);
    // Accounts share a program. Checking its version starts a process.
    let mut groups = std::collections::BTreeMap::new();
    let shown = all.iter().map(|place| {
        let status = groups
            .entry(place.program.word())
            .or_insert_with(|| hooks.groups(place.program))
            .as_ref()
            .map_err(|why| Odd(why.0.clone()))
            .and_then(|groups| Hooks::look(place, groups));
        let (there, trouble) = match status {
            Ok(there) => (Some(there), None),
            Err(Odd(why)) => (None, Some(why)),
        };
        let added = there.as_ref().is_some_and(|there| there.missing == 0);
        // What was heard before they went in says nothing about these.
        let since = since.get(&place.id).copied().unwrap_or(Ms::MIN);
        let sign = signs.get(&place.id).copied();
        HookPlace {
            id: place.id.clone(),
            name: place.name.clone(),
            program: place.program,
            part: place.part,
            file: as_read(places, &place.file),
            added,
            outdated: there
                .is_some_and(|there| there.outdated > 0 || (there.some && there.missing > 0)),
            last_sign: sign.filter(|sign| added && *sign >= since),
            trouble,
        }
    });
    Ok(shown.collect())
}

/// Notes which place a hook has just spoken from, by the settings that its program read. Of
/// any other folder nothing is noted.
pub(crate) fn spoke(
    places: &Places,
    store: &Store,
    program: &str,
    settings: &SettingsOf,
) -> Result<(), CoreError> {
    let is_it = |place: &Place| {
        let usual = || Some(places.home.join(place.program.facts().home));
        let folder = match settings {
            SettingsOf::Usual => usual(),
            SettingsOf::Folder(folder) => Some(folder.clone()),
        };
        let own = place.file.ancestors().nth(
            Path::new(place.program.facts().hook_file)
                .components()
                .count(),
        );
        let same = own.zip(folder).is_some_and(|(own, it)| is_same(own, &it));
        same && place.program.word() == program
    };
    match all(places, &with_settings(store)?)
        .iter()
        .find(|one| is_it(one))
    {
        Some(place) => store.note_hook_sign(&place.id),
        None => Ok(()),
    }
}

/// What a change would do to one file. Nothing is written.
pub(crate) fn show(
    places: &Places,
    stop: &std::sync::atomic::AtomicBool,
    store: &Store,
    data: Option<&str>,
    id: &str,
    does: HookDoes,
) -> Result<HookChange, Refusal> {
    let place = find(places, store, id)?;
    let (read, changed) = Hooks { places, data, stop }.plan(&place, does)?;
    Ok(HookChange {
        file: as_read(places, &place.file),
        seen: mark(read.text.as_deref(), &changed.text),
        lines: changed.lines,
        moves: changed.moves,
    })
}

/// Does it, if the file is still the one that the owner has seen, or is already as it was to
/// become: an answer can get lost, and then the window asks again.
pub(crate) fn change(
    places: &Places,
    stop: &std::sync::atomic::AtomicBool,
    store: &Store,
    data: Option<&str>,
    ctx: &Ctx,
    (id, does, seen): (&str, HookDoes, &str),
) -> Result<(), Refusal> {
    let place = find(places, store, id)?;
    let (read, changed) = Hooks { places, data, stop }.plan(&place, does)?;
    let added = does == HookDoes::Add;
    let is_the_same = mark(read.text.as_deref(), &changed.text) == seen;
    if changed.lines.is_empty() {
        if is_the_same || store.hooks_added()?.contains_key(&place.id) == added {
            return Ok(());
        }
        // Done the first time, and that couldn't be noted.
        return note(store, ctx, &place, added);
    }
    if !is_the_same {
        return Err(changed_meanwhile());
    }
    read.replace(&changed.text).map_err(|why| match why {
        NotWritten::Changed => changed_meanwhile(),
        NotWritten::CantSwap => cant_swap(does),
        NotWritten::BothWrote(kept) => {
            let hooks = Hooks { places, data, stop };
            let (refusal, are_in) = hooks.both_wrote(&place, &kept);
            // Its program can have taken our lines over into its own text. Then they are there
            // from now on, whatever becomes of this answer.
            if are_in == Some(added) {
                let _ = note(store, ctx, &place, added);
            }
            refusal
        }
        // Its words can have the path of the file in them, and nothing of what is in it.
        NotWritten::Failed(error) => Refusal::new(
            StatusCode::BAD_GATEWAY,
            format!(
                "The file couldn't be written, so nothing was changed. Check that the disk has \
                 room and that you're allowed to change the file, then try again. Details: {error}"
            ),
        ),
    })?;
    note(store, ctx, &place, added)
}

fn note(store: &Store, ctx: &Ctx, place: &Place, added: bool) -> Result<(), Refusal> {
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

fn cant_swap(does: HookDoes) -> Refusal {
    let by_hand = match does {
        HookDoes::Add => "put the hooks in",
        HookDoes::TakeAway => "take the hooks out",
    };
    Refusal::new(
        StatusCode::CONFLICT,
        format!(
            "The file is on a disk where two files can't change places in one step. Without that \
             Nonlinear can't change it safely, because on this disk something that its program \
             writes at the same moment could be lost. Nothing was changed. You can {by_hand} \
             yourself: `non hooks show` prints them."
        ),
    )
}

// ---- Where they can be ----

/// The accounts whose settings hooks can be in. Those of a usual sign-in are there also while the
/// owner has it out of the list, and hooks that nobody saw couldn't be taken away.
fn with_settings(store: &Store) -> Result<Vec<Account>, CoreError> {
    let mut all = store.accounts()?;
    for program in AiProgram::ALL {
        let usual = Account::usual(program);
        if !all.iter().any(|one| one.which() == usual.which()) {
            all.push(usual);
        }
    }
    Ok(all)
}

/// Every file that hooks can be in, whose folder there is or whose program.
fn all(places: &Places, accounts: &[Account]) -> Vec<Place> {
    let mut all = Vec::new();
    let mut add = |id: &str, name: &str, part, folder: PathBuf, account: &Account| {
        let facts = account.program.facts();
        if matches!(facts.hooks, None | Some(nonlinear_wire::HookFormat::Kimi)) {
            return;
        }
        let file = facts.hook_file;
        all.push(Place {
            id: id.into(),
            name: name.into(),
            program: account.program,
            part,
            file: folder.join(file),
            of_an_account: account.folder.is_some(),
        });
    };
    for account in accounts {
        if let (Some(id), Some(folder)) = (account.id, places.folder_of(account)) {
            let id = format!("account-{id}");
            add(&id, &account.label, HookedPart::Terminal, folder, account);
            continue;
        }
        let program = account.program;
        let facts = program.facts();
        if facts.hooks.is_none() {
            continue;
        }
        let usual = places.home.join(facts.home);
        if program == AiProgram::Codex {
            match places
                .usual_folder(program)
                .map(PathBuf::from)
                .filter(|own| !is_same(own, &usual))
            {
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
        } else {
            let folder = places.usual_folder(program).map_or(usual, PathBuf::from);
            if folder.is_dir() || places.has(program) {
                add(
                    program.word(),
                    facts.name,
                    HookedPart::Terminal,
                    folder,
                    account,
                );
            }
        }
    }
    all
}

fn find(places: &Places, store: &Store, id: &str) -> Result<Place, Refusal> {
    let all = all(places, &with_settings(store)?);
    all.into_iter().find(|place| place.id == id).ok_or_else(|| {
        Refusal::new(
            StatusCode::NOT_FOUND,
            "Unknown hook location. Check the list again.",
        )
    })
}

/// A path with `~` for the home folder.
pub(crate) fn as_read(places: &Places, file: &Path) -> String {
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
                "Nonlinear's path contains characters that can't be used in a command. Move \
                 Nonlinear to Applications.",
            )
        })?;
        let mut groups = hook_groups(program, non, self.data);
        if !crate::programs::helper_hooks(self.places, program, self.stop) {
            groups.retain(|(event, _)| !matches!(*event, "SubagentStart" | "SubagentStop"));
        }
        Ok(groups)
    }

    fn look(place: &Place, groups: &[(&'static str, Value)]) -> Result<splice::There, Odd> {
        match read(place)?.text {
            Some(text) => splice::look(&text, place.program, groups),
            None => Ok(splice::There {
                missing: groups.len(),
                ..splice::There::default()
            }),
        }
    }

    /// What there is to say if its program wrote at the same moment: where the copies are,
    /// what has none, and what is in the settings now. Also whether all of ours are in there, or none.
    fn both_wrote(&self, place: &Place, kept: &Kept) -> (Refusal, Option<bool>) {
        let reason;
        let (now, are_in) = match self
            .groups(place.program)
            .and_then(|groups| Self::look(place, &groups))
        {
            Ok(there) if there.missing == 0 && there.outdated == 0 => {
                ("Nonlinear's hooks are now installed.", Some(true))
            }
            Ok(there) if !there.some && there.outdated == 0 => {
                ("Nonlinear's hooks are no longer installed.", Some(false))
            }
            Ok(_) => ("Some of Nonlinear's hooks are missing or outdated.", None),
            Err(Odd(why)) => {
                reason = format!("Nonlinear can't use the settings as they are now. {why}");
                (reason.as_str(), None)
            }
        };
        let copies = kept.copies.iter().map(|it| as_read(self.places, it));
        let copies = match copies.collect::<Vec<_>>().as_slice() {
            [] => String::new(),
            [one] => format!(" Beside them is a copy: {one}."),
            all => format!(" Beside them are {} copies: {}.", all.len(), all.join(", ")),
        };
        let no_copy = kept.no_copy.iter().map(|none| {
            let at = none.at.strftime("%H:%M:%S%.3f");
            format!("at {at} UTC ({})", none.why)
        });
        let no_copy = match no_copy.collect::<Vec<_>>().join(" and ") {
            none if none.is_empty() => none,
            all => format!(
                " There is no copy of what it wrote {all}. That went back into the settings, but it \
                 can have been written over since."
            ),
        };
        let compare = match copies.is_empty() {
            true => "Look through them",
            false => "Compare them",
        };
        let why = format!(
            "The program wrote into its settings at the same moment, and one of its own changes may \
             be missing there.{copies}{no_copy} {now} {compare}, then look at the lines again."
        );
        (Refusal::new(StatusCode::CONFLICT, why), are_in)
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
        if !changed.lines.is_empty() && !read.may_change() {
            return Err(no(Odd(
                "You aren't allowed to change this file, or it is locked, or its folder is. If \
                 that isn't on purpose, change it in the Finder (Get Info), then look again."
                    .into(),
            )));
        }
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
// The installed program can change between preview and approval too.
fn mark(text: Option<&str>, after: &str) -> String {
    let before = text.map_or_else(
        || NO_FILE.into(),
        |text| hex(&Sha256::digest(text.as_bytes())),
    );
    format!("{before}-{}", hex(&Sha256::digest(after.as_bytes())))
}

fn read(place: &Place) -> Result<Seen, Odd> {
    // Behind a link are the settings of somebody else, and the owner sees only this path.
    if place.program == AiProgram::Grok && place.file.parent().is_some_and(Path::is_symlink) {
        return Err(Odd(
            "The hooks folder is a link. Check the folder in Grok before changing any hooks."
                .into(),
        ));
    }
    let folder = place
        .file
        .ancestors()
        .nth(
            Path::new(place.program.facts().hook_file)
                .components()
                .count(),
        )
        .filter(|_| place.of_an_account);
    if folder.is_some_and(|folder| folder.is_dir() && !is_own_folder(folder)) {
        return Err(Odd(
            "There is a link in the place of this account's folder, so the settings are those of \
             the place where it leads."
                .into(),
        ));
    }
    settings_file::read(&place.file).map_err(|why| {
        Odd(match why {
            Unread::NoFolder if folder.is_some_and(|root| !root.is_dir()) => GONE.into(),
            Unread::NoFolder if place.program == AiProgram::Grok => {
                "Create the hooks folder inside your Grok settings folder, then look again.".into()
            }
            Unread::NoFolder if place.of_an_account => GONE.into(),
            Unread::NoFolder => format!(
                "The folder for its settings isn't there yet. Start {} once, then look again.",
                name_of(place.program)
            ),
            Unread::CantOpen => "It can't be opened. Check that it is there and that you're \
                                 allowed to read it, then look again."
                .into(),
            Unread::NotAFile => "This isn't a regular file.".into(),
            Unread::TooLarge => "The settings file is too large.".into(),
            Unread::NoText => "The file isn't text, so it can't contain valid JSON.".into(),
        })
    })
}

#[cfg(test)]
#[path = "hooks_tests.rs"]
mod hooks_tests;
