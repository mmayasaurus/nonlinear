//! One thread regardless of what it is pinned to. The pin decides who can see
//! it, where it is now and what to do when its subject disappears.
use nonlinear_wire::{
    AskOpinions, CanvasNews, NewNote, NoteReply, NoteSeen, NoteState, NoteView, NotesOf, PinnedTo,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::sizes::{NEWS, WHOLE, at_most};
use crate::{Actor, CoreError, Ctx, Store, Tx, canvas, claims, people, views::shown};

/// So many can be asked for at once.
const OPINIONS: usize = 10;

fn words(body: &str) -> Result<(), CoreError> {
    if crate::chat_says::says_nothing(body) {
        return Err(CoreError::Invalid("Write a message first.".into()));
    }
    at_most(WHOLE, body, "A message", "Send it in shorter parts.")
}

fn missing() -> CoreError {
    CoreError::NotFound("This note isn’t available. Check the list of notes.".into())
}

pub(crate) fn member(
    conn: &Connection,
    place: &canvas::Canvas,
    name: &str,
) -> Result<people::Person, CoreError> {
    let person = people::person(conn, &json!(name))?.can_be_chosen()?;
    if let Some(id) = person.crew
        && !place.allowed(conn, Actor::Crew(id))?
    {
        return Err(CoreError::Invalid("Choose a member of this team.".into()));
    }
    Ok(person)
}

fn recipient(
    conn: &Connection,
    place: &canvas::Canvas,
    explicit: Option<&str>,
    made_by: Option<String>,
    author: &str,
) -> Result<Option<String>, CoreError> {
    if let Some(name) = explicit {
        let person = member(conn, place, name)?;
        return Ok(Some(
            person.crew.map_or(Actor::Owner, Actor::Crew).author()?,
        ));
    }
    let mut choices = vec![made_by];
    if let Some(id) = place.issue {
        choices.push(claims::holder(conn, id)?.map(|held| format!("crew:{}", held.crew)));
        choices.push(
            conn.query_row("SELECT 'crew:'||crew_id FROM issue_owners WHERE issue_id=?1 AND crew_id IS NOT NULL ORDER BY crew_id LIMIT 1", [id], |r| r.get(0))
                .optional()?,
        );
    }
    if let Some(project) = place.project {
        choices.push(
            conn.query_row("SELECT 'crew:'||crew_id FROM project_roles WHERE project_id=?1 AND role='orchestrator'", [project], |r| r.get(0))
                .optional()?,
        );
    }
    for who in choices.into_iter().flatten().filter(|s| s != author) {
        if let Some(id) = who.strip_prefix("crew:").and_then(|n| n.parse().ok())
            && place.allowed(conn, Actor::Crew(id))?
            && conn.query_row(
                "SELECT trashed_at IS NULL FROM crew WHERE id=?1",
                [id],
                |r| r.get::<_, bool>(0),
            )?
        {
            return Ok(Some(who));
        }
    }
    Ok(None)
}

pub(crate) fn place_of(
    conn: &Connection,
    actor: Actor,
    note: i64,
) -> Result<canvas::Canvas, CoreError> {
    let canvas = conn
        .query_row(
            "SELECT pin_ref FROM notes WHERE id=?1 AND trashed_at IS NULL AND pin_kind='canvas'",
            [note],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(missing)?;
    canvas::get(conn, actor, canvas)
}

/// The issue that was made of a note, for whoever may see it.
fn issue_of(conn: &Connection, actor: Actor, note: i64) -> Result<Option<String>, CoreError> {
    let made: Option<i64> = conn
        .prepare_cached("SELECT made_issue FROM notes WHERE id=?1")?
        .query_row([note], |r| r.get(0))?;
    crate::access::visible_issue_id(conn, actor, made)
}

pub(crate) fn becomes(tx: &Tx, note: i64, issue: i64) -> Result<(), CoreError> {
    let place = place_of(tx.conn, tx.ctx.actor, note)?;
    if let Some(there) = issue_of(tx.conn, Actor::Owner, note)? {
        return Err(CoreError::Invalid(format!(
            "Note {note} already has an issue. Add your changes to {there}."
        )));
    }
    tx.conn
        .execute("UPDATE notes SET made_issue=?1 WHERE id=?2", [issue, note])?;
    tx.event(
        "note.issue",
        Some(issue),
        Value::Null,
        json!({"note":note,"canvas":place.row.id}),
    )
}

/// Writes a note for this author, or for nobody.
pub(crate) fn add_for(
    tx: &Tx,
    place: &canvas::Canvas,
    pin: &PinnedTo,
    body: &str,
    who: Option<&str>,
) -> Result<i64, CoreError> {
    words(body)?;
    let canvas = place.row.id;
    tx.conn.execute(
        "INSERT INTO notes(issue_id,project_id,pin_kind,pin_ref,pin,body,author,for_who,state,at)
        VALUES(?1,?2,'canvas',?3,?4,?5,?6,?7,'open',?8)",
        params![
            place.issue,
            place.project.filter(|_| place.issue.is_none()),
            canvas,
            serde_json::to_string(pin)?,
            body,
            tx.ctx.actor.author()?,
            who,
            tx.now
        ],
    )?;
    let id = tx.conn.last_insert_rowid();
    crate::pages::link_text(tx.conn, nonlinear_wire::PageSource::Note(id), body)?;
    tx.event(
        "note.add",
        place.issue,
        Value::Null,
        json!({"note":id,"canvas":canvas}),
    )?;
    Ok(id)
}

impl Store {
    /// Whether an agent may fetch this picture: it belongs to a canvas or a note that it may read.
    pub fn is_on_a_canvas(&self, actor: Actor, sha: &str) -> Result<bool, CoreError> {
        self.read(|conn| {
            let mut statement = conn.prepare_cached(
                "SELECT DISTINCT f.canvas_id FROM canvas_files f LEFT JOIN notes n ON n.id=f.note_id
                WHERE f.sha=?1 AND n.trashed_at IS NULL",
            )?;
            let mut rows = statement.query([sha.to_ascii_lowercase()])?;
            while let Some(row) = rows.next()? {
                match canvas::get(conn, actor, row.get(0)?) {
                    Ok(_) => return Ok(true),
                    Err(CoreError::NotFound(_)) => continue,
                    Err(err) => return Err(err),
                }
            }
            Ok(false)
        })
    }

    /// Asks several agents about one screen, each in a note of its own. All of them or none: whoever asks
    /// again after a no would else ask some of them twice.
    pub fn ask_opinions(&self, ctx: &Ctx, ask: AskOpinions) -> Result<Vec<i64>, CoreError> {
        let picture = ask.picture.as_deref();
        let checked = picture.map(|sha| self.checked(sha));
        let hashes: Vec<_> = picture.into_iter().collect();
        self.write_naming(ctx, "ask_opinions", &ask, &hashes, |tx| {
            if ctx.actor != Actor::Owner {
                return Err(CoreError::Forbidden("Only the owner can do this.".into()));
            }
            if ask.asks.is_empty() || ask.asks.len() > OPINIONS {
                return Err(CoreError::Invalid(format!(
                    "Ask for 1 to {OPINIONS} opinions at a time."
                )));
            }
            let place = canvas::get(tx.conn, ctx.actor, ask.canvas)?;
            let mut spot = ask.spot.clone();
            canvas::spots::check(tx.conn, &place, &mut spot)?;
            let pin = PinnedTo::Canvas {
                canvas: ask.canvas,
                spot,
            };
            let mut notes = Vec::new();
            for one in &ask.asks {
                let who = member(tx.conn, &place, &one.who)?;
                let who = who.crew.map_or(Actor::Owner, Actor::Crew).author()?;
                let id = add_for(tx, &place, &pin, &one.text, Some(&who))?;
                if let Some(sha) = picture {
                    tx.conn
                        .execute("UPDATE notes SET picture=?1 WHERE id=?2", params![sha, id])?;
                }
                notes.push(id);
            }
            if let (Some(sha), Some(checked)) = (picture, checked) {
                let (_, size) = crate::files::whole_file(tx.conn, self.dir(), sha, checked)?;
                for id in &notes {
                    self.keep_canvas_file(tx, ask.canvas, *id, sha, Ok(Some(size)))?;
                }
            }
            Ok(notes)
        })
    }

    pub fn add_note(&self, ctx: &Ctx, new: NewNote) -> Result<i64, CoreError> {
        let hashes: Vec<_> = [&new.picture, &new.plain]
            .into_iter()
            .filter_map(Option::as_deref)
            .collect();
        let checked: Vec<_> = hashes.iter().map(|sha| self.checked(sha)).collect();
        self.write_naming(ctx, "add_note", &new, &hashes, |tx| {
            let author = ctx.actor.author()?;
            let mut pin = new.pin.clone();
            let PinnedTo::Canvas { canvas, spot } = &mut pin;
            let canvas = *canvas;
            let place = canvas::get(tx.conn, ctx.actor, canvas)?;
            let made_by = canvas::spots::check(tx.conn, &place, spot)?;
            let who = recipient(tx.conn, &place, new.for_who.as_deref(), made_by, &author)?;
            let id = add_for(tx, &place, &pin, &new.body, who.as_deref())?;
            if !hashes.is_empty() {
                if ctx.actor != Actor::Owner {
                    return Err(CoreError::Forbidden(
                        "Open the canvas in Nonlinear to attach a picture to a note.".into(),
                    ));
                }
                tx.conn.execute(
                    "UPDATE notes SET picture=?1,plain=?2 WHERE id=?3",
                    params![new.picture, new.plain, id],
                )?;
                for (sha, check) in hashes.iter().zip(checked) {
                    self.keep_canvas_file(tx, canvas, id, sha, check)?;
                }
            }
            Ok(id)
        })
    }

    pub fn notes(&self, actor: Actor, of: NotesOf) -> Result<Vec<NoteView>, CoreError> {
        self.read(|conn| {
            let mut canvas = None;
            let mut issue = None;
            let mut who = None;
            match of {
                NotesOf::All => (),
                NotesOf::Canvas(id) => {
                    canvas::get(conn, actor, id)?;
                    canvas = Some(id);
                }
                NotesOf::Issue(name) => issue = Some(crate::issues::find_issue(conn, &name)?.id),
                NotesOf::For(name) => who = Some(people::person(conn, &json!(name))?.crew.map_or(Actor::Owner, Actor::Crew).author()?),
            }
            let mut stmt = conn.prepare(
                "SELECT id,pin,state,body,author,at,for_who,picture,plain FROM notes WHERE trashed_at IS NULL
                AND (?1 IS NULL OR (pin_kind='canvas' AND pin_ref=?1)) AND (?2 IS NULL OR issue_id=?2) AND (?3 IS NULL OR for_who=?3) ORDER BY id",
            )?;
            let mut rows = stmt.query(params![canvas, issue, who])?;
            let mut result = Vec::new();
            while let Some(r) = rows.next()? {
                let id = r.get(0)?;
                let outside = match place_of(conn, actor, id) {
                    Ok(place) => place.row.outside,
                    Err(CoreError::NotFound(_)) => continue,
                    Err(err) => return Err(err),
                };
                let mut pin = serde_json::from_str(&r.get::<_, String>(1)?)?;
                let (found, to_fill, part_by) = match &mut pin {
                    PinnedTo::Canvas { canvas, spot } => {
                        let found = canvas::spots::locate(conn, *canvas, spot)?;
                        let part_by = match spot.on.iter().find(|on| on.part.is_some()).and_then(|on| on.html) {
                            Some(html) => canvas::designer(conn, html)?.map(|by| shown(conn, by)).transpose()?,
                            None => None,
                        };
                        (found, canvas::to_fill(conn, *canvas, spot)?, part_by)
                    }
                };
                let state = match r.get::<_, String>(2)?.as_str() {
                    "settled" => NoteState::Settled,
                    "did" => NoteState::Did,
                    _ => NoteState::Open,
                };
                let mut note = NoteView {
                    outside,
                    part_by,
                    id,
                    pin,
                    found,
                    state,
                    body: r.get(3)?,
                    author: shown(conn, r.get(4)?)?,
                    at: r.get(5)?,
                    for_who: r.get::<_, Option<String>>(6)?.map(|s| shown(conn, s)).transpose()?,
                    picture: r.get(7)?,
                    plain: r.get(8)?,
                    to_fill,
                    replies: vec![],
                    seen_by: vec![],
                    issue: issue_of(conn, actor, id)?,
                };
                let mut stmt = conn.prepare_cached("SELECT id,author,body,change_ref,at FROM note_replies WHERE note_id=?1 AND trashed_at IS NULL ORDER BY id")?;
                let mut replies = stmt.query([id])?;
                while let Some(r) = replies.next()? {
                    note.replies.push(NoteReply {
                        id: r.get(0)?,
                        author: shown(conn, r.get(1)?)?,
                        body: r.get(2)?,
                        change_ref: r.get(3)?,
                        at: r.get(4)?,
                    });
                }
                let mut stmt = conn.prepare_cached("SELECT who,nullif(reply_id,0),at FROM note_seen WHERE note_id=?1 ORDER BY who")?;
                let mut seen = stmt.query([id])?;
                while let Some(r) = seen.next()? {
                    note.seen_by.push(NoteSeen {
                        who: shown(conn, r.get(0)?)?,
                        reply: r.get(1)?,
                        at: r.get(2)?,
                    });
                }
                result.push(note);
            }
            Ok(result)
        })
    }

    pub fn answer_note(
        &self,
        ctx: &Ctx,
        note: i64,
        text: &str,
        did: bool,
        change_ref: Option<&str>,
    ) -> Result<i64, CoreError> {
        self.write(ctx, "answer_note", &(note, text, did, change_ref), |tx| {
            let place = place_of(tx.conn, ctx.actor, note)?;
            words(text)?;
            if let Some(reference) = change_ref
                && !reference.parse::<i64>().is_ok_and(|n| n > 0 && n <= place.row.change)
            {
                return Err(CoreError::Invalid("Use a change number from this canvas.".into()));
            }
            tx.conn.execute(
                "INSERT INTO note_replies(note_id,author,body,change_ref,at) VALUES(?1,?2,?3,?4,?5)",
                params![note, ctx.actor.author()?, text, change_ref, tx.now],
            )?;
            let id = tx.conn.last_insert_rowid();
            tx.conn.execute("UPDATE notes SET state=?1 WHERE id=?2 AND state<>'settled'", (if did { "did" } else { "open" }, note))?;
            crate::pages::link_text(tx.conn, nonlinear_wire::PageSource::Reply(id), text)?;
            tx.event("note.answer", place.issue, Value::Null, json!({"note":note,"reply":id,"canvas":place.row.id}))?;
            Ok(id)
        })
    }

    pub fn settle_note(&self, ctx: &Ctx, note: i64, settled: bool) -> Result<(), CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can resolve or reopen a note. Reply to the note instead.".into(),
            ));
        }
        self.write(ctx, "settle_note", &(note, settled), |tx| {
            let place = place_of(tx.conn, ctx.actor, note)?;
            tx.conn.execute(
                "UPDATE notes SET state=?1,settled_at=?2 WHERE id=?3",
                params![
                    if settled { "settled" } else { "open" },
                    settled.then_some(tx.now),
                    note
                ],
            )?;
            tx.event(
                "note.settle",
                place.issue,
                Value::Null,
                json!({"note":note,"canvas":place.row.id,"settled":settled}),
            )
        })
    }

    pub fn canvas_news(
        &self,
        actor: Actor,
        canvas: Option<i64>,
        after: Option<i64>,
    ) -> Result<CanvasNews, CoreError> {
        self.read(|conn| {
            if let Some(id) = canvas {
                canvas::get(conn, actor, id)?;
            }
            let at = crate::store::newest_event(conn)?;
            let mut news = CanvasNews {
                at,
                canvas: None,
                note: None,
                change: None,
            };
            if let Actor::Crew(crew) = actor
                && let Some(&(note, _, id)) = waiting(conn, crew, canvas)?.first()
            {
                news.canvas = Some(id);
                news.note = Some(note);
                return Ok(news);
            }
            let Some(after) = after else { return Ok(news) };
            let mut stmt = conn.prepare(
                "SELECT id,after ->> 'canvas',after ->> 'note',after ->> 'change' FROM events WHERE id>?1
                AND kind IN ('canvas.change','canvas.pick','note.add','note.answer','note.settle') AND actor IS NOT ?2 AND (?3 IS NULL OR after ->> 'canvas'=?3)
                AND after ->> 'canvas' IS NOT NULL ORDER BY id",
            )?;
            let author = match actor {
                Actor::ReadOnly => None,
                _ => Some(actor.author()?),
            };
            let mut rows = stmt.query(params![after, author, canvas])?;
            while let Some(r) = rows.next()? {
                let id = r.get(1)?;
                match canvas::get(conn, actor, id) {
                    Ok(_) => {
                        news.at = r.get(0)?;
                        news.canvas = Some(id);
                        news.note = r.get(2)?;
                        news.change = r.get(3)?;
                        break;
                    }
                    Err(CoreError::NotFound(_)) => continue,
                    Err(err) => return Err(err),
                }
            }
            Ok(news)
        })
    }
}

