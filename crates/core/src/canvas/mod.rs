//! The parent decides which team can see a drawing. Read it and check it in the same
//! transaction, since an issue can move while an agent is drawing.
mod css;
mod draw;
pub(crate) mod filed;
mod find_again;
mod html;
mod links;
pub(crate) mod look;
mod pick;
mod screens;
mod shot;
pub(crate) mod spots;
mod undo;
mod waits;

use nonlinear_wire::{
    CanvasChange, CanvasOf, CanvasPick, CanvasRow, CanvasThing, CanvasView, NewCanvas,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::access::{can_see_parent, visible_issue_id};
use crate::issues::{clean_title, find_issue, issue_name};
use crate::views::shown;
use crate::{Actor, CoreError, Ctx, Store};
pub use find_again::find_again;
pub(crate) use links::SendDrawing;
pub use look::read_styles;
pub(crate) use pick::{becomes, now, set, tidied, unheard};
pub(crate) use screens::{designer, from_file, last_version, to_fill, versions};
pub use shot::CanvasTarget;
pub(crate) use undo::undo_event;

fn missing() -> CoreError {
    CoreError::NotFound("This canvas isn’t available. Check the canvas list.".into())
}

pub(crate) const PARENT: &str = " FROM canvases c LEFT JOIN issues i ON i.id=c.issue_id
    LEFT JOIN projects p ON p.id=c.project_id
    JOIN teams t ON t.id=coalesce(i.team_id,p.team_id)
    WHERE c.trashed_at IS NULL AND i.trashed_at IS NULL AND p.trashed_at IS NULL
    AND t.trashed_at IS NULL";

pub(crate) struct Canvas {
    pub row: CanvasRow,
    pub team: i64,
    pub issue: Option<i64>,
    pub project: Option<i64>,
}

impl Canvas {
    pub(crate) fn allowed(&self, conn: &Connection, actor: Actor) -> Result<bool, CoreError> {
        can_see_parent(
            conn,
            actor,
            self.team,
            self.project.filter(|_| self.issue.is_none()),
        )
    }
}

pub(crate) fn get(conn: &Connection, actor: Actor, id: i64) -> Result<Canvas, CoreError> {
    let sql = format!(
        "SELECT c.title,c.change_no,t.id,c.issue_id,coalesce(c.project_id,i.project_id),
            c.created_at,c.picked,(SELECT made_issue FROM canvas_things
                WHERE canvas_id=c.id AND n=c.picked ->> 'thing'),
            coalesce(i.outside, EXISTS(SELECT 1 FROM imported_ids WHERE kind='project' AND ours=c.project_id)),
            CASE WHEN c.created_by<>'owner' AND NOT EXISTS(SELECT 1 FROM events e
                WHERE e.issue_id IS c.issue_id AND e.kind='canvas.title' AND e.after ->> 'canvas'=c.id) THEN c.created_by END
            {PARENT} AND c.id=?1"
    );
    type Row = (
        String,
        i64,
        i64,
        Option<i64>,
        Option<i64>,
        i64,
        Option<String>,
        Option<i64>,
        bool,
        Option<String>,
    );
    let (title, change, team, issue, project, made, picked, filed, outside, title_by): Row = conn
        .prepare_cached(&sql)?
        .query_row([id], |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
                r.get(6)?,
                r.get(7)?,
                r.get(8)?,
                r.get(9)?,
            ))
        })
        .optional()?
        .ok_or_else(missing)?;
    if !can_see_parent(conn, actor, team, project.filter(|_| issue.is_none()))? {
        return Err(missing());
    }
    let of = match issue {
        Some(issue) => CanvasOf::Issue(issue_name(conn, issue)?),
        None => CanvasOf::Project(project.ok_or_else(missing)?),
    };
    let picked: Option<CanvasPick> = picked.map(|pick| serde_json::from_str(&pick)).transpose()?;
    let picked_now = match &picked {
        Some(pick) => pick::since(conn, id, project, pick)?,
        None => None,
    };
    Ok(Canvas {
        row: CanvasRow {
            id,
            of,
            title,
            outside,
            title_by: title_by.map(|by| shown(conn, by)).transpose()?,
            change,
            at: made,
            who: Vec::new(),
            things: 0,
            picked,
            picked_now,
            picked_issue: visible_issue_id(conn, actor, filed)?,
            project,
            links: match actor {
                Actor::Owner => links::of(conn, id)?,
                _ => Vec::new(),
            },
            designs: Vec::new(),
            elsewhere: Vec::new(),
        },
        team,
        issue,
        project,
    })
}

