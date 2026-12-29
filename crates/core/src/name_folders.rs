//! Names that stand in the file `.fleet-agent` of a folder. Such a file can come along with
//! somebody else's repository, and whoever started there would be signed on under that name. So
//! the owner is asked, once for each folder and name, and what they say is kept here.
//!
//! This is no wall against an agent. Every program of the owner can do what `non` does. It is
//! there so that a file alone never says who somebody is.
//!
//! The worktrees of a repository share one answer, as long as the file has the same name in
//! each. That says no more than an answer for one folder: git can put any branch of the
//! repository into it, with the file that the branch has. Which repository it is, `non` finds
//! out without believing the folder alone.
//!
//! Each row has one question for good. It is closed when the owner has answered, or doesn't
//! want to be asked any more. In the second case it is opened again when it has to be asked.

use std::path::Path;

use nonlinear_wire::{Place, is_readable_line, name_key, quoted_from};
use rusqlite::{Connection, OptionalExtension, Params, Row, params};
use serde_json::{Value, json};

use crate::asks::close_notice;
use crate::claims::awake_until;
use crate::crew::is_on_shift_at;
use crate::error::about_path;
use crate::sizes::{PATH, SHORTER, at_most};
use crate::store::SYSTEM;
use crate::{Actor, CoreError, Ctx, Ms, NameCounts, NameFolder, NameFolders, Spot, Store, Tx};

/// The setting that says whether the owner is asked. On until they turn it off.
const ASKING: &str = "ask_about_folders";

/// How many of these questions can be open at once. Whoever fills a disk with such folders
/// shouldn't fill the owner's list too.
const OPEN: i64 = 50;

const YES: &str = "Yes, that is them";
const NO: &str = "No";

/// What can be said about a name in a folder, as it is asked.
struct Asked<'a> {
    name: &'a str,
    folder: &'a str,
    repo: Option<&'a str>,
    from: Spot,
}

/// What the database says to it.
enum Known {
    /// Nothing has to be saved.
    Says(NameCounts),
    /// The owner has to be asked about this crew member.
    New(String),
    /// They were asked before, and the question closed without an answer.
    Again(i64),
}

impl Store {
    /// Whether the name counts that stands in the file of a folder, for whoever asks from there.
    /// If nobody has said so yet, this asks the owner. `folder` and `repo` are where they really
    /// are: whoever asks has looked.
    pub fn name_in_folder(
        &self,
        name: &str,
        folder: &Path,
        repo: Option<&Path>,
        from: &Place,
    ) -> Result<NameCounts, CoreError> {
        let asked = Asked {
            name,
            folder: whole_path(folder)?,
            repo: repo.map(whole_path).transpose()?,
            from: Spot::as_said(from),
        };
        let limits = self.limits();
        let known = self.read(|conn| {
            // Time the computer slept doesn't count, as when signing on.
            let now = awake_until(conn, self.now(), limits)?;
            look_up(conn, &asked, now)
        })?;
        if let Known::Says(says) = known {
            return Ok(says);
        }
        // By Nonlinear itself: nobody is signed on who could ask.
        let input = (name, folder, repo);
        let says = self.write(&SYSTEM, "name_in_folder", &input, |tx| {
            // What Nonlinear notes by itself is saved even while it goes back to a backup, and
            // the question would be gone after that.
            self.takes_changes()?;
            // Looked up again: two of them may be asking at once.
            match look_up(tx.conn, &asked, tx.now)? {
                Known::Says(says) => Ok(says),
                _ if open_questions(tx.conn)? >= OPEN => Ok(NameCounts::NotNow),
                Known::New(name) => ask(tx, &asked, &name).map(|()| NameCounts::Asked),
                Known::Again(id) => ask_again(tx, id).map(|()| NameCounts::Asked),
            }
        });
        match says {
            // Nothing can be saved, so nobody can be asked. That is no fault of whoever asks.
            Err(CoreError::GoingBack | CoreError::Stopping) => Ok(NameCounts::NotNow),
            says => says,
        }
    }

    /// Every folder that the owner was asked about, and whether they are asked about new ones.
    pub fn name_folders(&self) -> Result<NameFolders, CoreError> {
        self.read(|conn| {
            Ok(NameFolders {
                ask: is_asking(conn)?,
                folders: rows(conn, "true", [])?,
            })
        })
    }

