//! What Claude Code and Codex write to a hook, in the shape that a trial showed on
//! 2026-12-26. The names and paths are made up.

use std::path::Path;

use serde_json::{Value, json};

/// A program that runs hooks: what it calls itself, and the name of its session.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Session<'a> {
    pub program: &'a str,
    pub name: &'a str,
}

pub fn claude(name: &str) -> Session<'_> {
    Session {
        program: "claude",
        name,
    }
}

pub fn codex(name: &str) -> Session<'_> {
    Session {
        program: "codex",
        name,
    }
}

impl Session<'_> {
    fn event(self, folder: &Path, event: &str, more: Value) -> Value {
        let mut all = json!({
            "session_id": self.name,
            "transcript_path": format!("/transcripts/{}.jsonl", self.name),
            "cwd": folder,
            "hook_event_name": event,
        });
        let in_a_turn = !event.starts_with("Session");
        let own = match (self.program, in_a_turn) {
            ("claude", true) => json!({
                "prompt_id": "prompt-1",
                "permission_mode": "bypassPermissions",
                "effort": { "level": "high" },
                "model": "a-model",
                "context_window": { "context_window_size": 200000 },
            }),
            ("codex", true) => json!({
                "turn_id": "turn-1",
                "model": "a-model",
                "permission_mode": "bypassPermissions",
            }),
            _ => json!({}),
        };
        for fields in [own, more] {
            for (name, value) in fields.as_object().unwrap() {
                all[name] = value.clone();
            }
        }
        all
    }

    pub fn starts(self, folder: &Path, source: &str) -> Value {
        self.event(folder, "SessionStart", json!({ "source": source }))
    }

    /// The Codex app does this by itself, beside the real session.
    pub fn starts_without_a_transcript(self, folder: &Path) -> Value {
        let more = json!({ "source": "fork", "transcript_path": null });
        self.event(folder, "SessionStart", more)
    }

    /// Somebody has typed something.
    pub fn is_told(self, folder: &Path) -> Value {
        self.event(folder, "UserPromptSubmit", json!({ "prompt": "Go on" }))
    }

    /// A command is about to be started.
    pub fn starts_a_command(self, folder: &Path) -> Value {
        let more = json!({
            "tool_name": "Bash",
            "tool_input": { "command": "ls", "description": "List files" },
            "tool_use_id": "tool-1",
        });
        self.event(folder, "PreToolUse", more)
    }

    pub fn used_a_tool(self, folder: &Path) -> Value {
        let more = json!({
            "tool_name": "Bash",
            "tool_input": { "command": "ls", "description": "List files" },
            "tool_response": { "stdout": "a.txt", "stderr": "", "interrupted": false },
            "tool_use_id": "tool-1",
            "duration_ms": 12,
        });
        self.event(folder, "PostToolUse", more)
    }

    pub fn stops(self, folder: &Path, again: bool) -> Value {
        let more = json!({
            "stop_hook_active": again,
            "last_assistant_message": "All done.",
            "background_tasks": [],
            "session_crons": [],
        });
        self.event(folder, "Stop", more)
    }

    pub fn ends(self, folder: &Path, reason: &str) -> Value {
        self.event(folder, "SessionEnd", json!({ "reason": reason }))
    }
}
