//! What hangs on one message of a chat: a new chat that goes on from it, and a chapter that
//! begins there. Both are kept beside the owner's other choices, under the number of the chat.
//! The history says which chat it was, and never a name.

use std::collections::BTreeMap;

use nonlinear_wire::{ChatChapter, ChatFrom, ChatHandoff, ChatPlace};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

use crate::chat_search::{name_row, said_row};
use crate::chats::{Kept, next_chat, owner_only, read_only, said_of, there};
use crate::handoff::boundary;
use crate::issues::one_line;
use crate::prefs::{pref, save_pref};
use crate::search::cut;
use crate::sizes::{NAME, SHORTER, at_most};
use crate::{AiProgram, CoreError, Ctx, Store, Tx};

const CHAPTERS: usize = 200;

/// Where a chat began: the other chat, its message, and the copy of that message here.
#[derive(Serialize, Deserialize)]
struct Begun {
    chat: i64,
    said: i64,
    here: i64,
}

fn from_key(chat: i64) -> String {
    format!("chat-from.{chat}")
}

fn chapters_key(chat: i64) -> String {
    format!("chat-chapters.{chat}")
}

/// Only the functions here write these. A window can't set them as it sets a choice.
pub(crate) fn is_ours(key: &str) -> bool {
    key.starts_with("chat-from.") || key.starts_with("chat-chapters.")
}

/// The names of chapters are the owner's words, so they go for good with their chat.
pub(crate) fn take_out(conn: &Connection, chat: i64) -> rusqlite::Result<()> {
    for key in [
        from_key(chat),
        chapters_key(chat),
        format!("chats.around.{chat}"),
        format!("chats.hide.{chat}"),
        format!("chats.tip.{chat}"),
    ] {
        conn.execute("DELETE FROM prefs WHERE key=?1", [key])?;
    }
    Ok(())
}

fn begun(conn: &Connection, chat: i64) -> Result<Option<Begun>, CoreError> {
    Ok(pref(conn, &from_key(chat))?.and_then(|value| serde_json::from_value(value).ok()))
}

/// A chat in the trash has no name here, and no window leads there.
fn link(conn: &Connection, chat: i64, said: i64, said_in: i64) -> Result<ChatFrom, CoreError> {
    let name = conn
        .prepare_cached(
            "SELECT name FROM chats WHERE id=?1 AND trashed_at IS NULL AND emptied_at IS NULL",
        )?
        .query_row([chat], |r| r.get(0))
        .optional()?;
    let at = conn
        .prepare_cached("SELECT at FROM chat_said WHERE id=?1 AND chat_id=?2")?
        .query_row((said, said_in), |r| r.get(0))
        .optional()?;
    Ok(ChatFrom {
        chat,
        name,
        said,
        at,
        here: None,
    })
}

pub(crate) fn from(conn: &Connection, chat: i64) -> Result<Option<ChatFrom>, CoreError> {
    let Some(was) = begun(conn, chat)? else {
        return Ok(None);
    };
    Ok(Some(ChatFrom {
        here: Some(was.here),
        ..link(conn, was.chat, was.said, was.chat)?
    }))
}

