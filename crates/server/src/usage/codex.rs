//! The lines of Codex's session files.
//!
//! OpenAI has written nothing down about their form that could be found. What is here comes from
//! what others found out, on 2026-12-27. The source of these readers wasn't read itself, only
//! what a tool told about it, and no real file was looked at:
//! - Which files there are: the guide of `ccusage` (ccusage.com/guide/codex).
//! - The fields of a line: the readers `llm-tokei` 0.1.6, `codexusage` 0.4.0 and `obol-core`
//!   0.4.1 (docs.rs). `session_meta` begins a file, `turn_context` names the model, and an
//!   `event_msg` of the type `token_count` has the sum of the whole session and what the last
//!   request took.
//! - That a session which was copied from another one begins with all that stands in that one,
//!   its numbers too, and how to tell the two apart: `llm-tokei`. Names of turns are made from
//!   the time, so those of the copied part come before the name of the session itself.
//! - That such a file can name the other session in its second line: the reports that others
//!   made to several of these tools. So only the first `session_meta` says whose file it is.
//!
//! These readers don't agree on everything. So nothing here takes one side: a number counts only
//! if the sums in the file itself bear it out. What the last request took has to be what was
//! added to an earlier sum of the same file, and what was read and written has to come to the
//! total. If not, the line is said to be odd.
//!
//! `ccusage` does the same job. Its source wasn't looked at.

use jiff::Timestamp;
use nonlinear_core::{Answer, MOST_IN_ONE, Used, is_a_models_name, is_a_runs_name};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{Lines, Said, names, number};

/// How many earlier sums a new one is held against. Two sessions can write into one file in
/// turn, each with its own.
const SUMS: usize = 8;

/// What the lines go by that came before.
#[derive(Default, Serialize, Deserialize)]
pub(super) struct Codex {
    /// The program's name for the session. Nothing before the first line.
    run: Option<String>,
    model: Option<String>,
    /// The lines here were copied from another session, and count there.
    is_copied: bool,
    /// Whoever wrote these copied lines left out what shows where the copy ends.
    is_unclear: bool,
    /// The sums of the whole session, the newest last.
    sums: Vec<Sum>,
}

/// What was read, how much of that was kept from before, and what was written.
type Sum = [i64; 3];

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
        let ours = ["\"session_meta\"", "\"turn_context\"", "\"token_count\""];
        if !names(line, &ours) {
            return Said::nothing();
        }
        // An error of these would have words of the line in it, so none is kept.
        let read = match serde_json::from_str::<Kind>(line).map(|line| line.kind) {
            Ok(Some(kind)) => match &*kind {
                "session_meta" => serde_json::from_str(line).map(|line| self.begins(line)),
                "turn_context" => serde_json::from_str(line).map(|line| self.next_turn(line)),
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
    payload: T,
}

#[derive(Deserialize)]
struct Meta {
    id: String,
    forked_from_id: Option<String>,
    /// A word, or what started it.
    source: Option<Value>,
}

#[derive(Deserialize)]
struct Turn {
    model: Option<String>,
    turn_id: Option<String>,
}

#[derive(Deserialize)]
struct Event {
    #[serde(rename = "type")]
    kind: Option<String>,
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
    /// With what was kept from before.
    input_tokens: i64,
    #[serde(alias = "cache_read_input_tokens")]
    cached_input_tokens: Option<i64>,
    /// With what the model wrote for itself.
    output_tokens: i64,
    total_tokens: Option<i64>,
}

impl Usage {
    /// Nothing if it doesn't add up.
    fn sum(&self) -> Option<Sum> {
        let (read, kept) = (self.input_tokens, self.cached_input_tokens.unwrap_or(0));
        let written = self.output_tokens;
        let adds_up = read >= kept
            && kept >= 0
            && written >= 0
            && (self.total_tokens).is_none_or(|total| read.checked_add(written) == Some(total));
        adds_up.then_some([read, kept, written])
    }
}

impl Codex {
    fn begins(&mut self, Line { payload: meta, .. }: Line<Meta>) -> Said {
        if self.run.is_some() {
            return Said::nothing();
        }
        if !is_a_runs_name(&meta.id) {
            return Said::odd();
        }
        let by_another = meta
            .source
            .is_some_and(|source| source.get("subagent").is_some());
        self.is_copied = by_another || meta.forked_from_id.is_some();
        self.is_unclear = self.is_copied && !is_made_from_the_time(&meta.id);
        self.run = Some(meta.id);
        Said::nothing()
    }

    fn next_turn(&mut self, Line { payload: turn, .. }: Line<Turn>) -> Said {
        self.model = turn.model.filter(|model| is_a_models_name(model));
        if let (true, Some(run)) = (self.is_copied, &self.run) {
            match turn.turn_id.filter(|id| is_made_from_the_time(id)) {
                Some(id) if is_made_from_the_time(run) => {
                    self.is_unclear = false;
                    // In small letters or capitals, but both in the same.
                    self.is_copied = id.to_lowercase() < run.to_lowercase();
                }
                _ => self.is_unclear = true,
            }
        }
        Said::nothing()
    }

    fn event(&mut self, line: Line<Event>) -> Said {
        let Event { kind, info } = line.payload;
        let (Some("token_count"), Some(info)) = (kind.as_deref(), info) else {
            return Said::nothing();
        };
        let sums = [info.total_token_usage, info.last_token_usage].map(|usage| usage?.sum());
        let [Some(all), Some(last)] = sums else {
            return Said::odd();
        };
        // It says the same again, or only what another session had used until then.
        if self.sums.contains(&all) || last == Sum::default() {
            self.remember(all);
            return Said::nothing();
        }
        let before = [all[0] - last[0], all[1] - last[1], all[2] - last[2]];
        let is_borne_out = before == Sum::default() || self.sums.contains(&before);
        self.remember(all);
        if self.is_copied && !self.is_unclear {
            return Said::nothing();
        }
        let counts = !self.is_copied && is_borne_out && last.iter().all(|one| *one <= MOST_IN_ONE);
        let at = line.timestamp.and_then(|at| at.parse::<Timestamp>().ok());
        let (true, Some(run), Some(at)) = (counts, &self.run, at) else {
            return Said::odd();
        };
        let [read, kept, written] = last;
        let sum = all.map(|one| one.to_string());
        Said::answer(Answer {
            id: number(&["codex", run, &sum[0], &sum[1], &sum[2]]),
            run: run.clone(),
            at: at.as_millisecond(),
            model: self.model.clone(),
            used: Used {
                input: read - kept,
                output: written,
                cache_read: kept,
                cache_write: 0,
            },
        })
    }

    fn remember(&mut self, sum: Sum) {
        self.sums.retain(|one| *one != sum);
        self.sums.push(sum);
        if self.sums.len() > SUMS {
            self.sums.remove(0);
        }
    }
}

/// Whether a name is one of those that are made from the time (UUID, version 7). Of two of them
/// the one that was made first comes first.
fn is_made_from_the_time(name: &str) -> bool {
    uuid::Uuid::try_parse(name).is_ok_and(|id| id.get_version_num() == 7) && name.len() == 36
}