// A receipt covers only the replies already there when the notice was made.
pub(crate) fn waiting(
    conn: &Connection,
    crew: i64,
    canvas: Option<i64>,
) -> Result<Vec<(i64, i64, i64)>, CoreError> {
    let who = Actor::Crew(crew).author()?;
    let mut stmt = conn.prepare_cached(
        "SELECT n.id,coalesce((SELECT max(id) FROM note_replies r WHERE r.note_id=n.id
        AND r.author<>?1 AND r.trashed_at IS NULL),0) AS last_reply,n.pin_ref FROM notes n
        LEFT JOIN note_seen s ON s.note_id=n.id AND s.who=?1
        WHERE n.trashed_at IS NULL AND n.pin_kind='canvas' AND (n.for_who=?1 OR n.author=?1)
        AND (?2 IS NULL OR n.pin_ref=?2) AND (n.author<>?1 OR last_reply>0)
        AND last_reply>coalesce(s.reply_id,-1) ORDER BY n.id",
    )?;
    let mut rows = stmt.query(params![who, canvas])?;
    let mut pending = Vec::new();
    while let Some(r) = rows.next()? {
        let id = r.get(2)?;
        match canvas::get(conn, Actor::Crew(crew), id) {
            Ok(_) => pending.push((r.get(0)?, r.get(1)?, id)),
            Err(CoreError::NotFound(_)) => continue,
            Err(err) => return Err(err),
        }
        if pending.len() == NEWS {
            break;
        }
    }
    Ok(pending)
}

pub(crate) fn heard(tx: &Tx, crew: i64, notes: &[(i64, i64)]) -> Result<(), CoreError> {
    if notes.is_empty() {
        return Ok(());
    }
    let who = Actor::Crew(crew).author()?;
    for (id, reply, _) in waiting(tx.conn, crew, None)? {
        if !notes.contains(&(id, reply)) {
            continue;
        }
        tx.conn.execute(
            "INSERT INTO note_seen(note_id,reply_id,who,at) VALUES(?1,?2,?3,?4)
            ON CONFLICT(note_id,who) DO UPDATE SET reply_id=excluded.reply_id,at=excluded.at",
            params![id, reply, who, tx.now],
        )?;
        tx.event(
            "note.seen",
            None,
            Value::Null,
            json!({"note":id,"crew":crew}),
        )?;
    }
    Ok(())
}
