//! The AI accounts that agents run on: what each is called, which program it is for, and
//! which folder is its own. Never a sign-in or a key: those are the program's.
//!
//! All of it is one setting, so there is no table. Each program's usual sign-in is one of them
//! by itself. It is only kept if the owner has given it another name or taken it out.
//!
//! The crew points to an account by its name. So whatever changes a name, or takes one away,
//! changes the crew in the same step, those who are retired too.

use std::iter;
use std::path::{Path, PathBuf};

use nonlinear_wire::{ACCOUNTS_FOLDER, name_key};
use rusqlite::{Connection, OptionalExtension, named_params, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::at_work::not_there;
use crate::claims::{ON_SHIFT, awake_until};
use crate::crew::{NAME_LIMIT, readable_name};
use crate::sizes::changed_at_once;
use crate::store::newest_event;
use crate::things::{Thing, same};
use crate::undo::Event;
use crate::undo_rules::events_of_step;
use crate::views::shown;
use crate::{
    AccountMove, Actor, AiProgram, AtWorkOn, ChangedSince, CoreError, CrewName, Ctx, Field, Limits,
    Ms, NewAccount, Store, Tx, UsualSignIn, What, WhichAccount,
};

const SETTING: &str = "accounts";

/// An account as it is kept.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Account {
    /// None for a program's usual sign-in.
    pub id: Option<i64>,
    pub label: String,
    pub program: AiProgram,
    /// The name of its own folder, in the folder that has those of all accounts. Only the
    /// name: a copy of this database that is opened elsewhere mustn't lead to the sign-ins
    /// of this one.
    pub folder: Option<String>,
    /// The plan works with a key that the owner puts into the program's own settings.
    pub own_key: bool,
}

/// An account that isn't in the list any more. Its number still means it, in what was counted.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RemovedAccount {
    pub id: i64,
    pub program: AiProgram,
    /// Its program hasn't said that it is signed out. Nobody signs in to one with a key.
    pub signed_in: bool,
    /// Its folder, for as long as nothing has become of that.
    pub left: Option<LeftFolder>,
    /// Going back stopped the removal, so the history can't say that the folder is gone.
    #[serde(default)]
    pub left_alone: bool,
    /// That is in the Mac's Trash.
    pub in_the_trash: bool,
}

/// The folder of an account that was removed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LeftFolder {
    /// As in `Account`.
    pub folder: String,
    /// Signing out and the Trash were tried once, and one of them didn't work.
    pub tried: bool,
}

/// A program's usual sign-in, if the owner has changed something about it.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Usual {
    program: AiProgram,
    /// If it isn't in the list, the name that it had there.
    label: String,
    is_listed: bool,
}

/// The setting. Whoever changes a part of it writes all of it back.
#[derive(Debug, Default, Serialize, Deserialize)]
struct Kept {
    /// Those that the owner added, in that order.
    accounts: Vec<Account>,
    usual: Vec<Usual>,
    removed: Vec<RemovedAccount>,
}

impl Account {
    pub fn which(&self) -> WhichAccount {
        WhichAccount {
            program: self.program,
            id: self.id,
        }
    }

    /// Whether this is a name Nonlinear gives to an account folder.
    pub fn is_folder_name(name: &str) -> bool {
        let Some((program, number)) = name.split_once('-') else {
            return false;
        };
        AiProgram::ALL
            .iter()
            .any(|one| one.word() == program && one.folder_variable().is_some())
            && uuid::Uuid::try_parse(number).is_ok_and(|id| id.simple().to_string() == number)
    }

    /// The model family of whoever runs on it.
    pub fn family(&self) -> &'static str {
        if self.own_key {
            "GLM"
        } else {
            self.program.facts().family
        }
    }

    /// The program's usual sign-in.
    pub fn usual(program: AiProgram) -> Account {
        let label = program.facts().name;
        Account {
            id: None,
            label: label.into(),
            program,
            folder: None,
            own_key: false,
        }
    }
}

