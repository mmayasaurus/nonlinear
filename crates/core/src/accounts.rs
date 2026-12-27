//! The AI accounts that agents run on: what each is called, which program it is for, and
//! which folder is its own. Never a sign-in or a key: those are the program's.
//!
//! All of it is one setting, so there is no table. Each program's usual sign-in is one of them
//! by itself. It is only kept if the owner has given it another name or taken it out.
//!
//! The crew points to an account by its name. So whatever changes a name, or takes one away,
//! changes the crew in the same step, those who are retired too.

use nonlinear_wire::name_key;
use rusqlite::{Connection, OptionalExtension, named_params, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::at_work::not_there;
use crate::claims::{ON_SHIFT, awake_until};
use crate::crew::readable_name;
use crate::sizes::changed_at_once;
use crate::store::newest_event;
use crate::things::{Thing, same};
use crate::undo::Event;
use crate::undo_rules::events_of_step;
use crate::views::shown;
use crate::{
    AccountMove, Actor, AiProgram, ChangedSince, CoreError, CrewName, Ctx, Field, NewAccount,
    Store, Tx, What, WhichAccount,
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
    /// Its folder, for as long as that isn't in the Mac's Trash.
    pub left: Option<LeftFolder>,
}

/// The folder of an account that was removed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LeftFolder {
    /// As in `Account`.
    pub folder: String,
    /// Its program hasn't said that it is signed out there.
    pub signed_in: bool,
    /// Signing out and the Trash were tried once, and one of them didn't work.
    pub tried: bool,
}

