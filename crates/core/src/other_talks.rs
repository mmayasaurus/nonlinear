//! The owner's copies. The history and the receipt name no outside file or message.
use nonlinear_wire::{Brought, KeptChats, OldTalk, hex};
use rusqlite::{OptionalExtension, params};
use sha2::{Digest, Sha256};

use crate::chats::{next_chat, owner_only, said_of};
use crate::{CoreError, Ctx, Store, Tx, chat_search};

/// Read only the visible text of an exported HTML answer.
pub fn exported_html(html: &str) -> String {
    let document = dom_query::Document::fragment(html);
    document.select("script, style").remove();
    document.formatted_text().to_string()
}

pub fn clean_copy(talk: &mut OldTalk) {
    talk.name = crate::chat_says::shown(&talk.name);
    talk.said.retain_mut(|line| {
        let words = &mut line.words;
        // Removing a character can change which joiners and selectors belong
        // to a word. As in stripped, keep only visible characters after four passes.
        for _ in 0..4 {
            let seen: String = nonlinear_wire::hides_in(words)
                .into_iter()
                .filter_map(|(c, odd)| (matches!(c, '\n' | '\t' | '\r') || !odd).then_some(c))
                .collect();
            if seen == *words {
                return !crate::chat_says::says_nothing(words);
            }
            *words = seen;
        }
        words.retain(|c| !nonlinear_wire::is_invisible(c));
        !crate::chat_says::says_nothing(words)
    });
}

impl Store {
    /// Only the server has the preview. Its random number and the chosen positions
    /// suffice to recognise the same request, even after the preview has gone.
    pub fn bring_in(
        &self,
        ctx: &Ctx,
        batch: &str,
        choices: &[u32],
        keep: bool,
        talks: impl IntoIterator<Item = Result<OldTalk, CoreError>>,
    ) -> Result<Brought, CoreError> {
        owner_only(ctx)?;
        let (_, in_copies, _) =
            crate::put_back::highest_known(self.dir(), &self.last_chat_in_copies, false);
        self.write(ctx, "bring_in", &(batch, choices, keep), |tx| {
            let mut result = Brought {
                added: Vec::new(),
                extended: 0,
                unchanged: 0,
                different: 0,
            };
            if choices.is_empty() {
                return Err(CoreError::Invalid("Choose a conversation first.".into()));
            }
            let mut count = 0;
            for talk in talks {
                let mut talk = talk?;
                clean_copy(&mut talk);
                if talk.said.is_empty() || count >= choices.len() {
                    return Err(CoreError::Invalid(GONE.into()));
                }
                bring_one(tx, self.dir(), in_copies, &talk, keep, &mut result)?;
                count += 1;
            }
            if count != choices.len() {
                return Err(CoreError::Invalid(GONE.into()));
            }
            Ok(result)
        })
    }

    /// Confirm the exact time and list that the owner saw, in a single change.
    pub fn keep_conversations(&self, ctx: &Ctx, seen: &KeptChats) -> Result<Vec<i64>, CoreError> {
        owner_only(ctx)?;
        self.write(ctx, "keep_conversations", seen, |tx| {
            let before = crate::store::newest_event(tx.conn)?;
            let now = kept(tx.conn, tx.now, seen.days, seen.also_begun_here)?;
            if &now != seen {
                return Err(CoreError::Invalid(
                    "The list changed. Check it again.".into(),
                ));
            }
            if seen.paused
                || seen.days != seen.saved_days
                || seen.also_begun_here != seen.saved_also_here
            {
                set_time(tx, seen.days, seen.also_begun_here, false)?;
            }
            move_these(tx, &seen.due)?;
            crate::undo_rules::events_of_step(tx.conn, before)
        })
    }

    /// The daily round has no authority to change the time or resume it after a restore.
    pub fn move_old_conversations(&self) -> Result<bool, CoreError> {
        let now = self.now();
        if self.read(|conn| due_today(conn, now))?.is_empty() {
            return Ok(false);
        }
        self.write(&crate::store::SYSTEM, "move_old_conversations", &(), |tx| {
            // Check again under the lock, including the time and the drafts.
            let due = due_today(tx.conn, tx.now)?;
            move_these(tx, &due)?;
            Ok(!due.is_empty())
        })
    }

    /// A preview never schedules a deletion. A shorter time in a restored
    /// backup cannot silently do away with the conversations that came back.
    pub fn kept_chats(
        &self,
        days: Option<u32>,
        also_begun_here: bool,
    ) -> Result<KeptChats, CoreError> {
        let now = self.now();
        self.read(|conn| kept(conn, now, days, also_begun_here))
    }
}

const GONE: &str = "That preview is gone. Choose the conversations again.";

