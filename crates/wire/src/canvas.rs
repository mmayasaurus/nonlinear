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
    /// What became of the picked design since. Nothing if the pick doesn't say which version it was.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub picked_now: Option<PickedNow>,
    /// The issue that was made of the picked design.
    #[serde(default)]
    pub picked_issue: Option<String>,
    /// Its project, or that of its issue: its screens look like the others there.
    #[serde(default)]
    pub project: Option<i64>,
    /// Where the owner linked it. Only the window is told.
    #[serde(default)]
    pub links: Vec<CanvasLink>,
    /// Only in the list of an issue, and only for the window: what the issue is about here.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<IssueDesign>>"))]
    pub designs: Vec<IssueDesign>,
    /// Only on the page of an issue: what it was made of and another issue has now.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<HasAnotherIssue>>"))]
    pub elsewhere: Vec<HasAnotherIssue>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub outside: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub title_by: Option<String>,
}

/// What of a canvas goes onto an issue that is there already.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum CanvasPiece {
    Note(i64),
    Design {
        canvas: i64,
        thing: u32,
        /// What the owner saw of the pick. `null` only if the pick doesn't say it.
        kept: Option<PickedAs>,
    },
}

/// A note that becomes a line of "done means".
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NoteLine {
    pub note: i64,
    pub line: String,
}

/// What an issue was made of, and which issue has it now. That one came while this was in the trash.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct HasAnotherIssue {
    /// `null`: it is the design.
    pub note: Option<i64>,
    /// The design, or what the note is on.
    pub thing: Option<u32>,
    pub issue: String,
}

/// A design that an issue was made of, or that the owner linked there.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct IssueDesign {
    pub thing: u32,
    pub name: String,
    /// The version that the issue was made of. `null` for a drawing, and for a link.
    pub version: Option<u32>,
    /// How it looked when it was picked for the issue.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub kept: Option<PickedAs>,
    /// What the canvas shows by now.
    pub now: Option<u32>,
    /// It was removed from the canvas since.
    pub gone: bool,
    /// How many open notes are on it.
    pub notes: u32,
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
    /// The look to draw with, and what the chat saw last.
    pub look: Option<ProjectLook>,
    pub last: Option<CanvasPicture>,
    /// The change to check before sending. The picture may still be the same.
    pub pending: Option<i64>,
    /// Up to which change the chat has it. 0: it was never sent there.
    pub sent: i64,
    /// What was changed since, in the words of whoever did it, oldest first.
    pub says: Vec<String>,
}

/// What the chat saw. A new caption alone doesn't make a new picture.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct CanvasPicture {
    pub sha: String,
    pub words: String,
    pub look: Option<ProjectLook>,
}

/// A picture and its caption travel together, only while this link still needs them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ChatDrawing {
    pub canvas: i64,
    pub thing: Option<u32>,
    pub change: i64,
    pub file: crate::NewChatFile,
    pub look: Option<ProjectLook>,
    #[serde(default)]
    pub caption: String,
    pub words: String,
}

/// What the owner decided on. The name and the reason are those of that day.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct CanvasPick {
    pub thing: u32,
    pub name: String,
    pub why: String,
    /// Exactly what was picked. One from before there was this has none, and nobody guesses it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub kept: Option<PickedAs>,
    /// The ideas that it was picked instead of. They stay on the canvas.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub instead: Option<Vec<PickedOver>>,
}

impl CanvasPick {
    /// "#3, version 2, instead of #4 and #5".
    pub fn in_numbers(&self) -> String {
        let mut text = format!("#{}", self.thing);
        if let Some(version) = self.kept.as_ref().and_then(|kept| kept.version) {
            text.push_str(&format!(", version {version}"));
        }
        let others: Vec<String> = self
            .instead
            .iter()
            .flatten()
            .map(|other| format!("#{}", other.thing))
            .collect();
        if let Some((last, first)) = others.split_last() {
            let first = first.join(", ");
            let and = if first.is_empty() { "" } else { " and " };
            text.push_str(&format!(", instead of {first}{and}{last}"));
        }
        text
    }
}

impl CanvasRow {
    /// What to do about a design that was changed after the owner picked it. Nothing if it wasn't.
    pub fn moved_on(&self) -> Option<String> {
        let (pick, now) = (self.picked.as_ref()?, self.picked_now.as_ref()?);
        if !now.changed {
            return None;
        }
        let picked = pick.kept.as_ref()?.version;
        Some(match (picked, now.version) {
            _ if now.gone => {
                "The design was removed from the canvas. It’s still the owner’s choice.".into()
            }
            (Some(picked), Some(now)) if picked != now => {
                format!("The canvas shows version {now} now. The pick stays at version {picked}.")
            }
            _ => "The design has changed since the owner picked it.".into(),
        })
    }

