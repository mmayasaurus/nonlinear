//! The owner's saved issue pages.
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct SavedView {
    /// Zero for a new view. An edit must name the revision that was shown.
    pub id: i64,
    pub revision: i64,
    pub name: String,
    pub icon: String,
    pub team: Option<i64>,
    pub project: Option<i64>,
    pub view: Value,
    pub table: Value,
}

/// A page has an address. Only a folder has a name of its own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct FavoriteItem {
    pub id: i64,
    pub href: Option<String>,
    pub name: String,
    pub folder: Option<i64>,
    pub position: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct SetFavorites {
    pub from: Vec<FavoriteItem>,
    pub to: Vec<FavoriteItem>,
    // The order seen and the one to keep. Older changes had only pins.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub layout: Option<(SidebarLayout, SidebarLayout)>,
}

/// A window reads both halves together, including when a pin takes the place of a link.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Sidebar {
    pub pins: Vec<FavoriteItem>,
    pub layout: SidebarLayout,
}

/// Addresses identify places, even when their names change. A missing order means the
/// current order of the screens, never a snapshot taken on the first run.
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct SidebarLayout {
    pub places: Vec<String>,
    pub hidden: Vec<String>,
    pub sections: Vec<String>,
    pub folded: Vec<String>,
    pub projects: Vec<String>,
    pub views: Vec<String>,
    pub names: std::collections::BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Snooze {
    pub id: String,
    /// No date means until the next activity.
    pub until: Option<crate::Ms>,
    pub wake: bool,
    pub end_claim: Option<crate::Had>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct React {
    pub id: String,
    pub comment: Option<i64>,
    pub emoji: String,
    /// The command toggles. A button says which way it meant.
    pub add: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Reaction {
    pub comment: Option<i64>,
    pub emoji: String,
    pub by: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum FieldKind {
    Text,
    Number,
    Date,
    YesNo,
    OneOf,
    SomeOf,
    Person,
    Link,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct OwnChoice {
    pub id: i64,
    pub name: String,
    pub color: Option<String>,
    pub position: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct OwnField {
    pub id: i64,
    pub revision: i64,
    pub team: Option<String>,
    pub name: String,
    pub kind: FieldKind,
    pub choices: Vec<OwnChoice>,
    pub agents_may_set: bool,
    pub position: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Filled {
    pub name: String,
    pub text: String,
    pub value: Value,
    pub by: String,
}