impl Kept {
    fn read(conn: &Connection) -> Result<Kept, CoreError> {
        let kept: Option<String> = conn
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                [SETTING],
                |r| r.get(0),
            )
            .optional()?;
        let kept = kept.map(|kept| serde_json::from_str(&kept)).transpose()?;
        Ok(kept.unwrap_or_default())
    }

    fn save(&self, conn: &Connection) -> Result<(), CoreError> {
        conn.execute(
            "INSERT INTO settings(key, value) VALUES(?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![SETTING, serde_json::to_string(self)?],
        )?;
        Ok(())
    }

    /// Those in the list: the usual ones first.
    fn list(&self) -> Vec<Account> {
        let usual = AiProgram::ALL.into_iter().filter_map(|program| {
            let usual = Account::usual(program);
            match self.usual.iter().find(|one| one.program == program) {
                None => program.facts().usual.then_some(usual),
                Some(one) => one.is_listed.then(|| Account {
                    label: one.label.clone(),
                    ..usual
                }),
            }
        });
        usual.chain(self.accounts.iter().cloned()).collect()
    }

    /// Gives an account that is in the list this name.
    fn name(&mut self, which: WhichAccount, label: &str) {
        match which.id {
            Some(id) => {
                let its = self.accounts.iter_mut().find(|one| one.id == Some(id));
                if let Some(account) = its {
                    account.label = label.into();
                }
            }
            None => self.set_usual(which.program, label, true),
        }
    }

    fn set_usual(&mut self, program: AiProgram, label: &str, is_listed: bool) {
        self.usual.retain(|one| one.program != program);
        self.usual.push(Usual {
            program,
            label: label.into(),
            is_listed,
        });
    }

    /// Whether the usual sign-in of a program is in the list, and what it is called there. If
    /// it isn't, that is the name under which it would come back: its own, or that with a number
    /// if another account is called so by now.
    fn usual_of(&self, program: AiProgram) -> UsualSignIn {
        let kept = self.usual.iter().find(|one| one.program == program);
        let is_listed = kept.map_or(program.facts().usual, |one| one.is_listed);
        let own = kept.map_or_else(|| Account::usual(program).label, |one| one.label.clone());
        let there = self.list();
        let is_free = |label: &String| {
            let key = name_key(label);
            !there.iter().any(|it| name_key(&it.label) == key)
        };
        let numbered = (2..).map(|number| {
            let suffix = format!(" {number}");
            let start: String = own.chars().take(NAME_LIMIT - suffix.len()).collect();
            format!("{start}{suffix}")
        });
        let label = match is_listed {
            true => own.clone(),
            false => iter::once(own.clone())
                .chain(numbered)
                .find(is_free)
                .unwrap_or(own),
        };
        UsualSignIn {
            program,
            is_listed,
            label,
        }
    }

    /// The number of the next one. None ever comes a second time.
    fn next(&self) -> i64 {
        let there = self.accounts.iter().filter_map(|one| one.id);
        let gone = self.removed.iter().map(|one| one.id);
        1 + there.chain(gone).max().unwrap_or(0)
    }
}

/// A folder that was waiting to go when the backup was made may be in use again.
/// An unreadable `accounts` setting is skipped so it never blocks settling a restored backup.
pub(crate) fn leave_folders_alone(conn: &Connection) -> Result<bool, CoreError> {
    let text: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [SETTING],
            |r| r.get(0),
        )
        .optional()?;
    let Some(text) = text else {
        return Ok(false);
    };
    let Ok(mut kept) = serde_json::from_str::<Kept>(&text) else {
        return Ok(false);
    };
    let mut left = false;
    for one in &mut kept.removed {
        if one.left.take().is_some() {
            one.left_alone = true;
            left = true;
        }
    }
    if left {
        kept.save(conn)?;
    }
    Ok(left)
}

impl Store {
    /// The usual ones first, then the others in the order in which they were added.
    pub fn accounts(&self) -> Result<Vec<Account>, CoreError> {
        self.read(all)
    }

    /// Those that had a number and aren't in the list any more.
    pub fn removed_accounts(&self) -> Result<Vec<RemovedAccount>, CoreError> {
        self.read(|conn| Ok(Kept::read(conn)?.removed))
    }

    /// The usual sign-in of each program: whether it is in the list, and under which name it is
    /// there or would come back.
    pub fn usual_sign_ins(&self) -> Result<Vec<UsualSignIn>, CoreError> {
        self.read(|conn| {
            let kept = Kept::read(conn)?;
            Ok(AiProgram::ALL.map(|program| kept.usual_of(program)).into())
        })
    }

    /// Notes what has become of an account that was removed. Nobody decides that, so the
    /// history has no line about it.
    pub fn note_what_became(&self, it: &RemovedAccount) -> Result<(), CoreError> {
        self.without_history(|tx| {
            let mut kept = Kept::read(tx.conn)?;
            for one in kept.removed.iter_mut().filter(|one| one.id == it.id) {
                *one = it.clone();
            }
            kept.save(tx.conn)
        })
    }

    /// Whose program runs on which account right now, by name. It is the account that they had
    /// when the run began, and not one that they were given since.
    pub fn at_work_on(&self) -> Result<Vec<(WhichAccount, AtWorkOn)>, CoreError> {
        self.read(|conn| {
            let now = awake_until(conn, self.now(), self.limits())?;
            let accounts = all(conn)?;
            let runs = runs(conn, now, self.limits())?
                .into_iter()
                .filter_map(|(on, who)| {
                    let account = accounts.iter().find(|one| key(one.which()) == on)?;
                    Some((account.which(), who))
                });
            Ok(runs.collect())
        })
    }