    /// How what was picked looked, for whoever builds it. The canvas and the project can look
    /// different by now. Nothing for a pick that doesn't say.
    pub fn picked_as(&self) -> Option<String> {
        let kept = self.picked.as_ref()?.kept.as_ref()?;
        Some(kept.said(self.id, true))
    }
}

/// With its HTML, this is all that its picture is made of.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct PickedAs {
    /// The canvas as it was seen then. Whatever was drawn is there as it was at this change.
    pub change: i64,
    /// Of a screen that is HTML.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub version: Option<u32>,
    pub size: (u32, u32),
    #[serde(default)]
    pub dark: bool,
    /// The styles of its project then.
    // In a box: whatever holds a pick would else be as big as all of these lists.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub look: Option<Box<ProjectLook>>,
}

impl PickedAs {
    /// Whether both are the same pick. A version stays as it is whenever somebody looked at it. What was
    /// drawn has only the change.
    pub fn is_same(&self, other: &PickedAs) -> bool {
        let mut other = other.clone();
        if self.version.is_some() {
            other.change = self.change;
        }
        *self == other
    }

    /// `is_now`: it is what is picked on that canvas today. Only then its styles stand there.
    pub fn said(&self, canvas: i64, is_now: bool) -> String {
        let (w, h) = self.size;
        if self.version.is_none() {
            return format!(
                "It is {w} × {h}. See it as it was picked with non canvas {canvas} --at {}.",
                self.change
            );
        }
        let mode = if self.dark { "dark" } else { "light" };
        let styles = match &self.look {
            Some(look) => {
                let (kept, rest) = if is_now {
                    (
                        format!(" Run `non canvas {canvas} --json` and look under `picked.kept`."),
                        "All values are under `picked.kept`.",
                    )
                } else {
                    (
                        String::new(),
                        "If `project-look.css` is attached to this issue, it contains the CSS values.",
                    )
                };
                format!("{kept}\n{}", look.in_short(rest))
            }
            None => " The project had no styles then.".into(),
        };
        format!("It is {w} × {h} in {mode} mode.{styles}")
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct PickedOver {
    pub thing: u32,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PickedNow {
    /// It looks different now. A move alone doesn't count.
    pub changed: bool,
    /// It was taken off the canvas. What was picked can still be read.
    pub gone: bool,
    /// The version that stands there now.
    pub version: Option<u32>,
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
    /// Only for a screen that is HTML, or that waits for an agent to fill it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub screen: Option<ScreenMark>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ScreenMark {
    /// Another number for each HTML. `null` while the screen waits to be filled.
    pub html: Option<i64>,
    /// 0 while it waits.
    pub version: u32,
    /// Who made this version, whoever moved the screen since.
    pub by: Option<String>,
    /// The agent that was asked to fill it.
    pub waits_for: Option<String>,
    /// When that was.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub since: Option<crate::Ms>,
    /// The note that asked for it: the last one. Whoever stops, reminds or asks somebody else names it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub request: Option<i64>,
    /// Nobody makes it anymore, and why. Whoever was asked can still send it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub ended: Option<WaitEnded>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct WaitEnded {
    /// Who was asked.
    pub who: String,
    /// Who ended it: that agent, or `owner`.
    pub by: String,
    pub why: String,
}

/// Asks another agent for a screen that is still empty, or reminds the one who was asked.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct AskInstead {
    pub canvas: i64,
    pub thing: u32,
    /// The request that the owner saw. Nothing happens if there is a newer one.
    pub request: i64,
    /// `null`: a reminder for whoever was asked.
    pub who: Option<String>,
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
    /// It can't be undone: agents were asked for something with it.
    #[serde(default)]
    pub stays: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CanvasView {
    pub canvas: CanvasRow,
    /// A full view omits removed things. A delta includes removals.
    pub things: Vec<CanvasThing>,
    /// Oldest first, up to and including canvas.change.
    pub changes: Vec<CanvasChange>,
    /// What the owner has selected on it right now. Only agents are told.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<crate::On>>"))]
    pub pointing: Vec<crate::On>,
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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub picture_was: Option<String>,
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
    /// The server kept a newer screen or gave a copy its own HTML.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub corrected: Option<Vec<CanvasThing>>,
    // A new canvas and the event that made it, when the picture started a canvas.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub created: Option<(i64, i64)>,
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
    /// The issue whose code the note is on, if it isn't on a canvas.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub issue: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub page: Option<i64>,
}

/// HTML and CSS on a canvas. A name that is taken there means a new version of that screen, which
/// keeps its place, its number and its notes.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct PutScreen {
    pub canvas: i64,
    /// Its name, or its number as `#3`.
    pub name: String,
    pub html: String,
    /// Only this part becomes `html`: its `data-name`, its ID, its text or its path.
    #[serde(default)]
    pub part: Option<String>,
    /// Width and height. Without them a new screen is as big as a phone.
    #[serde(default)]
    pub size: Option<(u32, u32)>,
    /// The last change that was seen. Needed if somebody else made the version that is there.
    #[serde(default)]
    pub seen: Option<i64>,
    #[serde(default)]
    pub say: String,
    #[serde(default)]
    pub note: Option<i64>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub as_new: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ScreenSaved {
    /// The intervening version kept separately when the edits overlapped.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub separate: Option<u32>,
    pub change: i64,
    pub event: i64,
    pub thing: u32,
    pub version: u32,
    pub parts: u32,
    /// What can't be in a screen and was left out, in words: "2 scripts".
    pub left_out: Vec<String>,
    /// The open notes on parts of it, and whether each found its part again.
    pub notes: Vec<(i64, crate::Found)>,
    /// Names that more than one part has. They can't tell those parts apart.
    pub twice: Vec<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub outside: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ScreenView {
    pub thing: u32,
    pub name: String,
    /// The last change of the canvas, for `PutScreen::seen`.
    pub change: i64,
    pub version: u32,
    pub html: String,
    pub parts: Vec<crate::ScreenPart>,
    /// Named parts that no longer have a unique place for their link.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub missing_links: Option<Vec<String>>,
    /// The oldest first.
    pub versions: Vec<ScreenVersion>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub stood: Option<StoodAs>,
    /// For each of `parts`, the path of the same part in the version it was asked to be beside.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub beside: Option<Vec<Option<String>>>,
    /// The screen has more parts than `parts` lists. Nobody looked at the rest.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<bool>"))]
    pub more_parts: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub outside: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub by: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ScreenVersion {
    pub version: u32,
    pub by: String,
    pub at: crate::Ms,
    /// The change of the canvas that made it.
    #[serde(default)]
    pub change: i64,
}

/// How a version stood on the canvas last, as long as it was the newest.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct StoodAs {
    pub size: (u32, u32),
    pub dark: bool,
}

/// One version from all the changes made by hand since the owner began editing.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ChangePart {
    pub canvas: i64,
    pub thing: u32,
    pub version: u32,
    pub edits: Vec<PartEdit>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct PartEdit {
    /// Both must identify the same part in the original version.
    pub name: String,
    pub path: String,
    pub to: PartTo,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum PartTo {
    Text(String),
    /// `var(--accent)` or `#2c4a86`. `null` goes back to what the screen's own CSS says.
    TextColor(Option<String>),
    Background(Option<String>),
    Hidden(bool),
    Style {
        property: String,
        value: String,
    },
    Picture(String),
    Arrange(ArrangePart),
    /// A screen name on this canvas. None clears the destination.
    Go(Option<String>),
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum ArrangePart {
    Up,
    Down,
    Copy,
    Remove,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(untagged, deny_unknown_fields)]
pub enum PictureOn {
    Canvas(i64),
    New { issue: String },
}

/// A picture on an existing canvas or on a new one at an issue.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct PutPicture {
    pub canvas: PictureOn,
    pub name: String,
    pub sha: String,
    #[serde(default)]
    pub size: Option<(u32, u32)>,
    #[serde(default)]
    pub seen: Option<i64>,
    #[serde(default)]
    pub say: String,
    #[serde(default)]
    pub note: Option<i64>,
}

/// Asks for versions of something. Each gets an empty screen that waits for its agent.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct AskScreens {
    pub canvas: i64,
    pub text: String,
    /// Who makes each of them, by name. The same name can stand there several times.
    pub who: Vec<String>,
    pub size: (u32, u32),
    /// The screen, or a part of it, that these are versions of.
    #[serde(default)]
    pub of: Option<crate::On>,
}

/// What several agents are asked to say about one screen. All of them hear of it, or nobody does.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct AskOpinions {
    pub canvas: i64,
    pub spot: crate::Spot,
    /// The screen as it looked then. Every note has the same one.
    #[serde(default)]
    pub picture: Option<String>,
    pub asks: Vec<AskOpinion>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct AskOpinion {
    pub who: String,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ScreensAsked {
    pub things: Vec<u32>,
    pub notes: Vec<i64>,
}

/// How the screens of a project look. Each value has a name, and a screen uses it by that:
/// `var(--accent)`, `var(--font-text)`, `var(--size-title)`, `var(--corner-card)`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ProjectLook {
    #[serde(default)]
    pub colors: Vec<LookColor>,
    #[serde(default)]
    pub fonts: Vec<LookValue>,
    #[serde(default)]
    pub sizes: Vec<LookValue>,
    #[serde(default)]
    pub corners: Vec<LookValue>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<LookValue>>"))]
    pub spacing: Vec<LookValue>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<LookValue>>"))]
    pub shadows: Vec<LookValue>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<LookValue>>"))]
    pub logos: Vec<LookValue>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<LookValue>>"))]
    pub parts: Vec<LookValue>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct LookColor {
    pub name: String,
    pub light: String,
    #[serde(default)]
    pub dark: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub source: Option<(String, String)>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub dark_source: Option<(String, String)>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub usage: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct LookValue {
    pub name: String,
    pub value: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub dark: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub source: Option<(String, String)>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub dark_source: Option<(String, String)>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub usage: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct StylesRead {
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub text: Option<String>,
    pub values: Vec<(String, String, bool)>,
    pub html: Option<String>,
    pub left_out: Vec<String>,
}

/// So many bytes of a look go along with a request, which is well over a hundred values.
const ALONG: usize = 10_000;

impl ProjectLook {
    /// All of it, for whoever asks for it.
    pub fn for_agent(&self) -> String {
        told(&self.lines())
    }

    /// For a request on a canvas, a chat and the brief. A style sheet can have thousands of values, and
    /// one part can be a whole page: then nobody would find the request behind them. `rest`: how to
    /// read the others.
    pub fn in_short(&self, rest: &str) -> String {
        let mut lines = self.lines();
        let all = lines.len();
        let mut room = ALONG;
        lines.retain(|one| match room.checked_sub(one.len()) {
            Some(left) => {
                room = left;
                true
            }
            None => false,
        });
        let text = told(&lines);
        match all - lines.len() {
            0 => text,
            more => format!("{text}\n{} omitted. {rest}", crate::counted(more, "value")),
        }
    }

    /// What there is to say of each value.
    fn lines(&self) -> Vec<String> {
        let mut all = Vec::new();
        for color in &self.colors {
            let dark = if color.dark.is_empty() {
                "no dark value".to_owned()
            } else {
                format!("{} in dark mode", color.dark)
            };
            let mut lines = vec![format!("var(--{}): {}, {dark}", color.name, color.light)];
            sources(
                &mut lines,
                &color.source,
                &color.dark_source,
                !color.dark.is_empty(),
                &color.usage,
            );
            all.push(lines.join("\n"));
        }
        for (kind, values) in [
            ("font", &self.fonts),
            ("size", &self.sizes),
            ("corner", &self.corners),
            ("space", &self.spacing),
            ("shadow", &self.shadows),
            ("logo", &self.logos),
            ("part", &self.parts),
        ] {
            for one in values {
                let name = if kind == "part" {
                    format!("HTML part {}", one.name)
                } else {
                    format!("var(--{kind}-{})", one.name)
                };
                let show = |value: &str| {
                    if kind == "logo" {
                        "embedded picture".to_owned()
                    } else {
                        value.to_owned()
                    }
                };
                let mut line = format!("{name}: {}", show(&one.value));
                if let Some(dark) = &one.dark {
                    line.push_str(&format!(", {} in dark mode", show(dark)));
                }
                let mut lines = vec![line];
                sources(
                    &mut lines,
                    &one.source,
                    &one.dark_source,
                    one.dark.is_some(),
                    &one.usage,
                );
                all.push(lines.join("\n"));
            }
        }
        all
    }
}

/// Never put the contents of a chosen file on an instruction line.
fn told(lines: &[String]) -> String {
    format!(
        "Use these CSS variables to match the project’s styles.\n{}",
        crate::quoted_from(&lines.join("\n"), true)
    )
}

fn sources(
    lines: &mut Vec<String>,
    light: &Option<(String, String)>,
    dark: &Option<(String, String)>,
    has_dark: bool,
    usage: &Option<String>,
) {
    if let Some((file, name)) = light {
        lines.push(format!("  Light mode · {file} · {name}"));
    } else {
        lines.push("  Light mode · Entered manually".into());
    }
    if let Some((file, name)) = dark {
        lines.push(format!("  Dark mode · {file} · {name}"));
    } else if has_dark {
        lines.push("  Dark mode · Entered manually".into());
    }
    if let Some(usage) = usage {
        lines.push(format!("  When to use it: {usage}"));
    }
}
