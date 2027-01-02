//! How much of this conversation is in front of the model right now.
//! A context reading can shrink. It is never added to a usage total.
use nonlinear_wire::{Fill, Refresh, RefreshStage, TurnTokens, TurnUse, hex};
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

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged, deny_unknown_fields)]
enum Choice {
    Automatic {
        automatic: At,
        after: u32,
        preview: bool,
    },
    Remind(At),
}

impl Choice {
    fn level(self) -> At {
        match self {
            Self::Remind(at) | Self::Automatic { automatic: at, .. } => at,
        }
    }

    // Changing the preview while above the same threshold isn't a crossing.
    fn trigger(self) -> Self {
        match self {
            Self::Automatic {
                automatic, after, ..
            } => Self::Automatic {
                automatic,
                after,
                preview: false,
            },
            remind => remind,
        }
    }

    fn waiting(self, said: i64, shortened: u32) -> Option<Refresh> {
        let Self::Automatic { after, preview, .. } = self else {
            return None;
        };
        (shortened >= after).then_some(Refresh {
            stage: RefreshStage::Waiting,
            note: said,
            automatic: true,
            preview,
            handoff: None,
        })
    }
}

pub(crate) fn valid(value: &Value) -> bool {
    value == "off"
        || serde_json::from_value::<Choice>(value.clone()).is_ok_and(|v| {
            matches!(
                v.level(),
                At::Percent(1..=100) | At::Tokens(1..=9_007_199_254_740_991)
            )
        })
}

fn choice(conn: &Connection, chat: i64, project: Option<i64>) -> Result<Choice, CoreError> {
    let row = kept(conn, chat)?.row;
    let levels = chat_context::Levels::read(conn, &row, project, &["chat-context.long.at."])?;
    Ok(if levels.unavailable.is_none() {
        let (_, value) = levels.resolve("long", "at", 0);
        serde_json::from_value(value).unwrap_or(Choice::Remind(At::Percent(80)))
    } else {
        Choice::Remind(At::Off)
    })
}

pub(crate) fn due_preview(
    conn: &Connection,
    chat: i64,
    project: Option<i64>,
) -> Result<Option<bool>, CoreError> {
    let selected = choice(conn, chat, project)?;
    let Choice::Automatic { preview, .. } = selected else {
        return Ok(None);
    };
    let crossed = session(conn, chat)?
        .and_then(|s| s.above)
        .map(Choice::trigger);
    Ok((crossed == Some(selected.trigger())).then_some(preview))
}

fn reminder(at: At, used: u32, of: Option<u32>) -> String {
    match (at, of.filter(|n| *n > 0)) {
        (At::Percent(_), Some(of)) => format!(
            "This chat is {}% full.",
            u64::from(used) * 100 / u64::from(of)
        ),
        _ => format!("This chat uses {}.", tokens(used.into())),
    }
}

pub(crate) fn fallback(conn: &Connection, chat: i64) -> Result<String, CoreError> {
    if let Some(state) = session(conn, chat)?
        && let (Some(selected), Some(used)) = (state.above, state.fill.used)
    {
        return Ok(format!(
            "{} Context couldn’t refresh automatically. Continue here or check that your model is available and you’re signed in.",
            reminder(selected.level(), used, state.fill.of)
        ));
    }
    Ok("This conversation is getting long. To refresh context, check that your model is available and you’re signed in.".into())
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
    if let Ok(Choice::Automatic {
        automatic,
        after,
        preview,
    }) = serde_json::from_value(value.clone())
    {
        let level = match automatic {
            At::Percent(n) => format!("{n}% full"),
            At::Tokens(n) => tokens(n),
            At::Off => return "Do nothing".into(),
        };
        let mut words = format!("Refresh context automatically at {level}");
        if after > 0 {
            words.push_str(&format!(" · Times the context must be shortened: {after}"));
        }
        if preview {
            words.push_str(" · Show me the handoff first");
        }
        return words;
    }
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
    pub skip_refresh: bool,
    pub thread_total: Option<TurnTokens>,
    pub readings: Vec<Reading>,
    pub answered_as: Option<String>,
}

#[derive(Clone)]
pub enum Reading {
    Current(Fill),
    Shortened { id: String, before: Option<u32> },
}

