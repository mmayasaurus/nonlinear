//! Only numbers and known categories out of a program's context report.
//! In particular, no paths, tool names or conversation fragments.
use nonlinear_wire::{Fill, FillPart, TurnTokens};
use serde_json::Value;

use super::{Heard, ReplyTo, Said, forms::Question};

// Measure the accepted request, after any retry without older attachments.
// Earlier files are part of their messages. New file text follows the question.
pub(super) fn included(said: &Said, question: &Question) {
    if let Some((last, previous)) = question.turns.split_last() {
        let earlier = previous
            .iter()
            .map(|t| t.words.chars().count())
            .sum::<usize>();
        let file_text = last
            .words
            .strip_prefix(&said.words)
            .unwrap_or_default()
            .chars()
            .count();
        said.answer.send(Heard::Included {
            earlier: earlier.try_into().unwrap_or(u32::MAX),
            file_text: file_text.try_into().unwrap_or(u32::MAX),
        });
    }
}

pub(super) fn number(value: &Value) -> Option<u32> {
    value.as_u64()?.try_into().ok()
}

pub(super) fn claude(value: &Value) -> Option<Fill> {
    let used = number(&value["totalTokens"]).or_else(|| number(&value["total_tokens"]))?;
    let of = number(&value["rawMaxTokens"])
        .or_else(|| number(&value["raw_max_tokens"]))
        .or_else(|| number(&value["maxTokens"]))
        .filter(|n| *n > 0);
    let mut parts = Vec::new();
    let mut left = used;
    for row in value["categories"].as_array().into_iter().flatten() {
        if row["kind"] != "used" {
            continue;
        }
        let part = match row["id"].as_str().or_else(|| row["name"].as_str()) {
            Some(
                "system_prompt" | "memory_files" | "custom_agents" | "skills" | "mcp_instructions"
                | "System prompt" | "Memory files" | "Skills" | "Custom agents",
            ) => FillPart::Instructions,
            Some("system_tools" | "mcp_tools" | "System tools" | "MCP tools" | "Tools") => {
                FillPart::Tools
            }
            Some("messages" | "Messages") => FillPart::Talk,
            _ => continue,
        };
        if let Some(n) = number(&row["tokens"]).filter(|n| *n <= left) {
            left -= n;
            if let Some((_, count)) = parts.iter_mut().find(|(kind, _)| *kind == part) {
                *count += n;
            } else {
                parts.push((part, n));
            }
        }
    }
    let cutoff = number(&value["autoCompactThreshold"])
        .filter(|n| value["isAutoCompactEnabled"] != false && *n > 0 && Some(*n) < of);
    Some(Fill {
        used: Some(used),
        of,
        cutoff,
        parts,
        ..Fill::default()
    })
}

pub(super) fn codex(to: &ReplyTo, usage: &Value) {
    let total = &usage["total"];
    let count = |key: &str| total[key].as_u64().filter(|n| *n < (1 << 53));
    if let Some(total) = count("totalTokens") {
        let output = count("outputTokens").filter(|n| *n <= total);
        to.send(Heard::ThreadTokens(TurnTokens {
            total,
            output,
            reread: count("cachedInputTokens").filter(|n| *n <= total - output.unwrap_or(0)),
        }));
    }
    if let Some(used) = number(&usage["last"]["totalTokens"]) {
        to.send(Heard::Fill(Fill {
            used: Some(used),
            of: number(&usage["modelContextWindow"]).filter(|n| *n > 0),
            ..Fill::default()
        }));
    }
}

// A key or a local engine reads the history we send. Only use the returned
// counts for that request, never the byte-based estimates used to reserve cost.
pub(super) fn sent(to: &ReplyTo, tokens: TurnTokens, of: Option<u32>) {
    to.send(Heard::TurnTokens(tokens));
    to.send(Heard::Fill(Fill {
        used: tokens.total.try_into().ok(),
        of: of.filter(|n| *n > 0),
        ..Fill::default()
    }));
}
