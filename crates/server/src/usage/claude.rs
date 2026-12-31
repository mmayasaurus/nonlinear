//! The lines of Claude Code's session files.
//!
//! Where the knowledge of the form comes from, on 2026-12-27:
//! - Which files there are: Claude Code's documentation (code.claude.com/docs/en/sessions and
//!   claude-directory). It also says that the form of the lines is its own affair and changes
//!   from one version to the next. So whatever isn't as described here is said to be odd.
//! - The fields of a line, and that an answer has a line for each thing that was said in it,
//!   each with the numbers of the whole: two sessions of the build of this program, held
//!   against the sums that Claude Code itself gave at their end. They came out the same to the
//!   token, for the model that answered and for the one that it asked.
//! - What the parts in `iterations` are, and which of them the numbers of the whole leave out:
//!   the documentation of the API (platform.claude.com/docs, "Advisor tool" and "Compaction at
//!   a token threshold").
//! - The cases that these sessions didn't have, from the source and the tests of `ccusage`
//!   (github.com/ccusage/ccusage, MIT): lines about a helper that is still at work, copies with
//!   `forkedFrom`, a copy with zeros after a summary, the same answer again under another
//!   request, and names that something in between gives to more than one answer. None of its
//!   code is here.
//!
//! Known to be missing:
//! - Small things that the program lets another model do beside the conversation. They stand in
//!   no answer, only in a sum of the whole session (`cost-state`) without a day, and with what
//!   its helpers used in it. In the two sessions that was 2 and 7 percent of what was read and
//!   written, not counting what was read again. The page says that it is missing, see
//!   `ProgramTokens` in `crates/wire`.
//! - Some versions write a small number for `input_tokens` before the real one is known.

use jiff::Timestamp;
use nonlinear_core::{Answer, BESIDE_FAST, MOST_IN_ONE, Priced, Used, is_a_runs_name, rate_of};
use serde::Deserialize;
use serde_json::Value;

use super::{Lines, Said, names, number};

/// What the program writes itself, without asking a model.
const OF_ITSELF: &str = "<synthetic>";
/// How the name of each answer begins that comes from the maker of the models.
const FROM_THE_MAKER: &str = "msg_";

pub(super) struct Claude;

impl Lines for Claude {
    fn read(&mut self, line: &[u8]) -> Said {
        let Ok(line) = std::str::from_utf8(line) else {
            return Said::odd();
        };
        if !names(line, &["\"assistant\"", "\"output_tokens\""]) {
            return Said::nothing();
        }
        // An error of these would have words of the line in it, so none is kept.
        match serde_json::from_str::<Kind>(line).map(|line| line.kind) {
            Ok(Some(kind)) if kind == "assistant" => match serde_json::from_str::<Line>(line) {
                Ok(line) => line.said(),
                Err(_) => Said::odd(),
            },
            // How a helper is getting on. Its answers are in a file of their own too, if that is
            // still there, and they have the same names here.
            Ok(Some(kind)) if kind == "progress" => match serde_json::from_str::<Progress>(line) {
                Ok(about) if about.data.message.kind.as_deref() == Some("assistant") => {
                    let line = serde_json::from_str::<Wrapped>(line);
                    line.map_or_else(|_| Said::odd(), |line| line.unwrapped().said())
                }
                _ => Said::nothing(),
            },
            // What came back from a helper: the sum of what was counted already.
            Ok(Some(kind)) if kind == "user" => Said::nothing(),
            Ok(_) if !names(line, &["\"output_tokens\""]) => Said::nothing(),
            _ => Said::odd(),
        }
    }

    /// Each line says everything that it needs.
    fn state(&self) -> String {
        String::new()
    }
}

#[derive(Deserialize)]
struct Kind {
    #[serde(rename = "type")]
    kind: Option<String>,
}

/// Only what is counted. Everything else in a line is passed over, above all what was said.
#[derive(Deserialize)]
struct Line {
    #[serde(rename = "sessionId")]
    run: String,
    #[serde(rename = "forkedFrom", default)]
    copied_from: Value,
    #[serde(flatten)]
    said: Answered,
}

#[derive(Deserialize)]
struct Answered {
    timestamp: String,
    #[serde(rename = "requestId")]
    request: Option<String>,
    message: Message,
}

/// A line about what a helper does, as far as it says what kind it is.
#[derive(Deserialize)]
struct Progress {
    data: Data<Kind>,
}

#[derive(Deserialize)]
struct Data<T> {
    message: T,
}

/// One with an answer of the helper's.
#[derive(Deserialize)]
struct Wrapped {
    #[serde(rename = "sessionId")]
    run: String,
    #[serde(rename = "forkedFrom", default)]
    copied_from: Value,
    data: Data<Answered>,
}

