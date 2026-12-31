//! A canvas is numbered within the store. Things and changes are numbered within a canvas.
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum CanvasOf {
    All,
    Project(i64),
    Issue(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewCanvas {
    pub of: CanvasOf,
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CanvasRow {
    pub id: i64,
    pub of: CanvasOf,
    pub title: String,
    pub change: i64,
    /// When something was last drawn. Until then, when it was made.
    #[serde(default)]
    pub at: crate::Ms,
    /// Only in a list of canvases: who drew or wrote on it, the last one first.
    #[serde(default)]
    pub who: Vec<String>,
    /// Only in a list too: how many things are on it.
    #[serde(default)]
    pub things: u32,
    #[serde(default)]
    pub picked: Option<CanvasPick>,
    /// Where the owner linked it. Only the window is told.
    #[serde(default)]
    pub links: Vec<CanvasLink>,
}

/// Something that shows a canvas as it is now: a card that opens it, or a chat that is given
/// the newest picture with the next message.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct CanvasLink {
    pub to: LinkedTo,
    /// One screen or picture on it, by its number. `null` for all of the canvas.
    pub thing: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum LinkedTo {
    Issue(String),
    /// By its number. No agent ever hears of it.
    Chat(i64),
}

/// A canvas that belongs to a chat, for whoever sends the next message there.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CanvasOfChat {
    pub canvas: CanvasRow,
    pub thing: Option<u32>,
    /// Up to which change the chat has it. 0: it was never sent there.
    pub sent: i64,
    /// What was changed since, in the words of whoever did it, oldest first.
    pub says: Vec<String>,
}

/// What the owner decided on. The name and the reason are those of that day.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct CanvasPick {
    pub thing: u32,
    pub name: String,
    pub why: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CanvasThing {
    pub id: String,
    pub n: u32,
    pub name: String,
    pub body: Value,
    pub whole: bool,
    pub by: String,
    pub change: i64,
    pub gone: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CanvasChange {
    pub n: i64,
    pub event: i64,
    pub at: crate::Ms,
    pub by: String,
    pub say: String,
    pub note: Option<i64>,
    pub undoes: Option<i64>,
    pub things: Vec<u32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CanvasView {
    pub canvas: CanvasRow,
    /// A full view omits removed things. A delta includes removals.
    pub things: Vec<CanvasThing>,
    /// Oldest first, up to and including canvas.change.
    pub changes: Vec<CanvasChange>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Draw {
    pub canvas: i64,
    pub seen: i64,
    #[serde(default)]
    pub say: String,
    pub note: Option<i64>,
    pub steps: Vec<CanvasStep>,
}

// Step is already the name of a step of a guided walk.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum CanvasStep {
    Add(Value),
    Change {
        thing: String,
        to: Value,
    },
    Remove {
        thing: String,
    },
    /// Only the window may send a full drawing element.
    Whole(Value),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Drawn {
    pub change: i64,
    pub event: i64,
    pub things: Vec<u32>,
    pub overtook: Vec<Overtaken>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Overtaken {
    pub thing: u32,
    pub name: String,
    pub by: String,
    pub change: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Area {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CanvasNews {
    pub at: i64,
    pub canvas: Option<i64>,
    pub note: Option<i64>,
    pub change: Option<i64>,
}
