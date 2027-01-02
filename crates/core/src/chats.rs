//! Chats with AI models: which there are, and how each is called and set. What was said in
//! them is in `chat_says.rs`.
//!
//! A chat is the owner's alone. No agent is ever given one, and nothing that an agent can
//! ask for reads these tables. The history has a line for whatever the owner does to a chat,
//! with the chat's number and never a word of it.

use std::collections::HashSet;
use std::fs;
use std::path::Path;

use nonlinear_wire::AiProgram;
use nonlinear_wire::carry::NUMBER_MOST;
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde_json::{Value, json};

use crate::chat_says::{first_words, said_before};
use crate::chat_search::{self, Found};
use crate::chat_tuning::{as_text, from_text, never_by_itself, tuning_name, usual_of};
use crate::files::{cant_look, look, real_folder};
use crate::issues::one_line;
use crate::search::all_typed;
use crate::sizes::{INSTRUCTIONS, LINE, MODEL, NAME, SHORTER, at_most, at_once};
use crate::{
    Actor, ChatContext, ChatFind, ChatList, ChatPage, ChatPlace, ChatRow, ChatState, CoreError,
    Ctx, Ms, NewChat, Store, Tuning, Tx,
};

/// How many chats a list has if nobody says.
const LISTED: u32 = 1000;

/// What a chat needs to be run: where its model is, how that is set, and what the program
/// calls its own copy of the conversation. For the server only. No page gets `their_id`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChatToRun {
    pub project_chat: Option<i64>,
    pub agent: Option<i64>,
    pub place: ChatPlace,
    pub model: String,
    pub tuning: Tuning,
    pub instructions: String,
    pub their_id: Option<String>,
    /// `their_id` is the conversation of another chat: the program goes on in a copy of it.
    pub fork: bool,
    pub context: ChatContext,
}

impl Store {
    /// Begins a chat with a model, set as that model usually is. Gives back its number.
    /// Owner only, as everything about chats.
    pub fn chat_new(&self, ctx: &Ctx, new: &NewChat) -> Result<i64, CoreError> {
        self.new_chat(ctx, new, Some(new), None, None)
    }

    /// A window asked by number. Its list may be gone by the time it asks again.
    pub fn chat_new_from_list(
        &self,
        ctx: &Ctx,
        choice: u32,
        new: Option<&NewChat>,
        tuning: Option<&Tuning>,
    ) -> Result<i64, CoreError> {
        match tuning {
            Some(change) => self.new_chat(ctx, &(choice, change), new, tuning, None),
            // Keep the receipt of a request made before a window could send settings here.
            None => self.new_chat(ctx, &choice, new, None, None),
        }
    }

    /// The conversation is shared by the project page and Chats. Two windows
    /// choosing at once can never start two conversations for the same role.
    pub fn plan_chat(&self, ctx: &Ctx, project: i64) -> Result<Option<i64>, CoreError> {
        owner_only(ctx)?;
        self.read(|conn| match crate::orchestrator::active(conn, project)? {
            Some(role) => current_chat(conn, project, role.crew),
            None => Ok(None),
        })
    }

    pub fn lead_chat(
        &self,
        ctx: &Ctx,
        project: i64,
        crew: i64,
        choice: u32,
        new: Option<&NewChat>,
        tuning: &Tuning,
    ) -> Result<i64, CoreError> {
        self.new_chat(
            ctx,
            &(project, crew, choice, tuning),
            new,
            Some(tuning),
            Some((project, crew)),
        )
    }

    fn new_chat(
        &self,
        ctx: &Ctx,
        input: &impl serde::Serialize,
        new: Option<&NewChat>,
        change: Option<&Tuning>,
        lead: Option<(i64, i64)>,
    ) -> Result<i64, CoreError> {
        owner_only(ctx)?;
        let (_, in_copies, _) =
            crate::put_back::highest_known(self.dir(), &self.last_chat_in_copies, false);
        let op = if lead.is_some() {
            "chat_lead"
        } else {
            "chat_new"
        };
        self.write(ctx, op, input, |tx| {
            if let Some((project, crew)) = lead {
                if !crate::orchestrator::active(tx.conn, project)?
                    .is_some_and(|role| role.crew == crew)
                {
                    return Err(CoreError::Forbidden(
                        "The project’s orchestrator changed. Open the project and choose again."
                            .into(),
                    ));
                }
                if let Some(chat) = current_chat(tx.conn, project, crew)? {
                    let (place, name) = chosen(new)?;
                    change_model(tx, chat, place, name, change)?;
                    return Ok(chat);
                }
            }
            self.begin_chat(tx, in_copies, new, change, lead)
        })
    }

