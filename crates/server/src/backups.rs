//! What the window asks about the backups, and going back to one. All of it is the owner's:
//! only the window's key gets here.

use std::path::{Path, PathBuf};
use std::sync::Arc;
#[cfg(test)]
use std::sync::mpsc;

use axum::http::StatusCode;
use nonlinear_core::{Placed, SecondFolder, Store, ask_disk, look_at_place, name_of_place};
use nonlinear_wire::{
    BackupsView, BeforeGoingBack, Cloud, FromBefore, Leftover, PlaceState, SecondPlace, Since,
};

use crate::desk::Desk;
use crate::door::App;
use crate::refusal::Refusal;

/// What is known about the backups.
pub(crate) fn view(app: &App) -> Result<BackupsView, Refusal> {
    let store = &app.store;
    let failed = match store.why_the_last_backup_failed() {
        Some(why) => Some(why),
        // From before this start.
        None => store.backup_trouble()?,
    };
    let second = store.second_folder()?;
    let data = store.dir().to_owned();
    let known = app.settings.cloud.clone();
    let cloud = known.clone().map_or(Cloud::Unknown, |folder| {
        let looked = folder.clone();
        match ask_disk(&folder, move || looked.is_dir()) {
            Some(true) => Cloud::On(folder),
            Some(false) => Cloud::Off,
            None => Cloud::Unknown,
        }
    });
    let left = store.left_by_going_back();
    let leftover = left.iter().map(|one| one.at).max().map(|at| Leftover {
        bytes: left.iter().map(|one| one.bytes).sum(),
        at,
        many: u32::try_from(left.len()).unwrap_or(u32::MAX),
    });
    let before = store
        .folders_from_before()?
        .into_iter()
        .map(|one| FromBefore {
            name: one.name,
            at: one.at,
            is_there: one.is_there,
        });
    // If the list can't be read, the rest is still known.
    let (snapshots, cant_be_read) = match store.snapshots() {
        Ok(all) => (all, None),
        Err(why) => (Vec::new(), Some(why.to_string())),
    };
    Ok(BackupsView {
        snapshots,
        cant_be_read,
        bytes: store.backups_take(),
        failed,
        second: second.map(|second| second_place(second, data, known)),
        cloud,
        leftover,
        before: before.collect(),
        is_running: store.is_backing_up(),
        is_looked_into: app.inside.is_open(),
    })
}

/// One of the folders from before, by its name, if it is there. Only what the list has is
/// ever given: a name is all that the page says.
pub(crate) fn from_before(app: &App, name: &str) -> Result<PathBuf, Refusal> {
    let all = app.store.folders_from_before()?;
    let found = all.into_iter().find(|one| one.name == name);
    match found {
        Some(one) if one.is_there => Ok(one.folder),
        Some(_) => Err(Refusal::new(
            StatusCode::NOT_FOUND,
            "That folder is no longer next to Nonlinear's data folder. It may have moved or been \
             renamed.",
        )),
        None => Err(Refusal::new(
            StatusCode::NOT_FOUND,
            "Nonlinear didn't keep that folder as part of a backup restore.",
        )),
    }
}

/// The folder for second copies, as its disk has it now.
fn second_place(second: SecondFolder, data: PathBuf, cloud: Option<PathBuf>) -> SecondPlace {
    let (chosen, own) = (second.chosen.clone(), second.own.clone());
    let known = cloud.clone();
    let about = second.own.clone();
    let placed = ask_disk(&about, move || {
        look_at_place(&chosen, Some(&own), &data, known.as_deref())
    });
    let state = match &placed {
        // A disk that doesn't answer is as good as none.
        None => PlaceState::Away,
        Some(placed) if !placed.is_there => PlaceState::Away,
        Some(_) if second.trouble.is_some() => PlaceState::Failed,
        Some(placed) if placed.is_same_disk => PlaceState::SameDisk,
        Some(_) => PlaceState::Works,
    };
    let (kind, name) = match &placed {
        Some(placed) => (placed.kind, placed.name.clone()),
        None => name_of_place(&second.chosen, cloud.as_deref()),
    };
    SecondPlace {
        kind,
        name,
        // What its disk says counts for more than what was noted when it was last there.
        last_copy: placed.and_then(|placed| placed.newest).or(second.last_copy),
        folder: second.chosen,
        state,
        why: second.trouble,
    }
}

/// What a folder would be as the second backup folder.
pub(crate) fn look_at(app: &App, folder: &Path) -> SecondPlace {
    look_at_with(app, folder, |path| path.symlink_metadata().is_ok())
}

