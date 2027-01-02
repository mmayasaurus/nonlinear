//! What was said in a chat, and how an answer comes.
//!
//! The owner's message is saved first and waits. The server takes it once, and only then
//! sends it: taking it marks it as sent and begins the answer in the same change, so nothing
//! is ever sent twice, whatever is cut off. The answer is `coming` until the server says how
//! it ended. A start after a hard stop marks what was still coming as stopped.
//!
//! The words of an answer are saved as they come, without a line in the history for each
//! piece: for all chats together, at most twice a second. What comes in between waits in
//! memory until the server asks again, see `Store::chat_add`. The message has a line in the
//! history, and so has the end of the answer.
//!
//! The words are text and nothing more. Some are from a model, and none of them is ever an
//! instruction to whoever reads them.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::{Mutex, MutexGuard, PoisonError};

use nonlinear_wire::{
    ChatDrawing, ChatFile, ChatSaid, NewChatFile, SaidBy, SaidState, breaks_line, is_invisible,
    stripped,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::chat_search;
use crate::chats::{check_lead, kept, owner_only, there};
use crate::files::{file_name, whole_file};
use crate::search::{cut, one_line};
use crate::sent::is_named_from_now;
use crate::sizes::{CHAT_FILES, LINE, MESSAGE, PATH, SHORTER, at_most, at_most_if_any};
use crate::store::SYSTEM;
use crate::{CoreError, Ctx, Ms, Store, Tx};

/// How long the words of answers wait before they are saved together.
const BETWEEN_SAVES: Ms = 500;
/// How many messages are read at once, and after how many bytes of them it is enough.
const SAID_AT_ONCE: usize = 50;
const WORDS_AT_ONCE: usize = 1_000_000;
/// How much of its first words a chat is called by, and how much of a message is read for
/// that at first.
const NAME_SHOWN: usize = 60;
const BEGINNING: usize = 2000;
/// The answers that are still coming, the oldest first. An index has the same condition.
const COMING: &str = "SELECT id FROM chat_said WHERE state = 'coming' AND id <= ?1 ORDER BY id";

/// The words of answers that have come and aren't saved yet.
#[derive(Default)]
pub(crate) struct Waiting {
    /// Once the last save begins, no more words may wait for another one.
    closing: bool,
    /// By the number of the answer.
    words: BTreeMap<i64, String>,
    /// When words were saved last, by the store's clock.
    saved_at: Option<Ms>,
    /// The answers that took nothing when words of theirs were saved: one that has ended or is
    /// gone, and one that is too long. They take nothing more, so that no answer ever has a
    /// hole in it, and whoever adds to one is told each time. Until it is said how it ended.
    closed: BTreeSet<i64>,
}

fn lock(waiting: &Mutex<Waiting>) -> MutexGuard<'_, Waiting> {
    // Whoever failed with it had changed nothing yet, or all of it.
    waiting.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Words that are taken out to be saved. If that fails, they go back, in front of what came
/// since.
///
/// They are only taken inside the change, when nobody else can save, so that the pieces stay
/// in their order. And whoever takes them lets nobody else take any until they are saved or
/// back: see `Store::saving_words`. Adding words never waits for that, nor for a change that is
/// saved or told: whoever hears of a change may add words in turn.
struct Taken<'a> {
    of: &'a Mutex<Waiting>,
    words: BTreeMap<i64, String>,
    /// The answers that took none of them.
    refused: Vec<i64>,
    /// An answer closed here has to take words again if its end isn't saved.
    reopen: Option<i64>,
    saved: bool,
}

impl Taken<'_> {
    fn of(of: &Mutex<Waiting>) -> Taken<'_> {
        Taken {
            of,
            words: BTreeMap::new(),
            refused: Vec::new(),
            reopen: None,
            saved: false,
        }
    }

    /// Puts what waits behind its answers, inside a change.
    fn save(&mut self, conn: &Connection, now: Ms, ending: Option<i64>) -> Result<(), CoreError> {
        let mut waiting = lock(self.of);
        // Once its last words are taken, no later save can add to this answer.
        if let Some(said) = ending
            && waiting.closed.insert(said)
        {
            self.reopen = Some(said);
        }
        waiting.saved_at = Some(now);
        self.words = std::mem::take(&mut waiting.words);
        drop(waiting);
        self.refused = add_words(conn, &self.words)?;
        Ok(())
    }

    /// The change is saved. Gives back the answers that took none of the words, which take
    /// nothing more from now on.
    fn finish(mut self) -> Vec<i64> {
        self.saved = true;
        let refused = std::mem::take(&mut self.refused);
        lock(self.of).closed.extend(&refused);
        refused
    }
}

impl Drop for Taken<'_> {
    fn drop(&mut self) {
        if self.saved {
            return;
        }
        let mut waiting = lock(self.of);
        if let Some(said) = self.reopen {
            waiting.closed.remove(&said);
        }
        for (said, words) in std::mem::take(&mut self.words) {
            waiting.words.entry(said).or_default().insert_str(0, &words);
        }
        // A failed save doesn't count. The next piece can try again at once.
        if !waiting.words.is_empty() {
            waiting.saved_at = None;
        }
    }
}

pub(crate) fn waiting_messages(conn: &Connection, chat: i64) -> Result<Vec<i64>, CoreError> {
    let mut rows = conn
        .prepare("SELECT id FROM chat_said WHERE chat_id = ?1 AND state = 'waits' ORDER BY id")?;
    Ok(rows
        .query_map([chat], |r| r.get(0))?
        .collect::<Result<_, _>>()?)
}

fn can_send(tx: &Tx) -> Result<(), CoreError> {
    if tx.work_stopped() {
        return Err(CoreError::Invalid(
            "Everything is stopped. Choose Resume work in Crew before sending a message.".into(),
        ));
    }
    Ok(())
}

impl Store {
    /// Saves a message of the owner's, with the files that go along. It waits until the
    /// server takes it. Gives back its number. Owner only.
    pub fn chat_say(
        &self,
        ctx: &Ctx,
        chat: i64,
        words: &str,
        files: &[NewChatFile],
    ) -> Result<i64, CoreError> {
        Ok(self.chat_send(ctx, chat, words, files, &[])?.said)
    }

    /// Take the list in the same transaction, so a repeat gets the same reply.
    pub fn chat_send(
        &self,
        ctx: &Ctx,
        chat: i64,
        words: &str,
        files: &[NewChatFile],
        drawings: &[ChatDrawing],
    ) -> Result<nonlinear_wire::ChatSent, CoreError> {
        self.chat_reply(ctx, chat, words, files, drawings, None)
    }