    /// The account that one of the crew runs on: what it is called, and the account itself if
    /// there is one by that name.
    pub fn account_of(&self, crew: i64) -> Result<(Option<String>, Option<Account>), CoreError> {
        self.read(|conn| {
            let label: Option<Option<String>> = conn
                .query_row(
                    "SELECT account_label FROM crew WHERE id = ?1 AND trashed_at IS NULL",
                    [crew],
                    |r| r.get(0),
                )
                .optional()?;
            let label = match label {
                Some(label) => label,
                None => return Err(not_there(conn, crew)?),
            };
            let account = match &label {
                Some(label) => with_label(all(conn)?, label),
                None => None,
            };
            Ok((label, account))
        })
    }

    /// Adds an account and gives back its number. `folder` is the name of its own folder,
    /// which is there already. Owner only.
    ///
    /// Keep the original programs’ shared sign-ins. New programs use a separate folder
    /// unless the owner chose the shared sign-in or the program only supports one.
    pub fn add_account(
        &self,
        ctx: &Ctx,
        new: &NewAccount,
        folder: &str,
    ) -> Result<Option<i64>, CoreError> {
        owner(ctx, "add an AI account")?;
        // Not the folder: each try makes another one, and it is still the same request.
        self.write(ctx, "add_account", new, |tx| {
            let mut kept = Kept::read(tx.conn)?;
            let there = kept.list();
            let usual = kept.usual_of(new.program);
            if new.usual && new.program.facts().sign_in.is_none() {
                return Err(CoreError::Invalid(
                    "This program has no shared sign-in.".into(),
                ));
            }
            if new.usual {
                can_come_back(new, &usual)?;
            }
            // One with a key of its own needs a folder in any case.
            let is_alone = there.iter().all(|one| one.program != new.program);
            let facts = new.program.facts();
            let shared = facts.usual || (facts.sign_in.is_some() && facts.folder.is_none());
            let comes_back = new.usual || (!new.own_key && is_alone && shared);
            if !comes_back {
                fits(new)?;
            }
            // Whoever wants the usual one back may leave the name to it.
            let label = match new.usual && new.label.trim().is_empty() {
                true => usual.label,
                false => readable_name(&new.label)?,
            };
            check_command(new.program, &label)?;
            is_free(there, &label, None)?;
            clear_old_name(tx, &label)?;
            let id = (!comes_back).then(|| kept.next());
            match id {
                Some(_) => kept.accounts.push(Account {
                    id,
                    label: label.clone(),
                    program: new.program,
                    folder: new.program.folder_variable().map(|_| folder.into()),
                    own_key: new.own_key,
                }),
                None => kept.set_usual(new.program, &label, true),
            }
            kept.save(tx.conn)?;
            let which = WhichAccount {
                program: new.program,
                id,
            };
            tx.event("account.add", None, Value::Null, said(which, &label))?;
            Ok(id)
        })
    }

    /// Gives an account another name, and with it everybody who runs on it. Gives back the
    /// events that can be taken back. `from` is the name the owner saw. Owner only.
    pub fn rename_account(
        &self,
        ctx: &Ctx,
        which: WhichAccount,
        from: &str,
        label: &str,
    ) -> Result<Vec<i64>, CoreError> {
        owner(ctx, "rename an AI account")?;
        self.write(ctx, "rename_account", &(which, from, label), |tx| {
            let account = find(tx.conn, which)?;
            // Even a change of capitals is a new name to whoever is writing.
            if account.label != from {
                return Err(CoreError::AccountRenamed(account.label));
            }
            let label = readable_name(label)?;
            check_command(account.program, &label)?;
            let since = newest_event(tx.conn)?;
            is_free(all(tx.conn)?, &label, Some(which))?;
            rename(tx, &account, &label)?;
            events_of_step(tx.conn, since)
        })
    }

    /// Gives several of the crew this account, all of them or nobody. Gives back the events that
    /// can be taken back. Whoever is at work goes on where they are: see `at_work_on`. Owner
    /// only.
    pub fn move_crew(
        &self,
        ctx: &Ctx,
        crew: &[i64],
        which: WhichAccount,
    ) -> Result<Vec<i64>, CoreError> {
        owner(ctx, "give an agent another AI account")?;
        self.write(ctx, "move_crew", &(crew, which), |tx| {
            changed_at_once(crew.len())?;
            let since = newest_event(tx.conn)?;
            let account = find(tx.conn, which)?;
            for id in crew {
                let who = Thing::find(tx.conn, &What::Crew(*id))?;
                give(tx, &who, &account)?;
            }
            events_of_step(tx.conn, since)
        })
    }

