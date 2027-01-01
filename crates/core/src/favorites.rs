//! The order and folders are one owner setting. Keep addresses, never a second copy of titles.
use std::collections::HashSet;

use nonlinear_wire::{FavoriteItem, SetFavorites, Sidebar, SidebarLayout, is_readable_line};
use rusqlite::{Connection, OptionalExtension};
use serde_json::json;

use crate::issues::known_issue;
use crate::sizes::{NAME, PREF, SHORTER, at_most};
use crate::store::newest_event;
use crate::undo::Event;
use crate::{Actor, CoreError, Ctx, Store, Tx};

impl Store {
    pub fn favorites(&self) -> Result<Sidebar, CoreError> {
        self.read(read)
    }

    pub fn set_favorites(&self, ctx: &Ctx, change: SetFavorites) -> Result<Vec<i64>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can change the sidebar.".into(),
            ));
        }
        self.write(ctx, "set_favorites", &change, |tx| {
            set(tx, change.clone())?;
            Ok(vec![newest_event(tx.conn)?])
        })
    }
}

fn read(conn: &Connection) -> Result<Sidebar, CoreError> {
    let setting = |sql: &str| {
        conn.query_row(sql, [], |r| r.get::<_, String>(0))
            .optional()
    };
    let pins = setting("SELECT value FROM settings WHERE key='favorites.owner'")?;
    let layout = setting("SELECT value FROM settings WHERE key='sidebar.owner'")?;
    Ok(Sidebar {
        pins: current(conn, serde_json::from_str(pins.as_deref().unwrap_or("[]"))?)?,
        layout: layout
            .as_deref()
            .map(serde_json::from_str)
            .transpose()?
            .unwrap_or_default(),
    })
}

fn check_layout(layout: &SidebarLayout) -> Result<(), CoreError> {
    for lines in [
        &layout.places,
        &layout.hidden,
        &layout.sections,
        &layout.folded,
        &layout.projects,
        &layout.views,
    ] {
        let mut seen = HashSet::new();
        if lines
            .iter()
            .any(|key| key.is_empty() || !is_readable_line(key) || !seen.insert(key))
        {
            return Err(CoreError::Invalid(
                "Check the order of the sidebar and try again.".into(),
            ));
        }
    }
    if layout.hidden.iter().any(|key| key == "/waiting") {
        return Err(CoreError::Invalid(
            "Waiting on you must stay in the sidebar.".into(),
        ));
    }
    // A section of pins can hold Waiting on you. Fold it, or remove it and return its
    // places, but never hide the section itself.
    if layout
        .hidden
        .iter()
        .any(|key| !key.starts_with('/') && !matches!(key.as_str(), "projects" | "views"))
    {
        return Err(CoreError::Invalid(
            "Check the hidden places in the sidebar and try again.".into(),
        ));
    }
    for (key, name) in &layout.names {
        if !matches!(key.as_str(), "pinned" | "projects" | "views")
            || name.trim().is_empty()
            || !is_readable_line(name)
        {
            return Err(CoreError::Invalid(
                "Check the section name and try again.".into(),
            ));
        }
        at_most(NAME, name, "A section name", SHORTER)?;
    }
    Ok(())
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
    let (seen, layout) = change.layout.unwrap_or_default();
    if seen != from.layout || current(tx.conn, change.from)? != from.pins {
        return Err(CoreError::Invalid(
            "Your sidebar changed in another window. Check it and try again.".into(),
        ));
    }
    check_layout(&layout)?;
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
    if layout == SidebarLayout::default() && layout == from.layout {
        return tx.event("owner.favorites", None, json!(from.pins), json!(to));
    }
    if layout != from.layout {
        let text = serde_json::to_string(&layout)?;
        at_most(
            PREF,
            &text,
            "The sidebar layout",
            "Shorten a section name and try again.",
        )?;
        tx.conn.execute(
            "INSERT INTO settings(key,value) VALUES('sidebar.owner',?1)
             ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            [text],
        )?;
    }
    tx.event(
        "owner.sidebar",
        None,
        json!(from),
        json!(Sidebar { pins: to, layout }),
    )
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let change = if event.kind == "owner.sidebar" {
        let from: Sidebar = serde_json::from_value(event.after.clone())?;
        let to: Sidebar = serde_json::from_value(event.before.clone())?;
        SetFavorites {
            from: from.pins,
            to: to.pins,
            layout: Some((from.layout, to.layout)),
        }
    } else {
        SetFavorites {
            from: serde_json::from_value(event.after.clone())?,
            to: serde_json::from_value(event.before.clone())?,
            layout: None,
        }
    };
    set(tx, change)?;
    Ok("Restored your sidebar.".into())
}
