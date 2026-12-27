//! What is shown when there is no server that could show anything: `pages/problem.html`, which
//! is inside the program. The words for each reason are in `reasons.rs`.
//!
//! The page can't call the app, as no page can. Each of its buttons leads to an address that
//! doesn't exist, and the window looks at every address before it goes there. So the app
//! learns which button it was, and the page goes nowhere. Only this page's window listens to
//! them.

use serde_json::{Value, json};
use tauri::Url;

use crate::quit::A_COPY;

/// What went wrong, as the owner reads it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Problem {
    pub title: &'static str,
    /// What happened, and what Nonlinear did.
    pub words: String,
    /// What to do about it, one after another.
    pub steps: Vec<String>,
    /// The first one is what they most likely want. It has the focus, so one Return presses it.
    pub ways_out: Vec<WayOut>,
    /// What stands below in small letters.
    pub small: Vec<Line>,
}

/// One line of the small letters. A button can stand in the middle of it.
pub type Line = Vec<Part>;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Part {
    Words(String),
    /// It can be called something else there than among the large buttons.
    Way(WayOut, &'static str),
}

/// What a button does.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WayOut {
    TryAgain,
    ShowFolder,
    /// Opens the folder that it was in, or the nearest one above that is there. The Finder hides
    /// the Library, so nobody finds that by looking.
    ShowPlace,
    /// Asks whether to begin with an empty database, and does nothing more by itself.
    BeginAnew,
    Quit,
}

impl Problem {
    /// Whether the page has a button for this.
    pub fn offers(&self, way: WayOut) -> bool {
        let mut small = self.small.iter().flatten();
        self.ways_out.contains(&way)
            || small.any(|part| matches!(part, Part::Way(it, _) if *it == way))
    }

    /// The one of a copy for tests, which has the same icon as the owner's own.
    pub fn of_a_copy(mut self) -> Problem {
        self.small.insert(0, vec![Part::Words(A_COPY.into())]);
        self
    }

    /// What gives the page its words. It runs before the page's own script.
    pub fn script(&self) -> String {
        let button = |way: WayOut, label| json!({ "label": label, "address": way.address() });
        let buttons = self.ways_out.iter().map(|way| button(*way, way.label()));
        let part = |part: &Part| match part {
            Part::Words(words) => json!(words),
            Part::Way(way, label) => button(*way, label),
        };
        let small = self.small.iter();
        let small = small.map(|line| line.iter().map(part).collect::<Value>());
        let given = json!({
            "title": self.title, "words": self.words, "steps": self.steps,
            "buttons": buttons.collect::<Value>(), "small": small.collect::<Value>(),
        });
        format!(
            "Object.defineProperty(window, 'problem', {{ value: {given}, configurable: true }})"
        )
    }

    /// All that stands on the page, for tests.
    #[cfg(test)]
    pub fn all_words(&self) -> String {
        let small = self.small.iter().map(|line| {
            let parts = line.iter().map(|part| match part {
                Part::Words(words) => words,
                Part::Way(_, label) => *label,
            });
            parts.collect::<String>()
        });
        let mut all = vec![self.title.to_owned(), self.words.clone()];
        all.extend(self.steps.iter().cloned());
        all.extend(self.ways_out.iter().map(|way| way.label().to_owned()));
        all.extend(small);
        all.join("\n")
    }
}

impl WayOut {
    pub const ALL: [WayOut; 5] = [
        WayOut::TryAgain,
        WayOut::ShowFolder,
        WayOut::ShowPlace,
        WayOut::BeginAnew,
        WayOut::Quit,
    ];

    pub fn label(self) -> &'static str {
        match self {
            WayOut::TryAgain => "Try again",
            WayOut::ShowFolder => "Show the folder in the Finder",
            WayOut::ShowPlace => "Show where it was in the Finder",
            WayOut::BeginAnew => "Start over with an empty Nonlinear…",
            WayOut::Quit => "Quit",
        }
    }

    /// The address that the button leads to.
    pub fn address(self) -> &'static str {
        match self {
            WayOut::TryAgain => "do:try-again",
            WayOut::ShowFolder => "do:show-folder",
            WayOut::ShowPlace => "do:show-place",
            WayOut::BeginAnew => "do:begin-anew",
            WayOut::Quit => "do:quit",
        }
    }

    /// The button that an address belongs to.
    pub fn of(url: &Url) -> Option<WayOut> {
        WayOut::ALL
            .into_iter()
            .find(|way| way.address() == url.as_str())
    }
}

#[cfg(test)]
#[path = "problem_tests.rs"]
mod problem_tests;