    /// A private question can only be answered by sending a message in that chat.
    pub fn chat_reply(
        &self,
        ctx: &Ctx,
        chat: i64,
        words: &str,
        files: &[NewChatFile],
        drawings: &[ChatDrawing],
        purpose: Option<nonlinear_wire::ChatPurpose>,
    ) -> Result<nonlinear_wire::ChatSent, CoreError> {
        owner_only(ctx)?;
        // Kept as a message without words, so that it is one for everything that asks.
        let words = if says_nothing(words) { "" } else { words };
        // Check the bytes before the change, which makes everyone else wait.
        let all = files.iter().chain(drawings.iter().map(|one| &one.file));
        let hashes: Vec<_> = all.clone().map(|file| file.sha.as_str()).collect();
        let looked: Vec<_> = all.map(|file| self.checked(&file.sha)).collect();
        let save = |tx: &Tx| {
            can_send(tx)?;
            let row = crate::chats::writable(tx.conn, chat)?.row;
            check_lead(tx.conn, &row)?;
            crate::handoff::supersede(tx, chat)?;
            let notes = purpose == Some(nonlinear_wire::ChatPurpose::Notes);
            if notes
                && (row.lead_project.is_none()
                    || words.is_empty()
                    || !files.is_empty()
                    || !drawings.is_empty())
            {
                return Err(CoreError::Invalid(
                    "To suggest issues, paste the notes in the project’s Plan tab.".into(),
                ));
            }
            let mut looked = looked.into_iter();
            let mut attached: Vec<_> = files.iter().zip(&mut looked).collect();
            let mut text = words.to_owned();
            let mut gap = if words.is_empty() { "" } else { "\n\n" };
            for (drawing, checked) in drawings.iter().zip(looked) {
                use crate::canvas::SendDrawing;
                let announce = match tx.take_drawing(chat, drawing)? {
                    SendDrawing::Skip => continue,
                    SendDrawing::Styles => {
                        text.push_str(gap);
                        true
                    }
                    SendDrawing::Picture { styles_removed } => {
                        attached.push((&drawing.file, checked));
                        text.push_str(gap);
                        text.push_str(&drawing.caption);
                        if !drawing.caption.is_empty() && !drawing.words.is_empty() {
                            text.push_str("\n\n");
                        }
                        text.push_str(&drawing.words);
                        if styles_removed {
                            text.push('\n');
                        }
                        styles_removed
                    }
                };
                if announce {
                    let canvas = drawing.canvas;
                    text.push_str(&if drawing.look.is_some() {
                        format!("The project’s styles changed for canvas {canvas}.")
                    } else {
                        format!("Canvas {canvas} no longer uses the project’s styles.")
                    });
                }
                if let Some(look) = &drawing.look {
                    text.push('\n');
                    text.push_str(&look.in_short(&format!(
                        "To see all values, run `non canvas look {}`.",
                        drawing.canvas
                    )));
                }
                gap = "\n";
            }
            let words = text.as_str();
            let (said, waiting) = wait_for_answer(tx, chat, words, attached.len(), notes)?;
            if let Some(nonlinear_wire::ChatPurpose::AnswerTo(question)) = purpose
                && (words.is_empty()
                    || tx.conn.execute(
                        "UPDATE chat_said SET plan_reply=?1 WHERE id=?2 AND chat_id=?3
                     AND plan_question IS NOT NULL AND plan_reply IS NULL",
                        (said, question, chat),
                    )? != 1)
            {
                return Err(CoreError::Invalid(
                    "That question needs an answer and must still be open in this chat. Check the conversation and try again.".into(),
                ));
            }
            for (file, looked) in attached {
                let name = file_name(&file.name)?;
                let (sha, size) = whole_file(tx.conn, self.dir(), &file.sha, looked)?;
                is_named_from_now(tx, self.dir(), &sha)?;
                tx.conn.execute(
                    "INSERT INTO chat_files(said_id, name, sha, size) VALUES(?1, ?2, ?3, ?4)",
                    params![said, name, sha, i64::try_from(size).unwrap_or(i64::MAX)],
                )?;
            }
            keep_message(tx, chat, words, said, waiting)
        };
        // A repeated message without drawings keeps its old request hash.
        if let Some(purpose) = purpose {
            self.write_naming(
                ctx,
                "chat_say",
                &(chat, words, files, drawings, purpose),
                &hashes,
                save,
            )
        } else if drawings.is_empty() {
            self.write_naming(ctx, "chat_say", &(chat, words, files), &hashes, save)
        } else {
            self.write_naming(
                ctx,
                "chat_say",
                &(chat, words, files, drawings),
                &hashes,
                save,
            )
        }
    }

    /// Takes a message of the owner's that waits, for whoever sends it to the model, and
    /// begins the answer. Gives back the answer's number. Whoever gets nothing must not send
    /// it: somebody took it before, or its chat is in the trash or gone. For the server only.
    pub fn chat_take(&self, said: i64) -> Result<Option<i64>, CoreError> {
        // The message has its line in the history, and the end of the answer gets one.
        self.without_history(|tx| {
            self.takes_changes()?;
            if tx.work_stopped() {
                return Ok(None);
            }
            let took = tx.conn.execute(
                "UPDATE chat_said SET state = 'whole'
                 WHERE id = ?1 AND said_by = 'owner' AND state = 'waits'
                     AND chat_id IN (SELECT id FROM chats WHERE trashed_at IS NULL)",
                [said],
            )?;
            if took == 0 {
                return Ok(None);
            }
            crate::reviews::before_sending(tx.conn, said)?;
            // A change of role can race a program starting. Refuse the
            // handoff here too, rolling the message back to waiting.
            if let Some(chat) = tx
                .conn
                .query_row(
                    "SELECT c.id FROM chats c JOIN chat_said s ON s.chat_id = c.id
                 WHERE s.id = ?1 AND c.lead_project IS NOT NULL",
                    [said],
                    |r| r.get(0),
                )
                .optional()?
            {
                crate::orchestrator::chat_project(tx.conn, chat)?;
            }
            tx.conn.execute(
                "INSERT INTO chat_said(chat_id, said_by, state, model, answers, at)
                 SELECT chat_id, 'model', 'coming',
                     (SELECT model FROM chats WHERE chats.id = chat_id), id, ?2
                 FROM chat_said WHERE id = ?1",
                params![said, tx.now],
            )?;
            Ok(Some(tx.conn.last_insert_rowid()))
        })
    }

