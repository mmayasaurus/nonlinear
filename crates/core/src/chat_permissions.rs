//! Permissions use the same levels, owner-only writes, history and Undo as memory.
//! No choice grants access to a folder. That is always a separate decision on the Mac.
use super::{Levels, set};
use crate::{
    CoreError, Ms, Store, Tx,
    prefs::save_pref,
    store::newest_event,
    undo::Event,
    undo_rules::{Way, verdict_on},
};
use nonlinear_wire::{AiProgram, ChatPlace};
use rusqlite::Connection;
use serde_json::{Value, json};
use std::collections::BTreeMap;

pub const PREFIX: &str = "chat-context.work.permission.";
pub const ASK_SWITCH: &str = "chat-context.ask-switch";
/// Between a project and a kind of AI in the name of a setting. In the finished program one text stands
/// right behind another: without the line ends, `check-addresses.sh` reads a website such as "Some.ai".
pub(crate) const BY_AI: &str = concat!("\n", ".ai.", "\n").trim_ascii();
pub const APPLY: &str = "chat-context.work.permission.apply";
pub(super) const MATCH: &str = "chat-context.match";
const ALL: &str = "chat-context.work.permission.all";

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord)]
pub enum Permission {
    #[default]
    Ask,
    Risky,
    Go,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Decision {
    pub mode: Permission,
    pub source: String,
    pub until: Option<Ms>,
    pub expired: bool,
}

impl Decision {
    pub fn description(&self) -> String {
        match (self.mode, self.until) {
            (Permission::Go, Some(until)) => describe(ALL, &json!(until)),
            (Permission::Go, None) => describe(ALL, &json!("go")),
            _ => self.mode.label().into(),
        }
    }
}

impl Permission {
    pub fn label(self) -> &'static str {
        match self {
            Self::Ask => "Ask me before anything",
            Self::Risky => "Ask me for the risky things",
            Self::Go => "Go ahead",
        }
    }

    pub(super) fn of(value: &Value) -> Self {
        if value.is_i64() {
            return Self::Go;
        }
        match value.as_str() {
            Some("go") => Self::Go,
            Some("risky") => Self::Risky,
            _ => Self::Ask,
        }
    }
}

// The same family can arrive through several accounts and model catalogs.
// Only our own labels can become settings, never words supplied by a provider.
const FAMILIES: &[(&str, &[&str])] = &[
    ("Claude", &["claude", "anthropic"]),
    (
        "ChatGPT",
        &["gpt", "chatgpt", "codex", "o1", "o3", "o4", "openai"],
    ),
    ("Gemini", &["gemini", "gemma", "google"]),
    ("Kimi", &["kimi", "moonshot", "moonshotai"]),
    ("DeepSeek", &["deepseek", "deepseek-ai"]),
    ("Grok", &["grok", "xai", "x-ai"]),
    ("Muse", &["muse", "llama", "meta", "meta-llama"]),
    ("GLM", &["glm", "zai", "z-ai"]),
    ("Qwen", &["qwen"]),
    ("Mistral", &["mistral", "mixtral", "mistralai"]),
    ("Local models", &[]),
];

pub fn family(place: ChatPlace, model: &str) -> Option<&'static str> {
    match place {
        ChatPlace::Mac { .. } => return Some("Local models"),
        ChatPlace::Brought {} => return None,
        _ => (),
    }
    if let Some(name) = named(model) {
        return Some(name);
    }
    match place {
        ChatPlace::Account {
            program: AiProgram::Codex,
            ..
        } => Some("ChatGPT"),
        ChatPlace::Account { program, .. } if program != AiProgram::Other => {
            Some(program.facts().family)
        }
        _ => None,
    }
}

/// Whose model this is, by its name or by the family of an agent. Nothing if neither says it.
/// A model on this Mac has a maker too, although it has its own group in the settings.
pub(crate) fn maker(name: &str) -> Option<&'static str> {
    named(&name.replace(' ', "-"))
}

