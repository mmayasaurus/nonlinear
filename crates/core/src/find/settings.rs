//! A separate preference per choice, like the Mac's notifications. Zero means all.
use rusqlite::Connection;
use serde::Deserialize;

use crate::{CoreError, Store};

#[derive(Clone, Debug, Deserialize, PartialEq)]
#[serde(default)]
pub struct Finding {
    pub enabled: bool,
    pub meaning: bool,
    pub engine: Option<i64>,
    pub map: bool,
    pub map_bytes: usize,
    pub brief_count: usize,
    pub brief_pages: String,
    pub brief_text: bool,
    pub agent_hits: usize,
    pub outside: usize,
    pub share: f32,
    pub bar: f32,
    pub depth: usize,
    pub offset: usize,
    pub words: usize,
    pub wait_ms: u64,
    pub batch: usize,
    pub quiet_minutes: u64,
    pub when: String,
    pub memory_mb: u64,
}

impl Default for Finding {
    fn default() -> Self {
        Self {
            enabled: true,
            meaning: false,
            engine: None,
            map: true,
            map_bytes: 6 * 1024,
            brief_count: 5,
            brief_pages: "fit".into(),
            brief_text: false,
            agent_hits: 20,
            outside: 2,
            share: 0.69,
            bar: 0.69633,
            depth: 50,
            offset: 60,
            words: 300,
            wait_ms: 300,
            batch: 32,
            quiet_minutes: 2,
            when: "idle".into(),
            memory_mb: 1024,
        }
    }
}

pub(crate) fn settings(conn: &Connection) -> Result<Finding, CoreError> {
    let mut statement = conn.prepare_cached(
        "SELECT substr(key,9), value FROM prefs WHERE key >= 'finding.' AND key < 'finding/'",
    )?;
    let mut rows = statement.query([])?;
    let mut values = serde_json::Map::new();
    while let Some(row) = rows.next()? {
        let value: String = row.get(1)?;
        if let Ok(value) = serde_json::from_str(&value) {
            values.insert(row.get(0)?, value);
        }
    }
    // A damaged choice must never opt anybody into a model.
    Ok(serde_json::from_value(serde_json::Value::Object(values)).unwrap_or_default())
}

impl Store {
    pub fn finding_after_backup(&self) -> Result<bool, CoreError> {
        self.read(|conn| {
            Ok(conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM settings WHERE key='finding.after_backup' AND value<>'silent')",
                [],
                |r| r.get(0),
            )?)
        })
    }

    pub fn finding(&self) -> Result<Finding, CoreError> {
        self.read(settings)
    }
}