    /// Begins one more answer to the owner's last message, for when the owner asks again.
    /// Gives back the number of the new answer, which takes words and ends as one that began
    /// with `chat_take`. What is sent to the program for it is the server's business. Owner
    /// only.
    ///
    /// Gives nothing, and changes nothing, if no answer may begin: one is still coming, a
    /// message of the owner's still waits to be sent, nothing was asked yet, or the chat is in
    /// the trash or gone. The answers from before stay as they are.
    ///
    /// A request that is repeated gets the same number back and begins no second answer, and
    /// of two requests at once only one begins any.
    ///
    /// **So a number alone doesn't mean "send".** The same request gets the same number again:
    /// when the page repeats it after a broken connection, and also after that answer has
    /// ended or a start has marked it as stopped. Whoever sends to a program for the number
    /// has to see that this answer is still coming, and has to send for it once only. This is
    /// unlike `chat_take`, where whoever comes second gets nothing.
    ///
    /// It doesn't look at messages that are written meanwhile either. While the answer that
    /// began here comes, `chat_take` still takes the next message of the same chat, and then
    /// two answers come at once. If only one may, whoever takes messages has to wait.
    pub fn chat_again(&self, ctx: &Ctx, chat: i64) -> Result<Option<i64>, CoreError> {
        Ok(self.again(ctx, chat, false)?.0)
    }

    /// Gives the window the oldest waiting message's number or a new answer's.
    /// Only a fresh press also gives the server the messages to queue, in order.
    /// Each still needs chat_take before it can go out.
    pub fn chat_resume(&self, ctx: &Ctx, chat: i64) -> Result<(Option<i64>, Vec<i64>), CoreError> {
        self.again(ctx, chat, true)
    }

    fn again(
        &self,
        ctx: &Ctx,
        chat: i64,
        resume: bool,
    ) -> Result<(Option<i64>, Vec<i64>), CoreError> {
        owner_only(ctx)?;
        // Keep the same receipt. Replaying it must never fill the queue again.
        let mut waiting = Vec::new();
        let chosen = self.write(ctx, "chat_again", &(chat, resume), |tx| {
            can_send(tx)?;
            let sql = "SELECT model FROM chats
                       WHERE id = ?1 AND program IS NOT 'brought' AND trashed_at IS NULL AND emptied_at IS NULL";
            let model: Option<String> = tx.conn.query_row(sql, [chat], |r| r.get(0)).optional()?;
            let Some(model) = model else {
                return Ok(None);
            };
            check_lead(tx.conn, &there(tx.conn, chat)?.row)?;
            if resume {
                waiting = waiting_messages(tx.conn, chat)?;
                if let Some(&id) = waiting.first() {
                    return Ok(Some((id, true)));
                }
            }
            // The newest message of the owner's, unless something of the chat isn't over.
            let sql = "SELECT max(id) FROM chat_said WHERE chat_id = ?1 AND said_by = 'owner'
                       AND id > coalesce((SELECT boundary FROM chats WHERE id=?1),0)
                       AND NOT EXISTS(SELECT 1 FROM chat_said WHERE chat_id = ?1
                                      AND state IN ('coming', 'waits'))";
            let asked: Option<i64> = tx.conn.query_row(sql, [chat], |r| r.get(0))?;
            let Some(asked) = asked else {
                return Ok(None);
            };
            if tx.conn.query_row("SELECT review_issue IS NOT NULL FROM chat_said WHERE id=?1",[asked],|r| r.get::<_,bool>(0))? {
                return Err(CoreError::Invalid("This message belongs to a review. Ask again from the issue.".into()));
            }
            crate::handoff::supersede(tx, chat)?;
            let answer = extra_answer(tx, chat, &model, asked)?;
            Ok(Some((answer, false)))
        })?;
        Ok((chosen.map(|(id, _)| id), waiting))
    }

    /// More words of answers that are coming, each by the number of its answer, for all
    /// chats at once. For the server only.
    ///
    /// They are saved together, at most twice a second. So this call saves only if the last
    /// save was half a second ago or longer. If it was not, the words are kept in memory and
    /// nothing here saves them later: no clock runs in the core. They wait until somebody
    /// calls `chat_add` or `chat_save` again. **The server has to call `chat_save` half a
    /// second after a call of this one, unless it called this one again by then.** Without
    /// that, a model that pauses in the middle of an answer leaves its last words unsaved for
    /// as long as it pauses, and a hard stop loses them. With it, a hard stop loses at most
    /// the words of the last half second.
    ///
    /// Gives back the answers that take nothing: one that has ended, one whose chat was
    /// removed for good, and one that is too long. Whoever writes them should stop. An answer
    /// that took nothing once takes nothing more, whatever comes, and is given back each time.
    /// It is known only when words are saved, so an answer can be given back for the first
    /// time by a later call than the one that brought the words.
    ///
    /// `CoreError::Stopping` means no words were taken. On a save error the words are
    /// already in hand. Retry with `chat_save`. Sending the same pieces again would
    /// add them twice.
    pub fn chat_add(&self, pieces: &[(i64, String)]) -> Result<Vec<i64>, CoreError> {
        Ok(self.chat_add_and_save(pieces)?.0)
    }

    /// Also say whether a save actually worked. Keeping a piece in memory
    /// doesn't mean a disk that just refused a write is working again.
    pub fn chat_add_and_save(
        &self,
        pieces: &[(i64, String)],
    ) -> Result<(Vec<i64>, bool), CoreError> {
        let now = self.now();
        let mut refused = BTreeSet::new();
        {
            let mut waiting = lock(&self.chat_words);
            if waiting.closing {
                return Err(CoreError::Stopping);
            }
            for (said, words) in pieces {
                if waiting.closed.contains(said) {
                    refused.insert(*said);
                } else {
                    // Never a NUL: SQLite stops counting the characters of a text at the
                    // first one, and how long an answer may get goes by that count.
                    let words = words.chars().filter(|c| *c != '\0');
                    waiting.words.entry(*said).or_default().extend(words);
                }
            }
            // Also if the clock went back.
            let is_time = |at: Ms| now.abs_diff(at) >= BETWEEN_SAVES.unsigned_abs();
            if !waiting.saved_at.is_none_or(is_time) {
                return Ok((refused.into_iter().collect(), false));
            }
            // Noted before it is done, so that nobody else saves in the same moment.
            waiting.saved_at = Some(now);
        }
        refused.extend(self.save_words(false)?);
        Ok((refused.into_iter().collect(), true))
    }

    /// Close under the same lock that lets words in, so the last save misses none.
    pub(crate) fn stop_chat_input(&self) {
        lock(&self.chat_words).closing = true;
    }

    pub(crate) fn answers_waiting(&self) -> usize {
        lock(&self.chat_words).words.len()
    }

