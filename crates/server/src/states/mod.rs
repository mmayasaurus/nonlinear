//! Keeping the files of a work folder. No agent call leads here.
mod keep;
mod room;
use crate::Watching;
pub(crate) use keep::cache;
pub use keep::{keep, keep_with};
pub use nonlinear_core::file_states::{Kept, StateLeftOut, Why};
pub use room::{StateRoom, room};
use std::time::Duration;

pub type CantKeep = nonlinear_core::CoreError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Look {
    ByMarks,
    EveryFile,
}

#[derive(Debug)]
pub struct StateKept {
    pub state: i64,
    /// Times too recent to reuse as marks, for attributing changes to this turn only.
    pub(crate) recent: std::collections::HashMap<String, nonlinear_core::Ms>,
    pub new: bool,
    pub left_out: Vec<(String, StateLeftOut)>,
    pub git_unanswered: bool,
    pub took_ms: u32,
}

/// None means no limit. The turn's wait never applies to "now".
pub struct Options<'a> {
    pub stop: Option<&'a std::sync::atomic::AtomicBool>,
    pub watching: Watching,
    pub file_bytes: Option<u64>,
    pub ignored_files: Option<u32>,
    pub files: Option<u64>,
    pub bytes: Option<u64>,
    pub copies: Option<u32>,
    pub wait: Option<Duration>,
    pub confirmed: bool,
    pub turn: Option<(i64, i64)>,
}

impl Default for Options<'_> {
    fn default() -> Self {
        Self {
            stop: None,
            watching: Watching::default(),
            file_bytes: Some(50 * 1024 * 1024),
            ignored_files: Some(1000),
            files: Some(20_000),
            bytes: Some(2 * 1024 * 1024 * 1024),
            copies: Some(3),
            wait: Some(Duration::from_secs(20)),
            confirmed: false,
            turn: None,
        }
    }
}

fn name(path: &std::path::Path) -> Result<&str, CantKeep> {
    path.to_str().ok_or_else(|| {
        CantKeep::Invalid(format!(
            "The name {} can't be read. Rename it and try again.",
            path.to_string_lossy()
        ))
    })
}