    pub(crate) fn begin_chat(
        &self,
        tx: &Tx,
        in_copies: i64,
        new: Option<&NewChat>,
        change: Option<&Tuning>,
        lead: Option<(i64, i64)>,
    ) -> Result<i64, CoreError> {
        let (place, name) = chosen(new)?;
        let model = model_name(name)?;
        let mut tuning = usual_of(tx.conn, place, &model)?;
        if let Some(change) = change {
            tuning = tuning.changed(change);
            never_by_itself(&tuning)?;
        }
        let tuning = as_text(&tuning)?;
        let (program, account, mac_model) = columns_of(place);
        let chat = next_chat(tx.conn, self.dir(), in_copies)?;
        tx.conn.execute(
            "INSERT INTO chats(id, program, account, mac_model, model, tuning, created_at, used_at)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
            params![chat, program, account, mac_model, model, tuning, tx.now],
        )?;
        if let Some((project, crew)) = lead {
            tx.conn.execute(
                "UPDATE chats SET lead_project = ?1, lead_crew = ?2 WHERE id = ?3",
                (project, crew, chat),
            )?;
        }
        said_of(tx, "chat.new", chat)?;
        Ok(chat)
    }

    /// Gives a chat a name. Without one it is called by its first words again.
    pub fn chat_rename(&self, ctx: &Ctx, chat: i64, name: &str) -> Result<(), CoreError> {
        owner_only(ctx)?;
        let name = name.trim();
        let checked = at_most(NAME, name, "The name of a chat", SHORTER)
            .and_then(|()| one_line(name, "The name of a chat"));
        self.write(ctx, "chat_rename", &(chat, name), |tx| {
            checked?;
            let was = writable(tx.conn, chat)?;
            let (name, named) = match name {
                "" => (first_words(tx.conn, chat)?, false),
                name => (name.to_owned(), true),
            };
            let sql = "SELECT named FROM chats WHERE id = ?1";
            let was_named: bool = tx.conn.query_row(sql, [chat], |r| r.get(0))?;
            if (was.row.name.as_str(), was_named) == (name.as_str(), named) {
                return Ok(());
            }
            tx.conn.execute(
                "UPDATE chats SET name = ?1, named = ?2 WHERE id = ?3",
                params![name, named, chat],
            )?;
            chat_search::name_row(tx.conn, chat, &name)?;
            said_of(tx, "chat.name", chat)
        })
    }

    /// Lets another model answer in a chat from now on. Another model has other settings,
    /// so the chat takes that one's usual ones. Whatever a program called its copy of the
    /// conversation is forgotten: whoever answers next begins with what was said so far.
    pub fn chat_set_model(
        &self,
        ctx: &Ctx,
        chat: i64,
        place: &ChatPlace,
        model: &str,
    ) -> Result<(), CoreError> {
        self.set_model(ctx, chat, &(chat, place, model), Ok((place, model)))
    }

    /// The receipt goes by the number in the window's list, as for a new chat.
    pub fn chat_set_model_from_list(
        &self,
        ctx: &Ctx,
        chat: i64,
        choice: u32,
        new: Option<&NewChat>,
    ) -> Result<(), CoreError> {
        self.set_model(ctx, chat, &(chat, choice), chosen(new))
    }

