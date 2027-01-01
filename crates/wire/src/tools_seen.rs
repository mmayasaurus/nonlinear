//! The window sees names and where they came from. Never a command line, path,
//! address, argument, header, environment value or error from another program.
use crate::{AiProgram, Ms};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum SeenKind {
    Tool,
    Connector,
    PlugIn,
    Skill,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum SeenWhere {
    Address { host: String, port: u16 },
    Program { file: String },
    Folder,
    SharedFolder,
    NotSaid,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum SeenFrom {
    Program(AiProgram),
    Cursor,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum SeenState {
    On,
    Off,
    SignedOut,
    NotKnown,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ToolAccount {
    pub label: String,
    pub program: AiProgram,
    pub agents: Vec<String>,
    /// For these lists an absent entry proves nothing.
    pub unknown: Vec<SeenKind>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SeenOn {
    /// Index in this answer only. Several usual sign-ins have no account number.
    pub account: u32,
    pub name: String,
    pub at: SeenWhere,
    pub state: SeenState,
    pub from: Option<SeenFrom>,
    pub plugin: Option<String>,
    pub in_folder: bool,
    pub has_secret: bool,
    pub version: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ToolRow {
    pub id: String,
    pub name: String,
    pub kind: SeenKind,
    pub on: Vec<SeenOn>,
    /// Only those accounts for which the list was read and the entry was absent.
    pub missing: Vec<u32>,
}

/// Only the two fingerprints and the answer are remembered.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ToolPair {
    pub one: String,
    pub other: String,
    pub same: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ToolQuestion {
    pub pair: ToolPair,
    // A saved answer can outlive either tool. Never retain names to fill the gap.
    pub first: Option<SeenOn>,
    pub second: Option<SeenOn>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ToolInventory {
    pub at: Ms,
    pub accounts: Vec<ToolAccount>,
    pub rows: Vec<ToolRow>,
    pub questions: Vec<ToolQuestion>,
}
