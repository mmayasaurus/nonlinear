//! One start of the server after another, and what became of each. "Try again" begins the next.
//!
//! Every menu, the red button and quitting look in here, on the main thread. So nothing here
//! asks the disk, which may take as long as it likes: a problem comes in ready to be shown.

use crate::problem::Problem;
use crate::running::Running;

pub struct Life {
    /// Of the start that counts. Labels of windows end with it.
    pub number: u64,
    pub now: Now,
}

pub enum Now {
    NotYet,
    Starting {
        /// It may end before anybody knows that it began.
        ended: Option<Problem>,
        /// A window comes into sight when it runs.
        in_sight: bool,
        /// The page that somebody wants to see meanwhile, by a menu or a click on a notice.
        wanted: Option<String>,
        /// It no longer waits for the last server.
        has_folder: bool,
    },
    Running(Running),
    Stopped(Problem),
}

impl Life {
    pub fn new() -> Life {
        Life {
            number: 0,
            now: Now::NotYet,
        }
    }

    /// The number of a new start. Nothing if there is nothing to start.
    pub fn start(&mut self, in_sight: bool) -> Option<u64> {
        if matches!(self.now, Now::Starting { .. } | Now::Running(_)) {
            return None;
        }
        self.number += 1;
        self.now = Now::Starting {
            ended: None,
            in_sight,
            wanted: None,
            has_folder: false,
        };
        Some(self.number)
    }

    /// Takes the server of this start out, for whoever stops it to begin another start at
    /// once. Nothing if it isn't the one that counts and runs.
    pub fn take_to_start_again(&mut self, number: u64) -> Option<Running> {
        if self.number != number {
            return None;
        }
        match std::mem::replace(&mut self.now, Now::NotYet) {
            Now::Running(running) => Some(running),
            other => {
                self.now = other;
                None
            }
        }
    }

    /// Whether the server of this start is the one that counts, and hasn't stopped.
    pub fn is_served_by(&self, number: u64) -> bool {
        self.number == number && matches!(self.now, Now::Starting { .. } | Now::Running(_))
    }

    /// The start has the folder now, and makes a server there. False if the app ends meanwhile.
    pub fn got_the_folder(&mut self) -> bool {
        let Now::Starting { has_folder, .. } = &mut self.now else {
            return false;
        };
        *has_folder = true;
        true
    }

    /// The page that somebody has asked for while it started, if anybody has.
    pub fn take_wanted(&mut self) -> Option<String> {
        match &mut self.now {
            Now::Starting { wanted, .. } => wanted.take(),
            _ => None,
        }
    }

    /// The start has come to something. Gives back whether a window comes into sight for it. A
    /// problem is always shown.
    pub fn began(&mut self, begun: Result<Running, Problem>) -> bool {
        let Now::Starting {
            ended, in_sight, ..
        } = &mut self.now
        else {
            // The app ends, and nobody would ever stop this server. Dropping it does.
            return false;
        };
        let (ended, in_sight) = (ended.take(), *in_sight);
        self.now = match (begun, ended) {
            (Ok(running), None) => Now::Running(running),
            (Ok(_), Some(problem)) | (Err(problem), _) => Now::Stopped(problem),
        };
        in_sight || matches!(self.now, Now::Stopped(_))
    }

    /// The server of one start ended by itself. Gives back whether that has to be shown now.
    pub fn ended(&mut self, number: u64, problem: Problem) -> bool {
        // An old one that needed long to end. Another one runs by now.
        if self.number != number {
            return false;
        }
        if let Now::Starting { ended, .. } = &mut self.now {
            *ended = Some(problem);
            return false;
        }
        self.now = Now::Stopped(problem);
        true
    }
}

#[cfg(test)]
#[path = "life_tests.rs"]
mod life_tests;
