//! Where a canvas is linked: issues show it as a card, and a chat is given the newest picture with
//! the next message. A link is a field of the canvas, so history, undo and "changed since" are those
//! of every edit. What it leads to can be in the trash. Then nobody sees the link, and it stays.
use nonlinear_wire::{CanvasLink, CanvasOfChat, CanvasPicture, ChatDrawing, Field, LinkedTo};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use super::{get, thing};
use crate::edit_forms::{Diff, object};
use crate::edit_rules::Rule;
use crate::issues::{issue_name, known_issue, why_hidden};
use crate::things::Thing;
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

/// How a row names it. Nothing can be linked to what isn't there. `in_trash`: it may lie in the
/// trash, but not be removed for good.
fn row_of(
    conn: &Connection,
    link: &CanvasLink,
    in_trash: bool,
) -> Result<(&'static str, i64, u32), CoreError> {
    let on = link.thing.unwrap_or(0);
    match &link.to {
        LinkedTo::Issue(id) => {
            let (found, shows) = known_issue(conn, id)?;
            let is_there = shows
                || in_trash
                    && conn.query_row(
                        "SELECT emptied_at IS NULL FROM issues WHERE id=?1",
                        [found.id],
                        |r| r.get(0),
                    )?;
            if !is_there {
                return Err(CoreError::NotFound(why_hidden(
                    conn,
                    found.id,
                    &found.name,
                )?));
            }
            Ok(("issue", found.id, on))
        }
        LinkedTo::Chat(id) => conn
            .query_row(
                "SELECT id FROM chats WHERE id=?1 AND program IS NOT 'brought'
                 AND (trashed_at IS NULL OR (?2 AND emptied_at IS NULL))",
                params![id, in_trash],
                |r| Ok(("chat", r.get(0)?, on)),
            )
            .optional()?
            .ok_or_else(|| {
                CoreError::NotFound("That chat isn’t available. Choose another one.".into())
            }),
    }
}

/// Takes these links off and puts those on. The others stay as they are, also those that nobody
/// sees because what they lead to is in the trash. The event says only what was really changed.
pub(super) fn set(tx: &Tx, canvas: &Thing, rule: &Rule, to: &Value) -> Result<(), CoreError> {
    let diff: Diff = object(to).unwrap_or_default();
    let undoes = tx.call.is_some_and(|call| call.undoes.is_some());
    let (mut on, mut off) = (Vec::new(), Vec::new());
    for link in diff.remove.iter().filter_map(object::<CanvasLink>) {
        let (kind, id, at) = match row_of(tx.conn, &link, true) {
            // Then its links went with it.
            Err(CoreError::NotFound(_)) => continue,
            found => found?,
        };
        let gone = tx.conn.execute(
            "DELETE FROM canvas_links WHERE canvas_id=?1 AND to_kind=?2 AND to_ref=?3 AND thing=?4",
            params![canvas.id, kind, id, at],
        )?;
        if gone > 0 {
            off.push(link);
        }
    }
    for link in diff.add.iter().filter_map(object::<CanvasLink>) {
        // As with a pick: taking a change back can lead to a screen that was removed since.
        if let Some(at) = link.thing
            && !undoes
            && thing(tx.conn, canvas.id, &format!("#{at}"))?.is_none_or(|one| one.gone)
        {
            return Err(CoreError::Invalid(
                "That design isn’t on the canvas anymore. Choose another one.".into(),
            ));
        }
        let (kind, id, at) = row_of(tx.conn, &link, undoes)?;
        let new = tx.conn.execute(
            "INSERT INTO canvas_links(canvas_id,to_kind,to_ref,thing) VALUES(?1,?2,?3,?4)
             ON CONFLICT DO NOTHING",
            params![canvas.id, kind, id, at],
        )?;
        if new > 0 {
            on.push(link);
        }
    }
    if on.is_empty() && off.is_empty() {
        return Ok(());
    }
    canvas
        .said()
        .field(
            Field::Links,
            json!({"add": off, "remove": on}),
            json!({"add": on, "remove": off}),
        )
        .save(tx, rule.event)
}

