//! A room on an issue is another view of its comments.
use crate::{AskView, AttachmentView, Handoff, Ms, ProofFile};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum RoomId {
    Everyone,
    Project(i64),
    Issue(String),
    One(i64),
    Pair(i64, i64),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum SaidId {
    Comment(i64),
    Message(i64),
}

impl std::fmt::Display for SaidId {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Comment(id) => write!(f, "c{id}"),
            Self::Message(id) => write!(f, "m{id}"),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Name {
    Crew(i64),
    Holder,
    Everybody,
    Owner,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Say {
    pub room: RoomId,
    pub text: String,
    #[serde(default)]
    pub names: Vec<Name>,
    pub answers: Option<SaidId>,
    #[serde(default)]
    pub files: Vec<ProofFile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum RoomWait {
    Working,
    Full,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum NoMore {
    Rounds,
    TalkOff,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Named {
    Waits(RoomWait),
    Told(Ms),
    Read(Ms),
    NotTold(NoMore),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NamedView {
    pub who: Name,
    pub to: Option<i64>,
    pub state: Named,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Said {
    pub id: SaidId,
    pub names: Vec<NamedView>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SaidView {
    pub id: SaidId,
    pub by: String,
    pub at: Ms,
    pub text: String,
    pub outside: bool,
    pub answers: Option<SaidId>,
    pub names: Vec<NamedView>,
    pub files: Vec<AttachmentView>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum RoomLine {
    Said(SaidView),
    Asks(Box<AskView>),
    Handoff(Handoff),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RoomView {
    pub room: RoomId,
    pub name: String,
    pub new: u32,
    pub last_at: Option<Ms>,
    pub open_names: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RoomPage {
    pub lines: Vec<RoomLine>,
    pub more: bool,
    // First unread message and count, including earlier pages.
    pub unread: Option<(SaidId, u32)>,
    // Reads without a delivery notice, for the owner's messages on this page.
    pub read_by: Vec<(SaidId, i64, Ms)>,
    // Issue participants from the whole conversation, even on a short page.
    pub participants: Vec<i64>,
    pub decisions: Vec<(SaidId, i64)>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RoomReading {
    pub text: String,
    pub said: Vec<SaidView>,
    pub more: u32,
}