    /// Turns the question about new folders on or off. Owner only. Without it a name counts at
    /// once, but not where the owner has said no.
    pub fn ask_about_folders(&self, ctx: &Ctx, on: bool) -> Result<(), CoreError> {
        // Checked here because a repeated request never reaches the change.
        owner(ctx)?;
        self.write(ctx, "ask_about_folders", &on, |tx| {
            let was = is_asking(tx.conn)?;
            if was == on {
                return Ok(());
            }
            tx.conn.execute(
                "INSERT INTO settings(key, value) VALUES(?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![ASKING, on.to_string()],
            )?;
            tx.event(
                "folders.ask",
                None,
                json!({ "on": was }),
                json!({ "on": on }),
            )?;
            if on {
                return Ok(());
            }
            let mut open = tx.conn.prepare(
                "SELECT asks.id FROM name_folders JOIN asks ON asks.id = ask_id
                 WHERE closed_at IS NULL ORDER BY asks.id",
            )?;
            let open = open
                .query_map([], |r| r.get(0))?
                .collect::<Result<Vec<i64>, _>>()?;
            for ask in open {
                close_notice(tx, ask, "This no longer applies.")?;
            }
            Ok(())
        })
    }

    /// Says whether the name in the file of a folder counts, by the number of the row. Owner
    /// only. It goes for whoever starts from now on.
    pub fn answer_name_folder(&self, ctx: &Ctx, id: i64, counts: bool) -> Result<(), CoreError> {
        owner(ctx)?;
        self.write(ctx, "answer_name_folder", &(id, counts), |tx| {
            let row = rows(tx.conn, "f.id = ?1", [id])?.pop();
            let row = row
                .ok_or_else(|| CoreError::NotFound("There's no such folder in the list.".into()))?;
            if row.counts == Some(counts) {
                return Ok(());
            }
            tx.conn.execute(
                "UPDATE name_folders SET counts = ?1 WHERE id = ?2",
                params![counts, id],
            )?;
            // Nobody has to be told: whoever waits asks again at its next step.
            tx.conn.execute(
                "UPDATE asks SET answer = ?1, answered_at = ?2, closed_at = ?2, told_at = ?2
                 WHERE id = ?3",
                params![if counts { YES } else { NO }, tx.now, row.ask],
            )?;
            let side = |counts: Option<bool>| {
                json!({
                    "ask": row.ask,
                    "folder": row.folder,
                    "name": row.name,
                    "counts": counts,
                })
            };
            tx.event("folder.name", None, side(row.counts), side(Some(counts)))
        })
    }
}

/// If a question is about a folder: the number of its row, and whether these words say that the
/// name counts there. Anything but the two answers is refused, because nothing may be taken for
/// a yes that wasn't meant as one.
pub(crate) fn answered(
    conn: &Connection,
    ask: i64,
    answer: &str,
) -> Result<Option<(i64, bool)>, CoreError> {
    let sql = "SELECT id FROM name_folders WHERE ask_id = ?1";
    let Some(id) = conn.query_row(sql, [ask], |r| r.get(0)).optional()? else {
        return Ok(None);
    };
    match answer.trim() {
        YES => Ok(Some((id, true))),
        NO => Ok(Some((id, false))),
        _ => Err(CoreError::Invalid(format!(
            "Answer this question with \"{YES}\" or with \"{NO}\"."
        ))),
    }
}

/// The folder that each of these questions is about, for those that are about one.
pub(crate) fn of_asks(conn: &Connection, asks: &[i64]) -> Result<Vec<NameFolder>, CoreError> {
    let asks = json!(asks).to_string();
    rows(
        conn,
        "f.ask_id IN (SELECT value FROM json_each(?1))",
        [asks],
    )
}

/// What is asked about a folder. The first line is ours, and all that anybody may have written
/// is quoted below it.
pub(crate) fn question(folder: &str, in_a_repo: bool, name: &str) -> String {
    let too = match in_a_repo {
        true => " It counts for every worktree of its repository.",
        false => "",
    };
    format!(
        "Does the name in the file of this folder count?\n\n\
         A program has started in a folder that you weren't asked about yet. The file \
         \".fleet-agent\" there says who of your crew it is. Such a file can come along with \
         somebody else's repository, so nobody works under that name there until you say yes. \
         You are asked once for this folder and this name, and can change your answer later.{too}\n\n\
         The folder:\n{}\n\n\
         The name in its file:\n{}",
        quoted_from(folder, true),
        quoted_from(name, true),
    )
}

fn owner(ctx: &Ctx) -> Result<(), CoreError> {
    match ctx.actor {
        Actor::Owner => Ok(()),
        _ => Err(CoreError::Forbidden(
            "Only the owner can say whether the name in a folder counts.".into(),
        )),
    }
}

/// A path that can be kept and shown.
fn whole_path(path: &Path) -> Result<&str, CoreError> {
    let refused = |why| CoreError::Invalid(about_path(why, path));
    let text = path.to_str().unwrap_or_default();
    at_most(PATH, text, "The path of a folder", SHORTER)?;
    if !path.is_absolute() || text.is_empty() {
        return Err(refused(
            "This isn't a whole path. Give all of it, starting with \"/\".",
        ));
    }
    if !is_readable_line(text) {
        return Err(CoreError::Invalid(
            "The path of that folder has line breaks or invisible characters in it. Give it a \
             plain name."
                .into(),
        ));
    }
    Ok(text)
}