    /// Takes an account out of the list. Everybody who runs on it gets the one that `moves` says,
    /// and whoever is retired has none from then on. Refused while a program runs on it. Owner
    /// only.
    ///
    /// Only this is a change to Nonlinear's own. The folder is noted as left in the same step, so
    /// whoever takes that away finds it, whenever that is.
    pub fn remove_account(
        &self,
        ctx: &Ctx,
        which: WhichAccount,
        moves: &[AccountMove],
    ) -> Result<(), CoreError> {
        owner(ctx, "remove an AI account")?;
        let check = self.before_pause();
        self.write(ctx, "remove_account", &(which, moves), |tx| {
            check()?;
            changed_at_once(moves.len())?;
            let account = find(tx.conn, which)?;
            nobody_is_at_work(tx, &account)?;
            let there = who_runs_on(tx.conn, &account.label)?;
            for (who, new) in who_goes_where(tx.conn, &account, &there, moves)? {
                give(tx, &who, &new)?;
            }
            for one in there.iter().filter(|one| one.is_retired) {
                set(tx, &one.thing(), &Value::Null, None)?;
            }
            let mut kept = Kept::read(tx.conn)?;
            match (which.id, &account.folder) {
                (Some(id), folder) => {
                    kept.accounts.retain(|one| one.id != Some(id));
                    kept.removed.push(RemovedAccount {
                        id,
                        program: which.program,
                        signed_in: !account.own_key && account.program.facts().sign_out.is_some(),
                        left: folder.clone().map(|folder| LeftFolder {
                            folder,
                            tried: false,
                        }),
                        left_alone: false,
                        in_the_trash: false,
                    });
                }
                (None, _) => kept.set_usual(which.program, &account.label, false),
            }
            crate::pause::removed_account(tx, key(which))?;
            kept.save(tx.conn)?;
            let was = said(which, &account.label);
            tx.event("account.remove", None, was, Value::Null)?;
            // A pause during the change rolls back the crew moves too.
            check()
        })
    }
}

/// Checked before a change begins, because a repeated request never gets that far.
fn owner(ctx: &Ctx, what: &str) -> Result<(), CoreError> {
    match ctx.actor {
        Actor::Owner => Ok(()),
        _ => Err(CoreError::Forbidden(format!("Only the owner can {what}."))),
    }
}

/// How the history names an account. The number is what counts: a name can change.
fn said(which: WhichAccount, label: &str) -> Value {
    json!({ "account": which.id, "program": which.program, "name": label })
}

/// How an account is written where only a word fits: `claude`, or `claude/7`.
pub(crate) fn key(which: WhichAccount) -> String {
    crate::limits::key(which.program, which.id)
}

/// A folder keeps its unique name through a rename or a move. Check it while the
/// session takes its hold, so removal can't come between the two. None means a
/// personal folder. Some(None) is ours but the backup may predate the account.
pub(crate) fn key_for_folder(
    conn: &Connection,
    folder: &Path,
) -> Result<Option<Option<String>>, CoreError> {
    let Some(name) = folder.file_name().and_then(|name| name.to_str()) else {
        return Ok(None);
    };
    if !folder
        .parent()
        .is_some_and(|parent| parent.ends_with(PathBuf::from_iter(ACCOUNTS_FOLDER)))
    {
        return Ok(None);
    }
    if let Some(account) = all(conn)?
        .into_iter()
        .find(|one| one.folder.as_deref() == Some(name))
    {
        return Ok(Some(Some(key(account.which()))));
    }
    Ok(Account::is_folder_name(name).then_some(None))
}

/// The account that one of the crew has now, as a session notes it when a run begins.
pub(crate) fn key_of(conn: &Connection, crew: i64) -> Result<Option<String>, CoreError> {
    let sql = "SELECT account_label FROM crew WHERE id = ?1";
    let label: Option<String> = conn.query_row(sql, [crew], |r| r.get(0))?;
    let account = match label {
        Some(label) => with_label(all(conn)?, &label),
        None => None,
    };
    Ok(account.map(|account| key(account.which())))
}

/// A move changes the next run. Only a shift with no recorded account
/// or program run can follow the crew’s current assignment.
pub(crate) fn for_session(
    conn: &Connection,
    crew: i64,
    session: &str,
) -> Result<Option<Account>, CoreError> {
    let (recorded, plain): (Option<String>, bool) = conn
        .prepare_cached(
            "SELECT account, external_id IS NULL AND program_run IS NULL AND NOT wrapped
         FROM sessions WHERE id=?1 AND crew_id=?2",
        )?
        .query_row((session, crew), |row| Ok((row.get(0)?, row.get(1)?)))?;
    let which = match recorded {
        None if plain => key_of(conn, crew)?,
        other => other,
    };
    let Some(which) = which else { return Ok(None) };
    Ok(all(conn)?.into_iter().find(|one| key(one.which()) == which))
}

