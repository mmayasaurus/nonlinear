//! The AI accounts: what the window shows of them, their folders, and which one an agent's
//! program is started on.

use std::fs::{self, DirBuilder};
use std::os::unix::fs::DirBuilderExt;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};
use std::time::Instant;

use nonlinear_core::{Account, CoreError, Ctx, Store};
use nonlinear_wire::{AccountView, Accounts, NewAccount, RunsOn, SignInTo, SignedIn};
use uuid::Uuid;

use crate::door::App;
use crate::programs::{Places, Program, family_of, guide_of, look_at_all};
use crate::refusal::Refusal;

/// In a copy that isn't the one that is used every day.
pub(crate) const NOT_HERE: &str = "This copy of Nonlinear doesn't look at the AI programs on this Mac. Use the Nonlinear that \
     you use every day.";

/// What the programs said last, and when they were asked. Several windows ask at once, and
/// then it is enough that each program is started once.
#[derive(Default)]
pub(crate) struct Asked {
    /// Held for as long as they are asked.
    last: Mutex<Option<(Instant, Accounts)>>,
    /// The server ends, and no program may outlive it.
    stop: AtomicBool,
}

impl Asked {
    /// Has every program that was started end, and starts no more.
    pub(crate) fn stop(&self) {
        self.stop.store(true, Ordering::SeqCst);
    }

    /// Waits until the last one has.
    pub(crate) fn wait(&self) {
        drop(self.last.lock().unwrap_or_else(PoisonError::into_inner));
    }
}

/// How each account is signed in. `since` is when the window asked: an answer that was
/// asked for after that is as good as a new one.
pub(crate) fn ask(app: &App, since: Instant) -> Result<Accounts, CoreError> {
    let mut last = app
        .asked
        .last
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    if let Some((asked, accounts)) = &*last
        && *asked >= since
    {
        return Ok(accounts.clone());
    }
    let (asked, asked_at) = (Instant::now(), app.store.now());
    let accounts = app.store.accounts()?;
    let programs = match &app.settings.places {
        Some(places) => look_at_all(places, &accounts, &app.asked.stop),
        None => accounts.iter().map(|_| not_asked()).collect(),
    };
    let answer = Accounts {
        accounts: accounts.into_iter().zip(programs).map(view).collect(),
        asked_at,
    };
    *last = Some((asked, answer.clone()));
    Ok(answer)
}

fn not_asked() -> Program {
    Program {
        name: "",
        path: None,
        version: None,
        signed_in: SignedIn::Unknown(NOT_HERE.into()),
    }
}

fn view((account, program): (Account, Program)) -> AccountView {
    AccountView {
        family: family_of(&account).into(),
        guide: guide_of(&account).map(Into::into),
        id: account.id,
        label: account.label,
        program: account.program,
        signed_in: program.signed_in,
        installed: program.path.is_some(),
        version: program.version,
        own_folder: account.folder.is_some(),
        own_key: account.own_key,
    }
}

/// Adds an account, with a new folder of its own that nothing else ever had: after going
/// back to a backup the numbers begin again, but the old folders and sign-ins are still there.
pub(crate) fn add(app: &App, ctx: &Ctx, new: &NewAccount) -> Result<i64, Refusal> {
    let places = app.settings.places.as_ref();
    let places = places.ok_or_else(|| Refusal::invalid(NOT_HERE))?;
    let name = format!("{}-{}", new.program.word(), Uuid::new_v4().simple());
    let folder = places.accounts.join(&name);
    let mut private = DirBuilder::new();
    private.mode(0o700);
    let made = private
        .recursive(true)
        .create(&places.accounts)
        .and_then(|()| private.recursive(false).create(&folder));
    made.map_err(|error| {
        Refusal::invalid(format!(
            "The folder for the account couldn't be made, so it wasn't added. Check that the disk \
             has room, then try again. Details: {error}"
        ))
    })?;
    let added = app.store.add_account(ctx, new, &name);
    // Refused, or a repeat of an earlier request: the folder made for it is nobody's. This
    // only takes one that is empty.
    let is_kept = || {
        let accounts = app.store.accounts();
        accounts.is_ok_and(|all| all.iter().any(|one| one.folder.as_ref() == Some(&name)))
    };
    if added.is_err() || !is_kept() {
        let _ = fs::remove_dir(&folder);
    }
    Ok(added?)
}

/// The own folder of the account that somebody signs in to. The number is all that comes
/// from the call.
pub(crate) fn folder_to_sign_in(app: &App, to: SignInTo) -> Result<Option<PathBuf>, Refusal> {
    let SignInTo::Ai {
        program,
        account: Some(id),
    } = to
    else {
        return Ok(None);
    };
    let accounts = app.store.accounts()?;
    let is_it = |one: &&Account| one.id == Some(id) && one.program == program;
    let account = accounts.iter().find(is_it).ok_or_else(|| {
        CoreError::NotFound(
            "Nonlinear knows no such account, so nothing was opened. Look at the list again."
                .into(),
        )
    })?;
    if account.own_key {
        return Err(Refusal::invalid(
            "This account works with the key of your plan, and there is nothing to sign in to. \
             Its maker's guide says where the key goes.",
        ));
    }
    own_folder(app.settings.places.as_ref(), account)
}

/// Which account an agent's program is started on.
pub(crate) fn runs_on(
    store: &Store,
    places: Option<&Places>,
    crew: Option<i64>,
) -> Result<RunsOn, Refusal> {
    let (label, account) = match crew {
        Some(crew) => match store.account_of(crew) {
            // The owner can retire this member after the key was accepted.
            Err(CoreError::NotFound(message)) => {
                return Err(Refusal {
                    detail: serde_json::json!({"crew_gone":true}),
                    ..CoreError::NotFound(message).into()
                });
            }
            other => other?,
        },
        None => (None, None),
    };
    let folder = match &account {
        Some(account) => own_folder(places, account)?,
        None => None,
    };
    Ok(RunsOn {
        label,
        known: account.is_some(),
        program: account.map(|account| account.program),
        folder,
        all: places.map(|places| places.accounts.clone()),
    })
}

/// The account's folder, if it has one. It has to be there: a program would make a new one,
/// and start without the sign-in or on somebody else's plan.
fn own_folder(places: Option<&Places>, account: &Account) -> Result<Option<PathBuf>, Refusal> {
    if account.folder.is_none() {
        return Ok(None);
    }
    let folder = places.and_then(|places| places.folder_of(account));
    match folder.filter(|folder| folder.is_dir()) {
        Some(folder) => Ok(Some(folder)),
        None => Err(Refusal {
            detail: serde_json::json!({"account_folder_gone":true}),
            ..Refusal::invalid(format!(
                "The folder of the account \"{}\" isn't there, so its sign-in isn't either. The owner \
             has to put it back, or choose another account for this agent.",
                account.label
            ))
        }),
    }
}

#[test]
fn retired_between_the_key_and_the_account_stops_the_run() {
    use nonlinear_core::TrashKind;
    use nonlinear_core::testing::{Bench, owner_ctx};

    let b = Bench::quick();
    let id = b.agent("agent-a", "one").id;
    b.store
        .trash(&owner_ctx(), TrashKind::Crew, &id.to_string())
        .unwrap();
    let refused = runs_on(&b.store, None, Some(id)).unwrap_err();
    assert_eq!(refused.detail["crew_gone"], true);
    assert!(refused.message.contains("retired"));
}
