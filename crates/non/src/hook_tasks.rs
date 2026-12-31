//! The fields documented for SubagentStart and SubagentStop, the result of
//! Agent, and the complete list at Stop. Never forward a transcript or output path.

use nonlinear_wire::{HookTask, RunningState, RunsSaid};
use serde_json::Value;

use super::{Event, Program};

fn word(value: &Value) -> Option<String> {
    let word = value.as_str()?.trim();
    (!word.is_empty()).then(|| word[..word.floor_char_boundary(4096)].to_owned())
}

fn last(text: &str) -> String {
    text[text.ceil_char_boundary(text.len().saturating_sub(200 * 1024 + 4))..].to_owned()
}

fn state(value: &Value) -> Option<RunningState> {
    match value.as_str()? {
        "completed" | "done" => Some(RunningState::Done),
        "failed" => Some(RunningState::Failed),
        "stopped" | "killed" | "cancelled" => Some(RunningState::Stopped),
        "waiting_for_approval" => Some(RunningState::AsksYou),
        "running" | "async_launched" => Some(RunningState::Works),
        _ => None,
    }
}

impl Event {
    pub(super) fn tasks(&self, program: Program) -> Option<RunsSaid> {
        let event = self.hook_event_name.as_str()?;
        let helper = || {
            Some(HookTask {
                id: word(&self.agent_id)?,
                what: word(&self.agent_type),
                model: word(&self.model),
                ..Default::default()
            })
        };
        match event {
            "SubagentStart" => Some(RunsSaid::Began(helper()?)),
            "SubagentStop" => Some(RunsSaid::Ended(HookTask {
                last: self.last_assistant_message.as_str().map(last),
                ..helper()?
            })),
            _ if program != Program::Claude => None,
            "PostToolUse" if matches!(self.tool_name.as_str(), Some("Agent" | "Task")) => {
                let (input, result) = (&self.tool_input, &self.tool_response);
                let text = result["content"].as_array().and_then(|parts| {
                    parts.iter().rev().find(|p| p["type"] == "text")?["text"].as_str()
                });
                Some(RunsSaid::Named(HookTask {
                    id: word(&result["agentId"])?,
                    what: word(&input["prompt"])
                        .or_else(|| word(&input["description"]))
                        .or_else(|| word(&result["description"])),
                    model: word(&result["resolvedModel"]).or_else(|| word(&input["model"])),
                    under: word(&self.agent_id),
                    last: text.map(last),
                    state: state(&result["status"]),
                    ..Default::default()
                }))
            }
            "PostToolUse" | "PostToolUseFailure" => Some(RunsSaid::Began(helper()?)),
            "Stop" if !self.agent_id.is_string() => {
                let tasks = self.background_tasks.as_array()?;
                let mut all = Vec::new();
                for task in tasks {
                    let command = match task["type"].as_str()? {
                        "subagent" => false,
                        "shell" | "monitor" => true,
                        _ => continue,
                    };
                    all.push(HookTask {
                        id: word(&task["id"])?,
                        command,
                        // A shell command can contain a password. Only share its description.
                        what: word(&task["description"]).or_else(|| {
                            if command {
                                Some("a command".into())
                            } else {
                                word(&task["agent_type"])
                            }
                        }),
                        state: state(&task["status"]),
                        ..Default::default()
                    });
                }
                Some(RunsSaid::All(all))
            }
            _ => None,
        }
    }
}