    /// A folder grant lives only in the runner. Commit the model, the line in the chat
    /// and any decision to stop asking together, after rechecking what the owner saw.
    pub fn switch_work_model(
        &self,
        ctx: &Ctx,
        seen: &crate::permissions::Switch,
        new: &NewChat,
        line: &str,
        suppress: bool,
    ) -> Result<Option<nonlinear_wire::Refresh>, CoreError> {
        owner_only(ctx)?;
        let chat = seen.chat;
        self.write(ctx, "chat_set_model", &(chat, new, suppress), |tx| {
            use crate::{handoff, permissions};
            let now =
                permissions::Switch::read(tx.conn, chat, seen.project, new, tx.permission_now)?;
            if now != *seen {
                return Err(CoreError::Invalid(
                    "This chat or its permissions changed. Check the chat and choose again.".into(),
                ));
            }
            if let Some(why) = permissions::switch_off(tx.conn, chat)? {
                return Err(CoreError::Invalid(why.into()));
            }
            // A handoff would close behind a message that still waits. It could then not be
            // asked again, and the next AI wouldn’t hear of it. So its AI gets all the words.
            let long = crate::chat_says::waiting_messages(tx.conn, chat)?.is_empty()
                && handoff::needs_handoff(tx.conn, chat)?;
            change_model(tx, chat, &new.place, &new.model, None)?;
            crate::chat_says::add_note(tx, chat, line)?;
            if suppress && seen.ask {
                crate::chat_context::set(
                    tx,
                    permissions::ASK_SWITCH,
                    &seen.setting,
                    &json!(false),
                )?;
            }
            long.then(|| handoff::begin(tx, chat, false)).transpose()
        })
    }

    fn set_model(
        &self,
        ctx: &Ctx,
        chat: i64,
        input: &impl serde::Serialize,
        selected: Result<(&ChatPlace, &str), CoreError>,
    ) -> Result<(), CoreError> {
        owner_only(ctx)?;
        self.write(ctx, "chat_set_model", input, |tx| {
            let (place, name) = selected?;
            change_model(tx, chat, place, name, None)
        })
    }

    /// Changes how the model of a chat thinks and answers, and what the owner tells it about
    /// the chat as a whole. It counts from the next message on. Only what is named changes:
    /// whoever asks may not know yet what somebody else set. `null` takes a setting back to
    /// its usual, and without instructions those stay.
    pub fn chat_tune(
        &self,
        ctx: &Ctx,
        chat: i64,
        change: &Tuning,
        instructions: Option<&str>,
    ) -> Result<(), CoreError> {
        owner_only(ctx)?;
        let checked = at_most(
            INSTRUCTIONS,
            instructions.unwrap_or_default(),
            "The instructions of a chat",
            "Make them shorter.",
        );
        let check = self.before_pause();
        self.write(ctx, "chat_tune", &(chat, change, instructions), |tx| {
            check()?;
            checked?;
            let was = writable(tx.conn, chat)?;
            let before = from_text(&was.tuning);
            let tuning = before.changed(change);
            let instructions = instructions.unwrap_or(&was.instructions);
            if before == tuning && was.instructions == instructions {
                return Ok(());
            }
            let text = as_text(&tuning)?;
            tx.conn.execute(
                "UPDATE chats SET tuning = ?1, instructions = ?2 WHERE id = ?3",
                params![text, instructions, chat],
            )?;
            said_of(tx, "chat.tune", chat)?;
            check()
        })
    }

    /// The chats, whichever was used last first: all of them, or those with these words
    /// in their name or in one message. What is in the trash is only counted. If words are
    /// given and none of them has a letter or a digit, nothing is found.
    pub fn chats(&self, find: &ChatFind) -> Result<ChatList, CoreError> {
        at_most(LINE, &find.words, "A search", "Look for fewer words.")?;
        at_once(find.limit as usize, "chats")?;
        let limit = if find.limit == 0 { LISTED } else { find.limit };
        self.read(|conn| {
            let typed = all_typed(&find.words);
            if typed.is_empty() && !find.words.trim().is_empty() {
                // Something was looked for, and none of it is a word. As every other search:
                // nothing is found, and not everything.
                return Ok(ChatList {
                    chats: Vec::new(),
                    total: find.after.is_none().then_some(0),
                    in_trash: find.after.is_none().then_some(0),
                });
            }
            if !typed.is_empty() {
                let Found {
                    chats,
                    in_trash,
                    total,
                } = chat_search::found(conn, &typed, limit, find.after)?;
                let one = format!("SELECT {SHOWN} FROM chats WHERE id = ?1");
                let mut one = conn.prepare(&one)?;
                let rows = chats.into_iter().map(|(chat, found)| {
                    let mut row = one.query_row([chat], row_of)?;
                    row.found = Some(found);
                    Ok(row)
                });
                let chats = rows.collect::<Result<_, CoreError>>()?;
                let counts = find.after.is_none().then_some((in_trash, total));
                return with_questions(conn, chats, counts);
            }
            let counts = if find.after.is_none() {
                Some(conn.query_row(
                    "SELECT count(trashed_at), count(*) - count(trashed_at)
                     FROM chats WHERE emptied_at IS NULL",
                    [],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )?)
            } else {
                None
            };
            let (used, id) = find.after.unwrap_or((i64::MAX, i64::MAX));
            let mut statement = conn.prepare(&listed())?;
            let chats = statement
                .query_map((limit, used, id), row_of)?
                .collect::<Result<_, _>>()?;
            with_questions(conn, chats, counts)
        })
    }

