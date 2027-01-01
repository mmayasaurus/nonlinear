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

pub const PREFIX: &str = "chat-context.work.permission.";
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
            (format!("{PREFIX}project.{id}.ai.*"), tx.now),
        )?;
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
        if key != ALL
            && super::valid(tx.conn, key, &Value::Null)?
            && set(tx, key, value, &Value::Null)?
        {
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
        saved[key] = serde_json::from_str(&row.get::<_, String>(1)?)?;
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
    let (id, ai) = id.split_once(".ai.").map_or((id, ""), |(id, ai)| (id, ai));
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
    if (key.starts_with(PREFIX) || key == MATCH) && key != APPLY && !super::valid(conn, key, to)? {
        return Err(CoreError::Invalid(
            "This setting isn’t available. Open Permissions and choose again.".into(),
        ));
    }
    if key == MATCH {
        return Ok((from != to && (to == "ai" || to == "project")).then(|| format!(
            "{}\nThis can give agents more access when a project or team and an AI disagree. It also applies to memory and rule files.", match_label(to)
        )));
    }
    if key.starts_with("chat-context.agent.") && from != to && conn.prepare_cached(
        "SELECT 1 FROM prefs WHERE key GLOB 'chat-context.work.permission.*' AND value NOT IN ('\"ask\"','\"above\"')"
    )?.exists([])? {
        return Ok(Some(format!("Changing the agent for chat {} can give it more access. Check the agent’s permissions first.", key.trim_start_matches("chat-context.agent."))));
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
            if k != ALL && super::valid(conn, k, &Value::Null)? {
                lines.push(format!(
                    "{} · {}",
                    name(conn, &k[PREFIX.len()..])?,
                    describe(k, value)
                ));
            }
        }
        return Ok(Some(format!(
            "Apply “{}” to all chats, including new chats and projects?\n\nSettings to replace ({})\n{}",
            describe(ALL, to),
            lines.len(),
            lines.join("\n")
        )));
    }
    if from == to
        || to == "ask"
        || to == "expired"
        || to.as_i64().is_some_and(|until| until <= now)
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

impl Store {
    pub fn permission_question(
        &self,
        key: &str,
        from: &Value,
        to: &Value,
    ) -> Result<Option<String>, CoreError> {
        self.read(|conn| question(conn, key, from, to, self.now()))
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
                            self.now(),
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
            let Some(levels) = Levels::read(conn, &row, Some(project))? else {
                return Ok(Decision {
                    source: "Unavailable".into(),
                    ..Decision::default()
                });
            };
            let (scope, value) = levels.resolve(conn, "work", "permission", self.now())?;
            Ok(Decision {
                mode: Permission::of(&value),
                until: value.as_i64(),
                expired: value == "expired",
                source: match scope.split_once('.') {
                    Some(("chat", _)) => "This chat".into(),
                    Some(("project", id)) => id.split_once(".ai.").map_or_else(
                        || "This project".into(),
                        |(_, ai)| format!("{ai} in this project"),
                    ),
                    Some(("ai", ai)) => format!("set for {ai}"),
                    _ => name(conn, &scope)?,
                },
            })
        })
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
        .query_map([tx.now], |r| {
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
