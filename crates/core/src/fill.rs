//! How much of this conversation is in front of the model right now.
//! A context reading can shrink. It is never added to a usage total.
use nonlinear_wire::{Fill, TurnTokens, TurnUse, hex};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::{CoreError, Tx, chat_context, chat_says::add_note, chats::kept};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum At {
    Percent(u32),
    Tokens(u64),
    Off,
}

pub(crate) fn valid(value: &Value) -> bool {
    value == "off"
        || matches!(
            serde_json::from_value(value.clone()),
            Ok(At::Percent(1..=100) | At::Tokens(1..=9_007_199_254_740_991))
        )
}

fn tokens(n: u64) -> String {
    if n == 1 {
        return "1 token".into();
    }
    let count = usize::try_from(n)
        .map(crate::sizes::with_commas)
        .unwrap_or_else(|_| n.to_string());
    format!("{count} tokens")
}

pub(crate) fn describe(value: &Value, all: bool) -> String {
    match serde_json::from_value(value.clone()) {
        Ok(At::Percent(n)) => format!("Remind me at {n}% full"),
        Ok(At::Tokens(n)) => format!("Remind me at {}", tokens(n)),
        Ok(At::Off) => "Do nothing".into(),
        Err(_) if all => "Remind me at 80% full".into(),
        Err(_) => "Default".into(),
    }
}

impl At {
    fn reached(self, fill: &Fill) -> Option<bool> {
        match self {
            Self::Off => Some(false),
            Self::Tokens(n) => Some(u64::from(fill.used?) >= n),
            Self::Percent(n) => {
                Some(u64::from(fill.used?) * 100 >= u64::from(fill.of?) * u64::from(n))
            }
        }
    }
}

/// One report for an answer. Never persist a raw session or compaction ID here.
#[derive(Clone)]
pub struct Report {
    pub usage: TurnUse,
    pub session: Option<String>,
    pub resumed: bool,
    pub thread_total: Option<TurnTokens>,
    pub readings: Vec<Reading>,
    pub answered_as: Option<String>,
}

#[derive(Clone)]
pub enum Reading {
    Current(Fill),
    Shortened { id: String, before: Option<u32> },
}

#[derive(Default, Serialize, Deserialize)]
struct Session {
    id: Option<String>,
    boundaries: Vec<String>,
    fill: Fill,
    above: Option<At>,
    thread_total: Option<TurnTokens>,
}

fn session(conn: &Connection, chat: i64) -> Result<Option<Session>, CoreError> {
    let text: Option<String> =
        conn.query_row("SELECT fill FROM chats WHERE id=?1", [chat], |r| r.get(0))?;
    Ok(text.as_deref().map(serde_json::from_str).transpose()?)
}

pub(crate) fn latest(conn: &Connection, chat: i64) -> Result<Option<Fill>, CoreError> {
    Ok(session(conn, chat)?.map(|s| s.fill))
}

fn since(now: TurnTokens, previous: TurnTokens) -> Option<TurnTokens> {
    let total = now.total.checked_sub(previous.total)?;
    let delta = |a: Option<u64>, b: Option<u64>| a?.checked_sub(b?);
    let output = delta(now.output, previous.output).filter(|n| *n <= total);
    Some(TurnTokens {
        total,
        output,
        reread: delta(now.reread, previous.reread).filter(|n| *n <= total - output.unwrap_or(0)),
    })
}

// In the answer's closing transaction. Retrying it cannot add a second note or
// charge a thread's lifetime total to each of its answers.
pub(crate) fn finish(tx: &Tx, said: i64, report: &Report) -> Result<(), CoreError> {
    let chat = tx
        .conn
        .query_row("SELECT chat_id FROM chat_said WHERE id=?1", [said], |r| {
            r.get(0)
        })?;
    let row = kept(tx.conn, chat)?.row;
    let id = report
        .session
        .as_ref()
        .map(|s| hex(&Sha256::digest(s.as_bytes())));
    let old = session(tx.conn, chat)?.filter(|s| s.id == id);
    let mut usage = report.usage.clone();
    if let Some(total) = report.thread_total {
        usage.tokens = match &old {
            Some(s) => s.thread_total.and_then(|before| since(total, before)),
            None if !report.resumed => Some(total),
            None => None,
        };
    }
    tx.conn.execute(
        "UPDATE chat_said SET turn_use=?1, model=coalesce(?2, model) WHERE id=?3",
        (
            serde_json::to_string(&usage)?,
            report.answered_as.as_deref(),
            said,
        ),
    )?;
    // A late answer can still report its own cost, never fill a different model.
    if row.place != usage.place
        || row.model != usage.requested
        || report.session.is_none() && matches!(row.place, crate::ChatPlace::Account { .. })
    {
        return Ok(());
    }
    let mut state = old.unwrap_or_default();
    state.id = id;
    state.thread_total = report.thread_total;
    let at = if let Some(scopes) = chat_context::scopes(tx.conn, &row, usage.project)? {
        chat_context::nearest(tx.conn, &scopes, "long", "at")?
            .and_then(|v| serde_json::from_value(v).ok())
            .unwrap_or(At::Percent(80))
    } else {
        At::Off
    };
    // A silent turn isn't evidence of either a crossing or a return below the level.
    state.fill.used = None;
    state.fill.parts.clear();
    for reading in &report.readings {
        match reading {
            Reading::Shortened { id, before } => {
                let key = hex(&Sha256::digest(id.as_bytes()));
                if state.boundaries.contains(&key) {
                    continue;
                }
                state.boundaries.push(key);
                state.fill.shortened = state.fill.shortened.saturating_add(1);
                state.fill.used = None;
                state.fill.parts.clear();
                // A shortening alone doesn't say that usage dropped below the level.
                let note = before.map_or_else(
                    || "The program shortened this conversation.".to_owned(),
                    |n| {
                        format!(
                            "The program shortened this conversation at {}.",
                            tokens(n.into())
                        )
                    },
                );
                add_note(tx, chat, &note)?;
            }
            Reading::Current(fill) => {
                state.fill = Fill {
                    shortened: state.fill.shortened,
                    ..fill.clone()
                };
                if let Some(above) = at.reached(fill) {
                    if above
                        && state.above != Some(at)
                        && let Some(used) = fill.used
                    {
                        let words = match (at, fill.of.filter(|n| *n > 0)) {
                            (At::Percent(_), Some(of)) => format!(
                                "This chat is {}% full.",
                                u64::from(used) * 100 / u64::from(of)
                            ),
                            _ => format!("This chat uses {}.", tokens(used.into())),
                        };
                        add_note(tx, chat, &words)?;
                    }
                    state.above = above.then_some(at);
                }
            }
        }
    }
    tx.conn.execute(
        "UPDATE chats SET fill=?1 WHERE id=?2",
        (serde_json::to_string(&state)?, chat),
    )?;
    Ok(())
}
