//! The lines of Codex's session files.
//!
//! Where the knowledge of the form comes from, on 2026-12-27. No real file was looked at:
//! - What a line has in it: the source of Codex (github.com/openai/codex, Apache-2.0,
//!   `codex-rs/protocol` and `codex-rs/rollout`). `session_meta` begins a file, `turn_context`
//!   names the model. A `token_usage_record` is one answer with its own name. A `token_count`
//!   has the sum of the whole session and what the last request took; older versions write
//!   only that. What the program's own reviewer took is a `raw_response_completed` with a
//!   `guardian`, and is in none of these sums. What was kept from before, and what is kept for
//!   later, is a part of `input_tokens`.
//! - That a session which was copied from another one begins with all that stands in that one,
//!   its numbers too, and what shows where it ends: the same source (`ordinal`), and the source
//!   and the tests of `ccusage` (github.com/ccusage/ccusage, MIT; none of its code is here):
//!   the first answer or the first settings that name the new thread. Names of turns are made
//!   from the time, so those of the copied part also come before the name of the thread itself.
//! - That an answer with a name comes before the sum that has it in it, and that a summary made
//!   elsewhere is in no sum: `ccusage`.
//!
//! A sum counts only if the file itself bears it out. What the last request took has to be what
//! was added to an earlier sum of the same file, and what was read and written has to come to
//! the total. If not, the line is said to be odd.

use jiff::Timestamp;
use nonlinear_core::{Answer, MOST_IN_ONE, Used, is_a_runs_name};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{Lines, Said, model, names, number};

/// How many earlier sums a new one is held against. Two sessions can write into one file in
/// turn, each with its own.
const SUMS: usize = 8;

/// The kind of a line about an answer to the program's own reviewer, which decides on what an
/// agent asks to be allowed.
const REVIEWED: &str = "\"raw_response_completed\"";

/// What the lines go by that came before.
#[derive(Default, Serialize, Deserialize)]
pub(super) struct Codex {
    /// The program's name for what this file is about. Nothing before the first line.
    thread: Option<String>,
    /// The session that this belongs to: that thread, or the one that it works for.
    run: String,
    model: Option<String>,
    /// The lines here were copied from another session, and count there.
    is_copied: bool,
    /// Whoever wrote these copied lines left out what shows where the copy ends.
    is_unclear: bool,
    /// The number of the first line that isn't copied, if the program says it.
    own_from: Option<u64>,
    /// The sums of the whole session, the newest last.
    sums: Vec<Sum>,
    /// Answers that were counted by their name, and that no sum has shown yet: what each took,
    /// and the sum with it.
    named: Vec<(Sum, Option<Sum>)>,
}

/// What was read, how much of that was kept from before and how much is kept for later, and
/// what was written.
type Sum = [i64; 4];

impl Codex {
    /// As it was at the end of what was read the last time. Nothing if that can't be told.
    pub(super) fn from_state(state: &str) -> Option<Codex> {
        serde_json::from_str(state).ok()
    }
}

impl Lines for Codex {
    fn read(&mut self, line: &[u8]) -> Said {
        let Ok(line) = std::str::from_utf8(line) else {
            return Said::odd();
        };
        let ours = [
            "\"session_meta\"",
            "\"turn_context\"",
            "\"token_usage_record\"",
            "\"token_count\"",
            "\"thread_settings_applied\"",
            REVIEWED,
        ];
        if !names(line, &ours) {
            return Said::nothing();
        }
        // An error of these would have words of the line in it, so none is kept.
        let read = match serde_json::from_str::<Kind>(line).map(|line| line.kind) {
            Ok(Some(kind)) => match &*kind {
                "session_meta" => serde_json::from_str(line).map(|line| self.begins(line)),
                "turn_context" => serde_json::from_str(line).map(|line| self.next_turn(line)),
                "token_usage_record" => serde_json::from_str(line).map(|line| self.named(line)),
                "event_msg" if names(line, &[REVIEWED]) => {
                    serde_json::from_str(line).map(|line| self.reviewed(line))
                }
                "event_msg" => serde_json::from_str(line).map(|line| self.event(line)),
                _ => return Said::nothing(),
            },
            _ => return Said::odd(),
        };
        read.unwrap_or(Said::odd())
    }

    fn state(&self) -> String {
        serde_json::to_string(self).unwrap_or_default()
    }
}

#[derive(Deserialize)]
struct Kind {
    #[serde(rename = "type")]
    kind: Option<String>,
}

// Only what is counted, or what that goes by. Everything else in a line is passed over.

#[derive(Deserialize)]
struct Line<T> {
    timestamp: Option<String>,
    /// Which line it is. Not in all versions.
    ordinal: Option<u64>,
    payload: T,
}