    /// Saves the words that still wait, whatever the time, and does nothing if none do. The
    /// server calls it half a second after words that `chat_add` didn't save, and whoever
    /// stops saving calls it too. Gives back what `chat_add` does.
    pub fn chat_save(&self) -> Result<Vec<i64>, CoreError> {
        self.save_words(false)
    }

    /// Saves the words that wait, in one change with the housekeeping. If there are none,
    /// nothing is done, or with `also_without` only the housekeeping.
    ///
    /// The one exception that is made for chats: nobody decides these, and a line in the
    /// history for each piece would bury everything else.
    pub(crate) fn save_words(&self, also_without: bool) -> Result<Vec<i64>, CoreError> {
        self.saving_words(|taken| {
            // Wait for the previous save first. It may still put words back, even at a stop.
            if !also_without && lock(&self.chat_words).words.is_empty() {
                return (Ok(()), None);
            }
            let saved = self.without_history_untold(|tx| taken.save(tx.conn, self.now(), None));
            match saved {
                Ok(((), news)) => (Ok(()), news),
                Err(error) => (Err(error), None),
            }
        })
        .map(|((), refused)| refused)
    }

    /// Makes a change that saves the words which wait: `change` makes it, and gives back what
    /// came of it and what there is to tell. Gives back the answers that took none of the
    /// words, too.
    ///
    /// One at a time. If the change isn't saved, the words go back before the next one can
    /// take any, or newer words could be saved in front of them. Only then is anybody told,
    /// because whoever is told may save words in turn.
    fn saving_words<T>(
        &self,
        change: impl FnOnce(&mut Taken) -> (Result<T, CoreError>, Option<i64>),
    ) -> Result<(T, Vec<i64>), CoreError> {
        // Whoever failed with it has put the words back, or never took any.
        let one_at_a_time = self.chat_saving.lock();
        let one_at_a_time = one_at_a_time.unwrap_or_else(PoisonError::into_inner);
        let mut taken = Taken::of(&self.chat_words);
        let (result, news) = change(&mut taken);
        let result = match result {
            Ok(value) => Ok((value, taken.finish())),
            Err(error) => {
                drop(taken);
                Err(error)
            }
        };
        drop(one_at_a_time);
        self.news.tell(news);
        result
    }

    /// Says how an answer ended: whole, stopped, or failed and why. What was still waiting
    /// of the words is saved in the same change. Says no if it had ended already, or is
    /// gone. For the server only.
    pub fn chat_said(&self, said: i64, state: SaidState) -> Result<bool, CoreError> {
        self.chat_said_with_last(said, state, String::new(), None)
    }

    /// Words heard while waiting for Stop and a note about the end go in the same change.
    /// If the change fails, the server can give them again without doubling them.
    pub fn chat_said_with_last(
        &self,
        said: i64,
        state: SaidState,
        last: String,
        note: Option<&str>,
    ) -> Result<bool, CoreError> {
        self.chat_said_with_report(said, state, last, note, None)
    }

    pub fn chat_said_with_report(
        &self,
        said: i64,
        state: SaidState,
        mut last: String,
        note: Option<&str>,
        report: Option<&crate::fill::Report>,
    ) -> Result<bool, CoreError> {
        last.retain(|c| c != '\0');
        let (state, why) = match state {
            SaidState::Whole => ("whole", None),
            SaidState::Stopped => ("stopped", None),
            // Cut and not refused: that it ended has to be saved.
            SaidState::Failed(why) => ("failed", Some(cut(&one_line(&why), LINE))),
            SaidState::Waits | SaidState::Coming => {
                return Err(CoreError::Invalid(
                    "An answer ends whole, stopped or failed.".into(),
                ));
            }
        };
        let (ended, _) = self.saving_words(|taken| {
            self.write_untold(&SYSTEM, "chat_said", &(said, state, &why), |tx| {
                let sql =
                    "SELECT EXISTS(SELECT 1 FROM chat_said WHERE id = ?1 AND state = 'coming')";
                // Before anything is changed: the history only has a line if it ends now.
                if !tx.conn.query_row(sql, [said], |r| r.get(0))? {
                    return Ok(false);
                }
                taken.save(tx.conn, tx.now, Some(said))?;
                if !last.is_empty() {
                    add_words(tx.conn, &BTreeMap::from([(said, last)]))?;
                }
                if let Some(report) = report {
                    crate::fill::finish(tx, said, report, state == "whole")?;
                }
                end_answer(tx, said, state, why.as_deref(), false, note)
            })
        })?;
        // Whoever wrote it has said how it ended, so nothing more of it comes.
        if ended {
            lock(&self.chat_words).closed.remove(&said);
        }
        Ok(ended)
    }

    /// Adds a line of Nonlinear's own to a chat, such as that it went on from Nonlinear's
    /// copy. Gives back its number. For the server only.
    pub fn chat_note(&self, chat: i64, words: &str) -> Result<i64, CoreError> {
        // It is no part of the conversation, and nobody decided it.
        self.without_history(|tx| {
            crate::chats::writable(tx.conn, chat)?;
            add_note(tx, chat, words)
        })
    }

    /// Notes what a program calls its own copy of the conversation, or that it doesn't know it
    /// any more. That the program has had a copy stays noted for good: nothing here can tell
    /// whether that is gone too. For the server only.
    pub fn chat_their_id(&self, chat: i64, id: Option<&str>) -> Result<(), CoreError> {
        self.chat_started(chat, id, None)
    }

