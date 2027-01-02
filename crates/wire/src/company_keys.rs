//! Only the Mac's password field takes a key. These are the owner's choices.
use crate::Ms;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Company {
    pub id: String,
    pub name: String,
    pub hosts: bool,
    pub custom: bool,
    pub lists_models: bool,
    pub keys_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub billing_url: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum KeyLimit {
    No,
    Cents(u64),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct KeyLimits {
    pub day: KeyLimit,
    pub month: KeyLimit,
    pub month_day: u8,
}

/// Millionths of a US dollar per million tokens.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ModelPrice {
    pub input: u64,
    pub output: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum ServiceForm {
    Chat,
    Responses,
    Messages,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct OtherService {
    pub address: String,
    pub form: ServiceForm,
    pub needs_key: bool,
    pub price: Option<ModelPrice>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum WhichHosts {
    #[default]
    NoTraining,
    PublicProjects,
    Any,
    KeepNothing,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct HostChoice {
    pub which: WhichHosts,
    pub only: Vec<String>,
    pub order: Vec<String>,
    pub allow_fallbacks: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct KeySettings {
    pub name: String,
    pub company: String,
    pub limits: KeyLimits,
    pub service: Option<OtherService>,
    pub hosts: Option<HostChoice>,
    /// How long to retry a busy service. Null means keep trying until Stop.
    #[serde(default = "a_minute")]
    pub retry_seconds: Option<u32>,
    // Absent means 80 percent, zero means no reminder.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub save_work: Option<u8>,
}

fn a_minute() -> Option<u32> {
    Some(60)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum KeyState {
    Waiting,
    Saved,
    Paused,
    Removed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct KeyRow {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub ends_in: Option<String>,
    pub id: i64,
    pub settings: KeySettings,
    pub state: KeyState,
    pub changed_at: Ms,
    pub models_at: Option<Ms>,
    pub today: u64,
    pub spent: u64,
    pub held: u64,
    pub unknown: u32,
    pub left_there: Option<(i64, Ms)>,
    pub day_ends: Ms,
    pub month_ends: Ms,
    pub today_unknown: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CompanyKeys {
    pub companies: Vec<Company>,
    pub keys: Vec<KeyRow>,
    pub month: KeyLimit,
    pub changed_at: Ms,
    pub spent: u64,
    pub held: u64,
    pub unknown: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum KeyModelFee {
    Request,
    Image,
    WebSearch,
    InternalReasoning,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct KeyModel {
    pub name: String,
    pub title: Option<String>,
    pub reads: Option<u64>,
    pub pictures: Option<bool>,
    pub tools: Option<bool>,
    pub price: Option<ModelPrice>,
    pub is_from: bool,
    // The router quotes no rate until it chooses a model.
    #[serde(default)]
    pub variable_price: bool,
    #[serde(default)]
    pub fees: Vec<KeyModelFee>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct KeyModels {
    pub models: Vec<KeyModel>,
    pub as_of: Option<Ms>,
    pub problem: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum KeyCost {
    Reported(u64),
    Estimated(u64),
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChatBill {
    pub key_id: i64,
    pub input: Option<u64>,
    pub output: Option<u64>,
    pub cost: KeyCost,
}