#[derive(Deserialize)]
struct Meta {
    id: String,
    /// The one that all others work for. In older versions there is only `id`.
    session_id: Option<String>,
    forked_from_id: Option<String>,
    forked_from_ordinal_exclusive: Option<u64>,
    subagent_history_start_ordinal: Option<u64>,
    /// A word, or what started it.
    source: Option<Value>,
}

#[derive(Deserialize)]
struct Turn {
    model: Option<String>,
    turn_id: Option<String>,
}

/// One answer.
#[derive(Deserialize)]
struct Record {
    thread_id: String,
    session_id: Option<String>,
    response_id: String,
    model: Option<String>,
    usage: Usage,
    thread_token_usage: Option<Usage>,
}

/// One answer to a reviewer. The same kind of line without one is about an answer that has a
/// `token_usage_record`.
#[derive(Deserialize)]
struct Reviewed {
    guardian: Option<Guardian>,
    response_id: Option<String>,
    token_usage: Option<Usage>,
}

#[derive(Deserialize)]
struct Guardian {
    model: String,
}

#[derive(Deserialize)]
struct Event {
    #[serde(rename = "type")]
    kind: Option<String>,
    thread_id: Option<String>,
    /// Not there if it only says how full the plan is.
    info: Option<Info>,
}

#[derive(Deserialize)]
struct Info {
    total_token_usage: Option<Usage>,
    last_token_usage: Option<Usage>,
}

#[derive(Deserialize)]
struct Usage {
    /// With what was kept from before, and with what is kept for later.
    input_tokens: i64,
    #[serde(alias = "cache_read_input_tokens")]
    cached_input_tokens: Option<i64>,
    cache_write_input_tokens: Option<i64>,
    /// With what the model wrote for itself.
    output_tokens: i64,
    total_tokens: Option<i64>,
}

impl Usage {
    /// Nothing if one part is more than the whole.
    fn sum(&self) -> Option<Sum> {
        let (read, kept) = (self.input_tokens, self.cached_input_tokens.unwrap_or(0));
        let (keeps, written) = (
            self.cache_write_input_tokens.unwrap_or(0),
            self.output_tokens,
        );
        let fits = [kept, keeps, written].iter().all(|one| *one >= 0)
            && (kept.checked_add(keeps)).is_some_and(|of_it| of_it <= read);
        fits.then_some([read, kept, keeps, written])
    }

    /// What one request took. Nothing if it doesn't come to the total that is said with it.
    /// (That of a session doesn't have to: once its window was full, it says how much fits.)
    fn of_one(&self) -> Option<Sum> {
        let all = self.input_tokens.checked_add(self.output_tokens);
        let adds_up = (self.total_tokens).is_none_or(|total| all == Some(total));
        // All that fits, and no word of what was read.
        let is_full = self.input_tokens == 0 && self.output_tokens == 0;
        self.sum().filter(|_| adds_up || is_full)
    }
}

impl Codex {
    fn begins(&mut self, Line { payload: meta, .. }: Line<Meta>) -> Said {
        if self.thread.is_some() {
            return Said::nothing();
        }
        if !is_a_runs_name(&meta.id) {
            return Said::odd();
        }
        let by_another = meta
            .source
            .is_some_and(|source| source.get("subagent").is_some());
        self.own_from = meta
            .subagent_history_start_ordinal
            .or(meta.forked_from_ordinal_exclusive);
        self.is_copied = by_another || meta.forked_from_id.is_some() || self.own_from.is_some();
        self.is_unclear =
            self.is_copied && self.own_from.is_none() && !is_made_from_the_time(&meta.id);
        self.run = session(meta.session_id, &meta.id);
        self.thread = Some(meta.id);
        Said::nothing()
    }

    /// Notes that the copied lines are over, if this one shows it.
    fn is_past(&mut self, ordinal: Option<u64>, thread: Option<&str>) {
        let is_own = thread.is_some() && thread == self.thread.as_deref();
        let is_behind = (self.own_from.zip(ordinal)).is_some_and(|(from, this)| this >= from);
        if is_own || is_behind {
            (self.is_copied, self.is_unclear) = (false, false);
        }
    }

    fn next_turn(&mut self, line: Line<Turn>) -> Said {
        self.is_past(line.ordinal, None);
        let turn = line.payload;
        self.model = model(turn.model);
        if let (true, None, Some(thread)) = (self.is_copied, self.own_from, &self.thread) {
            match turn.turn_id.filter(|id| is_made_from_the_time(id)) {
                Some(id) if is_made_from_the_time(thread) => {
                    self.is_unclear = false;
                    // In small letters or capitals, but both in the same.
                    self.is_copied = id.to_lowercase() < thread.to_lowercase();
                }
                _ => self.is_unclear = true,
            }
        }
        Said::nothing()
    }

