//! How the window looks: one value with everything on the page "Appearance" in it, the looks that
//! were saved under a name, and the owner's own fonts.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// Everything about how the window looks. A theme, an icon set or a built-in font that this
/// version doesn't know, from a newer one for example, is kept and shown as the usual one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Look {
    /// The number of this form.
    pub v: u32,
    pub theme: String,
    pub mode: LookMode,
    pub rows: RowHeight,
    pub icons: String,
    /// A part without a font of its own goes with `app`, and `code` has its own usual one.
    #[serde(default)]
    pub fonts: BTreeMap<FontJob, FontRef>,
    /// What was changed in each theme, so that trying another one loses nothing.
    #[serde(default)]
    pub own: BTreeMap<String, Sides>,
    /// The saved look that was put on last. It says where a changed one comes from.
    #[serde(default)]
    pub on: Option<i64>,
    /// The theme that is on with everything that was worked out from its own colors. Only a page
    /// that has just been opened goes by it, until its own code runs: the window works these out
    /// anew each time, and the server can't.
    #[serde(default)]
    pub paint: Sides,
}

/// `mac`: as the Mac is, also when it changes in the evening.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum LookMode {
    Light,
    Dark,
    Mac,
}

/// How high the rows of the lists are.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum RowHeight {
    Roomy,
    Compact,
}

/// The parts of the app that can have a font of their own.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum FontJob {
    App,
    Head,
    Side,
    List,
    Docs,
    Button,
    Code,
}

/// One of ours by its name in `web/src/theme/fonts.ts`, or the number of one of the owner's own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum FontRef {
    Built(String),
    Own(i64),
}

/// The colors that were changed, each as `#rrggbb`.
pub type LookColors = BTreeMap<ColorName, String>;

/// The light side of a theme and its dark one.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Sides {
    #[serde(default)]
    pub light: LookColors,
    #[serde(default)]
    pub dark: LookColors,
}

/// The names in `web/src/theme/palettes.ts`. The page offers nine of them. The others are only
/// there if "Fix it for me" had to move them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum ColorName {
    Side,
    Panel,
    Card,
    Well,
    Ink,
    Mut,
    Line,
    Sel,
    Acc,
    Onacc,
    Soft,
    Prog,
    Rev,
    Check,
    Done,
    Stuck,
    Ask,
}

/// What stands on the page "Appearance" beside the look that is on. That one is the preference
/// `look`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Looks {
    /// In the order in which they were saved.
    pub saved: Vec<SavedLook>,
    /// The owner's own fonts, in the order in which they were added.
    pub fonts: Vec<OwnFont>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SavedLook {
    pub id: i64,
    pub name: String,
    pub look: Look,
}

/// A font of the owner's own: regular, bold and italic belong together.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct OwnFont {
    pub id: i64,
    pub name: String,
    pub files: Vec<FontFile>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct FontFile {
    /// `GET /v1/blobs/{sha}` has it.
    pub sha: String,
    pub size: u64,
    /// From the lightest to the boldest. A file with one weight has the same twice.
    pub weight: (u16, u16),
    pub italic: bool,
}
