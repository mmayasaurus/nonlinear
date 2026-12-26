//! What is shown when there is no server that could show anything: `pages/problem.html`, which
//! is inside the program.
//!
//! The page can't call the app, as no page can. Each of its buttons leads to an address that
//! doesn't exist, and the window looks at every address before it goes there. So the app
//! learns which button it was, and the page goes nowhere. Only this page's window listens to
//! them.

use nonlinear_core::CoreError;
use serde::Serialize;
use serde_json::json;
use tauri::Url;

/// What went wrong, as the owner reads it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Problem {
    pub title: &'static str,
    /// What happened, and what to do next.
    pub words: String,
    /// The first one is what they most likely want.
    pub ways_out: Vec<WayOut>,
    /// What stands below in small letters.
    pub small: &'static str,
}

/// What a button does.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum WayOut {
    TryAgain,
    ShowFolder,
    Quit,
}

const WITHOUT_IT: &str = "Your agents can carry on with their work. They just can’t tell \
                          Nonlinear about it until it runs again.";

impl Problem {
    /// Nonlinear couldn't start.
    pub fn at_the_start(why: &CoreError) -> Problem {
        Problem {
            title: "Nonlinear can’t start",
            words: why.to_string(),
            ways_out: vec![WayOut::TryAgain, WayOut::Quit],
            small: WITHOUT_IT,
        }
    }

    /// It ran, and it stopped by itself.
    pub fn while_it_ran(why: &CoreError) -> Problem {
        Problem {
            title: "Nonlinear has stopped",
            ..Problem::at_the_start(why)
        }
    }

    /// With a button that shows the data folder in the Finder.
    pub fn with_its_folder(mut self) -> Problem {
        self.ways_out.insert(1, WayOut::ShowFolder);
        self
    }

    /// What gives the page its words. It runs before the page's own script.
    pub fn script(&self) -> String {
        let buttons: Vec<_> = self
            .ways_out
            .iter()
            .map(|way| json!({ "label": way.label(), "address": way.address() }))
            .collect();
        let given = json!({
            "title": self.title, "words": self.words, "small": self.small, "buttons": buttons,
        });
        format!(
            "Object.defineProperty(window, 'problem', {{ value: {given}, configurable: true }})"
        )
    }
}

impl WayOut {
    pub const ALL: [WayOut; 3] = [WayOut::TryAgain, WayOut::ShowFolder, WayOut::Quit];

    pub fn label(self) -> &'static str {
        match self {
            WayOut::TryAgain => "Try again",
            WayOut::ShowFolder => "Show the folder in the Finder",
            WayOut::Quit => "Quit",
        }
    }

    /// The address that the button leads to.
    pub fn address(self) -> &'static str {
        match self {
            WayOut::TryAgain => "do:try-again",
            WayOut::ShowFolder => "do:show-folder",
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