fn named(model: &str) -> Option<&'static str> {
    for word in model.rsplit('/') {
        let lower = word.to_ascii_lowercase();
        for &(name, prefixes) in FAMILIES {
            if prefixes.iter().any(|prefix| {
                lower.strip_prefix(prefix).is_some_and(|rest| {
                    rest.is_empty()
                        || rest.starts_with(['-', '.', ':', '_'])
                        || rest.starts_with(|c: char| c.is_ascii_digit())
                })
            }) {
                return Some(name);
            }
        }
    }
    None
}

pub(super) fn known(ai: &str) -> bool {
    FAMILIES.iter().any(|&(name, _)| name == ai)
}

pub(super) fn match_label(value: &Value) -> &'static str {
    match value.as_str() {
        Some("project") => "Use the project’s setting",
        Some("ai") => "Use the AI’s setting",
        _ => "Use the stricter one",
    }
}

pub(crate) fn revoke(tx: &Tx, scope: &str, id: i64) -> rusqlite::Result<()> {
    tx.conn.execute(
        "UPDATE prefs SET value='\"ask\"', updated_at=?2 WHERE key=?1 AND value <> '\"above\"'",
        (format!("{PREFIX}{scope}.{id}"), tx.now),
    )?;
    if scope == "project" {
        tx.conn.execute(
            "UPDATE prefs SET value='\"ask\"', updated_at=?2 WHERE key GLOB ?1 AND value <> '\"above\"'",
            (format!("{PREFIX}project.{id}{BY_AI}*"), tx.now),
        )?;
    }
    Ok(())
}

pub(super) fn check_time(from: &Value, value: &Value, now: Ms) -> Result<(), CoreError> {
    if value == "risky" && from.as_i64().is_some_and(|end| end <= now) {
        return Err(CoreError::Invalid(
            "Go ahead ended. Review the current permissions and choose again.".into(),
        ));
    }
    if value.as_number().is_some_and(|n| {
        n.as_i64()
            .is_none_or(|end| end > jiff::Timestamp::MAX.as_millisecond())
    }) {
        return Err(CoreError::Invalid(
            "That’s too far ahead. Choose a time on or before 30 December 9999 at 22:00 UTC."
                .into(),
        ));
    }
    Ok(())
}

pub(super) fn valid(value: &Value) -> bool {
    matches!(value.as_str(), Some("ask" | "risky" | "go" | "expired"))
        || value
            .as_i64()
            .is_some_and(|ms| ms > 0 && jiff::Timestamp::from_millisecond(ms).is_ok())
}

pub(super) fn describe(key: &str, value: &Value) -> String {
    if let Some(until) = value
        .as_i64()
        .and_then(|ms| jiff::Timestamp::from_millisecond(ms).ok())
    {
        let at = until.to_zoned_datetime(jiff::tz::TimeZone::system());
        return format!("Go ahead until {}", at.strftime("%-d %B %Y at %H:%M:%S"));
    }
    if value == "go" {
        return "Go ahead · Always".into();
    }
    if value == "expired" {
        return "Go ahead ended · Ask me before anything".into();
    }
    if key != ALL && (value.is_null() || value == "above") {
        "Default".into()
    } else {
        Permission::of(value).label().into()
    }
}

pub(super) fn apply(tx: &Tx, from: &Value, to: &Value) -> Result<Vec<i64>, CoreError> {
    let saved = settings(tx.conn)?;
    if &saved != from || &saved[ALL] != to {
        return Err(CoreError::Invalid(
            "Permissions changed in another window. Review the list and try again.".into(),
        ));
    }
    let mut events = Vec::new();
    for (key, value) in saved.as_object().into_iter().flatten() {
        if key != ALL && set(tx, key, value, &Value::Null)? {
            events.push(newest_event(tx.conn)?);
        }
    }
    Ok(events)
}

fn settings(conn: &Connection) -> Result<Value, CoreError> {
    let mut stmt = conn.prepare_cached("SELECT key, value FROM prefs WHERE key GLOB 'chat-context.work.permission.*' AND value <> '\"above\"'")?;
    let mut saved = json!({});
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let key: String = row.get(0)?;
        if super::valid(conn, &key, &Value::Null)? {
            saved[key] = serde_json::from_str(&row.get::<_, String>(1)?)?;
        }
    }
    if saved
        .as_object()
        .is_none_or(|entries| entries.keys().all(|key| key == ALL))
    {
        return Err(CoreError::Invalid(
            "There are no exceptions to replace.".into(),
        ));
    }
    Ok(saved)
}