/// What a list shows besides: when it was last drawn on, by whom, and how much is on it. Each change of an
/// open canvas asks for the canvas itself, and needs none of this.
fn with_people(conn: &Connection, mut row: CanvasRow) -> Result<CanvasRow, CoreError> {
    let at: Option<i64> = conn
        .prepare_cached(
            "SELECT e.at FROM canvas_changes c JOIN events e ON e.id=c.event
             WHERE c.canvas_id=?1 ORDER BY c.n DESC LIMIT 1",
        )?
        .query_row([row.id], |r| r.get(0))
        .optional()?;
    row.at = at.unwrap_or(row.at);
    row.things = conn
        .prepare_cached("SELECT count(*) FROM canvas_things WHERE canvas_id=?1 AND NOT gone")?
        .query_row([row.id], |r| r.get(0))?;
    let mut statement = conn.prepare_cached(
        "SELECT who FROM (
             SELECT e.actor AS who, e.at AS at FROM canvas_changes c JOIN events e ON e.id=c.event
                 WHERE c.canvas_id=?1
             UNION ALL SELECT created_by, created_at FROM canvases WHERE id=?1
             UNION ALL SELECT author, at FROM notes
                 WHERE pin_kind='canvas' AND pin_ref=?1 AND trashed_at IS NULL)
         GROUP BY who ORDER BY max(at) DESC, who",
    )?;
    let mut rows = statement.query([row.id])?;
    while let Some(r) = rows.next()? {
        row.who.push(shown(conn, r.get(0)?)?);
    }
    Ok(row)
}

fn create(tx: &crate::Tx, new: &NewCanvas) -> Result<i64, CoreError> {
    let ctx = tx.ctx;
    let title = clean_title(&new.title)?;
    let (team, issue, project) = match &new.of {
        CanvasOf::All => {
            return Err(CoreError::Invalid(
                "Choose an issue or project for this canvas.".into(),
            ));
        }
        CanvasOf::Issue(id) => {
            let i = find_issue(tx.conn, id)?;
            (i.team, Some(i.id), None)
        }
        CanvasOf::Project(id) => {
            let team = tx
                .conn
                .query_row(
                    "SELECT p.team_id FROM projects p JOIN teams t ON t.id=p.team_id
                WHERE p.id=?1 AND p.trashed_at IS NULL AND t.trashed_at IS NULL",
                    [id],
                    |r| r.get(0),
                )
                .optional()?
                .ok_or_else(missing)?;
            (team, None, Some(*id))
        }
    };
    if !can_see_parent(tx.conn, ctx.actor, team, project)? {
        return Err(missing());
    }
    tx.conn.execute(
        "INSERT INTO canvases(project_id,issue_id,title,created_by,created_at) VALUES(?1,?2,?3,?4,?5)",
        params![project, issue, title, ctx.actor.author()?, tx.now],
    )?;
    let id = tx.conn.last_insert_rowid();
    tx.event("canvas.new", issue, Value::Null, json!({"canvas":id}))?;
    Ok(id)
}

impl Store {
    pub fn add_canvas(&self, ctx: &Ctx, new: NewCanvas) -> Result<i64, CoreError> {
        self.write(ctx, "canvas_new", &new, |tx| create(tx, &new))
    }

    pub fn canvases(&self, actor: Actor, of: CanvasOf) -> Result<Vec<CanvasRow>, CoreError> {
        self.read(|conn| {
            let (issue, project) = match of {
                CanvasOf::All => (None, None),
                CanvasOf::Issue(id) => {
                    let (issue, live) = crate::issues::known_issue(conn, &id)?;
                    if !crate::access::can_see_team(conn, actor, issue.team)? {
                        let id = crate::issues::shown_id(&id).unwrap_or(id);
                        return Err(CoreError::NotFound(format!("There is no issue {id}.")));
                    }
                    if !live {
                        return Err(CoreError::NotFound(crate::issues::why_hidden(conn, issue.id, &issue.name)?));
                    }
                    (Some(issue.id), None)
                }
                CanvasOf::Project(id) => (None, Some(id)),
            };
            let sql = format!(
                "SELECT c.id {PARENT} AND (?1 IS NULL OR c.issue_id=?1 OR EXISTS(SELECT 1
                    FROM canvas_links l WHERE l.canvas_id=c.id AND l.to_kind='issue' AND l.to_ref=?1))
                AND (?2 IS NULL OR coalesce(c.project_id,i.project_id)=?2) ORDER BY c.id DESC"
            );
            let mut stmt = conn.prepare(&sql)?;
            let mut rows = stmt.query(params![issue, project])?;
            let mut list = Vec::new();
            while let Some(r) = rows.next()? {
                match get(conn, actor, r.get(0)?) {
                    Ok(canvas) => {
                        let mut row = with_people(conn, canvas.row)?;
                        if let (Some(issue), Actor::Owner) = (issue, actor) {
                            row.designs = filed::shown(conn, row.id, issue)?;
                            row.elsewhere = filed::elsewhere(conn, actor, row.id, issue)?
                                .into_iter()
                                .filter_map(|(note, thing, issue)| {
                                    Some(nonlinear_wire::HasAnotherIssue { note, thing, issue: issue? })
                                })
                                .collect();
                        }
                        list.push(row);
                    }
                    Err(CoreError::NotFound(_)) => continue,
                    Err(err) => return Err(err),
                }
            }
            Ok(list)
        })
    }

    pub fn canvas(&self, actor: Actor, id: i64, at: Option<i64>) -> Result<CanvasView, CoreError> {
        self.read(|conn| view(conn, actor, id, at, None))
    }

    pub fn canvas_since(&self, id: i64, since: i64) -> Result<CanvasView, CoreError> {
        self.read(|conn| view(conn, Actor::Owner, id, None, Some(since)))
    }

    /// The names of those among the crew who may see this canvas.
    pub fn who_of_these_sees(&self, id: i64, crew: &[i64]) -> Result<Vec<String>, CoreError> {
        self.read(|conn| {
            let canvas = get(conn, Actor::Owner, id)?;
            let mut names = Vec::new();
            let mut works =
                conn.prepare_cached("SELECT 1 FROM crew WHERE id=?1 AND trashed_at IS NULL")?;
            for &one in crew {
                if works.exists([one])? && canvas.allowed(conn, Actor::Crew(one))? {
                    names.push(shown(conn, Actor::Crew(one).author()?)?);
                }
            }
            Ok(names)
        })
    }

    // The window's expansion is a disposable rendering cache. It never replaces the
    // original, makes history, or follows a thing into its next revision.
    pub fn finish_shapes(&self, id: i64, seen: i64, whole: Vec<Value>) -> Result<(), CoreError> {
        self.without_history(|tx| {
            let row = get(tx.conn, Actor::Owner, id)?.row;
            if row.change != seen {
                return Ok(());
            }
            for mut body in whole {
                let key = draw::id_of(&body)?.to_owned();
                let Some(old) = thing(tx.conn, id, &key)? else { continue };
                if old.whole || old.gone || old.id != key || body["type"] != old.body["type"] {
                    continue;
                }
                screens::keep_mark(tx.conn, id, Some(&old), &mut body)?;
                draw::validate(&body, true)?;
                for field in ["version", "versionNonce", "name", "fileId"] {
                    if let Some(value) = old.body.get(field) {
                        body[field] = value.clone();
                    }
                }
                tx.conn
                    .execute("UPDATE canvas_things SET finished=?1 WHERE canvas_id=?2 AND id=?3 AND finished IS NULL", params![body.to_string(), id, key])?;
            }
            Ok(())
        })
    }
}

