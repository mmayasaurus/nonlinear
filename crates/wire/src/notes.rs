//! Threads share their states and replies. Only the place depends on the kind of note.
use crate::{Area, Ms};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum PinnedTo {
    Canvas { canvas: i64, spot: Spot },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Spot {
    pub change: i64,
    pub mark: CanvasMark,
    pub on: Vec<On>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum CanvasMark {
    Point {
        x: f64,
        y: f64,
    },
    Box(Area),
    Loop(Vec<(f64, f64)>),
    /// About the canvas as a whole, and no spot on it.
    Whole,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct On {
    pub thing: u32,
    /// Fractions of the thing's width and height.
    pub within: Area,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ScreenPart {
    pub name: Option<String>,
    pub id: Option<String>,
    pub role: String,
    pub text: String,
    /// The path from the root, with a slash between levels.
    pub path: String,
    pub at: Area,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Found {
    Sure,
    Guess,
    Lost,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum NoteState {
    Open,
    Did,
    Settled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum NotesOf {
    All,
    Canvas(i64),
    Issue(String),
    For(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewNote {
    pub pin: PinnedTo,
    pub body: String,
    pub for_who: Option<String>,
    pub picture: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NoteView {
    pub id: i64,
    pub pin: PinnedTo,
    pub found: Found,
    pub state: NoteState,
    pub body: String,
    pub author: String,
    pub at: Ms,
    pub for_who: Option<String>,
    pub replies: Vec<NoteReply>,
    pub seen_by: Vec<NoteSeen>,
    pub picture: Option<String>,
    /// The issue that was made of it, unless that is in the trash.
    #[serde(default)]
    pub issue: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NoteReply {
    pub id: i64,
    pub author: String,
    pub body: String,
    pub change_ref: Option<String>,
    pub at: Ms,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NoteSeen {
    pub who: String,
    pub reply: Option<i64>,
    pub at: Ms,
}