    /// A chat with the end of what was said in it: 50 messages at most, and fewer if they
    /// are long. With `before`, the number of a message, it is what came before that one.
    pub fn chat(&self, id: i64, before: Option<i64>) -> Result<ChatPage, CoreError> {
        self.read_chat(id, before, false)
    }

    /// The program continuing the conversation needs the earlier suggestions
    /// too, even when the reply held only a card.
    pub fn chat_for_model(&self, id: i64, before: Option<i64>) -> Result<ChatPage, CoreError> {
        self.read_chat(id, before, true)
    }

    fn read_chat(
        &self,
        id: i64,
        before: Option<i64>,
        for_model: bool,
    ) -> Result<ChatPage, CoreError> {
        self.read(|conn| {
            let mut chat = there(conn, id)?;
            if for_model {
                check_lead(conn, &chat.row)?;
            }
            let (mut said, more) = said_before(conn, id, before, for_model)?;
            if !for_model && chat.row.lead_project.is_some() {
                // A chat opened by link can be older than the list and its question older than this page.
                match crate::orchestrator::chat_project(conn, id) {
                    Ok(_) => {
                        let sql =
                            format!("SELECT 1 FROM chat_said WHERE chat_id = ?1 AND {OPEN_ASK}");
                        chat.row.has_open_ask = conn.prepare_cached(&sql)?.exists([id])?;
                    }
                    Err(CoreError::Forbidden(_)) => {}
                    Err(error) => return Err(error),
                }
                for one in &mut said {
                    if one.by == crate::SaidBy::Model
                        && let Some((prose, block)) = crate::plan_chat::block(&one.words)
                        && (one.ask.is_some()
                            || conn
                                .prepare_cached("SELECT 1 FROM chat_offers WHERE answer=?1")?
                                .exists([one.id])?
                            // The owner sees the limit notice in place of this list.
                            || one.state == crate::SaidState::Whole && serde_json::from_str(block)
                                .is_ok_and(|proposal| crate::offers::too_many(&proposal).is_some()))
                    {
                        one.words.truncate(prose.len());
                    }
                }
            }
            Ok(ChatPage {
                switches: None,
                switch_off: None,
                can_go_back: if !for_model
                    && crate::handoff::previous(conn, id)?.is_some_and(|old| {
                        old.is_some() || !matches!(chat.row.place, ChatPlace::Account { .. })
                    }) {
                    Some(true)
                } else {
                    None
                },
                refresh: if for_model {
                    None
                } else {
                    crate::handoff::pending(conn, id)?
                },
                boundary: if for_model {
                    None
                } else {
                    crate::handoff::boundary(conn, id)?
                },
                fill: if for_model {
                    None
                } else {
                    crate::fill::latest(conn, id)?
                },
                from: if for_model {
                    None
                } else {
                    crate::chat_points::from(conn, id)?
                },
                branches: if for_model {
                    Vec::new()
                } else {
                    crate::chat_points::branches(conn, id)?
                },
                chapters: if for_model {
                    Vec::new()
                } else {
                    crate::chat_points::chapters(conn, id)?
                },
                limit: None,
                limit_at: None,
                other_limits: Vec::new(),
                chat: chat.row,
                tuning: from_text(&chat.tuning),
                instructions: chat.instructions,
                said,
                more,
            })
        })
    }

    /// What the server needs of a chat to let its model answer.
    pub fn chat_to_run(&self, id: i64) -> Result<ChatToRun, CoreError> {
        self.chat_to_run_in(id, None)
    }