pub(crate) fn thing(
    conn: &Connection,
    id: i64,
    key: &str,
) -> Result<Option<CanvasThing>, CoreError> {
    let n = key.strip_prefix('#').and_then(|s| s.parse::<u32>().ok());
    let sql = "SELECT thing FROM canvas_things WHERE canvas_id=?1 AND
        (id=?2 OR n=?3 OR name_key=?4) ORDER BY n=?3 DESC,id=?2 DESC LIMIT 1";
    let value: Option<String> = conn
        .prepare_cached(sql)?
        .query_row(params![id, key, n, nonlinear_wire::name_key(key)], |r| {
            r.get(0)
        })
        .optional()?;
    Ok(value.map(|v| serde_json::from_str(&v)).transpose()?)
}

fn view(
    conn: &Connection,
    actor: Actor,
    id: i64,
    at: Option<i64>,
    since: Option<i64>,
) -> Result<CanvasView, CoreError> {
    let mut canvas = get(conn, actor, id)?.row;
    let end = at.unwrap_or(canvas.change);
    let start = since.unwrap_or(0);
    if start < 0 || end < start || end > canvas.change {
        return Err(CoreError::Invalid(format!(
            "Choose a change from 0 to {}.",
            canvas.change
        )));
    }
    let mut things = undo::as_of(conn, &canvas, end, since)?;
    for item in &mut things {
        item.by = shown(conn, std::mem::take(&mut item.by))?;
        item.screen = screens::mark(conn, id, item, end)?;
    }
    let mut query = conn.prepare(
        "SELECT c.n,c.event,e.at,e.actor,c.say,c.note_id,c.undoes,c.things,e.op
        FROM canvas_changes c JOIN events e ON e.id=c.event WHERE c.canvas_id=?1 AND c.n>?2 AND c.n<=?3 ORDER BY c.n",
    )?;
    let mut rows = query.query(params![id, start, end])?;
    let mut changes = Vec::new();
    while let Some(r) = rows.next()? {
        changes.push(CanvasChange {
            n: r.get(0)?,
            event: r.get(1)?,
            at: r.get(2)?,
            by: shown(conn, r.get(3)?)?,
            say: r.get(4)?,
            note: r.get(5)?,
            undoes: r.get(6)?,
            things: serde_json::from_str(&r.get::<_, String>(7)?)?,
            stays: r
                .get::<_, Option<String>>(8)?
                .is_some_and(|op| !crate::undo_rules::goes_back(&op)),
        });
    }
    if end < canvas.change {
        pick::as_of(
            conn,
            actor,
            &mut canvas,
            changes.last().map_or(0, |last| last.event),
        )?;
    }
    canvas.change = end;
    Ok(CanvasView {
        canvas,
        things,
        changes,
        // Only the server knows, and only for a moment.
        pointing: Vec::new(),
    })
}