/// Each run that goes on right now, with its account and whose it is: somebody who is on shift
/// in it, or whose program the companion of `non run` heard running recently. After sign-off
/// or retirement that companion can still hold the account until it reports the end or falls silent.
fn runs(conn: &Connection, now: Ms, limits: Limits) -> Result<Vec<(String, AtWorkOn)>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT account, crew.id, crew.name, max(is_on_shift) FROM (
             SELECT account, crew_id, {ON_SHIFT} AS is_on_shift,
                 companion_heard IS NOT NULL
                     AND companion_heard + :quiet >= :now AS is_open
             FROM sessions WHERE account IS NOT NULL) run
         JOIN crew ON crew.id = run.crew_id
         WHERE is_on_shift OR is_open GROUP BY account, crew.id ORDER BY crew.name_key"
    ))?;
    let values = named_params! {
        ":now": now, ":quiet": limits.quiet
    };
    let runs = statement.query_map(values, |r| {
        let who = AtWorkOn {
            id: r.get(1)?,
            name: r.get(2)?,
            on_shift: r.get(3)?,
        };
        Ok((r.get(0)?, who))
    })?;
    Ok(runs.collect::<Result<_, _>>()?)
}

fn nobody_is_at_work(tx: &Tx, account: &Account) -> Result<(), CoreError> {
    let on = key(account.which());
    let runs = runs(tx.conn, tx.now, tx.limits)?.into_iter();
    let its: Vec<AtWorkOn> = runs
        .filter(|(it, _)| *it == on)
        .map(|(_, who)| who)
        .collect();
    held_words(&its).map_or(Ok(()), |why| Err(CoreError::Invalid(why)))
}

/// Why an account can't be removed right now, by those who are on it. Nothing if nobody is.
pub fn held_words(its: &[AtWorkOn]) -> Option<String> {
    let names = |on_shift: bool| -> Vec<String> {
        let these = its.iter().filter(|who| who.on_shift == on_shift);
        these.map(|who| who.name.clone()).collect()
    };
    let (on, off) = (names(true), names(false));
    let mut said = Vec::new();
    if !on.is_empty() {
        let are = if on.len() == 1 { "is" } else { "are" };
        said.push(format!(
            "{} {are} still at work on it. You can remove it when they have finished.",
            listed(&on)
        ));
    }
    match off.as_slice() {
        [] => {}
        [one] => said.push(format!(
            "{one} isn't at work any more, but the program is still open on it. Close that, and \
             you can remove it."
        )),
        several => said.push(format!(
            "{} aren't at work any more, but their programs are still open on it. Close those, and \
             you can remove it.",
            listed(several)
        )),
    }
    (!said.is_empty()).then(|| said.join(" "))
}

/// The name of an account as the list spells it, so that the crew's pages find who runs on it
/// by the same letters. Refuses one that isn't there. The page that somebody chose it on can be
/// older than the list, and whoever is on such a name runs on the usual sign-in, or on another
/// account that gets the name later.
pub(crate) fn as_listed(
    conn: &Connection,
    label: Option<&str>,
) -> Result<Option<String>, CoreError> {
    let Some(label) = label else {
        return Ok(None);
    };
    match with_label(all(conn)?, label) {
        Some(account) => Ok(Some(account.label)),
        None => Err(CoreError::Invalid(format!(
            "There is no account called \"{label}\" any more, so nothing was saved. Look at the \
             list again, and choose one."
        ))),
    }
}

pub(crate) fn without_account(conn: &Connection, crew: &[i64]) -> Result<Vec<CrewName>, CoreError> {
    if crew.is_empty() {
        return Ok(Vec::new());
    }
    let accounts = all(conn)?;
    let mut statement = conn.prepare(
        "SELECT id, name, account_label FROM crew
         WHERE trashed_at IS NULL AND id IN (SELECT value FROM json_each(?1)) ORDER BY name_key",
    )?;
    let mut rows = statement.query([json!(crew).to_string()])?;
    let mut without = Vec::new();
    while let Some(row) = rows.next()? {
        let label: Option<String> = row.get(2)?;
        let has_one = label.is_some_and(|label| with_label(accounts.clone(), &label).is_some());
        if !has_one {
            without.push(CrewName {
                id: row.get(0)?,
                name: row.get(1)?,
            });
        }
    }
    Ok(without)
}

fn listed(names: &[String]) -> String {
    match names {
        [] => String::new(),
        [one] => one.clone(),
        [some @ .., last] => format!("{} and {last}", some.join(", ")),
    }
}

/// Somebody who runs on an account.
struct Runner {
    id: i64,
    name: String,
    is_retired: bool,
}

impl Runner {
    /// Also for somebody who is retired, whom `Thing::find` doesn't give.
    fn thing(&self) -> Thing {
        Thing::crew(self.id, &self.name)
    }
}

