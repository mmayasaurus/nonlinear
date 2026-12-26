//! What both `non` and a brief say of an issue, so that one thing has one name.

use crate::{Handoff, IssueView};

/// What the files are called that an issue is said to change.
pub const FILES: &str = "Files it changes";

/// What the name is called that Nonlinear makes for a branch. Nobody has to have made
/// a branch of that name.
pub const BRANCH_NAME: &str = "A git branch for it could be called";

impl IssueView {
    /// Who has to check the work, in a sentence.
    pub fn who_checks(&self) -> &'static str {
        match self.proof_level.as_str() {
            _ if self.owner_accepts => "Only the owner can accept the work.",
            "checks" => "Once every line is met, it is done, and nobody has to check it.",
            _ => "Another agent has to check the work before it is done.",
        }
    }
}

impl Handoff {
    /// Whether it says anything that isn't on the issue already. The branch in one
    /// that Nonlinear wrote is only the name that a branch could have.
    pub fn says_something(&self) -> bool {
        let branch = self.branch.as_deref().filter(|_| !self.automatic);
        [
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
