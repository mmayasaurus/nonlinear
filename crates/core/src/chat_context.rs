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

#[path = "chat_permissions.rs"]
pub mod permissions;

pub(crate) struct Levels {
    chat: i64,
    agent: Option<i64>,
    project: Option<i64>,
    ai: Option<String>,
}

// Lower means stricter. A timed grant ends before a permanent one.
fn rank(value: &Value) -> (u8, i64) {
    match value.as_str() {
        Some("expired") => (0, 0),
        Some("ask" | "off" | "always") => (1, 0),
        Some("risky" | "read" | "follow") => (2, 0),
        _ => (3, value.as_i64().unwrap_or(i64::MAX)),
    }
}

impl Levels {
    pub(crate) fn read(
        conn: &Connection,
        row: &ChatRow,
        project: Option<i64>,
    ) -> Result<Option<Self>, CoreError> {
        let agent = agent(conn, row)?;
        // Losing a stricter agent must not uncover a wider grant.
        for (scope, id) in [("agent", agent), ("project", project)] {
            if let Some(id) = id
                && !active(conn, scope, id)?
            {
                return Ok(None);
            }
        }

        Ok(Some(Self {
            chat: row.id,
            agent,
            project,
            ai: row.ai.clone(),
        }))
    }

    pub(crate) fn resolve(
        &self,
        conn: &Connection,
        mode: &str,
        field: &str,
        now: Ms,
    ) -> Result<(String, Value), CoreError> {
        let at = |scope: String| -> Result<Option<(String, Value)>, CoreError> {
            let value = pref(conn, &format!("chat-context.{mode}.{field}.{scope}"))?;
            Ok(value.filter(|v| !v.is_null() && v != "above").map(|v| {
                let expired = field == "permission" && v.as_i64().is_some_and(|until| until <= now);
                (scope, if expired { json!("expired") } else { v })
            }))
        };
        if let Some(choice) = at(format!("chat.{}", self.chat))? {
            return Ok(choice);
        }
        if let Some(agent) = self.agent
            && let Some(choice) = at(format!("agent.{agent}"))?
        {
            return Ok(choice);
        }
        let work = field == "permission";
        if work
            && let (Some(project), Some(ai)) = (self.project, &self.ai)
            && let Some(choice) = at(format!("project.{project}.ai.{ai}"))?
        {
            return Ok(choice);
        }
        let mut local = if let Some(project) = self.project {
            at(format!("project.{project}"))?
        } else {
            None
        };
        if local.is_none() {
            let mut teams = std::collections::BTreeSet::new();
            if let Some(agent) = self.agent {
                teams.extend(
                    crate::teams::available(conn, Some(agent))?
                        .into_iter()
                        .map(|(id, _)| id),
                );
                if work && teams.is_empty() {
                    return Ok((format!("agent.{agent}"), json!("ask")));
                }
            }
            if let Some(project) = self.project {
                let mut statement = conn.prepare_cached(
                    "SELECT id FROM teams WHERE trashed_at IS NULL AND id IN (
                        SELECT team_id FROM projects WHERE id=?1
                        UNION SELECT team_id FROM project_teams WHERE project_id=?1)",
                )?;
                for team in statement.query_map([project], |r| r.get::<_, i64>(0))? {
                    teams.insert(team?);
                }
            }
            for team in teams {
                if let Some(choice) = at(format!("team.{team}"))?
                    && local
                        .as_ref()
                        .is_none_or(|(_, v)| rank(&choice.1) < rank(v))
                {
                    local = Some(choice);
                }
            }
        }
        if mode != "long"
            && let Some(ai) = &self.ai
            && let Some(by_ai) = at(format!("ai.{ai}"))?
        {
            let Some(here) = local else { return Ok(by_ai) };
            // An expired choice is a stop at its original level, including ties.
            let tie = pref(conn, permissions::MATCH)?;
            let use_ai = if here.1 == "expired" || by_ai.1 == "expired" {
                by_ai.1 == "expired"
            } else {
                match tie.as_ref().and_then(Value::as_str) {
                    Some("project") => false,
                    Some("ai") => true,
                    _ => rank(&by_ai.1) < rank(&here.1),
                }
            };
            return Ok(if use_ai { by_ai } else { here });
        }
        if let Some(here) = local {
            return Ok(here);
        }
        Ok(at("all".into())?.unwrap_or_else(|| {
            // Fill owns the default threshold, which is a structured choice.
            let value = if mode == "long" {
                Value::Null
            } else {
                json!(first(mode, field))
            };
            ("all".into(), value)
        }))
    }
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
        let Some(levels) = Levels::read(conn, row, project)? else {
            return Ok(Self::default());
        };
        let resolve = |field: &str| -> Result<String, CoreError> {
            Ok(levels
                .resolve(conn, mode, field, 0)?
                .1
                .as_str()
                .unwrap_or("off")
                .to_owned())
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

pub(crate) fn agent(conn: &Connection, row: &ChatRow) -> Result<Option<i64>, CoreError> {
    Ok(pref(conn, &format!("chat-context.agent.{}", row.id))?
        .and_then(|id| id.as_i64())
        .or(row.lead_crew)
        .filter(|&id| id != 0))
}

fn first(mode: &str, field: &str) -> &'static str {
    if field == "permission" {
        "ask"
    } else if field == "ask" {
        "follow"
    } else if mode == "work" {
        "app"
    } else {
        "off"
    }
}