    /// The program may answer with a different model from the one asked for.
    pub fn chat_started(
        &self,
        chat: i64,
        id: Option<&str>,
        answer: Option<(i64, &str, nonlinear_wire::AiProgram)>,
    ) -> Result<(), CoreError> {
        at_most_if_any(PATH, id, "A program's name for a conversation", SHORTER)?;
        // What Nonlinear notes for itself.
        self.without_history(|tx| {
            if matches!(kept(tx.conn, chat)?.row.place, crate::ChatPlace::Brought {}) {
                return Err(crate::chats::read_only());
            }
            if let Some((said, model, _)) = answer {
                let name = crate::chats::model_name(model)?;
                tx.conn.execute(
                    "UPDATE chat_said SET model=?1 WHERE chat_id=?2 AND id=?3 AND state='coming'",
                    params![name, chat, said],
                )?;
            }
            // A program can keep a copy we must never resume. Use the one
            // that answered, even if the owner already chose another model.
            let source = answer.map(|(_, _, p)| crate::chat_tuning::program_name(p));
            let sql = "UPDATE chats SET their_id = ?1, copies = iif(
                           (?1 IS NULL AND ?3 IS NULL) OR coalesce(?3, program) IS NULL OR EXISTS(
                               SELECT 1 FROM json_each(copies) WHERE value = coalesce(?3, program)),
                           copies, json_insert(copies, '$[#]', coalesce(?3, program)))
                       WHERE id = ?2";
            tx.conn.execute(sql, params![id, chat, source])?;
            Ok(())
        })
    }

    /// Marks every answer that was still coming as stopped, with the words that were saved.
    /// Once, at the start of the server, before anything answers. Gives back how many there
    /// were. A message that still waits stays so: nobody sends it by itself after a start.
    pub fn chats_were_cut_off(&self) -> Result<u32, CoreError> {
        self.chats_cut_off_through(i64::MAX, i64::MAX)
    }

    /// If a warning had to be saved first, leave answers begun since this start alone.
    pub fn chats_cut_off_through(&self, last: i64, last_review: i64) -> Result<u32, CoreError> {
        self.write(&SYSTEM, "chats_were_cut_off", &last, |tx| {
            let mut interrupted = tx.conn.prepare(
                "SELECT id FROM chats WHERE refresh IS NOT NULL AND json_extract(refresh,'$.note')<=?1",
            )?;
            for chat in interrupted.query_map([last], |r| r.get::<_, i64>(0))? {
                crate::chats::said_of(tx, "chat.refresh", chat?)?;
            }
            crate::handoff::interrupt(tx.conn, last)?;
            let count = end_coming_through(tx, Some(last))?;
            crate::reviews::interrupted(tx, last_review)?;
            Ok(count)
        })
    }

    /// What was said in a chat so far, as one text, for a model that hasn't heard it: the
    /// newest messages, each of them whole, as many as fit into `most` characters. The first
    /// line says how many are left out before them, and isn't counted. The newest one is
    /// always there. If it alone is too long, it is its end.
    ///
    /// Each message stands under a line that says who it is from, and every line of a message
    /// begins with two spaces, which count. Nothing else in the text does, and the first line
    /// says so. So no answer can pass for a message of the owner's, whatever is in it.
    ///
    /// What still waits to be sent isn't in it, and neither is an answer that is still
    /// coming, nor a line of Nonlinear's own.
    pub fn chat_so_far(&self, id: i64, most: usize) -> Result<String, CoreError> {
        self.chat_before(id, i64::MAX, most)
    }

    /// Ask Again needs only what was said before the question.
    pub fn chat_before(&self, id: i64, before: i64, most: usize) -> Result<String, CoreError> {
        self.read(|conn| {
            there(conn, id)?;
            Ok(so_far(conn, id, before, most)?.0)
        })
    }

    /// The same conversation, with files, for a model that gets each message separately.
    pub fn chat_turns_before(&self, id: i64, before: i64) -> Result<Vec<ChatSaid>, CoreError> {
        self.read(|conn| {
            check_lead(conn, &there(conn, id)?.row)?;
            let ids = turn_ids(conn, id, before, true)?;
            let mut end = ids.iter().max().map(|last| last.saturating_add(1));
            let mut messages = BTreeMap::new();
            let first = ids.iter().min().copied().unwrap_or_default();
            while end.is_some_and(|n| n > first) {
                let (page, more) = said_before(conn, id, end, true)?;
                end = page.first().map(|s| s.id);
                messages.extend(page.into_iter().map(|s| (s.id, s)));
                if !more {
                    break;
                }
            }
            Ok(ids
                .into_iter()
                .rev()
                .filter_map(|id| messages.remove(&id))
                .collect())
        })
    }

    /// The new message follows the same quoting rules as the copy above it.
    pub fn chat_new_message(words: &str) -> String {
        format!("The owner's new message:\n{}", indented(words, usize::MAX))
    }

    /// A window fell behind while another answer began. Read one finished
    /// answer at a time so no window has to keep a queue of them in memory.
    pub fn chat_words_before(
        &self,
        chat: i64,
        said: i64,
        bytes: usize,
        before: i64,
    ) -> Result<Option<(i64, String)>, CoreError> {
        self.read(|conn| {
            there(conn, chat)?;
            let sql = "SELECT id, words FROM chat_said
                       WHERE chat_id = ?1 AND id >= ?2 AND id < ?4
                         AND said_by = 'model' AND state <> 'coming'
                         AND ((id > ?2 AND words <> '') OR
                              (id = ?2 AND length(CAST(words AS BLOB)) <> ?3))
                       ORDER BY id LIMIT 1";
            Ok(conn
                .query_row(
                    sql,
                    params![chat, said, i64::try_from(bytes).unwrap_or(i64::MAX), before],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?)
        })
    }

    /// A file that went along with a message, and the hash that it is kept under.
    pub fn chat_file(&self, id: i64) -> Result<(ChatFile, String), CoreError> {
        self.read(|conn| {
            let sql = "SELECT chat_said.chat_id, chat_files.name, chat_files.size, chat_files.sha
                       FROM chat_files JOIN chat_said ON chat_said.id = said_id
                       WHERE chat_files.id = ?1";
            let found: Option<(i64, String, i64, String)> = conn
                .query_row(sql, [id], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
                })
                .optional()?;
            let (chat, name, size, sha) = found
                .ok_or_else(|| CoreError::NotFound("There is no such file in a chat.".into()))?;
            there(conn, chat)?;
            let size = size.unsigned_abs();
            Ok((ChatFile { id, name, size }, sha))
        })
    }
}

pub(crate) fn extra_answer(tx: &Tx, chat: i64, model: &str, asked: i64) -> Result<i64, CoreError> {
    tx.conn.execute(
        "INSERT INTO chat_said(chat_id, said_by, state, model, answers, at)
                 VALUES(?1, 'model', 'coming', ?2, ?3, ?4)",
        params![chat, model, asked, tx.now],
    )?;
    let answer = tx.conn.last_insert_rowid();
    used(tx, chat)?;
    let about = json!({ "chat": chat, "said": answer });
    tx.event("chat.again", None, Value::Null, about)?;
    Ok(answer)
}

/// Marks answers that were still coming as stopped, with the words that were saved: those up to
/// the number `through`, or all of them.
pub(crate) fn end_coming_through(tx: &Tx, through: Option<i64>) -> Result<u32, CoreError> {
    let mut statement = tx.conn.prepare(COMING)?;
    let coming = statement
        .query_map([through.unwrap_or(i64::MAX)], |r| r.get(0))?
        .collect::<Result<Vec<i64>, _>>()?;
    for said in &coming {
        end_answer(tx, *said, "stopped", None, true, None)?;
    }
    Ok(u32::try_from(coming.len()).unwrap_or(u32::MAX))
}

