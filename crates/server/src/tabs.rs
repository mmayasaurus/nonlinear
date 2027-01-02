//! The windows share their tab history. A step in a tab never changes work history.

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::sync::{Mutex, PoisonError};

use nonlinear_core::{CoreError, Store};
use nonlinear_wire::{PANES_FILE, TABS_FILE, WindowTabs};
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use crate::lately::{valid, write_atomic};
use crate::refusal::Refusal;

type Windows = BTreeMap<u32, WindowTabs>;
// An older app rejects the entire tabs file if even one window has a new field.
// Keep the pane trees beside it. Only the revision in tabs.json is committed.
type Panes = BTreeMap<u32, Vec<((u32, u32), Value)>>;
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

fn read_file<T: DeserializeOwned>(store: &Store, name: &str) -> Option<T> {
    let path = store.dir().join(name);
    if !fs::symlink_metadata(&path).is_ok_and(|m| m.is_file() && m.len() <= MOST_BYTES) {
        return None;
    }
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

fn read(store: &Store) -> Option<Windows> {
    let mut rows = read_file::<Windows>(store, TABS_FILE)?;
    rows.retain(|_, row| {
        let Some(first) = row.tabs.first() else {
            return false;
        };
        row.panes = None;
        if !row.tabs.iter().any(|tab| tab.id == row.active) {
            row.active = first.id;
        }
        true
    });
    (!rows.contains_key(&u32::MAX) && rows.values().all(fits)).then_some(rows)
}

// A bad or out-of-date arrangement must never hide the tabs themselves.
fn panes_for(store: &Store, rows: &Windows) -> (Panes, bool) {
    let mut panes = read_file::<Panes>(store, PANES_FILE).unwrap_or_default();
    let mut stale = false;
    panes.retain(|id, versions| {
        let before = versions.len();
        let saved = rows.get(id).and_then(|row| row.revision);
        versions.retain(|(revision, _)| Some(*revision) == saved);
        stale |= versions.len() != before;
        !versions.is_empty()
    });
    (panes, stale)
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
        let layout = all.as_mut().and_then(|rows| {
            let (mut panes, _) = panes_for(store, rows);
            let mut layout = rows.remove(&id)?;
            layout.panes = panes
                .remove(&id)
                .and_then(|mut versions| versions.pop())
                .map(|(_, page)| page);
            Some(layout)
        });
        json!({"window": id, "layout": layout, "broken": broken})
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
        let (mut panes, mut write_panes) = panes_for(store, &all);
        if let Some(mut layout) = layout {
            if window == u32::MAX
                || !fits(&layout)
                || (layout.panes.is_some() && layout.revision.is_none())
            {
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
            if let (Some(revision), Some(page)) = (layout.revision, layout.panes.take()) {
                panes.entry(window).or_default().push((revision, page));
                write_panes = true;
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
        // Keep the previous tree until the tab file switches revisions. A hard
        // stop between the two renames still leaves a matching pair. The next
        // save discards the unreferenced version.
        if write_panes {
            let trees = serde_json::to_vec(&panes).map_err(CoreError::from)?;
            if trees.len() as u64 > MOST_BYTES {
                return Err(Refusal::too_large(
                    "There are too many panes to save. Hide some panes and try again.",
                ));
            }
            write_atomic(store.dir(), PANES_FILE, &trees)?;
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