fn active(conn: &Connection, scope: &str, id: i64) -> rusqlite::Result<bool> {
    let sql = match scope {
        "team" => "SELECT 1 FROM teams WHERE id=?1 AND trashed_at IS NULL",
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
            if key == permissions::APPLY {
                return permissions::apply(tx, from, to);
            }
            if !set(tx, key, from, to)? {
                return Ok(Vec::new());
            }
            Ok(vec![newest_event(tx.conn)?])
        })
    }
}

fn valid(conn: &Connection, key: &str, to: &Value) -> rusqlite::Result<bool> {
    if key == permissions::MATCH {
        return Ok(to.is_null() || matches!(to.as_str(), Some("strict" | "project" | "ai")));
    }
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
                ("long", "at")
                    | ("work" | "talk", "memory" | "rules")
                    | ("work", "ask" | "permission")
            ) {
                return Ok(false);
            }
            let all = scope == ["all"];
            if !all {
                let allowed = match scope {
                    ["ai", ai] => *mode != "long" && permissions::known(ai),
                    ["project", id, "ai", ai] if *field == "permission" => {
                        permissions::known(ai) && live("project", id)?
                    }
                    [level, id] => (*mode != "talk" || *level != "project") && live(level, id)?,
                    _ => false,
                };
                if !allowed {
                    return Ok(false);
                }
            }
            Ok(to.is_null()
                || (!all && to == "above")
                || match *field {
                    "permission" => permissions::valid(to),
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
    if key.starts_with(permissions::PREFIX) {
        permissions::check_time(to)?;
        if to == "risky" && from.as_i64().is_some_and(|end| end <= tx.permission_now) {
            return Err(CoreError::Invalid(
                "Go ahead ended. Review the current permissions and choose again.".into(),
            ));
        }
    }
    if !valid(tx.conn, key, to)? {
        return Err(CoreError::Invalid(
            "This setting is no longer available. Reopen the settings and choose again.".into(),
        ));
    }
    if key.starts_with(permissions::PREFIX)
        && to.as_i64().is_some_and(|until| until <= tx.permission_now)
    {
        return Err(CoreError::Invalid(
            "That time has passed. Choose a later time.".into(),
        ));
    }
    let now = pref(tx.conn, key)?.unwrap_or(Value::Null);
    if &now == to {
        return Ok(false);
    }
    let side = |value: &Value| json!({"key":key, "value":value});
    let elapsed = !to.is_number()
        && to != "risky"
        && key.starts_with(permissions::PREFIX)
        && now == "expired"
        && from
            .as_i64()
            .is_some_and(|until| until <= tx.permission_now);
    if &now != from && !elapsed {
        return Err(CoreError::Invalid(format!(
            "Another window changed this setting to “{}”. You chose “{}”. Review both and choose again.",
            describe(&side(&now)),
            describe(&side(to))
        )));
    }
    save_pref(tx.conn, tx.now, key, &to.to_string())?;
    tx.event("owner.chat_context", None, side(&now), side(to))?;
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
    if side["key"] == permissions::MATCH {
        return format!(
            "When a project and an AI don’t match · {}",
            permissions::match_label(value)
        );
    }
    let [_, mode, field, scope @ ..] = parts.as_slice() else {
        return "Chat settings".into();
    };
    let label = match *field {
        "permission" => "Permissions",
        "memory" => "Memory",
        "rules" => "Rule files",
        _ => "Ask before saving memories",
    };
    let who = match scope {
        ["ai", ai] => ai.to_string(),
        ["project", id, "ai", ai] => format!("Project {id} · {ai}"),
        ["all"] if *field == "permission" => "All chats".into(),
        ["team", id] => format!("Team {id}"),
        ["chat", id] => format!("Chat {id}"),
        ["project", id] => format!("Project {id}"),
        ["agent", id] => format!("Agent {id}"),
        _ => "All agents".into(),
    };
    if *field == "permission" {
        return format!(
            "Permissions · {who} · {}",
            permissions::describe(side["key"].as_str().unwrap_or_default(), value)
        );
    }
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
    // Undo restores every exception from Apply to all, even if a timer ran
    // out in the meantime. Never turn the old deadline into a fresh grant.
    let before = &event.before["value"];
    let expired = json!("expired");
    let restore = if key.starts_with(permissions::PREFIX)
        && before.as_i64().is_some_and(|end| end <= tx.permission_now)
    {
        &expired
    } else {
        before
    };
    if !set(tx, key, &event.after["value"], restore)? {
        return Err(CoreError::Invalid(
            "This setting already has its previous value.".into(),
        ));
    }
    Ok("Restored your previous chat setting.".into())
}

/// Like folder access, a personal or project exception ends when it goes to Trash.
pub(crate) fn revoke(tx: &Tx, scope: &str, id: i64) -> rusqlite::Result<()> {
    permissions::revoke(tx, scope, id)?;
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
    conn.execute("UPDATE prefs SET value=CASE WHEN key GLOB 'chat-context.work.permission.*' THEN '\"ask\"' WHEN key GLOB 'chat-context.work.ask.*' THEN '\"always\"' ELSE '\"off\"' END, updated_at=?1
        WHERE (key GLOB 'chat-context.work.*' OR key GLOB 'chat-context.talk.*') AND value<>'\"above\"'", [now])?;
    save_pref(conn, now, permissions::MATCH, "\"strict\"")?;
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