/// Check what will actually go along, after leaving out drawings the chat no longer needs.
fn fits(words: &str, files: usize) -> Result<(), CoreError> {
    at_most(MESSAGE, words, "A message", "Attach the rest as a file.")?;
    if files > CHAT_FILES {
        return Err(CoreError::Invalid(format!(
            "Attach up to {CHAT_FILES} files per message. Send the rest with the next message."
        )));
    }
    if words.is_empty() && files == 0 {
        return Err(CoreError::Invalid(
            "Enter a message or attach a file.".into(),
        ));
    }
    Ok(())
}

/// What of a text shows, on one line. Line breaks and tabs are spaces, and what the name of
/// a chat refuses is left out: control characters, what turns the text around it, and what
/// can't be seen.
///
/// The time it takes grows with the length of the text and no faster, whatever the text is.
/// It can be a model's, and everybody who saves may be waiting.
pub(crate) fn shown(text: &str) -> String {
    if says_nothing(text) {
        return String::new();
    }
    one_line(&stripped(text, false))
}

/// Whether nothing of a text shows: no character of it is anything but a space, a control
/// character or one that can't be seen. Everything that asks whether a message has words
/// asks this, or whether the words are `''`, which such a message is saved with.
///
/// It stops at the first character that shows, which nearly every text begins with.
pub(crate) fn says_nothing(words: &str) -> bool {
    let shows = |c: char| !c.is_whitespace() && !c.is_control() && !is_invisible(c);
    !words.chars().any(shows)
}

/// How a chat is called until the owner names it: by how its first message begins, or by
/// the first file that it came with if it has no words.
pub(crate) fn first_words(conn: &Connection, chat: i64) -> Result<String, CoreError> {
    let sql = "SELECT id, words FROM chat_said WHERE chat_id = ?1 AND said_by = 'owner'
               ORDER BY id LIMIT 1";
    message_name(conn, chat, sql)
}

/// Name the request being answered, even when the owner has queued another one.
pub(crate) fn answering(conn: &Connection, chat: i64) -> Result<String, CoreError> {
    let sql = "SELECT id, words FROM chat_said WHERE id = (
                   SELECT answers FROM chat_said WHERE chat_id = ?1 AND said_by = 'model'
                   ORDER BY id DESC LIMIT 1)";
    message_name(conn, chat, sql)
}

