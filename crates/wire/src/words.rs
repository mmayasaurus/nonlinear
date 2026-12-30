//! What both `non` and a brief say of an issue, so that one thing has one name.

use crate::{Handoff, IssueView};

/// What the files are called that an issue is said to change.
pub const FILES: &str = "Files it changes";

/// What the name is called that Nonlinear makes for a branch. Nobody has to have made
/// a branch of that name.
pub const BRANCH_NAME: &str = "A git branch for it could be called";

/// What the reason is called that an agent gave when it let go of an issue.
pub const LET_GO: &str = "Why it was let go";

/// The kind of status in which finished work waits to be checked.
pub const NEEDS_CHECK: &str = "needs_check";

/// Why an agent has to stand down that isn't in the crew any more, as an answer names it.
pub const RETIRED: &str = "retired";

/// What an agent hears that the owner has retired, whatever it asked for. The server says
/// it to a call that was on its way, and `non` from the next one on.
pub fn retired(name: &str) -> String {
    format!(
        "\"{name}\" was retired by the owner. STAND DOWN: stop working. If that is a mistake, \
         tell the owner; they can bring \"{name}\" back."
    )
}

impl IssueView {
    /// Who has to check the work, in a sentence. Nobody, once it is finished.
    pub fn who_checks(&self) -> Option<&'static str> {
        if self.finished_at.is_some() {
            return None;
        }
        // Where it stands comes before what its type asks for: work that nobody would
        // have had to check needs a check if a line wasn't met when it was said to be
        // done, and still does once the line is.
        let alone = self.proof_level == "checks" && self.status_kind != NEEDS_CHECK;
        Some(if self.owner_accepts {
            "Only the owner can accept the work."
        } else if !alone && self.own_checks {
            "An agent has to check the work. That can be the one that did it."
        } else if !alone {
            "Another agent has to check the work before it is done."
        } else if self.done_means.is_empty() {
            "Saying done finishes it, and nobody has to check it."
        } else {
            "Once every line is met, saying done finishes it, and nobody has to check it."
        })
    }
}

impl Handoff {
    /// Whether it says anything that isn't on the issue already. The branch in one
    /// that Nonlinear wrote is only the name that a branch could have.
    pub fn says_something(&self) -> bool {
        let branch = self.branch.as_deref().filter(|_| !self.automatic);
        [
            self.reason.as_deref().unwrap_or_default(),
            &self.tried,
            &self.works,
            &self.next,
            branch.unwrap_or_default(),
        ]
        .iter()
        .any(|text| !text.trim().is_empty())
    }

    /// What its branch is called.
    pub fn branch_is(&self) -> &'static str {
        if self.automatic {
            BRANCH_NAME
        } else {
            "Branch"
        }
    }
}

/// The reason given on both a claim and a request for work.
pub fn waiting_for_owner(waiting: u32) -> String {
    match waiting {
        0 => "The owner has paused new work.".into(),
        1 => "1 thing waits for the owner.".into(),
        n => format!("{n} things wait for the owner."),
    }
}
