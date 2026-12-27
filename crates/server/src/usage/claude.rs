//! The lines of Claude Code's session files.
//!
//! Where the knowledge of the form comes from, on 2026-12-27. The source of these readers wasn't
//! read itself, only what a tool told about it, and no real file was looked at:
//! - Which files there are: Claude Code's documentation (code.claude.com/docs/en/sessions and
//!   claude-directory). It also says that the form of the lines is its own affair and changes
//!   from one version to the next. So whatever isn't as described here is said to be odd.
//! - The fields of a line: the readers `llm-tokei` 0.1.6 and `obol-core` 0.4.0 (docs.rs), and
//!   the glossary of Apache SkyWalking's AI sessionizer. They agree on `type`, `sessionId`,
//!   `timestamp`, and `message` with `id`, `model` and `usage`.
//! - That an answer has a line for each of its parts, each with the numbers of the whole answer:
//!   the same glossary (2.09 lines for each on average, tied together by `message.id`), and
//!   `obol-core`, which takes the last one. Later lines have as much or more, so the largest
//!   number of each kind is the same.
//! - That a line of a helper has the `sessionId` of the session that started it: the notes on
//!   session files that come with `oh-my-opencode` 4.18.2, as a search showed them.
//!
//! `ccusage` does the same job (ccusage.com). Its source wasn't looked at.
//!
//! Known to be missing, because the program itself writes it down like that: some versions
//! write a small number for `input_tokens` before the real one is known.

use jiff::Timestamp;
use nonlinear_core::{Answer, MOST_IN_ONE, Used, is_a_models_name, is_a_runs_name};
use serde::Deserialize;

use super::{Lines, Said, names, number};

/// What the program writes itself, without asking a model.
const OF_ITSELF: &str = "<synthetic>";

pub(super) struct Claude;

impl Lines for Claude {
    fn read(&mut self, line: &[u8]) -> Said {
        let Ok(line) = std::str::from_utf8(line) else {
            return Said::Odd;
        };
        if !names(line, &["\"assistant\"", "\"output_tokens\""]) {
            return Said::Nothing;
        }
        // An error of these would have words of the line in it, so none is kept.
        match serde_json::from_str::<Kind>(line).map(|line| line.kind) {
            Ok(Some(kind)) if kind == "assistant" => match serde_json::from_str::<Line>(line) {
                Ok(line) => line.said(),
                Err(_) => Said::Odd,
            },
            // What came back from a helper, and how it is getting on. Its answers are in a file
            // of their own.
            Ok(Some(kind)) if kind == "user" || kind == "progress" => Said::Nothing,
            Ok(_) if !names(line, &["\"output_tokens\""]) => Said::Nothing,
            _ => Said::Odd,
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
    timestamp: String,
    message: Message,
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
}

#[derive(Deserialize)]
struct CacheCreation {
    ephemeral_5m_input_tokens: Option<i64>,
    ephemeral_1h_input_tokens: Option<i64>,
}

impl Line {
    fn said(self) -> Said {
        let Message { id, model, usage } = self.message;
        if model.as_deref() == Some(OF_ITSELF) {
            return Said::Nothing;
        }
        let (Some(id), Some(usage)) = (id.filter(|id| !id.is_empty()), usage) else {
            return Said::Odd;
        };
        let used = Used {
            input: usage.input_tokens,
            output: usage.output_tokens,
            cache_read: usage.cache_read_input_tokens.unwrap_or(0),
            cache_write: usage.kept(),
        };
        let all = [used.input, used.output, used.cache_read, used.cache_write];
        let counts = all.iter().all(|one| (0..=MOST_IN_ONE).contains(one));
        let at = self.timestamp.parse::<Timestamp>().ok();
        let (Some(at), true) = (at, counts && is_a_runs_name(&self.run)) else {
            return Said::Odd;
        };
        if used == Used::default() {
            return Said::Nothing;
        }
        Said::Answer(Answer {
            id: number(&["claude", &id]),
            run: self.run,
            at: at.as_millisecond(),
            model: model.filter(|model| is_a_models_name(model)),
            used,
        })
    }
}

impl Usage {
    fn kept(&self) -> i64 {
        let parts = || {
            let parts = self.cache_creation.as_ref()?;
            let (short, long) = (
                parts.ephemeral_5m_input_tokens.unwrap_or(0),
                parts.ephemeral_1h_input_tokens.unwrap_or(0),
            );
            short.checked_add(long)
        };
        self.cache_creation_input_tokens.or_else(parts).unwrap_or(0)
    }
}