fn message_name(conn: &Connection, chat: i64, sql: &str) -> Result<String, CoreError> {
    let message: Option<(i64, String)> = conn
        .query_row(sql, [chat], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    let Some((said, words)) = message else {
        return Ok(String::new());
    };
    // The beginning is enough for a name, unless nothing of it shows.
    let beginning: String = words.chars().take(BEGINNING).collect();
    let mut name = shown(&beginning);
    if name.is_empty() && beginning.len() < words.len() {
        name = shown(&words);
    }
    if name.is_empty() {
        let sql = "SELECT name FROM chat_files WHERE said_id = ?1 ORDER BY id LIMIT 1";
        let file: Option<String> = conn.query_row(sql, [said], |r| r.get(0)).optional()?;
        name = shown(&file.unwrap_or_default());
    }
    // The cut can take away the rest of a flag or the letter after a joiner.
    Ok(shown(&cut(&name, NAME_SHOWN)))
}

/// Something was said in a chat just now.
fn used(tx: &Tx, chat: i64) -> Result<(), CoreError> {
    let sql = "UPDATE chats SET used_at = ?1 WHERE id = ?2";
    tx.conn.execute(sql, params![tx.now, chat])?;
    Ok(())
}

/// Puts these words behind what each answer has. Gives back the answers that didn't take all
/// of theirs: only one that is still coming takes any, and only up to as much as a message can
/// hold. Such an answer is cut exactly there.
fn add_words(conn: &Connection, words: &BTreeMap<i64, String>) -> Result<Vec<i64>, CoreError> {
    let mut has =
        conn.prepare("SELECT length(words) FROM chat_said WHERE id = ?1 AND state = 'coming'")?;
    let mut add = conn.prepare("UPDATE chat_said SET words = words || ?1 WHERE id = ?2")?;
    let mut refused = Vec::new();
    for (said, more) in words {
        let has: Option<i64> = has.query_row([said], |r| r.get(0)).optional()?;
        let Some(has) = has else {
            refused.push(*said);
            continue;
        };
        let room = MESSAGE.saturating_sub(usize::try_from(has).unwrap_or(usize::MAX));
        // No character is smaller than a byte, so what is no longer than that fits.
        let fits = match more.len() <= room {
            true => more.as_str(),
            false => {
                let end = more.char_indices().nth(room).map(|(at, _)| at);
                &more[..end.unwrap_or(more.len())]
            }
        };
        if fits.len() < more.len() {
            refused.push(*said);
        }
        if !fits.is_empty() {
            add.execute(params![fits, said])?;
        }
    }
    Ok(refused)
}

pub(crate) fn add_note(tx: &Tx, chat: i64, words: &str) -> Result<i64, CoreError> {
    at_most(LINE, words, "A line of Nonlinear's own in a chat", SHORTER)?;
    tx.conn.execute(
        "INSERT INTO chat_said(chat_id, said_by, state, at, words)
         VALUES(?1, 'note', 'whole', ?2, ?3)",
        params![chat, tx.now, words],
    )?;
    Ok(tx.conn.last_insert_rowid())
}

/// Ends an answer that is coming, and says so in the history without a word of it. From then
/// on it is found by its words. Says no if it isn't coming any more.
fn end_answer(
    tx: &Tx,
    said: i64,
    state: &str,
    why: Option<&str>,
    cut_off: bool,
    note: Option<&str>,
) -> Result<bool, CoreError> {
    let ended = tx.conn.execute(
        "UPDATE chat_said SET state = ?1, failed = ?2 WHERE id = ?3 AND state = 'coming'",
        params![state, why, said],
    )?;
    if ended == 0 {
        return Ok(false);
    }
    // When a process died before its final count, keep what was reserved as an estimate.
    tx.conn.execute(
        "UPDATE key_holds SET settled=1,cost=held WHERE said=?1 AND settled=0",
        [said],
    )?;
    let sql = "SELECT chat_id, words FROM chat_said WHERE id = ?1";
    let (chat, words): (i64, String) = tx
        .conn
        .query_row(sql, [said], |r| Ok((r.get(0)?, r.get(1)?)))?;
    // Keep the whole reply for a different model to continue from. Only
    // the prose goes into search. The window shows the rest as a card.
    let searchable = if state == "whole" {
        crate::plan_chat::proposed(tx, chat, said, &words)?.unwrap_or(&words)
    } else {
        &words
    };
    // An answer that says nothing is kept as one without words, as a message is.
    if !words.is_empty() && says_nothing(&words) {
        let sql = "UPDATE chat_said SET words = '' WHERE id = ?1";
        tx.conn.execute(sql, [said])?;
    }
    chat_search::said_row(tx.conn, chat, said, searchable)?;
    if let Some(words) = note {
        add_note(tx, chat, words)?;
    }
    // A start is nothing that was said.
    if cut_off {
        // The next cumulative report may include this unfinished answer.
        // Keep the crossing and shortening history, never charge its tokens twice.
        tx.conn.execute("UPDATE chats SET fill=json_set(fill,'$.thread_total',NULL,'$.fill.used',NULL,'$.fill.parts',json('[]')) WHERE id=?1 AND fill IS NOT NULL", [chat])?;
    } else {
        used(tx, chat)?;
    }
    let about = json!({ "chat": chat, "said": said, "state": state });
    tx.event("chat.answer", None, Value::Null, about)?;
    Ok(true)
}

/// The messages of a chat before one, or the last ones, the oldest of them first, and
/// whether there are older ones.
pub(crate) fn said_before(
    conn: &Connection,
    chat: i64,
    before: Option<i64>,
    for_model: bool,
) -> Result<(Vec<ChatSaid>, bool), CoreError> {
    let mut statement = conn.prepare(
        "SELECT s.id,s.said_by,s.state,s.failed,s.model,s.at,s.words,h.key_id,h.input,h.output,h.cost,h.reported,
                s.plan_question,r.words,r.at,s.plan_notes,s.turn_use,s.handoff
         FROM chat_said s LEFT JOIN key_holds h ON h.said=s.id AND h.settled=1
         LEFT JOIN chat_said r ON r.id=s.plan_reply AND r.chat_id=s.chat_id
         WHERE s.chat_id = ?1 AND s.id < ?2 ORDER BY s.id DESC",
    )?;
    let mut rows = statement.query(params![chat, before.unwrap_or(i64::MAX)])?;
    let (mut said, mut bytes) = (Vec::new(), 0);
    // Each row is read only when it is asked for, so a long chat costs no more than its end.
    while said.len() < SAID_AT_ONCE
        && bytes < WORDS_AT_ONCE
        && let Some(row) = rows.next()?
    {
        let (by, state): (String, String) = (row.get(1)?, row.get(2)?);
        let words: String = row.get(6)?;
        bytes += words.len();
        let ask = if let Some(text) = row.get::<_, Option<String>>(12)? {
            let (question, choices) = serde_json::from_str(&text)?;
            let answer: Option<String> = row.get(13)?;
            bytes += text.len() + answer.as_ref().map_or(0, String::len);
            Some(nonlinear_wire::AskView {
                id: row.get(0)?,
                issue: None,
                crew: None,
                question,
                choices,
                pick: None,
                reason: None,
                meanwhile: None,
                asked_at: row.get(5)?,
                answer,
                answered_at: row.get(14)?,
                reported_by: None,
                reopened_at: None,
                folder: None,
                closed_itself: false,
                withdrawn_by: None,
            })
        } else {
            None
        };
        said.push(ChatSaid {
            handoff: if for_model {
                None
            } else {
                row.get::<_, Option<String>>(17)?
                    .as_deref()
                    .map(serde_json::from_str)
                    .transpose()?
            },
            turn_use: if for_model {
                None
            } else {
                let mut usage = row
                    .get::<_, Option<String>>(16)?
                    .as_deref()
                    .map(serde_json::from_str::<nonlinear_wire::TurnUse>)
                    .transpose()?;
                if let Some(changed) = usage.as_mut().and_then(|all| all.changed.as_mut()) {
                    changed.files.truncate(crate::turn_changes::LISTED);
                }
                usage
            },
            memory: None,
            ask,
            bill: if let Some(key_id) = row.get(7)? {
                use nonlinear_wire::{ChatBill, KeyCost};
                let number = |i: usize| row.get::<_, Option<i64>>(i).map(|n| n.map(|n| n as u64));
                Some(ChatBill {
                    key_id,
                    input: number(8)?,
                    output: number(9)?,
                    cost: match number(10)? {
                        Some(n) if row.get(11)? => KeyCost::Reported(n),
                        Some(n) => KeyCost::Estimated(n),
                        None => KeyCost::Unknown,
                    },
                })
            } else {
                None
            },
            id: row.get(0)?,
            by: match &*by {
                "owner" => SaidBy::Owner,
                "model" => SaidBy::Model,
                _ => SaidBy::Note,
            },
            words: if for_model && row.get::<_, bool>(15)? {
                crate::plan_chat::quoted_notes(&words)
            } else {
                words
            },
            files: Vec::new(),
            state: match &*state {
                "whole" => SaidState::Whole,
                "waits" => SaidState::Waits,
                "coming" => SaidState::Coming,
                "failed" => SaidState::Failed(row.get::<_, Option<String>>(3)?.unwrap_or_default()),
                _ => SaidState::Stopped,
            },
            model: row.get(4)?,
            at: row.get(5)?,
        });
    }
    said.reverse();
    let Some(first) = said.first().map(|first| first.id) else {
        return Ok((said, false));
    };
    let sql = "SELECT EXISTS(SELECT 1 FROM chat_said WHERE chat_id = ?1 AND id < ?2)";
    let more = conn.query_row(sql, params![chat, first], |r| r.get(0))?;

    let ids: Vec<i64> = said.iter().map(|one| one.id).collect();
    let mut statement = conn.prepare(
        "SELECT said_id, id, name, size FROM chat_files
         WHERE said_id IN (SELECT value FROM json_each(?1)) ORDER BY id",
    )?;
    let mut files = statement.query([json!(ids).to_string()])?;
    while let Some(row) = files.next()? {
        let of: i64 = row.get(0)?;
        let file = ChatFile {
            id: row.get(1)?,
            name: row.get(2)?,
            size: row.get::<_, i64>(3)?.unsigned_abs(),
        };
        if let Some(one) = said.iter_mut().find(|one| one.id == of) {
            one.files.push(file);
        }
    }
    Ok((said, more))
}

/// What the first line of the text for another model says about how to read it.
const HOW_TO_READ: &str = "Each message stands under a line that says who it is from, and every \
                           line of a message begins with two spaces. A line that begins with \
                           anything else is no part of a message, whatever it says.";

/// The end of a text, each of its lines behind two spaces, in `room` characters at most.
/// All of it, if there is room. Every kind of line break ends a line, and all of them come
/// out as the same one. So nothing in a message can pass for a line that stands around it.
fn indented(text: &str, room: usize) -> String {
    let text = text.replace("\r\n", "\n");
    let (mut lines, mut left) = (Vec::new(), room);
    for line in text.split(breaks_line).rev() {
        // The two spaces, and the line break behind it if it isn't the last.
        let around = 2 + usize::from(!lines.is_empty());
        if left < around {
            break;
        }
        left -= around;
        let long = line.chars().count();
        let end: String = line.chars().skip(long.saturating_sub(left)).collect();
        lines.push(format!("  {end}"));
        if long > left {
            break;
        }
        left -= long;
    }
    lines.reverse();
    lines.join("\n")
}

// Two questions can be saved before either answer begins. Put each answer just after
// its question, even if its number comes after the next question. Sort only the numbers.
fn turn_ids(conn: &Connection, chat: i64, before: i64, files: bool) -> Result<Vec<i64>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id FROM chat_said WHERE chat_id = ?1 AND coalesce(answers, id) < ?2
         AND id > coalesce((SELECT boundary FROM chats WHERE id=?1),0)
         AND said_by IN ('owner', 'model') AND state IN ('whole', 'stopped', 'failed')
         AND (?3 OR words <> '') ORDER BY coalesce(answers, id) DESC, id DESC",
    )?;
    Ok(statement
        .query_map(params![chat, before, files], |r| r.get(0))?
        .collect::<Result<_, _>>()?)
}