/// Everybody whose account has this name, by name, those who are retired too. The names are
/// compared as everywhere, which SQLite can't do.
fn who_runs_on(conn: &Connection, label: &str) -> Result<Vec<Runner>, CoreError> {
    let is_it = name_key(label);
    let mut statement = conn.prepare(
        "SELECT id, name, trashed_at IS NOT NULL, account_label FROM crew
         WHERE account_label IS NOT NULL ORDER BY name_key",
    )?;
    let mut rows = statement.query([])?;
    let mut all = Vec::new();
    while let Some(row) = rows.next()? {
        if name_key(&row.get::<_, String>(3)?) == is_it {
            all.push(Runner {
                id: row.get(0)?,
                name: row.get(1)?,
                is_retired: row.get(2)?,
            });
        }
    }
    Ok(all)
}

/// Each one who runs on an account that is to go, with the one that they get. Refuses it if
/// anybody is missing, or doesn't belong there.
fn who_goes_where(
    conn: &Connection,
    account: &Account,
    there: &[Runner],
    moves: &[AccountMove],
) -> Result<Vec<(Thing, Account)>, CoreError> {
    let refuse = |why: String| Err(CoreError::Invalid(why));
    let mut goes: Vec<(Thing, Account)> = Vec::new();
    for AccountMove { crew, account: to } in moves {
        let who = Thing::find(conn, &What::Crew(*crew))?;
        if !there.iter().any(|one| one.id == *crew) {
            return refuse(format!(
                "{} doesn't run on this account, so nothing was changed. Look at it again.",
                who.name
            ));
        }
        if goes.iter().any(|(one, _)| one.id == *crew) {
            return refuse(format!(
                "This gives {} an account twice. Say once which it should be.",
                who.name
            ));
        }
        if *to == account.which() {
            return refuse(format!(
                "{} can't go to the account that is removed. Choose another one.",
                who.name
            ));
        }
        goes.push((who, find(conn, *to)?));
    }
    let missing = there.iter().filter(|one| !one.is_retired);
    let missing = missing.filter(|one| !goes.iter().any(|(who, _)| who.id == one.id));
    let missing: Vec<String> = missing.map(|one| one.name.clone()).collect();
    if !missing.is_empty() {
        let (names, run) = (
            listed(&missing),
            if missing.len() == 1 { "runs" } else { "run" },
        );
        return refuse(format!(
            "{names} {run} on this account too, so nothing was changed. Choose which account they \
             get instead."
        ));
    }
    Ok(goes)
}

/// Gives somebody an account, and the model family that goes with it.
fn give(tx: &Tx, who: &Thing, account: &Account) -> Result<(), CoreError> {
    let now = who.column(tx.conn, "account_label")?;
    // Nobody else has this name.
    if now.as_str().map(name_key) == Some(name_key(&account.label)) {
        return Ok(());
    }
    set(tx, who, &json!(account.label), Some(account.family()))
}

/// What the event about somebody's account has beside the names: which accounts those were.
const WHICH: &str = "which";

/// Puts the name of an account on somebody of the crew, and says so in the history. It is one
/// event, with the family in it if that changes too, so it goes back together.
pub(crate) fn set(
    tx: &Tx,
    who: &Thing,
    label: &Value,
    family: Option<&str>,
) -> Result<(), CoreError> {
    let before = who.column(tx.conn, "account_label")?;
    if same(&before, label) {
        return Ok(());
    }
    let label = &json!(as_listed(tx.conn, label.as_str())?);
    let accounts = all(tx.conn)?;
    let which = |label: &Value| {
        let account = label
            .as_str()
            .and_then(|label| with_label(accounts.clone(), label));
        json!(account.map(|account| account.which()))
    };
    let mut said = who.said().note(WHICH, which(&before), which(label)).field(
        Field::Account,
        before,
        label.clone(),
    );
    who.store(tx, "account_label", label)?;
    if let Some(family) = family {
        let (was, is) = (who.column(tx.conn, "family")?, json!(family));
        if !same(&was, &is) {
            who.store(tx, "family", &is)?;
            said = said.field(Field::Family, was, is);
        }
    }
    said.save(tx, "crew.account")?;
    crate::resting::clock(tx)
}

/// A free name can still stand in an old crew list. It never meant this account.
fn clear_old_name(tx: &Tx, label: &str) -> Result<(), CoreError> {
    for one in who_runs_on(tx.conn, label)? {
        one.thing().store(tx, "account_label", &Value::Null)?;
    }
    Ok(())
}

