//! What both `non` and a brief say of an issue, so that one thing has one name.

use crate::{ChecksIt, Handoff, IssueView, WhoChecks};

/// What the files are called that an issue is said to change.
pub const FILES: &str = "Affected files";

/// What the name is called that Nonlinear makes for a branch. Nobody has to have made
/// a branch of that name.
pub const BRANCH_NAME: &str = "Suggested Git branch name";

/// What the reason is called that an agent gave when it let go of an issue.
pub const LET_GO: &str = "Reason for releasing the claim";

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
    /// Who has to check the work, in a sentence, and which line of the team's setting says
    /// so. Nobody, once it is finished.
    pub fn who_checks(&self) -> Option<String> {
        if self.finished_at.is_some() {
            return None;
        }
        let waits = self.status_kind == NEEDS_CHECK;
        // Where it stands comes before what its type asks for: work that nobody would
        // have had to check needs a check if a line wasn't met when it was said to be
        // done, and still does once the line is.
        let alone = self.proof_level == "checks" && !waits;
        let ChecksIt { who, set_for, .. } = &self.who_checks;
        let set = format!("(set for {set_for})");
        Some(if self.proof_level == "owner" {
            "Only the owner can accept the work.".into()
        } else if alone && self.done_means.is_empty() {
            "Marking the issue done finishes it without review.".into()
        } else if alone {
            "Once every requirement is met, marking the issue done finishes it without review."
                .into()
        } else if *who == WhoChecks::Nobody && self.proof_level == "agent" && !waits {
            format!("Marking the issue done finishes it without review {set}.")
        } else {
            match who.of_waiting() {
                WhoChecks::Owner => format!("Only the owner can review this work {set}."),
                WhoChecks::AnyOther => format!("Any other agent can review this work {set}."),
                // The line says "Nobody", and this waits for a check all the same.
                _ if *who == WhoChecks::Nobody => {
                    "Another agent must review the work before the issue is done.".into()
                }
                _ => format!(
                    "An agent using a different model family reviews this work. If none is on \
                     shift, any other agent can review it {set}."
                ),
            }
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