    pub fn chat_to_run_in(&self, id: i64, project: Option<i64>) -> Result<ChatToRun, CoreError> {
        self.read(|conn| {
            let chat = writable(conn, id)?;
            check_lead(conn, &chat.row)?;
            let context = ChatContext::read(conn, &chat.row, project)?;
            Ok(ChatToRun {
                fork: false,
                context,
                agent: crate::chat_context::agent(conn, &chat.row)?,
                project_chat: chat.row.lead_project,
                place: chat.row.place,
                model: chat.row.model,
                tuning: from_text(&chat.tuning),
                instructions: chat.instructions,
                their_id: chat.their_id.filter(|_| context == ChatContext::default()),
            })
        })
    }
}

/// The project picker and the chat picker change the same conversation.
fn change_model(
    tx: &Tx,
    chat: i64,
    place: &ChatPlace,
    name: &str,
    change: Option<&Tuning>,
) -> Result<(), CoreError> {
    let model = model_name(name)?;
    let was = writable(tx.conn, chat)?;
    let same = (&was.row.place, &was.row.model) == (place, &model);
    if same && change.is_none() {
        return Ok(());
    }
    let same_model = was.row.model == model
        && match (&was.row.place, place) {
            (ChatPlace::Account { program: one, .. }, ChatPlace::Account { program, .. }) => {
                one == program
            }
            (one, other) => one == other,
        };
    let mut tuning = if same_model {
        from_text(&was.tuning)
    } else {
        usual_of(tx.conn, place, &model)?
    };
    if let Some(change) = change {
        tuning = tuning.changed(change);
        never_by_itself(&tuning)?;
    }
    if same {
        if tuning != from_text(&was.tuning) {
            tx.conn.execute(
                "UPDATE chats SET tuning=?1 WHERE id=?2",
                (as_text(&tuning)?, chat),
            )?;
            said_of(tx, "chat.tune", chat)?;
        }
        return Ok(());
    }
    crate::handoff::cancel(tx, chat)?;
    tx.conn.execute(
        "UPDATE chat_said SET previous=NULL WHERE chat_id=?1 AND previous IS NOT NULL",
        [chat],
    )?;
    let tuning = as_text(&tuning)?;
    let (program, account, mac_model) = columns_of(place);
    tx.conn.execute(
        "UPDATE chats SET program = ?1, account = ?2, mac_model = ?3, model = ?4,
                     tuning = ?5, their_id = NULL, fill = NULL WHERE id = ?6",
        params![program, account, mac_model, model, tuning, chat],
    )?;
    said_of(tx, "chat.model", chat)
}

fn current_chat(conn: &Connection, project: i64, crew: i64) -> Result<Option<i64>, CoreError> {
    Ok(conn
        .query_row(
            "SELECT id FROM chats WHERE lead_project = ?1 AND lead_crew = ?2
         AND trashed_at IS NULL ORDER BY id DESC LIMIT 1",
            (project, crew),
            |row| row.get(0),
        )
        .optional()?)
}

/// An old chat stays readable after a change of role, including in Chats.
pub(crate) fn check_lead(conn: &Connection, row: &ChatRow) -> Result<(), CoreError> {
    if row.lead_project.is_some() {
        crate::orchestrator::chat_project(conn, row.id)?;
    }
    Ok(())
}

/// Two copies of the database can take turns with the same folders. Either
/// can have left a chat there since the other one was last used.
pub(crate) fn next_chat(conn: &Connection, dir: &Path, in_copies: i64) -> Result<i64, CoreError> {
    let mut last: i64 = conn.query_row(
        "SELECT max(coalesce(max(id), 0),
                    coalesce((SELECT seq FROM sqlite_sequence WHERE name = 'chats'), 0)) FROM chats",
        [],
        |row| row.get(0),
    )?;
    last = last.max(in_copies);
    let root = dir.join("chats");
    if let Some(found) = look(&root, &root)? {
        real_folder(dir, &root, &found)?;
        let failed = |_| cant_look(&root);
        for entry in fs::read_dir(&root).map_err(failed)? {
            let name = entry.map_err(failed)?.file_name();
            if let Some(name) = name.to_str()
                && let Ok(id) = name.parse::<i64>()
                && id > last
                && id.to_string() == name
            {
                last = id;
            }
        }
    }
    if last >= NUMBER_MOST as i64 {
        return Err(CoreError::Invalid(
            "There’s no number left for a new chat. Check the folder names in chats.".into(),
        ));
    }
    Ok(last + 1)
}