fn name(conn: &Connection, scope: &str) -> Result<String, CoreError> {
    let Some((kind, id)) = scope.split_once('.') else {
        return Ok("All chats".into());
    };
    if kind == "ai" && known(id) {
        return Ok(id.into());
    }
    let (id, ai) = id.split_once(BY_AI).map_or((id, ""), |(id, ai)| (id, ai));
    let sql = match kind {
        "chat" => "SELECT name FROM chats WHERE id=?1",
        "project" => "SELECT name FROM projects WHERE id=?1",
        "team" => "SELECT name FROM teams WHERE id=?1",
        "agent" => "SELECT name FROM crew WHERE id=?1",
        _ => return Ok(scope.into()),
    };
    let title: String = conn.query_row(sql, [id], |r| r.get(0))?;
    let title: String = title.chars().flat_map(|c| c.escape_debug()).collect();
    Ok(if ai.is_empty() {
        format!("{kind} {id} · {title}")
    } else {
        format!("{kind} {id} · {title} · {ai}")
    })
}

fn question(
    conn: &Connection,
    key: &str,
    from: &Value,
    to: &Value,
    now: Ms,
) -> Result<Option<String>, CoreError> {
    if key == ASK_SWITCH {
        return Ok((to == false && from != to).then(|| {
            "Stop asking before you switch AIs or accounts? The new AI or account will receive the conversation and have access to the project folder according to its permissions. This applies to all project chats on this Mac.".into()
        }));
    }
    if key.starts_with(PREFIX) {
        check_time(from, to, now)?;
    }
    if (key.starts_with(PREFIX) || key == MATCH) && key != APPLY && !super::valid(conn, key, to)? {
        return Err(CoreError::Invalid(
            "This setting isn’t available. Open Permissions and choose again.".into(),
        ));
    }
    if key == MATCH {
        return Ok((from != to && (to == "ai" || to == "project")).then(|| format!(
            "{}\nAgents may get more access when the AI’s permissions differ from the project’s or team’s. This choice also applies to memory and rule files.", match_label(to)
        )));
    }
    if key.starts_with("chat-context.agent.")
        && from != to
        && conn
            .prepare_cached(
                "SELECT 1 FROM prefs WHERE key GLOB 'chat-context.work.permission.*'
                 AND (value IN ('\"go\"','\"risky\"') OR CAST(value AS INTEGER)>?1)",
            )?
            .exists([now])?
    {
        return Ok(Some(format!(
            "Switching agents in chat {} may give the new agent more access. Check its permissions first.",
            key.trim_start_matches("chat-context.agent.")
        )));
    }
    let Some(scope) = key.strip_prefix(PREFIX) else {
        return Ok(None);
    };
    if key == APPLY {
        let saved = settings(conn)?;
        if &saved != from || &saved[ALL] != to {
            return Err(CoreError::Invalid(
                "Permissions changed. Review the list and try again.".into(),
            ));
        }
        let mut lines = Vec::new();
        for (k, value) in saved.as_object().into_iter().flatten() {
            if k != ALL {
                lines.push(format!(
                    "{} · {}",
                    name(conn, &k[PREFIX.len()..])?,
                    describe(k, value)
                ));
            }
        }
        return Ok(Some(format!(
            "Apply “{}” to all chats and projects, including new ones?\n\nSettings this will replace ({})\n{}",
            describe(ALL, to),
            lines.len(),
            lines.join("\n")
        )));
    }
    if from == to
        || to == "ask"
        || to == "expired"
        || (now != Ms::MAX && to.as_i64().is_some_and(|until| until <= now))
        || (key == ALL && to.is_null())
        || from == "go"
        || (from.as_i64().is_some_and(|at| at > now)
            && (to == "risky" || to.as_i64().is_some_and(|end| Some(end) <= from.as_i64())))
    {
        return Ok(None);
    }
    Ok(Some(format!(
        "{}\n{} → {}",
        name(conn, scope)?,
        describe(key, from),
        describe(key, to)
    )))
}

