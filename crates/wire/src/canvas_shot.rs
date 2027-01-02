//! What an agent asks to see of a canvas. Only an open window can lay a screen out, so the
//! server asks one and hands on exactly one answer. None of this is kept anywhere.
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{Area, On, ProjectLook, ScreenPart};

pub const BAD_CANVAS_AREA: &str = "Enter x,y,width,height, for example 0,0,800,600. Values must be \
    between −1,000,000 and 1,000,000. Width and height must be at least 1.";

/// The range accepted for a side of an HTML screen, including previews.
pub const SCREEN_SIDE: std::ops::RangeInclusive<u32> = 40..=8000;

/// A picture of a canvas as it is now. Answers `CanvasShown`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct CanvasShot {
    pub canvas: i64,
    #[serde(default)]
    pub of: ShotOf,
    /// The last change that was seen. If what is asked for has changed since, there is no picture.
    #[serde(default)]
    pub seen: Option<i64>,
    /// A bigger picture, for the models that read one.
    #[serde(default)]
    pub large: bool,
    /// Lay out one HTML screen at this width, in CSS pixels.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub width: Option<u32>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum ShotOf {
    #[default]
    All,
    /// Its name, or its number as `#3`.
    Thing(String),
    Area(Area),
    /// What the owner has selected right now.
    Selected,
}

/// Measures one screen. Answers `CanvasChecked`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct CanvasCheck {
    pub canvas: i64,
    /// Its name, or its number as `#3`.
    pub thing: String,
    #[serde(default)]
    pub seen: Option<i64>,
    /// So many findings were read already.
    #[serde(default)]
    pub after: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CanvasShown {
    pub canvas: i64,
    /// The change that the picture shows.
    pub change: i64,
    /// Something changed while it was made, twice in a row. So it may not show what is there now.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub outdated: bool,
    pub thing: Option<u32>,
    /// It is a screen with HTML, which can be measured too.
    #[serde(default)]
    pub html: bool,
    pub picture: MadePicture,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct MadePicture {
    /// `image/png`, or `image/jpeg` if that would be too big.
    pub kind: String,
    /// In base64.
    pub data: String,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CanvasChecked {
    pub canvas: i64,
    pub change: i64,
    /// Something changed while it was made, twice in a row. So it may not show what is there now.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub outdated: bool,
    pub thing: u32,
    /// With at most 20 of its findings.
    pub measured: Measured,
    /// What comes before those in `measured`.
    pub after: u32,
    /// Who made this version, and whether the canvas is about something from outside.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub by: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub outside: bool,
}

/// What a window measured on one version of a screen.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Measured {
    pub version: u32,
    pub width: u32,
    pub height: u32,
    pub dark: bool,
    /// How many there are in all. `findings` can have fewer.
    pub total: u32,
    pub findings: Vec<ScreenFinding>,
    /// On so many texts the contrast isn't known: they stand on a picture or a gradient.
    pub unknown: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ScreenFinding {
    /// `null` for the screen as a whole, and for a part that isn't in its list of parts.
    pub part: Option<ScreenPart>,
    pub what: ScreenFault,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum ScreenFault {
    /// To 1, as WCAG counts it.
    Contrast {
        is: f64,
        needs: f64,
    },
    /// In pixels, how much of it shows and how much there is.
    CutOff {
        side: Side,
        shows: f64,
        needs: f64,
    },
    /// The screen as a whole has more in it than it shows. In pixels.
    Overflow {
        side: Side,
        shows: f64,
        needs: f64,
    },
    /// Too small to press. In pixels.
    Small {
        w: f64,
        h: f64,
        needs: f64,
    },
    /// Another part covers this much of the same space.
    Overlap {
        w: f64,
        h: f64,
    },
    Picture {},
    Link {},
    Look {
        property: String,
        actual: String,
        name: String,
        expected: String,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Side {
    Width,
    Height,
}

/// A question for any open window.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CanvasAsk {
    pub id: Uuid,
    pub canvas: i64,
    pub wants: CanvasWants,
    /// The look to draw with.
    pub look: Option<ProjectLook>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum CanvasWants {
    /// Neither a thing nor an area is the whole canvas.
    Picture {
        thing: Option<u32>,
        area: Option<Area>,
        large: bool,
        /// Lay out one HTML screen at this width, in CSS pixels.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        width: Option<u32>,
    },
    /// The next 20 findings after so many.
    Check { thing: u32, after: u32 },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum CanvasAnswer {
    /// `change`: the change that the window drew.
    Picture {
        change: i64,
        picture: MadePicture,
    },
    Check {
        change: i64,
        measured: Measured,
    },
    /// Why there is none, in a sentence.
    No(String),
}

/// What the owner has selected on a canvas, from the window in which they did.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct PointAt {
    pub canvas: i64,
    /// The word of `/v1/changes?at=5&window=WORD`. Only the window that said it takes it back, and
    /// it ends with that window.
    pub window: Uuid,
    /// Empty when nothing is selected anymore.
    pub on: Vec<On>,
}
