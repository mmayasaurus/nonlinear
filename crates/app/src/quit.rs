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

/// The question, if there is a reason to ask.
pub fn before_quitting(at_work: AtWork, is_everyday: bool) -> Option<Question> {
    let text: String = match at_work {
        AtWork::Agents(0) => return None,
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
