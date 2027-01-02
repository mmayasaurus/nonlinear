//! Threads share their states and replies. Only the place depends on the kind of note.
use crate::{Area, Ms};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum PinnedTo {
    Canvas {
        canvas: i64,
        spot: Spot,
    },
    Lines(CodeSpot),
    Page {
        page: i64,
        version: u32,
        from: u32,
        to: u32,
        // Taken from the named version by the server, never trusted from a caller.
        #[serde(default)]
        quote: QuotedCode,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        seen: Option<QuotedCode>,
    },
}

/// Lines of a file in a work folder of an issue.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct CodeSpot {
    pub issue: String,
    /// `CodeFolder::n`. If whoever writes the note leaves it empty, it is the folder that they work in.
    #[serde(default)]
    pub folder: String,
    pub path: String,
    pub side: CodeSide,
    /// The first and the last line, counted from 1. Whoever reads a note gets where they are now.
    pub from: u32,
    pub to: u32,
    /// As the lines were when the note was written. Only a window sends them: it knows what was marked
    /// even if the file has changed since. For everybody else they are read from the file.
    #[serde(default)]
    pub quote: QuotedCode,
    /// As they were when the owner last said that this is still the right place.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub seen: Option<QuotedCode>,
}

/// Which of the two versions that the Code tab compares.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum CodeSide {
    Before,
    Now,
}

/// Lines of a file, with up to three above and below them. Those say which of several equal places is meant.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct QuotedCode {
    pub lines: String,
    pub above: String,
    pub below: String,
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
    /// Several strokes over a part. They belong to the note, and not to the drawing. Their points are
    /// fractions of what the first of `on` is about, and can lie outside of it. Without any, they
    /// are places on the canvas.
    Strokes(Vec<Vec<(f64, f64)>>),
    /// About the canvas as a whole, and no spot on it.
    Whole,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct On {
    pub thing: u32,
    /// Fractions of the thing's width and height, or of the part's if there is one.
    pub within: Area,
    /// The part of a screen that is meant. Whoever adds a note gives its path, or its name with
    /// an empty path. The rest is filled in from the screen.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub part: Option<ScreenPart>,
    /// The `ScreenMark::html` that the part was found in.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub html: Option<i64>,
    /// Where the note was written. Unlike the current part, this never follows a revision.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub preview: Option<NotePreview>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NotePreview {
    pub width: u32,
    pub version: u32,
    // The kind of finding the owner asked to have fixed, if any.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub finding: Option<String>,
    // Mode, project look and affected widths of the original check. A rejection covers
    // all versions already made, including ones that were subsequently undone.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub dark: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub look: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub widths: Option<Vec<u32>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub rejected_through: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ScreenPart {
    pub name: Option<String>,
    pub id: Option<String>,
    pub role: String,
    pub text: String,
    /// The path from the body, with a slash between levels: `0/2` is the third element in the first.
    pub path: String,
    /// In the pixels of the screen. Only a window can measure it, so it is 0 elsewhere.
    #[serde(default = "nowhere")]
    pub at: Area,
    /// It was hidden by hand.
    #[serde(default)]
    pub hidden: bool,
    /// Values the owner set by hand. Keep these when revising this screen.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub hand: Option<Vec<String>>,
}

fn nowhere() -> Area {
    Area {
        x: 0.,
        y: 0.,
        w: 0.,
        h: 0.,
    }
}

impl ScreenPart {
    /// Only what says which part is meant.
    pub fn named(name: &str) -> Self {
        Self {
            name: Some(name.into()),
            id: None,
            role: String::new(),
            text: String::new(),
            path: String::new(),
            at: nowhere(),
            hidden: false,
            hand: None,
        }
    }

    /// "button \"Keep them\"", or only its name or what it is.
    pub fn called(&self) -> String {
        let name = self.name.as_deref().filter(|name| !name.is_empty());
        match name.or(Some(&*self.text)).filter(|words| !words.is_empty()) {
            Some(words) => format!("{} \"{words}\"", self.role),
            None => self.role.clone(),
        }
    }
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
    /// Only those on this canvas that belong to this issue.
    Filed {
        canvas: i64,
        issue: String,
    },
    For(String),
    Page(i64),
    PagePart {
        page: i64,
        before: Option<i64>,
        limit: u32,
        selected: Option<i64>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NotesPart {
    pub total: usize,
    pub needed: usize,
    // How far to read to include every note needing attention.
    #[serde(default)]
    pub through: usize,
    // Only the IDs needing attention in this part.
    #[serde(default)]
    pub attention: Vec<i64>,
    pub more: bool,
    pub lines: Vec<NoteView>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewNote {
    pub pin: PinnedTo,
    pub body: String,
    pub for_who: Option<String>,
    pub picture: Option<String>,
    /// The same spot without what was drawn over it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub plain: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct NoteView {
    pub id: i64,
    pub pin: PinnedTo,
    pub found: Found,
    /// The lines of a file that were found, if that is only a guess: whoever is asked whether it is right
    /// has to see them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub now: Option<QuotedCode>,
    pub state: NoteState,
    pub body: String,
    pub author: String,
    pub at: Ms,
    pub for_who: Option<String>,
    pub replies: Vec<NoteReply>,
    pub seen_by: Vec<NoteSeen>,
    pub picture: Option<String>,
    /// The agent that hears what the owner answers. Nobody if that can’t be said, as on code.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub hears: Option<String>,
    /// The issue that was made of it, unless that is in the trash.
    #[serde(default)]
    pub issue: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub plain: Option<String>,
    /// The screens that it is on and that wait for whoever the note is for.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<u32>>"))]
    pub to_fill: Vec<u32>,
    /// The width and height of each of them.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<(u32, u32)>>"))]
    pub fill_sizes: Vec<(u32, u32)>,
    /// The version of its screen that it was written on, and the one that is there now.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub versions: Option<(u32, u32)>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub outside: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub part_by: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub styles: Option<String>,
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

/// A code note still accepts the same lines. Moving a canvas note also
/// checks what the window saw so another window’s choice isn’t lost.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(untagged, deny_unknown_fields)]
pub enum NoteAt {
    Lines(CodeSpot),
    Canvas { canvas: i64, from: Spot, spot: Spot },
}
