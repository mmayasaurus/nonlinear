//! One ledger per turn. Keep finished IDs until the turn ends. A result can
//! be the first report of execution, but never the first report of consent.
use std::collections::BTreeMap;
use std::collections::btree_map::Entry;
use std::time::Instant;

use serde_json::Value;

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Outcome {
    Completed,
    Failed,
    Declined,
    Cancelled,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Phase {
    Proposed,
    Asked,
    Allowed(Instant),
    Declined(Instant),
    Begun,
    Over(Outcome),
}

pub(super) struct Steps<T>(BTreeMap<String, (T, Phase)>);

impl<T> Steps<T> {
    pub fn new() -> Self {
        Self(BTreeMap::new())
    }

    pub fn propose(&mut self, id: &str, data: T) -> Option<()> {
        if id.is_empty() {
            return None;
        }
        let Entry::Vacant(slot) = self.0.entry(id.into()) else {
            return None;
        };
        slot.insert((data, Phase::Proposed));
        Some(())
    }

    pub fn ask(&mut self, id: &str) -> Option<&T> {
        let (data, phase) = self.0.get_mut(id)?;
        if *phase != Phase::Proposed {
            return None;
        }
        *phase = Phase::Asked;
        Some(data)
    }

    pub fn answer(&mut self, id: &str, yes: bool) -> Option<()> {
        let (_, phase) = self.0.get_mut(id)?;
        if *phase != Phase::Asked {
            return None;
        }
        // A report queued in the pipe while the pane was open predates the answer.
        let now = Instant::now();
        *phase = if yes {
            Phase::Allowed(now)
        } else {
            Phase::Declined(now)
        };
        Some(())
    }

    // Only a proposal covered by the owner's sandbox choice can start
    // without a question. Asking once permanently closes this route.
    pub fn sandboxed(&mut self, id: &str, covers: impl FnOnce(&T) -> bool) -> bool {
        let Some((data, phase)) = self.0.get_mut(id) else {
            return false;
        };
        if *phase == Phase::Proposed {
            if !covers(data) {
                return false;
            }
            *phase = Phase::Begun;
        }
        true
    }

    pub fn progress(&mut self, id: &str, at: Instant) -> Option<&T> {
        let (data, phase) = self.0.get_mut(id)?;
        match phase {
            Phase::Allowed(since) if at >= *since => *phase = Phase::Begun,
            Phase::Begun => (),
            _ => return None,
        }
        Some(data)
    }

    pub fn finish(&mut self, id: &str, at: Instant, outcome: Outcome) -> Option<&T> {
        match outcome {
            Outcome::Completed | Outcome::Failed => {
                self.progress(id, at)?;
            }
            Outcome::Declined if matches!(self.get(id)?.1, Phase::Declined(since) if at >= since) =>
                {}
            // Only a sibling cancelled before its question can take this path.
            Outcome::Cancelled if self.get(id)?.1 == Phase::Proposed => (),
            _ => return None,
        }
        let (data, phase) = self.0.get_mut(id)?;
        *phase = Phase::Over(outcome);
        Some(data)
    }

    pub fn get(&self, id: &str) -> Option<(&T, Phase)> {
        self.0.get(id).map(|(data, phase)| (data, *phase))
    }

    pub fn has_running(&self) -> bool {
        self.0
            .values()
            .any(|(_, phase)| matches!(phase, Phase::Allowed(_) | Phase::Begun))
    }

    pub fn all_over(&self) -> bool {
        self.0
            .values()
            .all(|(_, phase)| matches!(phase, Phase::Over(_)))
    }
}

// Plain chats tolerate new informational events. Inspect protocol kinds at
// every depth, never words in a message or a command quoted by a person.
pub(super) fn execution(value: &Value) -> bool {
    match value {
        Value::Array(parts) => parts.iter().any(execution),
        Value::Object(fields) => fields.iter().any(|(key, value)| {
            if matches!(
                key.as_str(),
                "type" | "subtype" | "method" | "kind" | "stop_reason"
            ) && let Some(kind) = value.as_str()
            {
                let name = kind.to_ascii_lowercase().replace(['_', '-'], "");
                return [
                    "tool",
                    "command",
                    "filechange",
                    "mcp",
                    "functioncall",
                    "hook",
                    "taskstarted",
                    "taskprogress",
                    "taskupdated",
                    "tasknotification",
                    "backgroundtasks",
                    "backgroundterminals",
                    "filespersisted",
                    "elicitation",
                    "thread/realtime",
                    "requestapproval",
                ]
                .iter()
                .any(|s| name.contains(s));
            }
            execution(value)
        }),
        _ => false,
    }
}
