//! Pull requests on GitHub, and how the link to GitHub is doing.
//!
//! Whoever opened a pull request wrote its title and the name of its branch, so both are
//! texts from outside. Only `PullView` has them.

use serde::{Deserialize, Serialize};

use crate::Ms;

/// How a pull request is tied to one issue. When words disagree, the last kind in
/// this order wins, so a weaker promise always holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum PullKind {
    Finishes,
    Part,
    Related,
    Not,
}

impl PullKind {
    pub const ALL: [Self; 4] = [Self::Finishes, Self::Part, Self::Related, Self::Not];

    /// The one word for it, as it is stored and sent.
    pub fn word(self) -> &'static str {
        match self {
            Self::Finishes => "finishes",
            Self::Part => "part",
            Self::Related => "related",
            Self::Not => "not",
        }
    }
}

/// How far along a pull request is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum PullState {
    Draft,
    /// It is open, and ready to be looked at.
    Open,
    /// Into whatever branch that was.
    Merged,
    /// It was closed and not merged.
    Closed,
}

impl PullState {
    pub const ALL: [PullState; 4] = [
        PullState::Draft,
        PullState::Open,
        PullState::Merged,
        PullState::Closed,
    ];

    /// The one word for it, as it is stored and sent.
    pub fn word(self) -> &'static str {
        match self {
            PullState::Draft => "draft",
            PullState::Open => "open",
            PullState::Merged => "merged",
            PullState::Closed => "closed",
        }
    }
}

/// A pull request as a row or a card shows it. Nothing in it was written by somebody outside.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PullMark {
    /// The repository, such as `somebody/something`.
    pub repo: String,
    pub number: u32,
    pub state: PullState,
    /// It comes from a copy of the repository, so anybody can have opened it. It moves
    /// nothing until it is merged.
    pub from_outside: bool,
}

/// A pull request as its issue shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PullView {
    pub repo: String,
    pub number: u32,
    pub state: PullState,
    pub from_outside: bool,
    /// Always a text from outside.
    pub title: String,
    /// The same.
    pub branch: String,
    /// Where it is on GitHub. Nonlinear makes this from the repository and the number, and
    /// takes no address from outside.
    pub url: String,
}

impl PullView {
    /// One sentence about it for an agent, and what its title comes after. The title itself is
    /// from outside, so it is quoted below this.
    pub fn label(&self) -> String {
        let is = match self.state {
            PullState::Draft => "is a draft",
            PullState::Open => "is open",
            PullState::Merged => "was merged",
            PullState::Closed => "was closed without being merged",
        };
        let from = match self.from_outside {
            true => ", from a copy of it,",
            false => "",
        };
        let PullView { repo, number, .. } = self;
        format!("Pull request {number} of {repo}{from} {is}. Its title")
    }
}

/// How the link to GitHub is doing. Nothing of it is in the database.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct GitHubNow {
    pub gh: GhState,
    /// The repositories of all teams, each once, by name.
    pub repos: Vec<RepoNow>,
}

/// How GitHub's own program `gh` is doing.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum GhState {
    Fine,
    /// It isn't on this Mac.
    NotThere,
    /// It is, and nobody is signed in to it.
    NotSignedIn,
    /// GitHub hasn't answered since then. It is tried again by itself.
    Away {
        since: Ms,
    },
    /// GitHub wants to be left alone until then.
    Waits {
        until: Ms,
    },
    /// This copy of Nonlinear asks GitHub nothing: a backup that is looked into, one to
    /// practice in, or one that wasn't given the program.
    Off,
}

/// A linked repository.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RepoNow {
    /// As its teams have it.
    pub name: String,
    /// When GitHub last answered about it since Nonlinear started.
    pub looked_at: Option<Ms>,
    /// GitHub doesn't know it under this name, or gives another repository, or whoever is
    /// signed in can't open it.
    pub gone: bool,
    /// What is wrong with this one, for a person, though there are answers about others: there is
    /// none about it, and it is asked for again by itself, or some pull requests may be missing.
    pub trouble: Option<String>,
}

/// A repository that the owner can link.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RepoChoice {
    /// Such as `somebody/something`.
    pub name: String,
    pub private: bool,
    /// When somebody last pushed to it, if ever.
    pub pushed_at: Option<Ms>,
}
