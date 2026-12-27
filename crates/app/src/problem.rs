//! What is shown when there is no server that could show anything: `pages/problem.html`, which
//! is inside the program.
//!
//! The page can't call the app, as no page can. Each of its buttons leads to an address that
//! doesn't exist, and the window looks at every address before it goes there. So the app
//! learns which button it was, and the page goes nowhere. Only this page's window listens to
//! them.

use std::path::Path;

use nonlinear_core::CoreError;
use serde::Serialize;
use serde_json::json;
use tauri::Url;

use crate::quit::A_COPY;

/// What went wrong, as the owner reads it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Problem {
    pub title: &'static str,
    /// What happened, and what to do next.
    pub words: String,
    /// The first one is what they most likely want.
    pub ways_out: Vec<WayOut>,
    /// What stands below in small letters.
    pub small: String,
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
            small: WITHOUT_IT.into(),
        }
    }

    /// It ran, and it stopped by itself.
    pub fn while_it_ran(why: &CoreError) -> Problem {
        Problem {
            title: "Nonlinear has stopped",
            ..Problem::at_the_start(why)
        }
    }

    /// The server has ended, and something in it still waits for the disk. This doesn't ask the
    /// disk for anything.
    pub fn still_finishing() -> Problem {
        Problem {
            title: "Nonlinear isn’t ready yet",
            words: "It is still finishing something from before, and waits for the disk. If your \
                    issues are on another disk, check that it is connected. Then try again."
                .into(),
            ways_out: vec![WayOut::TryAgain, WayOut::Quit],
            small: WITHOUT_IT.into(),
        }
    }

    /// There was data in this folder while the app ran, and it is gone. Nothing was opened, or an
    /// empty Nonlinear would have begun in its place.
    pub fn gone(folder: &Path, is_folder_there: bool) -> Problem {
        let words = if is_folder_there {
            "The database with your issues is missing from Nonlinear’s folder. Nonlinear has \
             changed nothing. If you moved it yourself, put it back and try again."
                .into()
        } else {
            format!(
                "The folder that Nonlinear keeps them in isn’t there any more:\n{}\nNonlinear \
                 has changed nothing. If you moved it yourself, put it back and try again. If it \
                 is on another disk, connect that one first.",
                folder.display()
            )
        };
        Problem {
            title: "Your issues aren’t where they were",
            words,
            ways_out: vec![WayOut::TryAgain, WayOut::Quit],
            small: WITHOUT_IT.into(),
        }
    }

    /// With a button that shows the data folder in the Finder.
    pub fn with_its_folder(mut self) -> Problem {
        self.ways_out.insert(1, WayOut::ShowFolder);
        self
    }

    /// The one of a copy for tests, which has the same icon as the owner's own.
    pub fn of_a_copy(mut self) -> Problem {
        self.small = format!("{A_COPY} {}", self.small);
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