pub(crate) fn owner_only(ctx: &Ctx) -> Result<(), CoreError> {
    // Checked before every change, because a repeated request never reaches it.
    if ctx.actor == Actor::Owner {
        return Ok(());
    }
    Err(CoreError::Forbidden(
        "Only the owner can use chats. Agents can't access them.".into(),
    ))
}

/// A repeat can have no list. Only a new write needs this to succeed.
pub(crate) fn chosen(new: Option<&NewChat>) -> Result<(&ChatPlace, &str), CoreError> {
    let new = new.ok_or_else(|| CoreError::Invalid("Choose a model and try again.".into()))?;
    Ok((&new.place, &new.model))
}

/// The name of a model as it is kept.
pub(crate) fn model_name(given: &str) -> Result<String, CoreError> {
    let name = given.trim();
    at_most(MODEL, name, "The name of a model", SHORTER)?;
    if name.is_empty() {
        return Err(CoreError::Invalid("A chat needs a model.".into()));
    }
    one_line(name, "The name of a model")?;
    Ok(name.to_owned())
}

/// The history's line for what the owner did to a chat: its number, and nothing of it.
pub(crate) fn said_of(tx: &Tx, kind: &str, chat: i64) -> Result<(), CoreError> {
    tx.event(kind, None, Value::Null, json!({ "chat": chat }))
}

/// What a query has to give for `row_of`: what a list shows of a chat. How it is set and what
/// its instructions are isn't among that, so a list never reads them. Whoever opens a chat
/// gets them with it.
const SHOWN: &str =
    "id, name, program, account, mac_model, model, used_at, lead_project, lead_crew";

pub(crate) const OPEN_ASK: &str = "plan_question IS NOT NULL AND plan_reply IS NULL";

fn with_questions(
    conn: &Connection,
    mut chats: Vec<ChatRow>,
    counts: Option<(u32, i64)>,
) -> Result<ChatList, CoreError> {
    let ids: Vec<_> = chats
        .iter()
        .filter(|row| row.lead_project.is_some())
        .map(|row| row.id)
        .collect();
    if !ids.is_empty() {
        // Make the set of active roles once. Only read a history if a reply is possible.
        let sql = format!(
            "SELECT c.id FROM json_each(?1) ids JOIN chats c ON c.id = ids.value
             WHERE CASE WHEN (c.lead_project, c.lead_crew) IN ({})
             THEN EXISTS (SELECT 1 FROM chat_said WHERE chat_id = c.id AND {OPEN_ASK}) ELSE 0 END",
            crate::orchestrator::ACTIVE,
        );
        let asking = conn
            .prepare_cached(&sql)?
            .query_map([json!(ids).to_string()], |r| r.get::<_, i64>(0))?
            .collect::<Result<HashSet<_>, _>>()?;
        for row in &mut chats {
            row.has_open_ask = asking.contains(&row.id);
        }
    }
    let (in_trash, total) = counts.unzip();
    Ok(ChatList {
        chats,
        in_trash,
        total,
    })
}

/// The chats that aren't in the trash, whichever was used last first, `?1` of them at most.
/// An index has them in this order.
pub(crate) fn listed() -> String {
    format!(
        "SELECT {SHOWN} FROM chats WHERE trashed_at IS NULL
         AND (used_at, id) < (?2, ?3)
         ORDER BY used_at DESC, id DESC LIMIT ?1"
    )
}