fn look_at_with(
    app: &App,
    folder: &Path,
    exists: impl FnOnce(&Path) -> bool + Send + 'static,
) -> SecondPlace {
    let (asked, data) = (folder.to_owned(), app.store.dir().to_owned());
    let cloud = app.settings.cloud.clone();
    let known = cloud.clone();
    let looked = ask_disk(folder, move || {
        // Something is there and can't be chosen: said now, and not only when it is chosen.
        let cant = if exists(&asked) {
            Store::cant_be_second_folder(&data, &asked)
        } else {
            None
        };
        let placed = look_at_place(&asked, None, &data, known.as_deref());
        (placed, cant.map(|why| why.to_string()))
    });
    let (placed, why) = match looked {
        Some((placed, why)) => (Some(placed), why),
        None => (None, None),
    };
    let (kind, name) = name_of_place(folder, cloud.as_deref());
    let state = match placed {
        _ if why.is_some() => PlaceState::Failed,
        Some(Placed {
            is_there: true,
            is_same_disk: true,
            ..
        }) => PlaceState::SameDisk,
        Some(Placed { is_there: true, .. }) => PlaceState::Works,
        _ => PlaceState::Away,
    };
    SecondPlace {
        kind,
        name,
        folder: folder.to_owned(),
        last_copy: None,
        state,
        why,
    }
}

#[test]
#[allow(clippy::unwrap_used, clippy::expect_used)]
fn a_disk_that_never_answers_doesnt_hold_the_data_folder() {
    let b = nonlinear_core::testing::Bench::new();
    let app = App::new(Arc::new(b.store), 0, crate::door::Settings::default()).unwrap();
    let (release, wait) = mpsc::channel::<()>();
    let place = look_at_with(&app, &b.dir.path().join("second"), move |_| {
        let _ = wait.recv();
        false
    });
    assert!(matches!(place.state, PlaceState::Away));
    let store = Arc::try_unwrap(app.store)
        .ok()
        .expect("the store can close");
    drop(store.close().unwrap());
    let _home = nonlinear_core::Home::open(b.dir.path()).unwrap();
    release.send(()).unwrap();
}

/// What the owner has to know before Nonlinear goes back to a backup.
pub(crate) fn before_going_back(app: &App, backup: &Path) -> Result<BeforeGoingBack, Refusal> {
    let store = &app.store;
    // First, so that a backup that goes at this moment is refused and never told as from
    // the year 1970.
    let all = store.snapshots()?;
    let to = all.iter().find(|one| one.dir == backup).map(|one| one.at);
    // Refuses what is no backup of this folder.
    let since = match store.not_in_backup(backup)? {
        Some(counted) => Since::Counted {
            issues: counted.issues,
            comments: counted.comments,
            chat_messages: counted.chat_messages,
            others: counted.others,
        },
        None => Since::Unknown,
    };
    let Some(to) = to else {
        return Err(Refusal::new(
            StatusCode::NOT_FOUND,
            "That backup isn't in Nonlinear's data folder. Choose a backup from the list.",
        ));
    };
    let working = match store.agents_at_work() {
        // Going back is the way out of that.
        Err(why) if why.is_damage() => None,
        other => Some(other?),
    };
    Ok(BeforeGoingBack {
        to,
        since,
        kept_as: store.would_be_kept_as(),
        working,
    })
}

/// Gets everything ready to go back to a backup, and hands it to the Mac, which stops this
/// server, puts the copy in the place of the data folder, and starts again. If anything is
/// refused, nothing was changed.
///
/// Never where requests are answered: it makes a backup and copies one.
pub(crate) fn go_back(app: &Arc<App>, desk: &Arc<dyn Desk>, backup: &Path) -> Result<(), Refusal> {
    app.in_place()?;
    // While the copy is being prepared, even a draft can't be saved.
    let refused = |why: String| Refusal::new(StatusCode::BAD_GATEWAY, why);
    let silent = desk.before_going_back().map_err(refused)?;
    // A previous attempt can have let go of the writer but still be resuming chats.
    app.store.before_pause()()?;
    // A file exchange must finish recording its history before writes pause.
    let _exchange = app.busy.with(crate::code::save::EXCHANGE)?;
    let stopped = app.store.pause_pdfs();
    if !app.finder.stop() || !stopped {
        app.finder.resume(app);
        return Err(Refusal::invalid(
            "Search is still shutting down. Try restoring the backup again in a moment.",
        ));
    }
    let mut ready = app
        .stop_chats()
        .and_then(|()| app.store.get_ready_to_go_back(backup))
        .inspect_err(|_| {
            app.allow_chats();
            app.finder.resume(app);
        })?;
    // The Mac checks the windows a second time. Don't keep the old server
    // alive while it decides, or it could never let go of the data folder.
    let old = Arc::downgrade(app);
    ready.when_changes_resume(move || {
        if let Some(app) = old.upgrade() {
            app.allow_chats();
            app.finder.resume(&app);
        }
    });
    // In words of the app's, which may name a folder. So the log doesn't get them.
    desk.go_back(ready, silent).map_err(refused)
}