/// A program's usual sign-in, if the owner has changed something about it.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Usual {
    program: AiProgram,
    /// None if it isn't in the list.
    label: Option<String>,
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

    /// The model family of whoever runs on it.
    pub fn family(&self) -> &'static str {
        match self.program {
            AiProgram::Claude if self.own_key => "GLM",
            AiProgram::Claude => "Claude",
            AiProgram::Codex => "Codex",
            AiProgram::Antigravity => "Gemini",
        }
    }

    /// The program's usual sign-in.
    pub fn usual(program: AiProgram) -> Account {
        let label = match program {
            AiProgram::Claude => "Claude",
            AiProgram::Codex => "Codex",
            AiProgram::Antigravity => "Antigravity",
        };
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
                None => Some(usual),
                Some(Usual { label, .. }) => label.clone().map(|label| Account { label, ..usual }),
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
            None => self.set_usual(which.program, Some(label.into())),
        }
    }

    fn set_usual(&mut self, program: AiProgram, label: Option<String>) {
        self.usual.retain(|one| one.program != program);
        self.usual.push(Usual { program, label });
    }

    /// The number of the next one. None ever comes a second time.
    fn next(&self) -> i64 {
        let there = self.accounts.iter().filter_map(|one| one.id);
        let gone = self.removed.iter().map(|one| one.id);
        1 + there.chain(gone).max().unwrap_or(0)
    }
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

    /// Notes what is left of the folder of an account that was removed. Nobody decides that, so
    /// the history has no line about it.
    pub fn note_what_is_left(&self, id: i64, left: Option<LeftFolder>) -> Result<(), CoreError> {
        self.without_history(|tx| {
            let mut kept = Kept::read(tx.conn)?;
            for one in kept.removed.iter_mut().filter(|one| one.id == id) {
                one.left = left.clone();
            }
            kept.save(tx.conn)
        })
    }

    /// Whose program runs on which account right now, by name. It is the account that they had
    /// when the run began, and not one that they were given since.
    pub fn at_work_on(&self) -> Result<Vec<(WhichAccount, CrewName)>, CoreError> {
        self.read(|conn| {
            let now = awake_until(conn, self.now(), self.limits())?;
            let accounts = all(conn)?;
            let runs = runs(conn, now)?.into_iter().filter_map(|(on, who)| {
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
    /// If the list has none for that program, its usual sign-in comes back under this name. That
    /// has no number, and nobody uses the folder then.
    pub fn add_account(
        &self,
        ctx: &Ctx,
        new: &NewAccount,
        folder: &str,
    ) -> Result<Option<i64>, CoreError> {
        owner(ctx, "add an AI account")?;
        // Not the folder: each try makes another one, and it is still the same request.
        self.write(ctx, "add_account", new, |tx| {
            let label = readable_name(&new.label)?;
            let mut kept = Kept::read(tx.conn)?;
            let there = kept.list();
            // One with a key of its own needs a folder in any case.
            let comes_back = !new.own_key && there.iter().all(|one| one.program != new.program);
            if !comes_back {
                fits(new)?;
            }
            is_free(there, &label, None)?;
            let id = (!comes_back).then(|| kept.next());
            match id {
                Some(_) => kept.accounts.push(Account {
                    id,
                    label: label.clone(),
                    program: new.program,
                    folder: Some(folder.into()),
                    own_key: new.own_key,
                }),
                None => kept.set_usual(new.program, Some(label.clone())),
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
    /// events that can be taken back. Owner only.
    pub fn rename_account(
        &self,
        ctx: &Ctx,
        which: WhichAccount,
        label: &str,
    ) -> Result<Vec<i64>, CoreError> {
        owner(ctx, "rename an AI account")?;
        self.write(ctx, "rename_account", &(which, label), |tx| {
            let label = readable_name(label)?;
            let since = newest_event(tx.conn)?;
            let account = find(tx.conn, which)?;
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
        self.write(ctx, "remove_account", &(which, moves), |tx| {
            changed_at_once(moves.len())?;
            let account = find(tx.conn, which)?;
            nobody_is_at_work(tx, &account)?;
            let there = who_runs_on(tx.conn, &account)?;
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
                        left: folder.clone().map(|folder| LeftFolder {
                            folder,
                            // Whoever works with a key never signed in.
                            signed_in: !account.own_key,
                            tried: false,
                        }),
                    });
                }
                (None, _) => kept.set_usual(which.program, None),
            }
            kept.save(tx.conn)?;
            let was = said(which, &account.label);
            tx.event("account.remove", None, was, Value::Null)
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
fn key(which: WhichAccount) -> String {
    let program = which.program.word();
    match which.id {
        Some(id) => format!("{program}/{id}"),
        None => program.into(),
    }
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

/// Each run that goes on right now, with its account and who is at work in it.
fn runs(conn: &Connection, now: i64) -> Result<Vec<(String, CrewName)>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT DISTINCT account, crew.id, crew.name
         FROM sessions JOIN crew ON crew.id = sessions.crew_id
         WHERE account IS NOT NULL AND {ON_SHIFT} ORDER BY crew.name_key"
    ))?;
    let runs = statement.query_map(named_params! { ":now": now }, |r| {
        let who = CrewName {
            id: r.get(1)?,
            name: r.get(2)?,
        };
        Ok((r.get(0)?, who))
    })?;
    Ok(runs.collect::<Result<_, _>>()?)
}

fn nobody_is_at_work(tx: &Tx, account: &Account) -> Result<(), CoreError> {
    let on = key(account.which());
    let runs = runs(tx.conn, tx.now)?.into_iter();
    let names: Vec<String> = runs
        .filter_map(|(it, who)| (it == on).then_some(who.name))
        .collect();
    let are = match names.len() {
        0 => return Ok(()),
        1 => "is",
        _ => "are",
    };
    Err(CoreError::Invalid(format!(
        "{} {are} still at work on it. You can remove it when they have finished.",
        listed(&names)
    )))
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
fn who_runs_on(conn: &Connection, account: &Account) -> Result<Vec<Runner>, CoreError> {
    let is_it = name_key(&account.label);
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
    said.save(tx, "crew.account")
}

fn rename(tx: &Tx, account: &Account, label: &str) -> Result<(), CoreError> {
    if account.label == label {
        return Ok(());
    }
    for one in who_runs_on(tx.conn, account)? {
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
        refuse("This can't be taken back, because the account was removed since then.".into())
    })?;
    if let Some(other) = with_label(all(tx.conn)?, &was)
        && other.which() != which
    {
        return Err(refuse(format!(
            "This can't be taken back, because another account is called \"{}\" by now. Give that \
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
                "This can't be taken back, because the account {to} was removed since then. Choose \
                 one that is there instead."
            )));
        }
        // There was none, or a name that Nonlinear never knew.
        None => {}
    }
    if let Some(Some(label)) = today(&event.after)? {
        *from = label;
    }
    Ok(())
}

// ---- Finding one ----

fn fits(new: &NewAccount) -> Result<(), CoreError> {
    let why = match (new.program, new.own_key) {
        (AiProgram::Antigravity, _) => {
            "Antigravity keeps one Google sign-in for the whole Mac, so there can't be a second \
             account for it. Sign in with another one in Antigravity itself."
        }
        (AiProgram::Codex, true) => {
            "Only Claude's program can work with a key from another maker's plan. Add this one \
             for Claude instead."
        }
        (AiProgram::Codex, false) | (AiProgram::Claude, _) => return Ok(()),
    };
    Err(CoreError::Invalid(why.into()))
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

fn all(conn: &Connection) -> Result<Vec<Account>, CoreError> {
    Ok(Kept::read(conn)?.list())
}

fn with_number(conn: &Connection, which: WhichAccount) -> Result<Option<Account>, CoreError> {
    let mut all = all(conn)?.into_iter();
    Ok(all.find(|one| one.which() == which))
}

fn find(conn: &Connection, which: WhichAccount) -> Result<Account, CoreError> {
    with_number(conn, which)?.ok_or_else(|| {
        CoreError::NotFound(
            "Nonlinear knows no such account, so nothing was changed. Look at the list again."
                .into(),
        )
    })
}

/// Names of accounts are compared as those of the crew are.
fn with_label(accounts: Vec<Account>, label: &str) -> Option<Account> {
    let key = name_key(label);
    accounts.into_iter().find(|one| name_key(&one.label) == key)
}