    /// An answer with its own name, by which it counts once, in whatever file it stands. A
    /// copied one still says whose it was.
    fn named(&mut self, line: Line<Record>) -> Said {
        let answer = line.payload;
        self.is_past(line.ordinal, Some(&answer.thread_id));
        let at = line.timestamp.and_then(|at| at.parse::<Timestamp>().ok());
        let run = session(answer.session_id, &answer.thread_id);
        let is_named = !answer.response_id.is_empty() && is_a_runs_name(&run);
        let (Some(used), Some(at), true) = (answer.usage.of_one(), at, is_named) else {
            return Said::odd();
        };
        if used == Sum::default() {
            return Said::nothing();
        }
        let all = answer.thread_token_usage.and_then(|all| all.sum());
        push(&mut self.named, (used, all));
        let model = model(answer.model).or_else(|| self.model.clone());
        said(&["codex", &answer.response_id], run, at, model, used)
    }

    /// What the program's own reviewer took. It stands in no sum, and none follows it.
    fn reviewed(&mut self, line: Line<Reviewed>) -> Said {
        self.is_past(line.ordinal, None);
        let Reviewed {
            guardian,
            response_id,
            token_usage,
        } = line.payload;
        let Some(Guardian { model: name }) = guardian else {
            return Said::nothing();
        };
        if self.is_copied && !self.is_unclear {
            return Said::nothing();
        }
        let id = response_id.filter(|id| !id.is_empty());
        let used = token_usage.and_then(|usage| usage.of_one());
        let at = line.timestamp.and_then(|at| at.parse::<Timestamp>().ok());
        let is_ours = self.thread.is_some() && !self.is_copied;
        let (Some(id), Some(used), Some(at), true) = (id, used, at, is_ours) else {
            return Said::odd();
        };
        if used == Sum::default() {
            return Said::nothing();
        }
        said(
            &["codex", &id],
            self.run.clone(),
            at,
            model(Some(name)),
            used,
        )
    }

    fn event(&mut self, line: Line<Event>) -> Said {
        let Event {
            kind,
            thread_id,
            info,
        } = line.payload;
        self.is_past(line.ordinal, thread_id.as_deref());
        let (Some("token_count"), Some(info)) = (kind.as_deref(), info) else {
            return Said::nothing();
        };
        let all = info.total_token_usage.and_then(|usage| usage.sum());
        let last = info.last_token_usage.and_then(|usage| usage.of_one());
        let (Some(all), Some(last)) = (all, last) else {
            return Said::odd();
        };
        // It says the same again, or only what another session had used until then.
        if self.sums.contains(&all) || last == Sum::default() {
            self.remember(all);
            return Said::nothing();
        }
        let mut before = all;
        for (sum, last) in before.iter_mut().zip(last) {
            *sum -= last;
        }
        let is_borne_out = before == Sum::default() || self.sums.contains(&before);
        self.remember(all);
        // It was counted by its name already.
        let mut named = self.named.iter();
        if let Some(nr) = named.position(|(one, with)| *one == last || *with == Some(all)) {
            self.named.remove(nr);
            return Said::nothing();
        }
        if self.is_copied && !self.is_unclear {
            return Said::nothing();
        }
        let counts = !self.is_copied && is_borne_out;
        let at = line.timestamp.and_then(|at| at.parse::<Timestamp>().ok());
        let (true, Some(thread), Some(at)) = (counts, &self.thread, at) else {
            return Said::odd();
        };
        let sum = all.map(|one| one.to_string());
        let names = ["codex", thread, &sum[0], &sum[1], &sum[2], &sum[3]];
        said(&names, self.run.clone(), at, self.model.clone(), last)
    }

    fn remember(&mut self, sum: Sum) {
        self.sums.retain(|one| *one != sum);
        push(&mut self.sums, sum);
    }
}

/// Adds the newest one, and lets go of what is too long ago.
fn push<T>(to: &mut Vec<T>, new: T) {
    to.push(new);
    if to.len() > SUMS {
        to.remove(0);
    }
}

/// The session that a thread belongs to.
fn session(session: Option<String>, thread: &str) -> String {
    let session = session.filter(|session| is_a_runs_name(session));
    session.unwrap_or_else(|| thread.to_owned())
}

fn said(names: &[&str], run: String, at: Timestamp, model: Option<String>, used: Sum) -> Said {
    if used.iter().any(|one| *one > MOST_IN_ONE) {
        return Said::odd();
    }
    let [read, kept, keeps, written] = used;
    Said::answer(Answer {
        id: number(names),
        run,
        at: at.as_millisecond(),
        model,
        used: Used {
            input: read - kept - keeps,
            output: written,
            cache_read: kept,
            cache_write: keeps,
        },
    })
}

/// Whether a name is one of those that are made from the time (UUID, version 7). Of two of them
/// the one that was made first comes first.
fn is_made_from_the_time(name: &str) -> bool {
    uuid::Uuid::try_parse(name).is_ok_and(|id| id.get_version_num() == 7) && name.len() == 36
}
