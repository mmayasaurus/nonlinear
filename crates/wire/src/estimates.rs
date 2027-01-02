//! How big an issue is, on the scale of its team, and what comes of a vote on it.
use serde::{Deserialize, Serialize};

use crate::Ms;

/// Which numbers a team takes.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Scale {
    /// Estimates are hidden. One that is there, or that an agent gives, is kept.
    #[default]
    Off,
    /// Every number, so hours too.
    Any,
    Fibonacci,
    Doubling,
    Even,
    /// XS to XL, kept as the numbers of `Fibonacci`.
    Shirts,
}

/// A team's setting for estimates.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Estimates {
    pub scale: Scale,
    /// Two more steps.
    #[serde(default)]
    pub longer: bool,
    /// 0 is a step too.
    #[serde(default)]
    pub zero: bool,
    /// Above this an issue is better split into parts first.
    #[serde(default)]
    pub split_above: Option<f64>,
}

const FIBONACCI: [f64; 7] = [1., 2., 3., 5., 8., 13., 21.];
const SHIRTS: [&str; 7] = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"];
/// The last two steps of a scale belong to it only if the team says so.
const USUAL: usize = 5;

impl Estimates {
    /// The steps that can be chosen. None while estimates are off, or if any number can be.
    pub fn steps(&self) -> Vec<f64> {
        let all = match self.scale {
            Scale::Off | Scale::Any => return Vec::new(),
            Scale::Fibonacci | Scale::Shirts => FIBONACCI,
            Scale::Doubling => [1., 2., 4., 8., 16., 32., 64.],
            Scale::Even => [1., 2., 3., 4., 5., 6., 7.],
        };
        let many = if self.longer { all.len() } else { USUAL };
        let zero = self.zero.then_some(0.);
        zero.into_iter()
            .chain(all[..many].iter().copied())
            .collect()
    }

    /// Whether somebody can choose it. While estimates are off, any number is kept.
    pub fn allows(&self, size: f64) -> bool {
        size.is_finite()
            && size >= 0.
            && (matches!(self.scale, Scale::Off | Scale::Any) || self.steps().contains(&size))
    }

    /// As the team writes it: `5`, or `L`. One that isn't on its scale stays a number.
    pub fn name(&self, size: f64) -> String {
        let shirt = FIBONACCI.iter().position(|step| *step == size);
        match shirt {
            Some(at) if self.scale == Scale::Shirts => SHIRTS[at].into(),
            _ => size.to_string(),
        }
    }

    /// What can be chosen, for a sentence: `1, 2, 3, 5 or 8`.
    pub fn steps_in_words(&self) -> String {
        let steps = self.steps();
        let named = steps.iter().map(|&size| match self.scale {
            // An agent's tool takes only numbers.
            Scale::Shirts if size > 0. => format!("{size} ({})", self.name(size)),
            _ => size.to_string(),
        });
        let mut named: Vec<String> = named.collect();
        match named.pop() {
            Some(last) => format!("{} or {last}", named.join(", ")),
            None => "a number from 0 up".into(),
        }
    }

    /// Whether the team wants it split into parts first.
    pub fn is_too_big(&self, size: f64) -> bool {
        self.scale != Scale::Off && self.split_above.is_some_and(|most| size > most)
    }
}

/// The number that a shirt's size is kept as.
pub fn shirt_size(name: &str) -> Option<f64> {
    let at = SHIRTS
        .iter()
        .position(|shirt| shirt.eq_ignore_ascii_case(name))?;
    Some(FIBONACCI[at])
}

/// Somebody who was asked. Nobody sees a number before the vote is over, the owner neither.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct AskedToVote {
    /// The name of a crew member.
    pub crew: String,
    pub has_voted: bool,
    // Only the owner waiting for opinions sees delivery of a request.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub received: Option<bool>,
}

/// What the owner said in a vote. Only the owner gets it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct OwnVote {
    /// `null`: they can't say.
    pub size: Option<f64>,
    pub why: String,
}

/// A vote that runs.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RunningVote {
    pub id: i64,
    /// `null`: it ends when the owner says so.
    pub until: Option<Ms>,
    pub asked: Vec<AskedToVote>,
    pub mine: Option<OwnVote>,
}

/// What somebody said, once the vote is over.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct VoteSaid {
    /// A crew member's name, or `owner`.
    pub who: String,
    pub size: f64,
    pub why: String,
}

/// Somebody who didn't know.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct VoteSkipped {
    pub who: String,
    pub why: String,
}

/// How a vote ended. It never has an average.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum VoteResult {
    AllSay {
        size: f64,
        said: Vec<VoteSaid>,
    },
    Apart {
        low: VoteSaid,
        high: VoteSaid,
        others: Vec<VoteSaid>,
    },
    /// Nobody, or only one of several. `of` is how many were asked.
    TooFew {
        said: Vec<VoteSaid>,
        of: u32,
    },
}

/// A vote that is over.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct EndedVote {
    pub id: i64,
    pub ended_at: Ms,
    pub result: VoteResult,
    pub skipped: Vec<VoteSkipped>,
    /// Something was made of it: an estimate, or the owner left it open.
    pub settled: bool,
}

/// The votes on one issue.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct IssueVotes {
    pub issue: String,
    pub title: String,
    /// Somebody outside wrote the title.
    pub outside: bool,
    /// How the team writes its estimates.
    pub estimates: Estimates,
    /// What can be said, in words: `1, 2, 3, 5 or 8`.
    pub sizes: String,
    pub running: Option<RunningVote>,
    /// The last rounds, the newest first.
    pub ended: Vec<EndedVote>,
    /// How many rounds are over in all.
    pub rounds: u32,
}

/// The votes on one issue or on several, as many as fit one answer. The longest asked comes first.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct VotesPage {
    pub issues: Vec<IssueVotes>,
    /// How many issues there are in all.
    pub total: u32,
    /// There are more after these. Ask for them with this as `after`.
    pub next: Option<i64>,
}

/// What comes of a vote that was sent. It says no number, not even the sender's own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct VoteTaken {
    /// How many of those asked have voted by now.
    pub voted: u32,
    pub of: u32,
    /// It was the last one, and the vote is over.
    pub ended: bool,
}