impl Wrapped {
    fn unwrapped(self) -> Line {
        Line {
            run: self.run,
            copied_from: self.copied_from,
            said: self.data.message,
        }
    }
}

#[derive(Deserialize)]
struct Message {
    id: Option<String>,
    model: Option<String>,
    usage: Option<Usage>,
}

#[derive(Deserialize)]
struct Usage {
    input_tokens: i64,
    output_tokens: i64,
    cache_read_input_tokens: Option<i64>,
    cache_creation_input_tokens: Option<i64>,
    /// The same as the last one, by how long it is kept.
    cache_creation: Option<CacheCreation>,
    /// What the price goes by beside that. `prices.rs` in the core says where this is from.
    /// Words, or nothing. If one is something else one day, the answer still counts.
    #[serde(default)]
    speed: Value,
    #[serde(default)]
    service_tier: Value,
    #[serde(default)]
    inference_geo: Value,
    /// The parts of the answer one by one, and what else was asked for it. Only numbers and
    /// names of models.
    #[serde(default)]
    iterations: Value,
}

/// One of the `iterations`.
#[derive(Deserialize)]
struct Part {
    #[serde(rename = "type")]
    kind: String,
    model: Option<String>,
    #[serde(flatten)]
    usage: Usage,
}

#[derive(Deserialize)]
struct CacheCreation {
    ephemeral_5m_input_tokens: Option<i64>,
    ephemeral_1h_input_tokens: Option<i64>,
}

impl Line {
    fn said(self) -> Said {
        let Answered {
            timestamp,
            request,
            message: Message { id, model, usage },
        } = self.said;
        if model.as_deref() == Some(OF_ITSELF) {
            return Said::nothing();
        }
        let (Some(id), Some(mut usage)) = (id.filter(|id| !id.is_empty()), usage) else {
            return Said::odd();
        };
        let at = timestamp.parse::<Timestamp>().ok();
        let (Some(at), Some(used), true) = (at, usage.used(), is_a_runs_name(&self.run)) else {
            return Said::odd();
        };
        let id = match request.filter(|request| !request.is_empty()) {
            // The maker of the models never gives a name twice, and the same answer can stand
            // in the files with another request.
            _ if id.starts_with(FROM_THE_MAKER) => id,
            // Whatever is in between can give the same name to all of its answers.
            Some(request) => format!("{id}\n{request}"),
            None => return Said::odd(),
        };
        // The session that this line was copied from, if it says so.
        let first = self.copied_from.get("sessionId").and_then(Value::as_str);
        let first = first.filter(|run| is_a_runs_name(run));
        let run = first.unwrap_or(&self.run);
        let answer = |names: &[&str], model: Option<String>, used, rate| Answer {
            id: number(names),
            run: run.to_owned(),
            at: at.as_millisecond(),
            model: super::model(model),
            rate,
            used,
        };
        let mut said = Said::nothing();
        let parts = match usage.iterations.take() {
            Value::Null => Vec::new(),
            Value::Array(parts) => parts,
            _ => {
                said.is_odd = true;
                Vec::new()
            }
        };
        let is_empty = used == Used::default();
        // What each of its own questions took. It counts as one answer all the same: another line
        // of it can leave the parts out, and then nobody could tell what was counted already.
        let mut asked = Vec::new();
        for (nr, part) in parts.into_iter().enumerate() {
            let read = serde_json::from_value(part).ok();
            let read = read.and_then(|part: Part| Some((part.usage.used()?, part)));
            let Some((used, mut part)) = read else {
                said.is_odd = true;
                // It holds a place, so that the others aren't taken for all there were.
                asked.push(Used::default());
                continue;
            };
            let model = match &*part.kind {
                // It is in the numbers of the whole answer. If those are 0, this is the copy
                // of an answer that came before a summary.
                "message" if is_empty && used != Used::default() => return Said::nothing(),
                "message" => {
                    asked.push(used);
                    continue;
                }
                // Another model that this one asked.
                "advisor_message" => {
                    part.usage.is_asked_by(&usage);
                    part.model.take()
                }
                // The same model wrote a summary of what came before.
                "compaction" => {
                    // It is one request, so what is said of the whole of it goes.
                    let its = &mut part.usage;
                    for (own, of_all) in [
                        (&mut its.speed, &usage.speed),
                        (&mut its.service_tier, &usage.service_tier),
                        (&mut its.inference_geo, &usage.inference_geo),
                    ] {
                        if !of_all.is_null() {
                            own.clone_from(of_all);
                        }
                    }
                    model.clone()
                }
                _ => {
                    said.is_odd = true;
                    continue;
                }
            };
            if used != Used::default() {
                let names = ["claude", &id, &part.kind, &nr.to_string()];
                let rate = part.usage.rate(&used, &[]);
                said.answers.push(answer(&names, model, used, rate));
            }
        }
        if !is_empty {
            let rate = usage.rate(&used, &asked);
            said.answers
                .push(answer(&["claude", &id], model, used, rate));
        }
        said
    }
}

