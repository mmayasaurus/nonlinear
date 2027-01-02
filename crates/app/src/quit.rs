//! What is asked before the app ends.

/// A question that the Mac shows in a dialog of its own.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Question {
    pub title: String,
    pub text: String,
    /// The button that Return presses.
    pub first: String,
    pub second: Option<&'static str>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Answer {
    First,
    Second,
}

/// Who would be left alone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AtWork {
    Agents(u32),
    /// The data couldn't be looked at in time.
    Unknown,
}

/// What a copy for tests says of itself wherever the owner could take it for theirs.
pub const A_COPY: &str = "This is a test copy of Nonlinear.";

/// The question, if there is a reason to ask. `runs` are the commands of Run and Test.
pub fn before_quitting(at_work: AtWork, runs: &[String], is_everyday: bool) -> Option<Question> {
    let agents: String = match at_work {
        AtWork::Agents(0) if runs.is_empty() => return None,
        AtWork::Agents(0) => String::new(),
        AtWork::Agents(1) => {
            "1 agent is working. It can keep working but won’t hear back from Nonlinear until you \
             reopen the app."
                .into()
        }
        AtWork::Agents(many) => format!(
            "{many} agents are working. They can keep working but won’t hear back from Nonlinear \
             until you reopen the app."
        ),
        AtWork::Unknown => "Nonlinear can’t tell right now whether agents are working. They can \
                            keep working but won’t hear back from Nonlinear until you reopen the app."
            .into(),
    };
    let text = match runs {
        [] => agents,
        runs => {
            // One line each, and no more of them than a question has room for.
            let named = runs.iter().take(4).map(|run| {
                let short: String = run.chars().take(80).collect();
                format!("\n{short}")
            });
            let what = match runs.len() {
                1 => "This command is running and will stop:",
                _ => "These commands are running and will stop:",
            };
            let named: String = named.collect();
            let more = match runs.len().saturating_sub(4) {
                0 => String::new(),
                more => format!("\nand {more} more"),
            };
            let agents = if agents.is_empty() {
                agents
            } else {
                format!("\n\n{agents}")
            };
            format!("{what}{named}{more}{agents}")
        }
    };
    Some(Question {
        title: "Quit Nonlinear?".into(),
        text: if is_everyday {
            text
        } else {
            format!("{A_COPY} {text}")
        },
        first: "Keep open".into(),
        second: Some("Quit"),
    })
}

#[cfg(test)]
#[path = "quit_tests.rs"]
mod quit_tests;