impl Report {
    // A program can send a reading for every update. Between shortenings keep
    // the newest and the peak, plus the low that can rearm a skipped crossing.
    // The window size can change or go missing, so do this for both units.
    pub fn current(&mut self, fill: Fill) {
        self.readings.push(Reading::Current(fill));
        let start = self
            .readings
            .iter()
            .rposition(|r| matches!(r, Reading::Shortened { .. }))
            .map_or(0, |i| i + 1);
        let end = self.readings.len();
        if end - start <= 3 {
            return;
        }
        let mut keep = vec![end - 1];
        for percent in [false, true] {
            let mut values = self
                .readings
                .iter()
                .enumerate()
                .skip(start)
                .filter_map(|(i, r)| {
                    let Reading::Current(f) = r else { return None };
                    let used = u64::from(f.used?);
                    let n = if percent {
                        (used * 100).checked_div(f.of?.into())?
                    } else {
                        used
                    };
                    Some((i, n))
                });
            keep.extend(
                [
                    values.clone().min_by_key(|v| v.1),
                    values.clone().max_by_key(|v| v.1),
                    values.next_back(),
                ]
                .into_iter()
                .flatten()
                .map(|v| v.0),
            );
        }
        for i in (start..end).rev() {
            if !keep.contains(&i) {
                self.readings.remove(i);
            }
        }
    }
}

#[derive(Default, Serialize, Deserialize)]
struct Session {
    id: Option<String>,
    boundaries: Vec<String>,
    fill: Fill,
    above: Option<Choice>,
    // A crossing in a broken reply remains due, even if the next turn is silent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    deferred: Option<(u32, Option<u32>)>,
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
pub(crate) fn finish(tx: &Tx, said: i64, report: &Report, whole: bool) -> Result<(), CoreError> {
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
    if let Some(changed) = &mut usage.changed {
        let later = crate::turn_changes::split_files(changed);
        crate::turn_changes::keep_rest(tx.conn, said, &later)?;
    }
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
    let selected = choice(tx.conn, chat, usage.project)?;
    let mut waiting = None;
    let notes = measure(&mut state, selected, said, report, whole, &mut waiting);
    for words in notes {
        add_note(tx, chat, &words)?;
    }
    if whole
        && !report.skip_refresh
        && let Some(job) = waiting
        && crate::handoff::pending(tx.conn, chat)?.is_none()
    {
        crate::handoff::save(tx, chat, &job)?;
    }
    tx.conn.execute(
        "UPDATE chats SET fill=?1 WHERE id=?2",
        (serde_json::to_string(&state)?, chat),
    )?;
    Ok(())
}

impl crate::Store {
    pub fn refresh_soon(
        &self,
        chat: i64,
        said: i64,
        report: &Report,
    ) -> Result<Option<Refresh>, CoreError> {
        if report.skip_refresh {
            return Ok(None);
        }
        self.read(|c| {
            let id = report
                .session
                .as_ref()
                .map(|s| hex(&Sha256::digest(s.as_bytes())));
            let mut state = session(c, chat)?.filter(|s| s.id == id).unwrap_or_default();
            let mut job = None;
            measure(
                &mut state,
                choice(c, chat, report.usage.project)?,
                said,
                report,
                true,
                &mut job,
            );
            Ok(job)
        })
    }
}

// The live hint and the closing transaction use the same crossing and
// de-duplication rules. Only the latter can schedule work.
fn measure(
    state: &mut Session,
    selected: Choice,
    said: i64,
    report: &Report,
    whole: bool,
    waiting: &mut Option<Refresh>,
) -> Vec<String> {
    let mut notes = Vec::new();
    let at = selected.level();
    if state.above.map(Choice::trigger) != Some(selected.trigger()) || report.skip_refresh {
        state.deferred = None;
    }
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
                notes.push(note);
            }
            Reading::Current(fill) => {
                state.fill = Fill {
                    shortened: state.fill.shortened,
                    ..fill.clone()
                };
                if let Some(mut above) = at.reached(fill) {
                    let auto = selected.waiting(said, state.fill.shortened);
                    if matches!(selected, Choice::Automatic { .. }) && auto.is_none() {
                        above = false
                    }
                    if above
                        && (state.deferred.is_some()
                            || state.above.map(Choice::trigger) != Some(selected.trigger()))
                        && let Some(used) = fill.used
                        && !report.skip_refresh
                    {
                        if whole {
                            state.deferred = None;
                            if auto.is_some() {
                                *waiting = auto
                            } else {
                                notes.push(reminder(at, used, fill.of))
                            }
                        } else {
                            state.deferred = Some((used, fill.of));
                        }
                    }
                    if !above {
                        state.deferred = None;
                        *waiting = None;
                    }
                    state.above = above.then_some(selected);
                }
            }
        }
    }
    if whole && let Some((used, of)) = state.deferred.take() {
        *waiting = selected.waiting(said, state.fill.shortened);
        if waiting.is_none() {
            notes.push(reminder(at, used, of));
        }
    }
    notes
}
