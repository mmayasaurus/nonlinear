//! A chat can use an agent’s preferences without borrowing its identity or account.
//! The native folder grant still bounds what a working chat may do.
use rusqlite::Connection;
use serde_json::{Value, json};

use crate::prefs::{pref, save_pref};
use crate::{
    AiProgram, ChatPlace, ChatRow, CoreError, Ctx, Ms, Store, Tx, store::newest_event, undo::Event,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct ChatContext {
    pub memory: bool,
    pub read_only: bool,
    pub rules: bool,
    pub ask: MemoryAsk,
}

/// In order of increasing caution, so a native grant can cap a later preference.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Default)]
pub enum MemoryAsk {
    Never,
    #[default]
    Follow,
    Always,
}

impl ChatContext {
    /// The host checks approval on each write. Only program settings affect resuming.
    pub fn same_start(self, other: Self) -> bool {
        Self {
            ask: other.ask,
            ..self
        } == other
    }

    pub(crate) fn read(
        conn: &Connection,
        row: &ChatRow,
        project: Option<i64>,
    ) -> Result<Self, CoreError> {
        let ChatPlace::Account {
            program: program @ (AiProgram::Claude | AiProgram::Codex),
            ..
        } = row.place
        else {
            return Ok(Self::default());
        };
        let works = project.is_some();
        let mode = if works { "work" } else { "talk" };
        let Some(scopes) = scopes(conn, row, project)? else {
            return Ok(Self::default());
        };
        let resolve = |field: &str| -> Result<String, CoreError> {
            Ok(nearest(conn, &scopes, mode, field)?
                .map(|value| value.as_str().unwrap_or("off").to_owned())
                .unwrap_or_else(|| first(mode, field).into()))
        };
        let memory = resolve("memory")?;
        let read_only = memory == "read" && (!works || program == AiProgram::Codex);
        let writes = works && memory == "app";
        Ok(Self {
            memory: writes || read_only,
            read_only,
            rules: resolve("rules")? == "app",
            ask: if writes && program == AiProgram::Claude {
                match resolve("ask")?.as_str() {
                    "follow" => MemoryAsk::Follow,
                    "never" => MemoryAsk::Never,
                    _ => MemoryAsk::Always,
                }
            } else {
                MemoryAsk::Follow
            },
        })
    }
}

type Scopes = [Option<String>; 4];

pub(crate) fn agent(conn: &Connection, row: &ChatRow) -> Result<Option<i64>, CoreError> {
    Ok(pref(conn, &format!("chat-context.agent.{}", row.id))?
        .and_then(|id| id.as_i64())
        .or(row.lead_crew)
        .filter(|&id| id != 0))
}

pub(crate) fn scopes(
    conn: &Connection,
    row: &ChatRow,
    project: Option<i64>,
) -> Result<Option<Scopes>, CoreError> {
    let agent = agent(conn, row)?;
    // Losing a stricter agent must not uncover a wider grant.
    for (scope, id) in [("agent", agent), ("project", project)] {
        if let Some(id) = id
            && !active(conn, scope, id)?
        {
            return Ok(None);
        }
    }
    let scopes = [
        Some(format!("chat.{}", row.id)),
        agent.map(|id| format!("agent.{id}")),
        project.map(|id| format!("project.{id}")),
        Some("all".to_owned()),
    ];
    Ok(Some(scopes))
}

pub(crate) fn nearest(
    conn: &Connection,
    scopes: &Scopes,
    mode: &str,
    field: &str,
) -> Result<Option<Value>, CoreError> {
    for scope in scopes.iter().flatten() {
        let key = format!("chat-context.{mode}.{field}.{scope}");
        if let Some(value) = pref(conn, &key)?
            && value != "above"
            && (mode != "long" || !value.is_null())
        {
            return Ok(Some(value));
        }
    }
    Ok(None)
}

fn first(mode: &str, field: &str) -> &'static str {
    if field == "ask" {
        "follow"
    } else if mode == "work" {
        "app"
    } else {
        "off"
    }
}

fn active(conn: &Connection, scope: &str, id: i64) -> rusqlite::Result<bool> {
    let sql = match scope {
        "agent" => "SELECT 1 FROM crew WHERE id=?1 AND trashed_at IS NULL",
        "project" => {
            "SELECT 1 FROM projects JOIN teams ON teams.id=projects.team_id
            WHERE projects.id=?1 AND projects.trashed_at IS NULL AND teams.trashed_at IS NULL"
        }
        "chat" => "SELECT 1 FROM chats WHERE id=?1 AND trashed_at IS NULL",
        _ => return Ok(false),
    };
    conn.prepare_cached(sql)?.exists([id])
}

impl Store {
    pub fn set_chat_context(
        &self,
        ctx: &Ctx,
        key: &str,
        from: &Value,
        to: &Value,
    ) -> Result<Vec<i64>, CoreError> {
        crate::chats::owner_only(ctx)?;
        self.write(ctx, "set_chat_context", &(key, from, to), |tx| {
            if !set(tx, key, from, to)? {
                return Ok(Vec::new());
            }
            Ok(vec![newest_event(tx.conn)?])
        })
    }
}