fn bring_one(
    tx: &Tx,
    dir: &std::path::Path,
    in_copies: i64,
    talk: &OldTalk,
    keep: bool,
    result: &mut Brought,
) -> Result<(), CoreError> {
    // Local transcripts may be the program’s own record of a chat we
    // already have. Never append their contents to a live chat or revive
    // a chat that the owner put in Trash.
    use nonlinear_wire::{AiProgram, BroughtFrom};
    let native = match talk.source {
        BroughtFrom::ClaudeCode => Some(AiProgram::Claude),
        BroughtFrom::Codex => Some(AiProgram::Codex),
        _ => None,
    };
    if let Some(program) = native
        && !talk.their_id.is_empty()
        && tx.conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM chats WHERE program=?1 AND emptied_at IS NULL AND
             (their_id=?2 OR EXISTS(SELECT 1 FROM chat_said WHERE chat_id=chats.id AND
              previous IS NOT NULL AND json_extract(previous,'$.session')=?2)))",
            (crate::chat_tuning::program_name(program), &talk.their_id),
            |r| r.get::<_, bool>(0),
        )?
    {
        result.unchanged += 1;
        return Ok(());
    }
    let source = talk.source.name();
    let id = if talk.their_id.is_empty() {
        hex(&Sha256::digest(serde_json::to_vec(&talk.said)?))
    } else {
        hex(&Sha256::digest(talk.their_id.as_bytes()))
    };
    let existing = tx
        .conn
        .query_row(
            "SELECT chat_id, trashed_at IS NOT NULL, brought_at IS NULL
         FROM other_talks JOIN chats ON chats.id = chat_id
         WHERE source = ?1 AND other_talks.their_id = ?2",
            (source, &id),
            |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, bool>(1)?,
                    r.get::<_, bool>(2)?,
                ))
            },
        )
        .optional()?;
    let used = talk
        .said
        .iter()
        .rev()
        .find_map(|line| line.at)
        .or(talk.begun)
        .unwrap_or(tx.now);
    let (chat, skip) = if let Some((chat, trashed, temporary)) = existing {
        // A file can be an older export or a different branch. Never
        // replace or splice words, or bring anything back out of Trash.
        let Some(skip) = prefix(tx, chat, talk)? else {
            result.different += 1;
            return Ok(());
        };
        if trashed {
            result.unchanged += 1;
            return Ok(());
        }
        let promote = temporary && !keep;
        if promote {
            tx.conn.execute(
                "UPDATE other_talks SET brought_at=?1 WHERE chat_id=?2",
                (tx.now, chat),
            )?;
        }
        if skip >= talk.said.len() {
            result.unchanged += 1;
            if promote {
                said_of(tx, "chat.brought", chat)?;
            }
            return Ok(());
        }
        tx.conn.execute(
            "UPDATE chats SET used_at=max(used_at,?1) WHERE id=?2",
            (used, chat),
        )?;
        result.extended += 1;
        (chat, skip)
    } else {
        let chat = next_chat(tx.conn, dir, in_copies)?;
        let name = crate::search::cut(&talk.name, crate::sizes::NAME);
        tx.conn.execute(
            "INSERT INTO chats(id, program, name, named, model, created_at, used_at)
             VALUES(?1, 'brought', ?2, 1, ?3, ?4, ?5)",
            params![chat, name, source, talk.begun.unwrap_or(used), used],
        )?;
        tx.conn.execute(
            "INSERT INTO other_talks(chat_id,source,their_id,brought_at,kept_at,begun_at)
             VALUES(?1,?2,?3,?4,?5,?6)",
            params![
                chat,
                source,
                id,
                (!keep).then_some(tx.now),
                keep.then_some(tx.now),
                talk.begun
            ],
        )?;
        chat_search::name_row(tx.conn, chat, &name)?;
        result.added.push(chat);
        (chat, 0)
    };
    for line in &talk.said[skip..] {
        let by = if line.owner { "owner" } else { "model" };
        tx.conn.execute(
            "INSERT INTO chat_said(chat_id,said_by,state,model,at,words)
             VALUES(?1,?2,'whole',?3,?4,?5)",
            params![
                chat,
                by,
                (!line.owner).then_some(source),
                line.at.unwrap_or(used),
                line.words
            ],
        )?;
        chat_search::said_row(tx.conn, chat, tx.conn.last_insert_rowid(), &line.words)?;
    }
    said_of(tx, "chat.brought", chat)?;

    Ok(())
}

fn move_these(tx: &Tx, ids: &[i64]) -> Result<(), CoreError> {
    use crate::trash::{Binned, put_in};
    for &id in ids {
        let one = Binned::numbered(tx.conn, crate::TrashKind::Chat, id)?.outside(tx.conn)?;
        put_in(tx, &one, None)?;
    }
    Ok(())
}

#[derive(Default, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
struct Time {
    days: Option<u32>,
    also_here: bool,
    revision: i64,
    paused: bool,
}

fn set_time(tx: &Tx, days: Option<u32>, also_here: bool, paused: bool) -> Result<(), CoreError> {
    let before = saved(tx.conn)?;
    tx.conn.execute(
        "INSERT INTO chat_retention(id, days, also_here, revision, paused) VALUES(1, ?1, ?2, 1, ?3)
         ON CONFLICT(id) DO UPDATE SET days=excluded.days, also_here=excluded.also_here,
         revision=revision+1, paused=excluded.paused",
        (days, also_here, paused),
    )?;
    tx.event(
        "chat.keep",
        None,
        serde_json::to_value(before)?,
        serde_json::to_value(saved(tx.conn)?)?,
    )?;
    Ok(())
}