/// What a list shows of a chat.
fn row_of(r: &Row) -> rusqlite::Result<ChatRow> {
    let program: Option<String> = r.get(2)?;
    let brought = program.as_deref() == Some("brought");
    let key = program
        .as_deref()
        .and_then(|s| s.strip_prefix("key:"))
        .and_then(|n| n.parse().ok());
    let program: Option<AiProgram> =
        program.and_then(|name| serde_json::from_value(Value::String(name)).ok());
    let place = match (program, r.get::<_, Option<i64>>(4)?) {
        _ if brought => ChatPlace::Brought {},
        _ if let Some(id) = key => ChatPlace::Key { id },
        (Some(program), _) => ChatPlace::Account {
            program,
            account: r.get(3)?,
        },
        // A program that this version doesn't know has no model here either.
        (None, model) => ChatPlace::Mac {
            model: model.unwrap_or_default(),
        },
    };
    let model: String = r.get(5)?;
    Ok(ChatRow {
        ai: crate::permissions::family(place, &model).map(str::to_owned),
        id: r.get(0)?,
        name: r.get(1)?,
        place,
        model,
        used_at: r.get(6)?,
        // Only the server knows more.
        state: ChatState::Quiet,
        work: None,
        found: None,
        lead_project: r.get(7)?,
        lead_crew: r.get(8)?,
        has_open_ask: false,
    })
}

/// A chat as it is kept.
pub(crate) struct Kept {
    pub row: ChatRow,
    /// As JSON.
    pub tuning: String,
    pub instructions: String,
    pub their_id: Option<String>,
    trashed: Option<Ms>,
    emptied: Option<Ms>,
}

impl Kept {
    fn read(r: &Row) -> rusqlite::Result<Kept> {
        Ok(Kept {
            row: row_of(r)?,
            tuning: r.get(9)?,
            instructions: r.get(10)?,
            their_id: r.get(11)?,
            trashed: r.get(12)?,
            emptied: r.get(13)?,
        })
    }
}

/// A chat by its number, wherever it is, but for one that was removed for good.
pub(crate) fn kept(conn: &Connection, id: i64) -> Result<Kept, CoreError> {
    let sql = format!(
        "SELECT {SHOWN}, tuning, instructions, their_id, trashed_at, emptied_at FROM chats WHERE id = ?1"
    );
    let found = conn.query_row(&sql, [id], Kept::read).optional()?;
    let chat =
        found.ok_or_else(|| CoreError::NotFound(format!("There is no chat number {id}.")))?;
    if chat.emptied.is_some() {
        return Err(CoreError::NotFound(format!(
            "Chat number {id} was permanently removed."
        )));
    }
    Ok(chat)
}

/// The same, and refused if it is in the trash: nothing begins there.
pub(crate) fn there(conn: &Connection, id: i64) -> Result<Kept, CoreError> {
    let chat = kept(conn, id)?;
    if chat.trashed.is_some() {
        return Err(CoreError::NotFound(format!(
            "Chat number {id} is in Trash."
        )));
    }
    Ok(chat)
}

pub(crate) fn writable(conn: &Connection, id: i64) -> Result<Kept, CoreError> {
    let chat = there(conn, id)?;
    if matches!(chat.row.place, ChatPlace::Brought {}) {
        return Err(read_only());
    }
    Ok(chat)
}

pub(crate) fn read_only() -> CoreError {
    CoreError::Invalid("This conversation is a copy. Start a new chat to go on.".into())
}

/// The program, the account and the model of this Mac, as a chat's row has them.
fn columns_of(place: &ChatPlace) -> (Option<String>, Option<i64>, Option<i64>) {
    match place {
        ChatPlace::Brought {} => unreachable!(),
        // A distinct program name keeps these chats out of every account, even in older readers.
        ChatPlace::Key { .. } => (Some(tuning_name(place)), None, None),
        ChatPlace::Account { account, .. } => (Some(tuning_name(place)), *account, None),
        ChatPlace::Mac { model } => (None, None, Some(*model)),
    }
}

/// The AI programs that keep a copy of their own of a chat: every one that ever said what it
/// calls the conversation, also if another model answers by now.
pub(crate) fn copy_with(conn: &Connection, chat: i64) -> Result<Vec<AiProgram>, CoreError> {
    let sql = "SELECT copies FROM chats WHERE id = ?1";
    let copies: Option<String> = conn.query_row(sql, [chat], |r| r.get(0)).optional()?;
    // One that this version doesn't know is left out, and the others are still said.
    let copies: Vec<Value> = serde_json::from_str(&copies.unwrap_or_default()).unwrap_or_default();
    let known = copies
        .into_iter()
        .filter_map(|name| serde_json::from_value(name).ok());
    Ok(known.collect())
}