// The wall clock can jump forward (including while closed), but moving it
// back must never add time. Count sleep too. A large jump back stays latched
// until the transaction ending every timed grant has actually committed.
pub(crate) struct GrantClock {
    latest: Ms,
    elapsed: Ms,
    rolled_back: bool,
}

impl GrantClock {
    pub(crate) fn new(clock: &dyn crate::Clock, last: Option<Ms>) -> Self {
        let now = clock.now();
        Self {
            latest: last.unwrap_or(now).max(now),
            elapsed: clock.elapsed().1,
            rolled_back: last
                .is_some_and(|tick| tick.saturating_sub(now) > crate::clock::SMALL_CORRECTION),
        }
    }
}

impl Store {
    pub(crate) fn permission_now(&self) -> Ms {
        let mut clock = self
            .permission_clock
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let elapsed = self.elapsed().1;
        let now = self.now();
        let passed = elapsed.saturating_sub(clock.elapsed).max(0);
        clock.latest = clock.latest.saturating_add(passed).max(now);
        clock.elapsed = elapsed;
        if clock.latest.saturating_sub(now) > crate::clock::SMALL_CORRECTION {
            clock.rolled_back = true;
        }
        if clock.rolled_back {
            Ms::MAX
        } else {
            clock.latest
        }
    }

    /// A clock rollback ends all timed grants. Wait for their expiry to commit
    /// before starting another chat program.
    pub fn permission_clock_ready(&self) -> bool {
        self.permission_now() != Ms::MAX
    }

    pub(crate) fn expiry_saved(&self, cutoff: Ms) {
        if cutoff == Ms::MAX {
            *self
                .permission_clock
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner) =
                GrantClock::new(self.clock().as_ref(), None);
        }
    }

    pub fn permission_question(
        &self,
        key: &str,
        from: &Value,
        to: &Value,
    ) -> Result<Option<String>, CoreError> {
        self.read(|conn| question(conn, key, from, to, self.permission_now()))
    }

    // An Undo that would restore more access needs the same protected question.
    pub fn permission_undo_question(&self, event: i64) -> Result<Option<String>, CoreError> {
        self.read(|conn| {
            let mut lines = Vec::new();
            if let Ok(verdict) = verdict_on(conn, event)? {
                for (id, way) in verdict.ways {
                    if way == Way::ChatContext {
                        let event = Event::read(conn, id)?;
                        let key = event.after["key"].as_str().unwrap_or_default();
                        if let Some(line) = question(
                            conn,
                            key,
                            &event.after["value"],
                            &event.before["value"],
                            self.permission_now(),
                        )? {
                            lines.push(line);
                        }
                    }
                }
            }
            Ok((!lines.is_empty()).then(|| lines.join("\n")))
        })
    }

    pub fn chat_permission(&self, chat: i64, project: i64) -> Result<Decision, CoreError> {
        self.read(|conn| {
            let row = crate::chats::writable(conn, chat)?.row;
            let levels = Levels::read(conn, &row, Some(project), &[PREFIX])?;
            Ok(levels.decision(self.permission_now()))
        })
    }

    /// The server has already read these rows and knows their live work folders.
    pub fn chat_permissions(
        &self,
        chats: &[(&crate::ChatRow, i64)],
    ) -> Result<BTreeMap<i64, Decision>, CoreError> {
        if chats.is_empty() {
            return Ok(BTreeMap::new());
        }
        self.read(|conn| {
            let levels = Levels::listed(
                conn,
                chats.iter().map(|&(row, project)| (row, Some(project))),
                &[PREFIX],
            )?;
            let now = self.permission_now();
            Ok(levels
                .into_iter()
                .map(|(id, one)| (id, one.decision(now)))
                .collect())
        })
    }
}