/// The chats that began at a message of this one. Those in the trash aren't named.
pub(crate) fn branches(conn: &Connection, chat: i64) -> Result<Vec<ChatFrom>, CoreError> {
    let mut statement = conn.prepare_cached(
        "SELECT CAST(substr(key, 11) AS INTEGER), json_extract(value,'$.said') FROM prefs
         WHERE key >= 'chat-from.' AND key < 'chat-from/' AND json_extract(value,'$.chat')=?1",
    )?;
    let found: Vec<(i64, i64)> = statement
        .query_map([chat], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    let mut all = Vec::new();
    for (to, said) in found {
        let one = link(conn, to, said, chat)?;
        if one.name.is_some() {
            all.push(one);
        }
    }
    all.sort_by_key(|one| (one.said, one.chat));
    Ok(all)
}

pub(crate) fn chapters(conn: &Connection, chat: i64) -> Result<Vec<ChatChapter>, CoreError> {
    let mut all: Vec<ChatChapter> = pref(conn, &chapters_key(chat))?
        .and_then(|value| serde_json::from_value(value).ok())
        .unwrap_or_default();
    if !all.is_empty() {
        // Going back to an earlier context moves messages into another chat.
        let mut here = conn.prepare_cached("SELECT 1 FROM chat_said WHERE id=?1 AND chat_id=?2")?;
        let mut kept = Vec::with_capacity(all.len());
        for one in all {
            if here.exists((one.said, chat))? {
                kept.push(one);
            }
        }
        all = kept;
        all.sort_by_key(|one| one.said);
    }
    Ok(all)
}

fn keep_chapters(tx: &Tx, chat: i64, all: &[ChatChapter]) -> Result<(), CoreError> {
    let text = if all.is_empty() {
        "null".to_owned()
    } else {
        serde_json::to_string(all)?
    };
    Ok(save_pref(tx.conn, tx.now, &chapters_key(chat), &text)?)
}

/// The messages after a note go to another chat, and keep their numbers. Their chapters go with
/// them, and a chat that began at one of them leads there. Before the messages themselves move.
pub(crate) fn move_later(tx: &Tx, chat: i64, note: i64, to: i64) -> Result<(), CoreError> {
    let (later, stay): (Vec<_>, Vec<_>) = chapters(tx.conn, chat)?
        .into_iter()
        .partition(|one| one.said > note);
    if !later.is_empty() {
        keep_chapters(tx, chat, &stay)?;
        keep_chapters(tx, to, &later)?;
    }
    // The link back belongs to the chat that holds the copied message.
    if begun(tx.conn, chat)?.is_some_and(|was| was.here > note) {
        tx.conn.execute(
            "UPDATE prefs SET key=?1 WHERE key=?2",
            (from_key(to), from_key(chat)),
        )?;
    }
    tx.conn.execute(
        "UPDATE prefs SET value=json_set(value,'$.chat',?1)
         WHERE key >= 'chat-from.' AND key < 'chat-from/'
           AND json_extract(value,'$.chat')=?2 AND json_extract(value,'$.said')>?3",
        (to, chat, note),
    )?;
    Ok(())
}

/// The message goes by its turn: a question that was sent before an answer came, and stands
/// above it, isn't a part of what that answer knew.
fn turn(conn: &Connection, chat: i64, said: i64) -> Result<(i64, i64), CoreError> {
    let found: Option<(String, String, Option<i64>)> = conn
        .query_row(
            "SELECT said_by, state, answers FROM chat_said WHERE id=?1 AND chat_id=?2",
            (said, chat),
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    match found {
        Some((by, state, answers)) if by != "note" => match &*state {
            "coming" => Err(CoreError::Invalid(
                "Wait until this reply is finished, then start a new chat from it.".into(),
            )),
            "waits" => Err(CoreError::Invalid(
                "This message hasn’t been sent yet. Start a new chat from an earlier one.".into(),
            )),
            _ => Ok((answers.unwrap_or(said), said)),
        },
        _ => Err(CoreError::NotFound(
            "This message is no longer in the chat. Reopen the chat.".into(),
        )),
    }
}

fn moved_handoff(text: &str, ids: &BTreeMap<i64, i64>) -> Result<ChatHandoff, CoreError> {
    let mut all: ChatHandoff = serde_json::from_str(text)?;
    let lines = [
        &mut all.aim,
        &mut all.decisions,
        &mut all.done,
        &mut all.open,
        &mut all.failed,
        &mut all.next,
    ];
    for line in lines
        .into_iter()
        .chain(all.requests.iter_mut())
        .chain(all.added.iter_mut())
    {
        // A source is always a message of its own chat.
        line.source = ids.get(&line.source).copied().unwrap_or_default();
    }
    Ok(all)
}

/// The copy has the same file comparisons, without another charge for this turn.
pub(crate) fn files_only(text: Option<&str>) -> Result<Option<String>, CoreError> {
    let Some(usage) = text
        .map(serde_json::from_str::<nonlinear_wire::TurnUse>)
        .transpose()?
    else {
        return Ok(None);
    };
    let Some(mut changed) = usage.changed else {
        return Ok(None);
    };
    changed.files.truncate(crate::turn_changes::LISTED);
    Ok(Some(serde_json::to_string(&nonlinear_wire::TurnUse {
        place: usage.place,
        requested: usage.requested,
        agent: None,
        project: None,
        tokens: None,
        instructions: 0,
        project_text: 0,
        earlier: 0,
        files: 0,
        file_text: 0,
        changed: Some(changed),
    })?))
}

/// Copies everything up to the message. Costs, readings and what a program calls its own
/// conversation belong to the chat where they happened and stay there.
fn copy(tx: &Tx, chat: i64, said: i64, to: i64) -> Result<BTreeMap<i64, i64>, CoreError> {
    let c = tx.conn;
    let until = turn(c, chat, said)?;
    let mut statement = c.prepare(
        "SELECT id, said_by, state, failed, model, answers, at, words, handoff, turn_use FROM chat_said
         WHERE chat_id=?1 AND ((said_by IN ('owner','model') AND state IN ('whole','stopped','failed')
             AND id <= ?3 AND coalesce(answers,id) <= ?2)
           OR (said_by='note' AND id < ?3
             AND id IS NOT (SELECT json_extract(refresh,'$.note') FROM chats WHERE id=?1)))
         ORDER BY id",
    )?;
    let mut rows = statement.query((chat, until.0, until.1))?;
    let mut ids = BTreeMap::new();
    while let Some(row) = rows.next()? {
        let was: i64 = row.get(0)?;
        let by: String = row.get(1)?;
        let answers = row
            .get::<_, Option<i64>>(5)?
            .and_then(|one| ids.get(&one).copied());
        let handoff = row
            .get::<_, Option<String>>(8)?
            .map(|text| moved_handoff(&text, &ids))
            .transpose()?;
        let words = match &handoff {
            Some(all) => crate::handoff::handoff_words(all),
            None => row.get(7)?,
        };
        let usage = files_only(row.get::<_, Option<String>>(9)?.as_deref())?;
        c.execute(
            "INSERT INTO chat_said(chat_id, said_by, state, failed, model, answers, at, words, handoff, turn_use)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                to,
                by,
                row.get::<_, String>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, Option<String>>(4)?,
                answers,
                row.get::<_, i64>(6)?,
                words,
                handoff.as_ref().map(serde_json::to_string).transpose()?,
                usage
            ],
        )?;
        let now = c.last_insert_rowid();
        ids.insert(was, now);
        if usage.is_some() {
            crate::turn_changes::copy_rest(c, was, now)?;
        }
        c.execute(
            "INSERT INTO chat_files(said_id, name, sha, size)
             SELECT ?2, name, sha, size FROM chat_files WHERE said_id=?1 ORDER BY id",
            (was, now),
        )?;
        if by != "note" || handoff.is_some() {
            said_row(c, to, now, &words)?;
        }
    }
    Ok(ids)
}

impl Store {
    /// Begins a chat with everything that was said up to a message, and nothing after it. The
    /// old chat stays as it is. Gives back the new number. Owner only.
    pub fn chat_branch(&self, ctx: &Ctx, chat: i64, said: i64) -> Result<i64, CoreError> {
        owner_only(ctx)?;
        let (_, in_copies, _) =
            crate::put_back::highest_known(self.dir(), &self.last_chat_in_copies, false);
        let mut counting = self
            .counting
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let mut pending = Vec::new();
        let (result, news) = self.write_untold(ctx, "chat_branch", &(chat, said), |tx| {
            let c = tx.conn;
            let Kept { row, .. } = there(c, chat)?;
            if matches!(row.place, ChatPlace::Brought {}) {
                return Err(read_only());
            }
            if row.lead_project.is_some() {
                return Err(CoreError::Invalid(
                    "You can’t start a new chat from a project conversation. Quote the message in a new chat instead.".into(),
                ));
            }
            let name = match &*row.name {
                "" => String::new(),
                name => cut(&format!("New from {name}"), NAME),
            };
            let to = next_chat(c, self.dir(), in_copies)?;
            c.execute(
                "INSERT INTO chats(id, name, named, program, account, mac_model, model, tuning,
                     instructions, created_at, used_at)
                 SELECT ?1, ?2, ?3, program, account, mac_model, model, tuning, instructions, ?4, ?4
                 FROM chats WHERE id=?5",
                params![to, name, !name.is_empty(), tx.now, chat],
            )?;
            name_row(c, to, &name)?;
            let ids = copy(tx, chat, said, to)?;
            let here = *ids.get(&said).ok_or_else(|| {
                CoreError::NotFound("This message is no longer in the chat. Reopen the chat.".into())
            })?;
            // A long chat was shortened before this message: the handoff comes along. One that the
            // owner took back is only a line in the chat, and one from later has no copy here.
            let mut start = boundary(c, chat)?;
            while let Some(note) = start.filter(|note| !ids.contains_key(note)) {
                start = c
                    .prepare_cached(
                        "SELECT json_extract(previous,'$.boundary') FROM chat_said WHERE id=?1",
                    )?
                    .query_row([note], |r| r.get::<_, Option<i64>>(0))
                    .optional()?
                    .flatten()
                    .filter(|earlier| *earlier < note);
            }
            let start = start.and_then(|note| ids.get(&note));
            c.execute("UPDATE chats SET boundary=?1 WHERE id=?2", (start, to))?;
            let marks: Vec<_> = chapters(c, chat)?
                .into_iter()
                .filter_map(|one| {
                    let said = *ids.get(&one.said)?;
                    Some(ChatChapter { said, ..one })
                })
                .collect();
            keep_chapters(tx, to, &marks)?;
            let was = serde_json::to_string(&Begun { chat, said, here })?;
            save_pref(c, tx.now, &from_key(to), &was)?;
            said_of(tx, "chat.branch", to)?;
            for (source, original) in counting.iter() {
                if let Some(copy) = ids.get(source) {
                    pending.push((*copy, *original));
                }
            }
            Ok(to)
        });
        if result.is_ok() {
            counting.extend(pending);
        }
        drop(counting);
        self.news.tell(news);
        result
    }

    /// The conversation at the program that a new chat can go on from by itself, and nothing if
    /// it has to begin with our words: once it has an answer of its own, if the other chat went
    /// on since, or if the message wasn't its last. For the server only, as `their_id` is.
    pub fn chat_branch_of(&self, chat: i64) -> Result<Option<String>, CoreError> {
        self.read(|c| {
            let Some(was) = begun(c, chat)? else {
                return Ok(None);
            };
            let (Ok(new), Ok(old)) = (there(c, chat), there(c, was.chat)) else {
                return Ok(None);
            };
            let claude = matches!(
                new.row.place,
                ChatPlace::Account {
                    program: AiProgram::Claude,
                    ..
                }
            );
            let last = |chat: i64| -> rusqlite::Result<Option<i64>> {
                c.query_row(
                    "SELECT max(id) FROM chat_said WHERE chat_id=?1 AND said_by='model'",
                    [chat],
                    |r| r.get(0),
                )
            };
            let newest: Option<i64> = c.query_row(
                "SELECT max(id) FROM chat_said WHERE chat_id=?1 AND said_by<>'note'",
                [was.chat],
                |r| r.get(0),
            )?;
            // After a refresh the program has another conversation, and it knows the handoff.
            let refreshed = boundary(c, was.chat)?.is_some_and(|note| note > was.said);
            let whole = c
                .prepare_cached(
                    "SELECT 1 FROM chat_said WHERE id=?1 AND said_by='model' AND state='whole'",
                )?
                .exists([was.said])?;
            if !claude
                || new.their_id.is_some()
                || new.row.place != old.row.place
                || new.instructions != old.instructions
                || !whole
                || refreshed
                || newest != Some(was.said)
                || last(chat)? != Some(was.here)
            {
                return Ok(None);
            }
            Ok(old.their_id)
        })
    }

    /// Where a message is now: going back to an earlier context moves it to another chat, and it
    /// keeps its number. Nothing if nobody can open it there. Owner only.
    pub fn said_at(&self, ctx: &Ctx, said: i64) -> Result<Option<ChatFrom>, CoreError> {
        owner_only(ctx)?;
        self.read(|c| {
            let chat: Option<i64> = c
                .query_row("SELECT chat_id FROM chat_said WHERE id=?1", [said], |r| {
                    r.get(0)
                })
                .optional()?;
            let found = chat.map(|chat| link(c, chat, said, chat)).transpose()?;
            Ok(found.filter(|one| one.name.is_some()))
        })
    }

    /// Names the chapter that begins at a message, or with an empty name takes it away. `was`
    /// is what the window showed there. Owner only.
    pub fn chat_chapter(
        &self,
        ctx: &Ctx,
        chat: i64,
        said: i64,
        was: &str,
        name: &str,
    ) -> Result<(), CoreError> {
        owner_only(ctx)?;
        let name = name.trim();
        let checked = at_most(NAME, name, "The name of a chapter", SHORTER)
            .and_then(|()| one_line(name, "The name of a chapter"));
        self.write(ctx, "chat_chapter", &(chat, said, was, name), |tx| {
            checked?;
            there(tx.conn, chat)?;
            let sql = "SELECT 1 FROM chat_said WHERE id=?1 AND chat_id=?2";
            if !tx.conn.prepare_cached(sql)?.exists((said, chat))? {
                return Err(CoreError::NotFound(
                    "This message is no longer in the chat. Reopen the chat.".into(),
                ));
            }
            let mut all = chapters(tx.conn, chat)?;
            let at = all.iter().position(|one| one.said == said);
            let now = at.map_or("", |at| all[at].name.as_str());
            if now == name {
                return Ok(());
            }
            if now != was {
                return Err(CoreError::Invalid(
                    "Another window changed this chapter. Look at its name and try again.".into(),
                ));
            }
            match at {
                Some(at) if name.is_empty() => {
                    all.remove(at);
                }
                Some(at) => name.clone_into(&mut all[at].name),
                None if all.len() >= CHAPTERS => {
                    return Err(CoreError::Invalid(format!(
                        "A chat can have {CHAPTERS} chapters. Remove one first."
                    )));
                }
                None => all.push(ChatChapter {
                    said,
                    name: name.to_owned(),
                }),
            }
            all.sort_by_key(|one| one.said);
            keep_chapters(tx, chat, &all)?;
            said_of(tx, "chat.chapter", chat)
        })
    }
}