/// See `Store::chat_so_far`. The flag says whether any words had to be left out.
pub(crate) fn so_far(
    conn: &Connection,
    chat: i64,
    before: i64,
    most: usize,
) -> Result<(String, bool), CoreError> {
    let ids = turn_ids(conn, chat, before, false)?;
    let all = ids.len();
    if all == 0 {
        return Ok((String::new(), false));
    }
    let mut statement =
        conn.prepare("SELECT said_by, state, words, plan_notes FROM chat_said WHERE id = ?1")?;
    let (mut blocks, mut long) = (Vec::new(), 0);
    let mut shortened = false;
    for id in ids {
        let (by, state, words, notes): (String, String, String, bool) = statement
            .query_row([id], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
            })?;
        let quoted = notes.then(|| crate::plan_chat::quoted_notes(&words));
        let who = match (&*by, &*state) {
            ("owner", _) => "The owner",
            (_, "whole") => "The model",
            (_, "failed") => "The model, whose answer failed here",
            _ => "The model, which was stopped here",
        };
        let block = format!(
            "{who}:\n{}",
            indented(quoted.as_deref().unwrap_or(&words), usize::MAX)
        );
        // Two line breaks stand between two of them.
        let cost = block.chars().count() + if blocks.is_empty() { 0 } else { 2 };
        if long + cost <= most {
            long += cost;
            blocks.push(block);
            continue;
        }
        shortened = true;
        if blocks.is_empty() {
            let label = format!("{who}, and the beginning of it is left out:\n");
            let room = most.saturating_sub(label.chars().count());
            if notes {
                // Keep the label and the first quote. Each extra line starts with "  > ".
                let header = indented(&crate::plan_chat::quoted_notes(""), usize::MAX);
                let Some(mut left) = room.checked_sub(header.chars().count()) else {
                    break;
                };
                let text = nonlinear_wire::normalized_lines(&words);
                let text = text.trim_end_matches('\n');
                let mut start = text.len();
                for (at, c) in text.char_indices().rev() {
                    let cost = if c == '\n' { 5 } else { 1 };
                    if left < cost {
                        break;
                    }
                    left -= cost;
                    start = at;
                }
                let quoted = crate::plan_chat::quoted_notes(&text[start..]);
                blocks.push(format!("{label}{}", indented(&quoted, usize::MAX)));
            } else {
                blocks.push(format!("{label}{}", indented(&words, room)));
            }
        }
        break;
    }
    let left_out = all - blocks.len();
    let says = match left_out {
        0 => "This is what was said so far, the oldest first.".to_owned(),
        1 => "This is what was said last. 1 message before it is left out.".to_owned(),
        _ => format!("This is what was said last. {left_out} messages before it are left out."),
    };
    blocks.push(format!("{says} {HOW_TO_READ}"));
    blocks.reverse();
    Ok((blocks.join("\n\n"), shortened))
}

#[cfg(test)]
#[path = "chat_says_tests.rs"]
mod chat_says_tests;

/// Save text through the same queue and index for the owner and for a
/// review they chose in Proof. Reviews never attach a file or a drawing.
pub(crate) fn queue_text(tx: &Tx, chat: i64, words: &str, review: i64) -> Result<i64, CoreError> {
    let (said, waiting) = wait_for_answer(tx, chat, words, 0, false)?;
    tx.conn.execute(
        "UPDATE chat_said SET review_issue=?1 WHERE id=?2",
        (review, said),
    )?;
    Ok(keep_message(tx, chat, words, said, waiting)?.said)
}

fn wait_for_answer(
    tx: &Tx,
    chat: i64,
    words: &str,
    files: usize,
    notes: bool,
) -> Result<(i64, Vec<i64>), CoreError> {
    fits(words, files)?;
    let waiting = waiting_messages(tx.conn, chat)?;
    tx.conn.execute(
        "INSERT INTO chat_said(chat_id, said_by, state, at, words, plan_notes)
                 VALUES(?1, 'owner', 'waits', ?2, ?3, ?4)",
        params![chat, tx.now, words, notes],
    )?;
    let said = tx.conn.last_insert_rowid();
    Ok((said, waiting))
}

fn keep_message(
    tx: &Tx,
    chat: i64,
    words: &str,
    said: i64,
    waiting: Vec<i64>,
) -> Result<nonlinear_wire::ChatSent, CoreError> {
    chat_search::said_row(tx.conn, chat, said, words)?;
    let sql = "SELECT name = '' AND NOT named FROM chats WHERE id = ?1";
    if tx.conn.query_row(sql, [chat], |r| r.get(0))? {
        let name = first_words(tx.conn, chat)?;
        let sql = "UPDATE chats SET name = ?1 WHERE id = ?2";
        tx.conn.execute(sql, params![name, chat])?;
        chat_search::name_row(tx.conn, chat, &name)?;
    }
    used(tx, chat)?;
    let about = json!({ "chat": chat, "said": said });
    tx.event("chat.say", None, Value::Null, about)?;
    Ok(nonlinear_wire::ChatSent { said, waiting })
}