impl Levels {
    fn decision(&self, now: Ms) -> Decision {
        if let Some(source) = self.unavailable {
            return Decision {
                source: source.into(),
                ..Decision::default()
            };
        }
        let (scope, value) = self.resolve("work", "permission", now);
        Decision {
            mode: Permission::of(&value),
            until: value.as_i64(),
            expired: value == "expired",
            source: self.names[&scope].clone(),
        }
    }
}

// Saved by the same clock as snoozes. Readers also compare the deadline, so neither
// sleep nor a delayed clock tick grants another step. An expired Ask beats a tie-break.
pub(crate) fn expire(tx: &Tx) -> Result<(), CoreError> {
    let mut q = tx.conn.prepare_cached(
        "SELECT key, value FROM prefs WHERE key GLOB 'chat-context.work.permission.*'
         AND value GLOB '[0-9]*' AND CAST(value AS INTEGER)<=?1",
    )?;
    let due = q
        .query_map([tx.permission_now], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    for (key, value) in due {
        let Ok(until) = value.parse::<Ms>() else {
            continue;
        };
        save_pref(tx.conn, tx.now, &key, "\"expired\"")?;
        tx.event(
            "owner.chat_context",
            None,
            json!({"key":key, "value":until}),
            json!({"key":key, "value":"expired"}),
        )?;
    }
    Ok(())
}

/// Everything a switch depends on, read again in the transaction after the Mac answers.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Switch {
    pub decision: Decision,
    pub context: crate::ChatContext,
    pub account: String,
    pub ask: bool,
    pub same: bool,
    pub(crate) setting: Value,
    pub(crate) project: i64,
    pub(crate) chat: i64,
    was: crate::NewChat,
    last: i64,
}

pub(crate) fn switch_off(conn: &Connection, chat: i64) -> Result<Option<&'static str>, CoreError> {
    if !crate::handoff::between_replies(conn, chat)? {
        return Ok(Some(
            "Wait for the reply to finish or answer the open question before switching.",
        ));
    }
    // Another switch ends the handoff of the one before it.
    if crate::handoff::pending(conn, chat)?.is_some_and(|job| {
        job.stage != nonlinear_wire::RefreshStage::Waiting && !crate::handoff::of_a_switch(&job)
    }) {
        return Ok(Some("Finish the context refresh before switching."));
    }
    Ok(None)
}

impl Switch {
    pub(crate) fn read(
        conn: &Connection,
        chat: i64,
        project: i64,
        new: &crate::NewChat,
        now: Ms,
    ) -> Result<Self, CoreError> {
        let mut row = crate::chats::writable(conn, chat)?.row;
        crate::chats::check_lead(conn, &row)?;
        let was = crate::NewChat {
            place: row.place,
            model: row.model,
        };
        let ai = family(new.place, &new.model);
        let same = was.place == new.place && ai.is_some() && ai == row.ai.as_deref();
        row.place = new.place;
        row.model = new.model.clone();
        row.ai = ai.map(str::to_owned);
        let account = match new.place {
            ChatPlace::Account { program, account } => {
                crate::accounts::find(
                    conn,
                    crate::WhichAccount {
                        program,
                        id: account,
                    },
                )?
                .label
            }
            _ => {
                return Err(CoreError::Invalid(
                    "This model can’t work in a folder. Choose Just talk first.".into(),
                ));
            }
        };
        let setting = crate::prefs::pref(conn, ASK_SWITCH)?.unwrap_or(Value::Null);
        Ok(Self {
            decision: Levels::read(conn, &row, Some(project), &[PREFIX])?.decision(now),
            context: crate::ChatContext::read(conn, &row, Some(project))?,
            account,
            ask: !same && setting != false,
            same,
            setting,
            project,
            chat,
            was,
            last: crate::handoff::last(conn, chat)?,
        })
    }
}

impl Store {
    pub fn switch_off(&self, chat: i64) -> Result<Option<&'static str>, CoreError> {
        self.read(|conn| switch_off(conn, chat))
    }

    pub fn switch_rights(
        &self,
        chat: i64,
        project: i64,
        new: &crate::NewChat,
    ) -> Result<Switch, CoreError> {
        self.read(|c| Switch::read(c, chat, project, new, self.permission_now()))
    }
}
