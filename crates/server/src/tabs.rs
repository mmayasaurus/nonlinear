//! The windows share one file. A step in a tab never changes work history.

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::sync::{Mutex, PoisonError};

use nonlinear_core::{CoreError, Store};
use nonlinear_wire::{TABS_FILE, WindowTabs};
use serde_json::{Value, json};

use crate::lately::{valid, write_atomic};
use crate::refusal::Refusal;

type Windows = BTreeMap<u32, WindowTabs>;
const MOST_BYTES: u64 = 8 * 1024 * 1024;

#[derive(Default)]
pub struct Tabs {
    // A browser gets a number in opening order. The app supplies its own.
    next: Mutex<u32>,
}

fn fits(layout: &WindowTabs) -> bool {
    let mut ids = HashSet::new();
    let mut ordinary = false;
    layout.tabs.iter().all(|tab| {
        ordinary |= !tab.pinned;
        !(ordinary && tab.pinned)
            && ids.insert(tab.id)
            && (tab.at as usize) < tab.entries.len()
            && tab
                .entries
                .iter()
                .all(|address| !address.contains('#') && valid(address).is_ok())
    }) && ids.contains(&layout.active)
}

fn read(store: &Store) -> Option<Windows> {
    let path = store.dir().join(TABS_FILE);
    if !fs::symlink_metadata(&path).is_ok_and(|m| m.is_file() && m.len() <= MOST_BYTES) {
        return None;
    }
    fs::read(path)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Windows>(&bytes).ok())
        .filter(|all| !all.contains_key(&u32::MAX) && all.values().all(fits))
}

impl Tabs {
    pub(crate) fn get(&self, store: &Store, window: Option<u32>) -> Value {
        let mut next = self.next.lock().unwrap_or_else(PoisonError::into_inner);
        let mut all = read(store);
        let id = window.unwrap_or_else(|| {
            // A saved window may not have called in yet after a restart.
            while all.as_ref().is_some_and(|rows| rows.contains_key(&*next)) {
                *next += 1;
            }
            *next
        });
        *next = (*next).max(id.saturating_add(1));
        let broken = all.is_none() && store.dir().join(TABS_FILE).symlink_metadata().is_ok();
        json!({"window": id, "layout": all.as_mut().and_then(|rows| rows.remove(&id)), "broken": broken})
    }

    pub(crate) fn keep(
        &self,
        store: &Store,
        window: u32,
        layout: Option<WindowTabs>,
    ) -> Result<(), Refusal> {
        let _guard = self.next.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(moved) = store.moved() {
            return Err(Refusal::moved(moved));
        }
        let mut all = read(store).unwrap_or_default();
        if let Some(layout) = layout {
            if window == u32::MAX || !fits(&layout) {
                return Err(Refusal::invalid(
                    "Couldn’t save your tabs. Try closing and reopening the affected tabs.",
                ));
            }
            // A save can finish after a reload has already saved the next page.
            if let Some(last) = all.get(&window).and_then(|row| row.revision)
                && layout.revision.is_some_and(|new| new <= last)
            {
                return Ok(());
            }
            all.insert(window, layout);
        } else if all.remove(&window).is_none() {
            return Ok(());
        }
        let bytes = serde_json::to_vec(&all).map_err(CoreError::from)?;
        if bytes.len() as u64 > MOST_BYTES {
            return Err(Refusal::too_large(
                "There’s too much tab history to save. Close some tabs and try again.",
            ));
        }
        write_atomic(store.dir(), TABS_FILE, &bytes)
    }

    /// The first window opens by itself. Bring back the others with their own numbers.
    pub fn others(&self, store: &Store) -> Vec<u32> {
        let _guard = self.next.lock().unwrap_or_else(PoisonError::into_inner);
        read(store)
            .unwrap_or_default()
            .into_keys()
            .filter(|&id| id > 0)
            .collect()
    }

    /// Only after the window answered that nothing was left to save.
    pub fn closed(&self, store: &Store, window: u32) -> Result<(), String> {
        self.keep(store, window, None).map_err(|why| why.message)
    }
}