fn rename(tx: &Tx, account: &Account, label: &str) -> Result<(), CoreError> {
    if account.label == label {
        return Ok(());
    }
    if name_key(&account.label) != name_key(label) {
        clear_old_name(tx, label)?;
    }
    for one in who_runs_on(tx.conn, &account.label)? {
        one.thing().store(tx, "account_label", &json!(label))?;
    }
    let mut kept = Kept::read(tx.conn)?;
    kept.name(account.which(), label);
    kept.save(tx.conn)?;
    let which = account.which();
    let (before, after) = (said(which, &account.label), said(which, label));
    tx.event("account.rename", None, before, after)
}

// ---- Taking something back ----

/// Gives an account the name that it had before this event. Says so, and what the name had
/// become since then, if that is another one. `last` is the newest event from before that.
pub(crate) fn name_back(
    tx: &Tx,
    event: &Event,
    last: i64,
) -> Result<(String, Option<ChangedSince>), CoreError> {
    let which: WhichAccount = serde_json::from_value(json!({
        "program": event.after["program"], "id": event.after["account"]
    }))?;
    let name = |side: &Value| side["name"].as_str().unwrap_or_default().to_owned();
    let (was, made) = (name(&event.before), name(&event.after));
    let refuse = |why: String| CoreError::Invalid(why);
    let account = with_number(tx.conn, which)?.ok_or_else(|| {
        refuse("This can't be undone, because the account was removed since then.".into())
    })?;
    if let Some(other) = with_label(all(tx.conn)?, &was)
        && other.which() != which
    {
        return Err(refuse(format!(
            "This can't be undone, because another account is called \"{}\" by now. Give that \
             one another name first.",
            other.label
        )));
    }
    let label = account.label.clone();
    rename(tx, &account, &was)?;
    let so = format!("The account \"{label}\" is called \"{was}\" again.");
    if label == made || label == was {
        return Ok((so, None));
    }
    let sql = "SELECT actor, at FROM events
               WHERE kind = 'account.rename' AND id > ?1 AND id <= ?2
                 AND after ->> 'program' = ?3 AND after ->> 'account' IS ?4
               ORDER BY id DESC LIMIT 1";
    let values = params![event.id, last, which.program.word(), which.id];
    let by: Option<(String, i64)> = tx
        .conn
        .query_row(sql, values, |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    let (by, at) = by.unzip();
    let since = ChangedSince {
        what: format!("the account \"{label}\""),
        field: None,
        called: "name".into(),
        now: Some(label),
        back: Some(was),
        by: by.map(|actor| shown(tx.conn, actor)).transpose()?,
        at,
        also: None,
    };
    Ok((so, Some(since)))
}

/// What the two accounts in an event about somebody of the crew are called today, so that a
/// new name since then is no change to them, and nobody goes back to a name that is gone.
pub(crate) fn todays_names(
    conn: &Connection,
    event: &Event,
    from: &mut Value,
    to: &mut Value,
) -> Result<(), CoreError> {
    let today = |side: &Value| {
        let which: Option<WhichAccount> = serde_json::from_value(side[WHICH].clone())?;
        let which = which.map(|which| with_number(conn, which));
        Ok::<_, CoreError>(
            which
                .transpose()?
                .map(|account| account.map(|one| json!(one.label))),
        )
    };
    match today(&event.before)? {
        Some(Some(label)) => *to = label,
        Some(None) => {
            return Err(CoreError::Invalid(format!(
                "This can't be undone, because the account {to} was removed since then. Choose \
                 one that is there instead."
            )));
        }
        // A name that Nonlinear never knew isn't that of whoever is called so by now.
        None if !to.is_null() => {
            return Err(CoreError::Invalid(format!(
                "This can't be undone, because Nonlinear never had an account {to}. Choose one \
                 that is there instead."
            )));
        }
        None => {}
    }
    if let Some(label) = today(&event.after)? {
        // No account can have an empty name. A new one with the old name must
        // count as a change, even when both have the same model family.
        *from = label.unwrap_or_else(|| json!(""));
    }
    Ok(())
}

/// Why the end of an account stays, by what has become of it. The first is about a program's
/// usual sign-in, which has no number.
pub(crate) fn why_it_stays(conn: &Connection, id: Option<i64>) -> Result<&'static str, CoreError> {
    let Some(id) = id else {
        return Ok(
            "Removing an account can't be undone. This one was only taken out of the list, \
             and nothing else was touched. Add the program's usual sign-in again.",
        );
    };
    let gone = Kept::read(conn)?.removed;
    let gone = gone.into_iter().find(|one| one.id == id);
    Ok(match gone {
        Some(it) if it.left_alone && it.signed_in => {
            "Removing an account can't be undone. Nonlinear left the folder unchanged when it \
             restored a backup. Look in \"Nonlinear Accounts\" for the folder and its sign-in."
        }
        Some(it) if it.left_alone => {
            "Removing an account can't be undone. Nonlinear left the folder unchanged when it \
             restored a backup. Look in \"Nonlinear Accounts\" for the folder."
        }
        Some(it) if it.left.is_some() && it.signed_in => {
            "Removing an account can't be undone. Its program still has to sign out and its \
             folder has to go to the Mac's Trash. Nonlinear will try again the next time it starts."
        }
        Some(it) if it.left.is_some() => {
            "Removing an account can't be undone. Its folder still has to go to the Mac's \
             Trash. Nonlinear will try again the next time it starts."
        }
        Some(it) if it.in_the_trash && it.signed_in => {
            "Removing an account can't be undone. Its folder is in the Mac's Trash, and its \
             sign-in may still be in the Mac's Keychain, because its program couldn't sign out. Add \
             the account again, and sign in."
        }
        Some(it) if it.in_the_trash => {
            "Removing an account can't be undone, because nobody is signed in to it any more, \
             and its folder is in the Mac's Trash. Add the account again, and sign in."
        }
        Some(it) if !it.signed_in => {
            "Removing an account can't be undone, because its folder isn't there any more. \
             Add the account again, and sign in."
        }
        _ => {
            "Removing an account can't be undone, because its folder isn't there any more. Its \
             sign-in may still be in the Mac's Keychain. Add the account again, and sign in."
        }
    })
}