/// The same decision for the chip and for the message, even if another window sent first.
fn linked(
    conn: &Connection,
    id: i64,
    on: u32,
    sent: i64,
    picture: Option<String>,
) -> Result<Option<CanvasOfChat>, CoreError> {
    let canvas = match get(conn, Actor::Owner, id) {
        Ok(canvas) => canvas.row,
        // In the trash, by itself or with what it is on.
        Err(CoreError::NotFound(_)) => return Ok(None),
        Err(error) => return Err(error),
    };
    // Only the window knows exactly which shapes end up in the picture. Check again after
    // any change on the canvas, or a change to the look of the HTML in this picture.
    let html: Option<bool> = conn
        .prepare_cached(
            "SELECT max(thing->>'$.body.customData.screen.id' IS NOT NULL)
         FROM canvas_things WHERE canvas_id=?1 AND NOT gone AND (?2=0 OR n=?2)",
        )?
        .query_row(params![id, on], |r| r.get(0))?;
    let Some(html) = html else { return Ok(None) };
    let look = if html {
        super::look::of_project(conn, canvas.project)?
    } else {
        None
    };
    let last: Option<CanvasPicture> = picture.as_deref().map(serde_json::from_str).transpose()?;
    let changed = canvas.change > sent
        || (html && last.as_ref().and_then(|p| p.look.as_ref()) != look.as_ref());
    Ok(Some(CanvasOfChat {
        pending: changed.then_some(canvas.change),
        canvas,
        thing: (on > 0).then_some(on),
        look,
        last,
        sent,
        says: Vec::new(),
    }))
}

pub(crate) enum SendDrawing {
    Skip,
    Styles,
    Picture { styles_removed: bool },
}

impl Tx<'_> {
    /// Keep the picture only if it still belongs with this message. A newer change waits for the next one.
    pub(crate) fn take_drawing(
        &self,
        chat: i64,
        drawing: &ChatDrawing,
    ) -> Result<SendDrawing, CoreError> {
        let on = drawing.thing.unwrap_or(0);
        let saved = self.conn.prepare_cached(
            "SELECT sent,picture FROM canvas_links WHERE to_kind='chat' AND to_ref=?1 AND canvas_id=?2 AND thing=?3",
        )?.query_row(params![chat, drawing.canvas, on], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
        let Some((sent, picture)) = saved else {
            return Ok(SendDrawing::Skip);
        };
        let Some(link) = linked(self.conn, drawing.canvas, on, sent, picture)? else {
            return Ok(SendDrawing::Skip);
        };
        if link.pending.is_none()
            || drawing.change < sent
            || drawing.change > link.canvas.change
            || drawing.look != link.look
        {
            return Ok(SendDrawing::Skip);
        }
        let picture = CanvasPicture {
            sha: drawing.file.sha.clone(),
            words: drawing.words.clone(),
            look: drawing.look.clone(),
        };
        self.note_drawing(chat, drawing.canvas, on, drawing.change, Some(&picture))?;
        // Another window can have sent this very picture while it was being drawn.
        Ok(match link.last {
            Some(last) if last.sha == picture.sha && last.words == picture.words => {
                if last.look == picture.look {
                    SendDrawing::Skip
                } else {
                    SendDrawing::Styles
                }
            }
            last => SendDrawing::Picture {
                styles_removed: picture.look.is_none() && last.is_some_and(|p| p.look.is_some()),
            },
        })
    }

    fn note_drawing(
        &self,
        chat: i64,
        canvas: i64,
        on: u32,
        change: i64,
        picture: Option<&CanvasPicture>,
    ) -> Result<(), CoreError> {
        self.conn.execute(
            "UPDATE canvas_links SET sent=?3,picture=?5
             WHERE to_kind='chat' AND to_ref=?1 AND canvas_id=?2 AND thing=?4 AND sent<=?3",
            params![
                chat,
                canvas,
                change,
                on,
                picture.map(serde_json::to_string).transpose()?
            ],
        )?;
        Ok(())
    }
}

impl Store {
    /// The canvases that belong to this chat, with what is new in each since the chat last got it.
    pub fn canvases_of_chat(&self, chat: i64) -> Result<Vec<CanvasOfChat>, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare(
                "SELECT canvas_id,thing,sent,picture FROM canvas_links
                 WHERE to_kind='chat' AND to_ref=?1 ORDER BY rowid",
            )?;
            let mut rows = statement.query([chat])?;
            let mut all = Vec::new();
            while let Some(r) = rows.next()? {
                let Some(mut link) = linked(conn, r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)? else {
                    continue;
                };
                if link.pending.is_some() && link.thing.is_none() {
                    link.says = conn.prepare_cached(
                        "SELECT say FROM canvas_changes WHERE canvas_id=?1 AND n>?2 AND say<>'' ORDER BY n",
                    )?.query_map(params![link.canvas.id, link.sent], |r| r.get(0))?
                        .collect::<Result<_, _>>()?;
                }
                all.push(link);
            }
            Ok(all)
        })
    }

    /// The chat has the canvas as it was at this change. Nobody decides that, so it is no history.
    /// `on`: the one screen of it that was sent. Another one that is linked there still waits.
    pub fn canvas_was_sent(
        &self,
        chat: i64,
        canvas: i64,
        on: Option<u32>,
        change: i64,
        picture: Option<&CanvasPicture>,
    ) -> Result<(), CoreError> {
        self.without_history(|tx| tx.note_drawing(chat, canvas, on.unwrap_or(0), change, picture))
    }
}