fn valid(conn: &Connection, key: &str, to: &Value) -> rusqlite::Result<bool> {
    let live = |level, n: &str| match n.parse::<i64>() {
        Ok(id) if id > 0 && id.to_string() == n => active(conn, level, id),
        _ => Ok(false),
    };
    let parts: Vec<_> = key.split('.').collect();
    match parts.as_slice() {
        ["chat-context", "agent", chat] => Ok(live("chat", chat)?
            && match to.as_i64() {
                Some(0) => true,
                Some(id) => active(conn, "agent", id)?,
                None => to.is_null(),
            }),
        [
            "chat-context",
            mode @ ("work" | "talk" | "long"),
            field,
            scope @ ..,
        ] => {
            if !matches!(
                (*mode, *field),
                ("long", "at") | ("work" | "talk", "memory" | "rules") | ("work", "ask")
            ) {
                return Ok(false);
            }
            let all = scope == ["all"];
            if !all {
                let [level, id] = scope else { return Ok(false) };
                if (*mode == "talk" && *level == "project") || !live(level, id)? {
                    return Ok(false);
                }
            }
            Ok(to.is_null()
                || (!all && to == "above")
                || match *field {
                    "at" => crate::fill::valid(to),
                    "memory" => to == "off" || to == "read" || (*mode == "work" && to == "app"),
                    "rules" => to == "off" || to == "app",
                    "ask" => {
                        *mode == "work"
                            && matches!(to.as_str(), Some("always" | "never" | "follow"))
                    }
                    _ => false,
                })
        }
        _ => Ok(false),
    }
}

fn set(tx: &Tx, key: &str, from: &Value, to: &Value) -> Result<bool, CoreError> {
    if !valid(tx.conn, key, to)? {
        return Err(CoreError::Invalid(
            "This setting is no longer available. Open the chat settings again.".into(),
        ));
    }
    let now = pref(tx.conn, key)?.unwrap_or(Value::Null);
    if &now == to {
        return Ok(false);
    }
    let side = |value: &Value| json!({"key":key, "value":value});
    if &now != from {
        return Err(CoreError::Invalid(format!(
            "Another window changed this setting to “{}”. You chose “{}”. Review both and choose again.",
            describe(&side(&now)),
            describe(&side(to))
        )));
    }
    save_pref(tx.conn, tx.now, key, &to.to_string())?;
    tx.event("owner.chat_context", None, side(from), side(to))?;
    Ok(true)
}

pub(crate) fn describe(side: &Value) -> String {
    let parts: Vec<_> = side["key"]
        .as_str()
        .unwrap_or_default()
        .split('.')
        .collect();
    let value = &side["value"];
    if let ["chat-context", "agent", chat] = parts.as_slice() {
        let source = match value.as_i64() {
            Some(id) if id > 0 => format!("Agent {id}"),
            Some(_) => "No agent".into(),
            None => "Default".into(),
        };
        return format!("Chat {chat} · {source}");
    }
    let [_, mode, field, scope @ ..] = parts.as_slice() else {
        return "Chat settings".into();
    };
    let label = match *field {
        "memory" => "Memory",
        "rules" => "Rule files",
        _ => "Ask before saving memories",
    };
    let who = match scope {
        ["chat", id] => format!("Chat {id}"),
        ["project", id] => format!("Project {id}"),
        ["agent", id] => format!("Agent {id}"),
        _ => "All agents".into(),
    };
    let fallback = if scope == ["all"] {
        first(mode, field)
    } else {
        "above"
    };
    if *mode == "long" {
        let choice = crate::fill::describe(value, scope == ["all"]);
        return format!("When a conversation gets long · {who} · {choice}");
    }
    let choice = match value.as_str().unwrap_or(fallback) {
        "app" => "As in its own app",
        "read" => "Read only",
        "off" => "Off",
        "always" => "Always",
        "never" => "Never",
        "follow" => "Follow chat permissions",
        _ => "Default",
    };
    let kind = if *mode == "work" {
        "Work in a project"
    } else {
        "Just talk"
    };
    format!("{label} · {kind} · {who} · {choice}")
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let key = event.after["key"].as_str().unwrap_or_default();
    if !set(tx, key, &event.after["value"], &event.before["value"])? {
        return Err(CoreError::Invalid(
            "This setting already has its previous value.".into(),
        ));
    }
    Ok("Restored your previous chat setting.".into())
}

/// Like folder access, a personal or project exception ends when it goes to Trash.
pub(crate) fn revoke(tx: &Tx, scope: &str, id: i64) -> rusqlite::Result<()> {
    for (mode, field) in [
        ("work", "memory"),
        ("work", "rules"),
        ("work", "ask"),
        ("talk", "memory"),
        ("talk", "rules"),
    ] {
        let key = format!("chat-context.{mode}.{field}.{scope}.{id}");
        let value = if field == "ask" {
            "\"always\""
        } else {
            "\"off\""
        };
        tx.conn.execute("UPDATE prefs SET value=?2, updated_at=?3 WHERE key=?1 AND value NOT IN ('\"above\"', ?2)", (key, value, tx.now))?;
    }
    Ok(())
}

// Restoring an old copy cannot tell us what was switched off since it was made.
// Keep Default at the narrower levels and close every explicit grant.
pub(crate) fn pause(conn: &Connection, now: Ms) -> rusqlite::Result<()> {
    conn.execute("UPDATE prefs SET value=CASE WHEN key GLOB 'chat-context.work.ask.*' THEN '\"always\"' ELSE '\"off\"' END, updated_at=?1
        WHERE (key GLOB 'chat-context.work.*' OR key GLOB 'chat-context.talk.*') AND value<>'\"above\"'", [now])?;
    for field in ["memory", "rules", "ask"] {
        let value = if field == "ask" {
            "\"always\""
        } else {
            "\"off\""
        };
        save_pref(conn, now, &format!("chat-context.work.{field}.all"), value)?;
    }
    Ok(())
}