fn is_asking(conn: &Connection) -> Result<bool, CoreError> {
    let sql = "SELECT value FROM settings WHERE key = ?1";
    let value: Option<String> = conn.query_row(sql, [ASKING], |r| r.get(0)).optional()?;
    // Whatever else is there, the safe one of the two counts.
    Ok(value.as_deref() != Some("false"))
}

fn look_up(conn: &Connection, asked: &Asked, now: Ms) -> Result<Known, CoreError> {
    let says = |says| Ok(Known::Says(says));
    let key = name_key(asked.name);
    let sql = "SELECT id, name FROM crew WHERE name_key = ?1 AND trashed_at IS NULL";
    let crew: Option<(i64, String)> = conn
        .query_row(sql, [&key], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    // There is nobody that somebody could pass for.
    let Some((crew, name)) = crew else {
        return says(NameCounts::Yes);
    };
    if is_on_shift_at(conn, crew, &asked.from, now)? {
        return says(NameCounts::Yes);
    }
    // There can be several, if a folder was asked about before it was in the repository. An answer
    // comes before a question, and what was said of the folder itself before the rest.
    let row: Option<(i64, Option<bool>, bool)> = conn
        .query_row(
            "SELECT f.id, counts, closed_at IS NULL FROM name_folders f
             JOIN asks ON asks.id = ask_id
             WHERE name_key = ?1 AND (folder = ?2 OR repo = ?3)
             ORDER BY counts IS NULL, folder = ?2 DESC, f.id DESC LIMIT 1",
            params![key, asked.folder, asked.repo],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    match row {
        Some((_, Some(true), _)) => says(NameCounts::Yes),
        Some((_, Some(false), _)) => says(NameCounts::No),
        _ if !is_asking(conn)? => says(NameCounts::Yes),
        Some((_, None, true)) => says(NameCounts::Asked),
        Some((id, None, false)) => Ok(Known::Again(id)),
        None => Ok(Known::New(name)),
    }
}

fn open_questions(conn: &Connection) -> Result<i64, CoreError> {
    let sql = "SELECT count(*) FROM name_folders JOIN asks ON asks.id = ask_id
               WHERE closed_at IS NULL";
    Ok(conn.query_row(sql, [], |r| r.get(0))?)
}

/// Asks the owner about a crew member's name in a folder.
fn ask(tx: &Tx, asked: &Asked, name: &str) -> Result<(), CoreError> {
    let text = question(asked.folder, asked.repo.is_some(), name);
    tx.conn.execute(
        "INSERT INTO asks(question, choices, asked_at) VALUES(?1, ?2, ?3)",
        params![text, json!([YES, NO]).to_string(), tx.now],
    )?;
    let ask = tx.conn.last_insert_rowid();
    tx.conn.execute(
        "INSERT INTO name_folders(folder, repo, name, name_key, ask_id) VALUES(?1, ?2, ?3, ?4, ?5)",
        params![asked.folder, asked.repo, name, name_key(name), ask],
    )?;
    is_asked(tx, ask, &text)
}

/// Asks once more what closed without an answer.
fn ask_again(tx: &Tx, id: i64) -> Result<(), CoreError> {
    let (ask, text): (i64, String) = tx.conn.query_row(
        "SELECT ask_id, question FROM name_folders JOIN asks ON asks.id = ask_id
         WHERE name_folders.id = ?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    tx.conn.execute(
        "UPDATE asks SET answer = NULL, answered_at = NULL, closed_at = NULL, told_at = NULL,
             asked_at = ?1 WHERE id = ?2",
        [tx.now, ask],
    )?;
    is_asked(tx, ask, &text)
}

fn is_asked(tx: &Tx, ask: i64, text: &str) -> Result<(), CoreError> {
    let after = json!({ "ask": ask, "question": text });
    tx.event("ask.new", None, Value::Null, after)
}

/// The rows that fit a condition, the one that was asked about last at the top.
fn rows(
    conn: &Connection,
    condition: &'static str,
    values: impl Params,
) -> Result<Vec<NameFolder>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT f.id, folder, repo, name, counts, ask_id, asked_at,
             iif(counts IS NULL, NULL, answered_at)
         FROM name_folders f JOIN asks ON asks.id = ask_id
         WHERE {condition} ORDER BY asked_at DESC, f.id DESC"
    ))?;
    let one = |r: &Row| {
        Ok(NameFolder {
            id: r.get(0)?,
            folder: r.get(1)?,
            repo: r.get(2)?,
            name: r.get(3)?,
            counts: r.get(4)?,
            ask: r.get(5)?,
            asked_at: r.get(6)?,
            answered_at: r.get(7)?,
        })
    };
    Ok(statement
        .query_map(values, one)?
        .collect::<Result<_, _>>()?)
}
