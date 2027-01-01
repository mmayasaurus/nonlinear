//! The order and folders are one owner setting. Keep addresses, never a second copy of titles.
use std::collections::HashSet;

use nonlinear_wire::{FavoriteItem, SetFavorites, is_readable_line};
use rusqlite::{Connection, OptionalExtension};
use serde_json::json;

use crate::issues::known_issue;
use crate::sizes::{NAME, PREF, SHORTER, at_most};
use crate::store::newest_event;
use crate::undo::Event;
use crate::{Actor, CoreError, Ctx, Store, Tx};

impl Store {
    pub fn favorites(&self) -> Result<Vec<FavoriteItem>, CoreError> {
        self.read(read)
    }

    pub fn set_favorites(&self, ctx: &Ctx, change: SetFavorites) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change sidebar pins.".into(),
            ));
        }
        self.write(ctx, "set_favorites", &change, |tx| {
            set(tx, change.clone())?;
            Ok(vec![newest_event(tx.conn)?])
        })
    }
}

fn read(conn: &Connection) -> Result<Vec<FavoriteItem>, CoreError> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key='favorites.owner'",
            [],
            |row| row.get(0),
        )
        .optional()?;
    current(conn, serde_json::from_str(raw.as_deref().unwrap_or("[]"))?)
}

fn current(
    conn: &Connection,
    mut items: Vec<FavoriteItem>,
) -> Result<Vec<FavoriteItem>, CoreError> {
    for item in &mut items {
        let Some(href) = &item.href else { continue };
        // Issue rooms use the issue ID itself as the room key.
        let Some(prefix) = ["/issue/", "/rooms?room="]
            .into_iter()
            .find(|p| href.starts_with(p))
        else {
            continue;
        };
        let path = &href[prefix.len()..];
        let id = path.split(['/', '?', '#', '&']).next().unwrap_or_default();
        match known_issue(conn, id) {
            Ok((now, _)) => item.href = Some(format!("{prefix}{}{}", now.name, &path[id.len()..])),
            Err(CoreError::NotFound(_) | CoreError::Invalid(_)) => {}
            Err(e) => return Err(e),
        }
    }
    Ok(items)
}

fn set(tx: &Tx, change: SetFavorites) -> Result<(), CoreError> {
    let from = read(tx.conn)?;
    if current(tx.conn, change.from)? != from {
        return Err(CoreError::Invalid(
            "Your sidebar pins changed. Check the list and try again.".into(),
        ));
    }
    let to = current(tx.conn, change.to)?;
    let mut ids = HashSet::new();
    let mut addresses = HashSet::new();
    for item in &to {
        let valid = match &item.href {
            None => {
                item.folder.is_none()
                    && !item.name.trim().is_empty()
                    && is_readable_line(&item.name)
            }
            Some(href) => {
                item.name.is_empty()
                    && href.starts_with('/')
                    && !href.starts_with("//")
                    && !href.contains('\\')
                    && addresses.insert(href)
                    && item
                        .folder
                        .is_none_or(|id| to.iter().any(|f| f.id == id && f.href.is_none()))
            }
        };
        at_most(NAME, &item.name, "A folder name", SHORTER)?;
        if !valid || item.id <= 0 || !ids.insert(item.id) {
            return Err(CoreError::Invalid(
                "Check the page and folder, then try again.".into(),
            ));
        }
    }
    let text = serde_json::to_string(&to)?;
    at_most(
        PREF,
        &text,
        "The list of sidebar pins",
        "Unpin an item from the sidebar first.",
    )?;
    tx.conn.execute(
        "INSERT INTO settings(key,value) VALUES('favorites.owner',?1)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        [text],
    )?;
    tx.event("owner.favorites", None, json!(from), json!(to))
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    set(
        tx,
        SetFavorites {
            from: serde_json::from_value(event.after.clone())?,
            to: serde_json::from_value(event.before.clone())?,
        },
    )?;
    Ok("Restored your sidebar pins.".into())
}
