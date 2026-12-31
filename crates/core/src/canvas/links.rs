//! Where a canvas is linked: issues show it as a card, and a chat is given the newest picture with
//! the next message. A link is a field of the canvas, so history, undo and "changed since" are those
//! of every edit. What it leads to can be in the trash. Then nobody sees the link, and it stays.
use nonlinear_wire::{CanvasLink, CanvasOfChat, LinkedTo};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use super::{get, thing};
use crate::edit_forms::links;
use crate::issues::{find_issue, issue_name};
use crate::{Actor, CoreError, Store, Tx};

const SHOWN: &str =
    "SELECT to_kind,to_ref,thing FROM canvas_links l WHERE canvas_id=?1 AND CASE to_kind
    WHEN 'issue' THEN EXISTS(SELECT 1 FROM issues i JOIN teams t ON t.id=i.team_id
        WHERE i.id=l.to_ref AND i.trashed_at IS NULL AND t.trashed_at IS NULL)
    WHEN 'chat' THEN EXISTS(SELECT 1 FROM chats WHERE id=l.to_ref AND trashed_at IS NULL)
    ELSE 0 END";

/// Always in the same order, so that two lists of the same links are the same.
fn sorted(mut all: Vec<CanvasLink>) -> Vec<CanvasLink> {
    all.sort_by_cached_key(|link| json!(link).to_string());
    all.dedup();
    all
}

pub(super) fn of(conn: &Connection, canvas: i64) -> Result<Vec<CanvasLink>, CoreError> {
    let mut statement = conn.prepare_cached(SHOWN)?;
    let mut rows = statement.query([canvas])?;
    let mut all = Vec::new();
    while let Some(r) = rows.next()? {
        let to = match r.get::<_, String>(0)?.as_str() {
            "issue" => LinkedTo::Issue(issue_name(conn, r.get(1)?)?),
            _ => LinkedTo::Chat(r.get(1)?),
        };
        let on: u32 = r.get(2)?;
        all.push(CanvasLink {
            to,
            thing: (on > 0).then_some(on),
        });
    }
    Ok(sorted(all))
}

/// How a row names it. Nothing can be linked to what isn't there.
fn row_of(conn: &Connection, link: &CanvasLink) -> Result<(&'static str, i64, u32), CoreError> {
    let on = link.thing.unwrap_or(0);
    match &link.to {
        LinkedTo::Issue(id) => Ok(("issue", find_issue(conn, id)?.id, on)),
        LinkedTo::Chat(id) => conn
            .query_row(
                "SELECT id FROM chats WHERE id=?1 AND trashed_at IS NULL",
                [id],
                |r| Ok(("chat", r.get(0)?, on)),
            )
            .optional()?
            .ok_or_else(|| {
                CoreError::NotFound("That chat isn’t available. Choose another one.".into())
            }),
    }
}

pub(super) fn tidied(to: &Value) -> Option<Value> {
    Some(json!(sorted(links(to)?)))
}

pub(super) fn set(tx: &Tx, canvas: i64, to: &Value) -> Result<(), CoreError> {
    let before = of(tx.conn, canvas)?;
    let after = links(to).unwrap_or_default();
    for link in before.iter().filter(|link| !after.contains(link)) {
        let (kind, id, on) = row_of(tx.conn, link)?;
        tx.conn.execute(
            "DELETE FROM canvas_links WHERE canvas_id=?1 AND to_kind=?2 AND to_ref=?3 AND thing=?4",
            params![canvas, kind, id, on],
        )?;
    }
    for link in after.iter().filter(|link| !before.contains(link)) {
        // As with a pick: taking a change back can lead to a screen that was removed since.
        if let Some(on) = link.thing
            && tx.call.is_none_or(|call| call.undoes.is_none())
            && thing(tx.conn, canvas, &format!("#{on}"))?.is_none_or(|one| one.gone)
        {
            return Err(CoreError::Invalid(
                "That design isn’t on the canvas anymore. Choose another one.".into(),
            ));
        }
        let (kind, id, on) = row_of(tx.conn, link)?;
        tx.conn.execute(
            "INSERT INTO canvas_links(canvas_id,to_kind,to_ref,thing) VALUES(?1,?2,?3,?4)
             ON CONFLICT DO NOTHING",
            params![canvas, kind, id, on],
        )?;
    }
    Ok(())
}

impl Store {
    /// The canvases that belong to this chat, with what is new in each since the chat last got it.
    pub fn canvases_of_chat(&self, chat: i64) -> Result<Vec<CanvasOfChat>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare(
                "SELECT canvas_id,thing,sent FROM canvas_links
                 WHERE to_kind='chat' AND to_ref=?1 ORDER BY rowid",
            )?;
            let mut rows = statement.query([chat])?;
            let mut all = Vec::new();
            while let Some(r) = rows.next()? {
                let canvas = match get(conn, Actor::Owner, r.get(0)?) {
                    Ok(canvas) => canvas.row,
                    // In the trash, by itself or with what it is on.
                    Err(CoreError::NotFound(_)) => continue,
                    Err(error) => return Err(error),
                };
                let on: u32 = r.get(1)?;
                let sent = r.get(2)?;
                let mut says = conn.prepare_cached(
                    "SELECT say FROM canvas_changes WHERE canvas_id=?1 AND n>?2 AND say<>''
                     ORDER BY n",
                )?;
                all.push(CanvasOfChat {
                    says: says
                        .query_map(params![canvas.id, sent], |r| r.get(0))?
                        .collect::<Result<_, _>>()?,
                    canvas,
                    thing: (on > 0).then_some(on),
                    sent,
                });
            }
            Ok(all)
        })
    }

    /// The chat has the canvas as it was at this change. Nobody decides that, so it is no history.
    pub fn canvas_was_sent(&self, chat: i64, canvas: i64, change: i64) -> Result<(), CoreError> {
        self.without_history(|tx| {
            tx.conn.execute(
                "UPDATE canvas_links SET sent=max(sent,?3)
                 WHERE to_kind='chat' AND to_ref=?1 AND canvas_id=?2",
                params![chat, canvas, change],
            )?;
            Ok(())
        })
    }
}