impl Usage {
    /// Nothing if one of the numbers can't be one.
    fn used(&self) -> Option<Used> {
        let (cache_write, long) = self.kept()?;
        let used = Used {
            input: self.input_tokens,
            output: self.output_tokens,
            cache_read: self.cache_read_input_tokens.unwrap_or(0),
            cache_write,
            cache_write_long: long.unwrap_or(0),
        };
        let all = [used.input, used.output, used.cache_read, used.cache_write];
        let counts = all.iter().all(|one| (0..=MOST_IN_ONE).contains(one));
        counts.then_some(used)
    }

    /// What is kept for later, and how much of it for an hour, if it says so in two parts that
    /// come to the whole. Nothing if it is said only in two parts that can't be numbers.
    fn kept(&self) -> Option<(i64, Option<i64>)> {
        let parts = self.cache_creation.as_ref().map(|parts| {
            let (short, long) = (
                parts.ephemeral_5m_input_tokens.unwrap_or(0),
                parts.ephemeral_1h_input_tokens.unwrap_or(0),
            );
            let is_real = short >= 0 && long >= 0;
            let all = is_real.then(|| short.checked_add(long)).flatten()?;
            Some((all, long))
        });
        match (self.cache_creation_input_tokens, parts) {
            (None, None) => Some((0, Some(0))),
            (None, Some(parts)) => parts.map(|(all, long)| (all, Some(long))),
            (Some(all), parts) => {
                let long = parts.flatten().filter(|(sum, _)| *sum == all);
                Some((all, long.map(|(_, long)| long)))
            }
        }
    }

    /// Takes over what the answer says of its price that asked this one, as far as it is so for
    /// both. That is said nowhere for all of it (platform.claude.com/docs, 2026-12-30: "Advisor
    /// tool", "Fast mode", "Data residency" and "Pricing"):
    /// - A tier that somebody pays for in advance isn't for the model that was asked.
    /// - Where it runs is chosen for the whole request.
    /// - Only the whole request can be asked to be fast. If it wasn't, this wasn't either. If it
    ///   was, nobody says whether this was too.
    fn is_asked_by(&mut self, whole: &Usage) {
        let or = |own: &mut Value, of_all: &Value| {
            if own.is_null() {
                own.clone_from(of_all);
            }
        };
        or(&mut self.inference_geo, &whole.inference_geo);
        if whole.service_tier != "priority" {
            or(&mut self.service_tier, &whole.service_tier);
        }
        match whole.speed == "fast" {
            true => or(&mut self.speed, &BESIDE_FAST.into()),
            false => or(&mut self.speed, &whole.speed),
        }
    }

    /// What the price goes by. The usual ones have a word too, and those say nothing new.
    /// `parts` are the questions that the answer came from, if it says them.
    fn rate(&self, used: &Used, parts: &[Used]) -> String {
        let (speed, tier) = (word(&self.speed), word(&self.service_tier));
        let geo = word(&self.inference_geo);
        let said = Priced {
            speed,
            tier: tier.filter(|tier| *tier != "standard"),
            geo: geo.filter(|geo| !["", "global", "not_available"].contains(geo)),
            says_how_long: self.kept().is_some_and(|(_, long)| long.is_some()),
            parts,
        };
        rate_of(said, used)
    }
}

/// What a field says. Something that is no text is no word that anybody knows.
fn word(field: &Value) -> Option<&str> {
    match field {
        Value::Null => None,
        Value::String(word) => Some(word),
        _ => Some("?"),
    }
}

/// Only the conversation itself. In particular, never show tool inputs, results or
/// internal reasoning. This doesn't submit any answers to the usage counter.
pub(super) fn helper_words(bytes: &[u8], mut cut: bool) -> Option<(String, bool)> {
    let mut words = Vec::new();
    for line in bytes.split(|&b| b == b'\n').filter(|line| !line.is_empty()) {
        let Ok(line) = serde_json::from_slice::<Value>(line) else {
            cut = true;
            continue;
        };
        if !matches!(line["type"].as_str(), Some("user" | "assistant")) {
            continue;
        }
        match &line["message"]["content"] {
            Value::String(text) => words.push(text.clone()),
            Value::Array(parts) => {
                for part in parts {
                    if part["type"] == "text"
                        && let Some(text) = part["text"].as_str()
                    {
                        words.push(text.to_owned());
                    }
                }
            }
            _ => cut = true,
        }
    }
    (!words.is_empty()).then(|| (words.join("\n\n"), cut))
}
