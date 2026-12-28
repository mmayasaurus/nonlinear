//! The AI accounts that agents run on: what each is called, which program it is for, and
//! which folder is its own. Never a sign-in or a key: those are the program's.
//!
//! Each program's usual sign-in is always one of them, and isn't kept anywhere. What the
//! owner adds is one setting, so there is no table.

use nonlinear_wire::name_key;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::at_work::not_there;
use crate::crew::readable_name;
use crate::{Actor, AiProgram, CoreError, Ctx, NewAccount, Store};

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

impl Account {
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

impl Store {
    /// The usual ones first, then the others in the order in which they were added.
    pub fn accounts(&self) -> Result<Vec<Account>, CoreError> {
        self.read(all)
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
    pub fn add_account(&self, ctx: &Ctx, new: &NewAccount, folder: &str) -> Result<i64, CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can add an AI account.".into(),
            ));
        }
        // Not the folder: each try makes another one, and it is still the same request.
        self.write(ctx, "add_account", new, |tx| {
            let label = readable_name(&new.label)?;
            fits(new)?;
            let mut there = all(tx.conn)?;
            if let Some(same) = with_label(there.clone(), &label) {
                return Err(CoreError::Invalid(format!(
                    "There is an account called \"{}\" already. Choose another name.",
                    same.label
                )));
            }
            there.retain(|account| account.id.is_some());
            // None is ever taken out, so no number comes a second time.
            let id = 1 + there.iter().filter_map(|one| one.id).max().unwrap_or(0);
            there.push(Account {
                id: Some(id),
                label: label.clone(),
                program: new.program,
                folder: Some(folder.into()),
                own_key: new.own_key,
            });
            tx.conn.execute(
                "INSERT INTO settings(key, value) VALUES(?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![SETTING, serde_json::to_string(&there)?],
            )?;
            tx.event(
                "account.add",
                None,
                Value::Null,
                json!({ "account": id, "name": label, "program": new.program }),
            )?;
            Ok(id)
        })
    }
}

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

pub(crate) fn all(conn: &Connection) -> Result<Vec<Account>, CoreError> {
    let kept: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [SETTING],
            |r| r.get(0),
        )
        .optional()?;
    let mut all: Vec<Account> = AiProgram::ALL.map(Account::usual).into();
    if let Some(kept) = kept {
        all.extend(serde_json::from_str::<Vec<Account>>(&kept)?);
    }
    Ok(all)
}

/// Names of accounts are compared as those of the crew are.
fn with_label(accounts: Vec<Account>, label: &str) -> Option<Account> {
    let key = name_key(label);
    accounts.into_iter().find(|one| name_key(&one.label) == key)
}
