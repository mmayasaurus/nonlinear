//! The parent decides which team can see a drawing. Read it and check it in the same
//! transaction, since an issue can move while an agent is drawing.
mod draw;
mod find_again;
mod pick;
pub(crate) mod spots;
mod undo;

use nonlinear_wire::{CanvasChange, CanvasOf, CanvasRow, CanvasThing, CanvasView, NewCanvas};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::claims::may_work_in;
use crate::issues::{clean_title, find_issue, issue_name};
use crate::views::shown;
use crate::{Actor, CoreError, Ctx, Store};
pub use find_again::find_again;
pub(crate) use pick::{becomes, now, set, tidied};
pub(crate) use undo::undo_event;

pub(crate) fn allowed(conn: &Connection, actor: Actor, team: i64) -> Result<bool, CoreError> {
    match actor {
        Actor::Crew(id) => may_work_in(conn, id, team),
        _ => Ok(true),
    }
}

/// The issue that came out of a note or a design. There is none if it is in the trash by now, or
/// its team is, and an agent that may not work in that team hears of none either.
pub(crate) fn made_issue(
    conn: &Connection,
    actor: Actor,
    issue: Option<i64>,
) -> Result<Option<String>, CoreError> {
    let Some(id) = issue else { return Ok(None) };
    let team: Option<i64> = conn
        .prepare_cached(
            "SELECT t.id FROM issues i JOIN teams t ON t.id=i.team_id
             WHERE i.id=?1 AND i.trashed_at IS NULL AND t.trashed_at IS NULL",
        )?
        .query_row([id], |r| r.get(0))
        .optional()?;
    match team {
        Some(team) if allowed(conn, actor, team)? => issue_name(conn, id).map(Some),
        _ => Ok(None),
    }
}

fn missing() -> CoreError {
    CoreError::NotFound("This canvas isn’t available. Check the canvas list.".into())
}

const PARENT: &str = " FROM canvases c LEFT JOIN issues i ON i.id=c.issue_id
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

pub(crate) fn get(conn: &Connection, actor: Actor, id: i64) -> Result<Canvas, CoreError> {
    let sql = format!(
        "SELECT c.title,c.change_no,t.id,c.issue_id,coalesce(c.project_id,i.project_id),
            c.created_at,c.picked,(SELECT made_issue FROM canvas_things
                WHERE canvas_id=c.id AND n=c.picked ->> 'thing') {PARENT} AND c.id=?1"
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
    );
    let (title, change, team, issue, project, made, picked, filed): Row = conn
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
            ))
        })
        .optional()?
        .ok_or_else(missing)?;
    if !allowed(conn, actor, team)? {
        return Err(missing());
    }
    let of = match issue {
        Some(issue) => CanvasOf::Issue(issue_name(conn, issue)?),
        None => CanvasOf::Project(project.ok_or_else(missing)?),
    };
    Ok(Canvas {
        row: CanvasRow {
            id,
            of,
            title,
            change,
            at: made,
            who: Vec::new(),
            things: 0,
            picked: picked.map(|pick| serde_json::from_str(&pick)).transpose()?,
            picked_issue: made_issue(conn, actor, filed)?,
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

impl Store {
    pub fn add_canvas(&self, ctx: &Ctx, new: NewCanvas) -> Result<i64, CoreError> {
        self.write(ctx, "canvas_new", &new, |tx| {
            let title = clean_title(&new.title)?;
            let (team, issue, project) = match &new.of {
                CanvasOf::All => return Err(CoreError::Invalid("Choose an issue or project for this canvas.".into())),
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
                        .ok_or_else(|| CoreError::NotFound("Choose an available project.".into()))?;
                    (team, None, Some(*id))
                }
            };
            if !allowed(tx.conn, ctx.actor, team)? {
                return Err(missing());
            }
            tx.conn.execute(
                "INSERT INTO canvases(project_id,issue_id,title,created_by,created_at) VALUES(?1,?2,?3,?4,?5)",
                params![project, issue, title, ctx.actor.author()?, tx.now],
            )?;
            let id = tx.conn.last_insert_rowid();
            tx.event("canvas.new", issue, Value::Null, json!({"canvas":id}))?;
            Ok(id)
        })
    }

    pub fn canvases(&self, actor: Actor, of: CanvasOf) -> Result<Vec<CanvasRow>, CoreError> {
        self.read(|conn| {
            let (issue, project) = match of {
                CanvasOf::All => (None, None),
                CanvasOf::Issue(id) => (Some(find_issue(conn, &id)?.id), None),
                CanvasOf::Project(id) => (None, Some(id)),
            };
            let sql = format!(
                "SELECT c.id,t.id {PARENT} AND (?1 IS NULL OR c.issue_id=?1)
                AND (?2 IS NULL OR coalesce(c.project_id,i.project_id)=?2) ORDER BY c.id DESC"
            );
            let mut stmt = conn.prepare(&sql)?;
            let mut rows = stmt.query(params![issue, project])?;
            let mut list = Vec::new();
            while let Some(r) = rows.next()? {
                if allowed(conn, actor, r.get(1)?)? {
                    list.push(with_people(conn, get(conn, actor, r.get(0)?)?.row)?)
                }
            }
            Ok(list)
        })
    }

    pub fn canvas(&self, actor: Actor, id: i64, at: Option<i64>) -> Result<CanvasView, CoreError> {
        self.read(|conn| view(conn, get(conn, actor, id)?.row, at, None))
    }

    pub fn canvas_since(&self, id: i64, since: i64) -> Result<CanvasView, CoreError> {
        self.read(|conn| view(conn, get(conn, Actor::Owner, id)?.row, None, Some(since)))
    }

    /// The names of those among the crew who may see this canvas.
    pub fn who_of_these_sees(&self, id: i64, crew: &[i64]) -> Result<Vec<String>, CoreError> {
        self.read(|conn| {
            let team = get(conn, Actor::Owner, id)?.team;
            let mut names = Vec::new();
            let mut works =
                conn.prepare_cached("SELECT 1 FROM crew WHERE id=?1 AND trashed_at IS NULL")?;
            for &one in crew {
                if works.exists([one])? && allowed(conn, Actor::Crew(one), team)? {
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

pub(crate) fn view(
    conn: &Connection,
    mut canvas: CanvasRow,
    at: Option<i64>,
    since: Option<i64>,
) -> Result<CanvasView, CoreError> {
    let id = canvas.id;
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
    }
    let mut query = conn.prepare(
        "SELECT c.n,c.event,e.at,e.actor,c.say,c.note_id,c.undoes,c.things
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
        });
    }
    canvas.change = end;
    Ok(CanvasView {
        canvas,
        things,
        changes,
    })
}