pub(crate) fn take_back(tx: &Tx, event: &crate::undo::Event) -> Result<String, CoreError> {
    let before: Time = serde_json::from_value(event.before.clone())?;
    let after: Time = serde_json::from_value(event.after.clone())?;
    if saved(tx.conn)? != after {
        return Err(CoreError::Invalid(
            "The time limit changed. Check Chat history before changing it again.".into(),
        ));
    }
    // An old, shorter time must not silently move other conversations.
    let mut pause = before.paused;
    if let Some(days) = before.days {
        pause |= !expired(tx.conn, tx.now, days, before.also_here)?.is_empty();
    }
    set_time(tx, before.days, before.also_here, pause)?;
    Ok(if pause {
        "Restored the previous time limit. Check it in Chat history before it starts again."
    } else {
        "Restored the previous time limit for conversations."
    }
    .into())
}

fn saved(conn: &rusqlite::Connection) -> Result<Time, CoreError> {
    Ok(conn
        .query_row(
            "SELECT days,also_here,revision,paused FROM chat_retention WHERE id=1",
            [],
            |row| {
                Ok(Time {
                    days: row.get(0)?,
                    also_here: row.get(1)?,
                    revision: row.get(2)?,
                    paused: row.get(3)?,
                })
            },
        )
        .optional()?
        .unwrap_or_default())
}

fn prefix(tx: &Tx, chat: i64, talk: &OldTalk) -> Result<Option<usize>, CoreError> {
    let mut read = tx
        .conn
        .prepare("SELECT said_by='owner',words FROM chat_said WHERE chat_id=?1 ORDER BY id")?;
    let mut rows = read.query([chat])?;
    let mut seen = 0;
    for line in &talk.said {
        let Some(row) = rows.next()? else { break };
        if row.get::<_, bool>(0)? != line.owner || row.get::<_, String>(1)? != line.words {
            return Ok(None);
        }
        seen += 1;
    }
    Ok(Some(seen))
}

// Both the preview and the daily check use this list. A marked copy can
// become permanent later. Nobody can shorten its life by importing it again.
const ELIGIBLE: &str = "
    FROM chats c LEFT JOIN other_talks t ON c.id = t.chat_id
    WHERE c.trashed_at IS NULL AND c.lead_project IS NULL AND c.refresh IS NULL AND t.brought_at IS NULL AND (t.kept_at IS NOT NULL OR ?1)
    AND NOT EXISTS(SELECT 1 FROM prefs WHERE key GLOB 'draft.chat-' || c.id || '.*')
    AND NOT EXISTS(SELECT 1 FROM canvas_links WHERE to_kind='chat' AND to_ref=c.id)
    AND NOT EXISTS(SELECT 1 FROM chat_said WHERE chat_id=c.id AND state IN ('coming','waits'))";

fn due_today(conn: &rusqlite::Connection, now: i64) -> Result<Vec<i64>, CoreError> {
    let Time {
        days: Some(days),
        also_here: here,
        paused: false,
        ..
    } = saved(conn)?
    else {
        return Ok(Vec::new());
    };
    expired(conn, now, days, here)
}

fn expired(
    conn: &rusqlite::Connection,
    now: i64,
    days: u32,
    here: bool,
) -> Result<Vec<i64>, CoreError> {
    let before = now.saturating_sub(i64::from(days) * 86_400_000);
    let sql = format!(
        "SELECT c.id {ELIGIBLE}
        AND c.used_at < ?2 AND (c.restored_at IS NULL OR c.restored_at < ?2) ORDER BY c.id"
    );
    let mut query = conn.prepare(&sql)?;
    let rows = query.query_map((here, before), |row| row.get(0))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn kept(
    conn: &rusqlite::Connection,
    now: i64,
    days: Option<u32>,
    also_begun_here: bool,
) -> Result<KeptChats, CoreError> {
    if days == Some(0) {
        return Err(CoreError::Invalid(
            "Choose at least one day or keep conversations for good.".into(),
        ));
    }
    let Time {
        days: saved_days,
        also_here: saved_also_here,
        revision,
        paused,
    } = saved(conn)?;
    let sql = format!(
        "SELECT count(*), coalesce(sum(
        (SELECT sum(octet_length(words)) FROM chat_said WHERE chat_id = c.id)
    ), 0) {ELIGIBLE}"
    );
    let (count, bytes) = conn.query_row(&sql, [also_begun_here], |row| {
        Ok((row.get(0)?, row.get(1)?))
    })?;
    let due = match days {
        Some(days) => expired(conn, now, days, also_begun_here)?,
        None => Vec::new(),
    };
    Ok(KeptChats {
        saved_days,
        saved_also_here,
        revision,
        paused,
        days,
        also_begun_here,
        count,
        bytes,
        due,
    })
}