// ---- Finding one ----

/// Refuses what isn't a usual sign-in that is out of the list.
fn can_come_back(new: &NewAccount, usual: &UsualSignIn) -> Result<(), CoreError> {
    let why = match (new.own_key, usual.is_listed) {
        (true, _) => {
            "An account with a key of its own has a folder of its own, so it can't be the usual \
             sign-in."
                .into()
        }
        (_, true) => format!(
            "The usual sign-in is in the list already. It is called \"{}\".",
            usual.label
        ),
        _ => return Ok(()),
    };
    Err(CoreError::Invalid(why))
}

// This is only shown in a command to paste. Never accept arguments, paths or shell syntax.
fn check_command(program: AiProgram, name: &str) -> Result<(), CoreError> {
    if program == AiProgram::Other
        && (!name.starts_with(|c: char| c.is_ascii_alphanumeric())
            || !name
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"_-.+".contains(&c))
            || AiProgram::from_command(name).is_some())
    {
        return Err(CoreError::Invalid(
            "Enter just the command name. For a listed program, choose its company.".into(),
        ));
    }
    Ok(())
}

fn fits(new: &NewAccount) -> Result<(), CoreError> {
    let facts = new.program.facts();
    if facts.folder.is_none() && new.program != AiProgram::Other {
        return Err(CoreError::Invalid(format!(
            "{} uses one sign-in for the whole Mac. Sign in to another account in {}.",
            facts.title, facts.title
        )));
    }
    if new.own_key && facts.glm_guide.is_none() {
        return Err(CoreError::Invalid(
            "Choose Claude Code or Codex for a GLM plan key.".into(),
        ));
    }
    Ok(())
}

/// Refuses a name that another account has.
fn is_free(there: Vec<Account>, label: &str, own: Option<WhichAccount>) -> Result<(), CoreError> {
    match with_label(there, label) {
        Some(other) if Some(other.which()) != own => Err(CoreError::Invalid(format!(
            "There is an account called \"{}\" already. Choose another name.",
            other.label
        ))),
        _ => Ok(()),
    }
}

pub(crate) fn all(conn: &Connection) -> Result<Vec<Account>, CoreError> {
    Ok(Kept::read(conn)?.list())
}

pub(crate) fn with_number(
    conn: &Connection,
    which: WhichAccount,
) -> Result<Option<Account>, CoreError> {
    let mut all = all(conn)?.into_iter();
    Ok(all.find(|one| one.which() == which))
}

pub(crate) fn find(conn: &Connection, which: WhichAccount) -> Result<Account, CoreError> {
    with_number(conn, which)?.ok_or_else(|| {
        CoreError::NotFound(
            "Nonlinear knows no such account, so nothing was changed. Look at the list again."
                .into(),
        )
    })
}

/// Names of accounts are compared as those of the crew are.
pub(crate) fn with_label(accounts: Vec<Account>, label: &str) -> Option<Account> {
    let key = name_key(label);
    accounts.into_iter().find(|one| name_key(&one.label) == key)
}

impl Store {
    /// Read assignments with the list. A rename between two reads could otherwise
    /// attribute an account's tools to a different crew member.
    pub fn tool_accounts(&self) -> Result<Vec<(Account, Vec<String>)>, CoreError> {
        self.read(|conn| {
            all(conn)?
                .into_iter()
                .map(|account| {
                    let names = who_runs_on(conn, &account.label)?
                        .into_iter()
                        .filter(|member| !member.is_retired)
                        .map(|member| member.name)
                        .collect();
                    Ok((account, names))
                })
                .collect()
        })
    }
}
