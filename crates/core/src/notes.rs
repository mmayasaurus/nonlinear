//! One thread regardless of what it is pinned to. The pin decides who can see
//! it, where it is now and what to do when its subject disappears.
use nonlinear_wire::{
    AskOpinions, CanvasNews, CodeSpot, NewNote, NoteReply, NoteSeen, NoteState, NoteView, NotesOf,
    PinnedTo,
};
use rusqlite::{Connection, OptionalExtension, named_params, params};
use serde_json::{Value, json};

use crate::sizes::{NEWS, WHOLE, at_most};
use crate::{Actor, CoreError, Ctx, Store, Tx, canvas, claims, code, people, views::shown};

fn words(body: &str) -> Result<(), CoreError> {
    if crate::chat_says::says_nothing(body) {
        return Err(CoreError::Invalid("Write a message first.".into()));
    }
    at_most(WHOLE, body, "A message", "Send it in shorter parts.")
}

fn missing() -> CoreError {
    CoreError::NotFound("This note isn’t available. Check the list of notes.".into())
}

/// Where a note is, for whoever may see it.
pub(crate) enum Place {
    Canvas(Box<canvas::Canvas>),
    /// On lines of the code of this issue.
    Code(crate::issues::Found),
    Page(i64),
    /// A suggestion for this page. `pages/suggest.rs` has what can be done with one.
    Suggestion(i64),
}

impl Place {
    fn allowed(&self, conn: &Connection, actor: Actor) -> Result<bool, CoreError> {
        match (self, actor) {
            (Place::Canvas(canvas), _) => canvas.allowed(conn, actor),
            (Place::Code(issue), Actor::Crew(id)) => {
                crate::access::in_team_or_holds(conn, id, issue)
            }
            (Place::Code(_), _) => Ok(true),
            (Place::Page(id) | Place::Suggestion(id), _) => {
                match crate::pages::for_note(conn, actor, *id) {
                    Ok(_) => Ok(true),
                    Err(CoreError::NotFound(_)) => Ok(false),
                    Err(error) => Err(error),
                }
            }
        }
    }

    fn issue(&self) -> Option<i64> {
        match self {
            Place::Canvas(canvas) => canvas.issue,
            Place::Code(issue) => Some(issue.id),
            Place::Page(_) | Place::Suggestion(_) => None,
        }
    }

    /// Whether what the note is about came from outside.
    pub(crate) fn outside(&self, conn: &Connection) -> Result<bool, CoreError> {
        Ok(match self {
            Place::Canvas(canvas) => canvas.row.outside,
            // A passage may have been copied from another program.
            Place::Page(_) | Place::Suggestion(_) => true,
            Place::Code(issue) => conn
                .prepare_cached("SELECT outside FROM issues WHERE id=?1")?
                .query_row([issue.id], |r| r.get(0))?,
        })
    }

    /// What the history says of a note here.
    fn event(&self, mut about: Value) -> Value {
        if let Place::Canvas(canvas) = self {
            about["canvas"] = json!(canvas.row.id);
        }
        if let Place::Page(page) | Place::Suggestion(page) = self {
            about["page"] = json!(page);
        }
        about
    }
}

/// The issue with this number of a row, if this one may see its code.
fn code_of(conn: &Connection, actor: Actor, issue: i64) -> Result<Place, CoreError> {
    let name = crate::access::visible_issue_id(conn, Actor::Owner, Some(issue))?;
    let place = Place::Code(crate::issues::find_issue(conn, &name.ok_or_else(missing)?)?);
    if place.allowed(conn, actor)? {
        Ok(place)
    } else {
        Err(missing())
    }
}

pub(crate) fn member(
    conn: &Connection,
    allowed: impl Fn(Actor) -> Result<bool, CoreError>,
    name: &str,
) -> Result<people::Person, CoreError> {
    let person = people::person(conn, &json!(name))?.can_be_chosen()?;
    if let Some(id) = person.crew
        && !allowed(Actor::Crew(id))?
    {
        return Err(CoreError::Invalid("Choose a member of this team.".into()));
    }
    Ok(person)
}

fn recipient(
    conn: &Connection,
    place: &Place,
    explicit: Option<&str>,
    made_by: Option<String>,
    author: &str,
) -> Result<Option<String>, CoreError> {
    if let Some(name) = explicit {
        let person = member(conn, |who| place.allowed(conn, who), name)?;
        return Ok(Some(
            person.crew.map_or(Actor::Owner, Actor::Crew).author()?,
        ));
    }
    let mut choices = vec![made_by];
    let is_code = matches!(place, Place::Code(_));
    if let Some(id) = place.issue() {
        // Whoever only checks the work changes nothing in it.
        let held = claims::holder(conn, id)?.filter(|held| !(is_code && held.check));
        choices.push(held.map(|held| format!("crew:{}", held.crew)));
        choices.push(
            conn.query_row("SELECT 'crew:'||crew_id FROM issue_owners WHERE issue_id=?1 AND crew_id IS NOT NULL ORDER BY crew_id LIMIT 1", [id], |r| r.get(0))
                .optional()?,
        );
    }
    if let (true, Some(id)) = (is_code, place.issue()) {
        choices.push(
            conn.query_row("SELECT 'crew:'||s.crew_id FROM work_places p JOIN sessions s ON s.id=p.session_id WHERE p.issue_id=?1 ORDER BY p.id DESC LIMIT 1", [id], |r| r.get(0))
                .optional()?,
        );
    }
    if let Place::Canvas(canvas) = place
        && let Some(project) = canvas.project
    {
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

pub(crate) fn place_of(conn: &Connection, actor: Actor, note: i64) -> Result<Place, CoreError> {
    let sql = format!(
        "SELECT pin_kind,pin_ref,{} FROM notes WHERE id=?1 AND trashed_at IS NULL",
        crate::pages::IS_SUGGESTION
    );
    let (kind, at, suggests): (String, i64, bool) = conn
        .prepare_cached(&sql)?
        .query_row([note], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .optional()?
        .ok_or_else(missing)?;
    match kind.as_str() {
        "canvas" => Ok(Place::Canvas(Box::new(canvas::get(conn, actor, at)?))),
        "lines" => code_of(conn, actor, at),
        "page" => crate::pages::for_note(conn, actor, at).map(|_| {
            if suggests {
                Place::Suggestion(at)
            } else {
                Place::Page(at)
            }
        }),
        _ => Err(missing()),
    }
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
    if matches!(place, Place::Suggestion(_)) {
        return Err(missing());
    }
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
        place.event(json!({"note":note})),
    )
}

// An ordinary reply from the agent cannot undo the owner’s “Not yet”.
// Keep the original location and version, even if the part has moved since.
fn not_yet(conn: &Connection, note: i64) -> Result<(), CoreError> {
    let stored: String =
        conn.query_row("SELECT pin FROM notes WHERE id=?1", [note], |r| r.get(0))?;
    let mut pin: PinnedTo = serde_json::from_str(&stored)?;
    if let PinnedTo::Canvas { canvas, spot } = &mut pin
        && let Some(on) = spot.on.first_mut()
        && let Some(preview) = &mut on.preview
        && preview.finding.is_some()
    {
        preview.rejected_through = canvas::last_version(conn, *canvas, on.thing)?
            .max(preview.rejected_through)
            .max(Some(preview.version));
        conn.execute(
            "UPDATE notes SET pin=?1 WHERE id=?2",
            params![serde_json::to_string(&pin)?, note],
        )?;
    }
    Ok(())
}

/// Who hears what the owner answers next: whoever the note is for, or else the last agent that wrote
/// there, or else its author. Nobody who was retired or can’t see the place. The window shows this name
/// before the owner sends, and `hears_back` goes by it.
fn hears(conn: &Connection, place: &Place, note: i64) -> Result<Option<String>, CoreError> {
    let mut statement = conn.prepare_cached(
        "SELECT who FROM (
             SELECT for_who AS who,0 AS rank,0 AS at FROM notes WHERE id=?1
             UNION ALL SELECT author,1,id FROM note_replies WHERE note_id=?1 AND trashed_at IS NULL
             UNION ALL SELECT author,2,0 FROM notes WHERE id=?1)
         WHERE who IN (SELECT 'crew:'||id FROM crew WHERE trashed_at IS NULL)
         ORDER BY rank,at DESC",
    )?;
    let mut rows = statement.query([note])?;
    while let Some(row) = rows.next()? {
        let who: String = row.get(0)?;
        if let Some(crew) = who.strip_prefix("crew:").and_then(|n| n.parse().ok())
            && place.allowed(conn, Actor::Crew(crew))?
        {
            return Ok(Some(who));
        }
    }
    Ok(None)
}

/// A note that wasn’t for an agent, and that one took up all the same: what the owner answers is for
/// that agent from now on. Without it a “Not yet” would reach nobody, or somebody else. Its author
/// hears it anyway.
fn hears_back(tx: &Tx, place: &Place, note: i64) -> Result<(), CoreError> {
    if let Some(who) = hears(tx.conn, place, note)? {
        tx.conn.execute(
            "UPDATE notes SET for_who=?1 WHERE id=?2 AND author<>?1",
            params![who, note],
        )?;
    }
    Ok(())
}

/// Writes a note for this author, or for nobody.
pub(crate) fn add_for(
    tx: &Tx,
    place: &canvas::Canvas,
    pin: &PinnedTo,
    body: &str,
    who: Option<&str>,
) -> Result<i64, CoreError> {
    add_pinned(tx, Some(place), pin, body, who)
}

fn add_pinned(
    tx: &Tx,
    canvas: Option<&canvas::Canvas>,
    pin: &PinnedTo,
    body: &str,
    who: Option<&str>,
) -> Result<i64, CoreError> {
    words(body)?;
    let (kind, target) = match (canvas, pin) {
        (Some(place), PinnedTo::Canvas { .. }) => ("canvas", place.row.id),
        (None, PinnedTo::Page { page, .. }) => ("page", *page),
        _ => return Err(missing()),
    };
    let issue = canvas.and_then(|c| c.issue);
    tx.conn.execute(
        "INSERT INTO notes(issue_id,project_id,pin_kind,pin_ref,pin,body,author,for_who,state,at)
        VALUES(?1,?2,?3,?4,?5,?6,?7,?8,'open',?9)",
        params![
            issue,
            canvas.and_then(|c| c.project).filter(|_| issue.is_none()),
            kind,
            target,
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
        issue,
        Value::Null,
        json!({"note":id,(kind):target}),
    )?;
    if kind == "page" && who == Some("owner") {
        tell_on_page(tx, nonlinear_wire::InboxKind::PageNote, target)?;
    }
    Ok(id)
}

/// The owner hears what an agent writes in a thread that is theirs too: they began it, it is for them, or
/// they have answered in it. The bell of the project decides, as for a page.
fn tell_on_canvas(tx: &Tx, canvas: &canvas::Canvas, note: i64) -> Result<(), CoreError> {
    let is_theirs = tx
        .conn
        .prepare_cached(
            "SELECT 1 FROM notes WHERE id=?1 AND (author='owner' OR for_who='owner' OR EXISTS(
                 SELECT 1 FROM note_replies WHERE note_id=?1 AND author='owner'))",
        )?
        .exists([note])?;
    if !is_theirs {
        return Ok(());
    }
    let about = crate::inbox::About::default();
    let about = canvas.project.map_or(about, |id| about.project(id));
    crate::inbox::tell(tx, nonlinear_wire::InboxKind::CanvasNote, about)
}

/// The canvas that a line of the Inbox leads to. Nothing if it isn't there anymore.
pub(crate) fn canvas_of_line(
    conn: &Connection,
    line: i64,
) -> Result<Option<nonlinear_wire::CanvasNoteLink>, CoreError> {
    Ok(conn
        .prepare_cached(
            "SELECT c.id,c.title,n.id FROM inbox l JOIN events e ON e.id=l.event_id
             JOIN notes n ON n.id=e.after ->> 'note' JOIN canvases c ON c.id=n.pin_ref WHERE l.id=?1",
        )?
        .query_row([line], |r| {
            Ok(nonlinear_wire::CanvasNoteLink {
                canvas: r.get(0)?,
                title: r.get(1)?,
                note: r.get(2)?,
            })
        })
        .optional()?)
}

/// What was said there, and whether the canvas has words from outside.
pub(crate) fn said_on_canvas(
    conn: &Connection,
    line: i64,
    most: i64,
) -> Result<(Option<String>, bool), CoreError> {
    let found: Option<(Option<String>, i64)> = conn
        .prepare_cached(
            "SELECT substr(coalesce(r.body,n.body),1,?2),n.pin_ref FROM inbox l
             JOIN events e ON e.id=l.event_id JOIN notes n ON n.id=e.after ->> 'note'
             LEFT JOIN note_replies r ON r.id=e.after ->> 'reply' AND r.trashed_at IS NULL WHERE l.id=?1",
        )?
        .query_row(params![line, most], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    let Some((text, id)) = found else {
        return Ok((None, false));
    };
    match canvas::get(conn, Actor::Owner, id) {
        Ok(canvas) => Ok((text, canvas.row.outside)),
        Err(CoreError::NotFound(_)) => Ok((None, false)),
        Err(error) => Err(error),
    }
}

/// A reply that belongs to another change, such as why a screen won’t come.
pub(crate) fn reply_with(
    tx: &Tx,
    canvas: &canvas::Canvas,
    note: i64,
    text: &str,
) -> Result<(), CoreError> {
    tx.conn.execute(
        "INSERT INTO note_replies(note_id,author,body,at) VALUES(?1,?2,?3,?4)",
        params![note, tx.ctx.actor.author()?, text, tx.now],
    )?;
    let id = tx.conn.last_insert_rowid();
    crate::pages::link_text(tx.conn, nonlinear_wire::PageSource::Reply(id), text)?;
    let about = json!({"canvas":canvas.row.id,"note":note,"reply":id});
    tx.event("note.answer", canvas.issue, Value::Null, about)?;
    tell_on_canvas(tx, canvas, note)
}

/// The bell of the page's project decides, for a note as for a suggestion.
pub(crate) fn tell_on_page(
    tx: &Tx,
    kind: nonlinear_wire::InboxKind,
    page: i64,
) -> Result<(), CoreError> {
    let project: Option<i64> =
        tx.conn
            .query_row("SELECT project_id FROM pages WHERE id=?1", [page], |r| {
                r.get(0)
            })?;
    let about = crate::inbox::About::default();
    crate::inbox::tell(tx, kind, project.map_or(about, |id| about.project(id)))
}

/// What stands in `pin` for a note on code. The issue is the row's own, because its ID can change.
fn kept(spot: &CodeSpot) -> Result<String, CoreError> {
    Ok(serde_json::to_string(&PinnedTo::Lines(CodeSpot {
        issue: String::new(),
        ..spot.clone()
    }))?)
}

/// What stands in a note now, whoever sent it.
fn check(spot: &CodeSpot) -> Result<(), CoreError> {
    let count = u32::try_from(spot.quote.lines.split('\n').count()).unwrap_or(u32::MAX);
    if spot.from == 0 || spot.to < spot.from || spot.to - spot.from != count - 1 {
        return Err(CoreError::Invalid(
            "The selected lines don’t match the quote. Select them again.".into(),
        ));
    }
    code::may_be_quoted(&spot.path, &spot.quote)
}

fn no_issue() -> CoreError {
    CoreError::NotFound("This issue isn’t available. Check its ID.".into())
}

/// The same words for an issue that isn't there and for one that this agent may not see.
fn code_named(conn: &Connection, actor: Actor, issue: &str) -> Result<Place, CoreError> {
    let place = crate::issues::find_issue(conn, issue).and_then(|it| code_of(conn, actor, it.id));
    place.map_err(|error| match error {
        CoreError::NotFound(_) => no_issue(),
        other => other,
    })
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
            if ask.asks.is_empty() {
                return Err(CoreError::Invalid(
                    "Choose an agent and a point of view.".into(),
                ));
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
                let who = member(tx.conn, |who| place.allowed(tx.conn, who), &one.who)?;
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

    /// To ask before the disk is: nobody learns anything of code that they may not see.
    pub fn may_see_code(&self, actor: Actor, issue: &str) -> Result<(), CoreError> {
        self.read(|conn| code_named(conn, actor, issue).map(drop))
    }

    /// `spot`: what was found on the disk, or why that didn't work. Whoever asks again gets the first
    /// answer, even if the file has gone since.
    pub fn add_note_on_lines(
        &self,
        ctx: &Ctx,
        new: &NewNote,
        spot: Result<CodeSpot, CoreError>,
    ) -> Result<i64, CoreError> {
        self.write(ctx, "add_note", new, |tx| {
            let author = ctx.actor.author()?;
            let PinnedTo::Lines(asked) = &new.pin else {
                return Err(CoreError::Invalid("This note is on a canvas.".into()));
            };
            // First of all: what the disk said is only for those who may see the code.
            let place = code_named(tx.conn, ctx.actor, &asked.issue)?;
            let issue = place.issue();
            // Only the owner says later that a place is right.
            let spot = CodeSpot {
                seen: None,
                ..spot?
            };
            check(&spot)?;
            words(&new.body)?;
            if new.picture.is_some() || new.plain.is_some() {
                return Err(CoreError::Invalid(
                    "Code notes can’t include pictures. Attach the picture to the issue instead."
                        .into(),
                ));
            }
            let who = recipient(tx.conn, &place, new.for_who.as_deref(), None, &author)?;
            tx.conn.execute(
                "INSERT INTO notes(issue_id,pin_kind,pin_ref,pin,body,author,for_who,state,at)
                VALUES(?1,'lines',?1,?2,?3,?4,?5,'open',?6)",
                params![issue, kept(&spot)?, new.body, author, who, tx.now],
            )?;
            let id = tx.conn.last_insert_rowid();
            crate::pages::link_text(tx.conn, nonlinear_wire::PageSource::Note(id), &new.body)?;
            tx.event("note.add", issue, Value::Null, json!({ "note": id }))?;
            Ok(id)
        })
    }

    /// The owner says where the lines of a note are now. What it quoted first stays.
    pub fn place_note(
        &self,
        ctx: &Ctx,
        note: i64,
        at: &CodeSpot,
        spot: Result<CodeSpot, CoreError>,
    ) -> Result<(), CoreError> {
        self.write(ctx, "place_note", &(note, at), |tx| {
            if ctx.actor != Actor::Owner {
                return Err(CoreError::Forbidden("Only the owner can do this.".into()));
            }
            let place = place_of(tx.conn, ctx.actor, note)?;
            if code_named(tx.conn, ctx.actor, &at.issue)?.issue() != place.issue() {
                return Err(CoreError::Invalid(
                    "Choose lines from the same issue as the note.".into(),
                ));
            }
            let spot = spot?;
            check(&spot)?;
            let was: String =
                tx.conn
                    .query_row("SELECT pin FROM notes WHERE id=?1", [note], |r| r.get(0))?;
            let PinnedTo::Lines(was) = serde_json::from_str(&was)? else {
                return Err(CoreError::Invalid("This note is on a canvas.".into()));
            };
            let now = CodeSpot {
                quote: was.quote,
                seen: Some(spot.quote),
                ..spot
            };
            tx.conn.execute(
                "UPDATE notes SET pin=?1 WHERE id=?2",
                params![kept(&now)?, note],
            )?;
            let lines = |from, to| json!({"note": note, "from": from, "to": to});
            tx.event(
                "note.place",
                place.issue(),
                lines(was.from, was.to),
                lines(now.from, now.to),
            )
        })
    }

    /// The owner says later who a note on a canvas is for. That agent hears of it at the next step.
    pub fn give_note(&self, ctx: &Ctx, note: i64, who: &str) -> Result<(), CoreError> {
        self.write(ctx, "give_note", &(note, who), |tx| {
            if ctx.actor != Actor::Owner {
                return Err(CoreError::Forbidden("Only the owner can do this.".into()));
            }
            let place = place_of(tx.conn, ctx.actor, note)?;
            if !matches!(place, Place::Canvas(_)) {
                return Err(missing());
            }
            let who = member(tx.conn, |who| place.allowed(tx.conn, who), who)?;
            let Some(crew) = who.crew else {
                return Err(CoreError::Invalid("Choose an agent.".into()));
            };
            let author = Actor::Crew(crew).author()?;
            tx.conn.execute(
                "UPDATE notes SET for_who=?1 WHERE id=?2",
                params![author, note],
            )?;
            let about = place.event(json!({"note":note,"crew":crew}));
            tx.event("note.give", place.issue(), Value::Null, about)
        })
    }

    /// Only the anchor changes. Pictures, replies and the words stay on this thread.
    pub fn pin_note(
        &self,
        ctx: &Ctx,
        note: i64,
        id: i64,
        from: &nonlinear_wire::Spot,
        to: &nonlinear_wire::Spot,
    ) -> Result<(), CoreError> {
        self.write(ctx, "place_note", &(note, id, from, to), |tx| {
            if ctx.actor != Actor::Owner {
                return Err(CoreError::Forbidden(
                    "Only the owner can move a note.".into(),
                ));
            }
            let place = place_of(tx.conn, ctx.actor, note)?;
            let Place::Canvas(canvas) = &place else {
                return Err(missing());
            };
            if canvas.row.id != id {
                return Err(missing());
            }
            let was: String =
                tx.conn
                    .query_row("SELECT pin FROM notes WHERE id=?1", [note], |r| r.get(0))?;
            let PinnedTo::Canvas { mut spot, .. } = serde_json::from_str(&was)? else {
                return Err(missing());
            };
            let original = spot.clone();
            canvas::spots::locate(tx.conn, id, &mut spot)?;
            if spot != *from {
                return Err(CoreError::Invalid(
                    "This note moved. Check its new position and try again.".into(),
                ));
            }
            let mut spot = to.clone();
            canvas::spots::check(tx.conn, canvas, &mut spot)?;
            if !original.on.is_empty()
                && !spot.on.is_empty()
                && matches!(original.mark, nonlinear_wire::CanvasMark::Strokes(_))
            {
                spot.mark = original.mark.clone();
            }
            let now = place.event(json!({"note":note, "spot":spot}));
            let pin = PinnedTo::Canvas { canvas: id, spot };
            tx.conn.execute(
                "UPDATE notes SET pin=?1 WHERE id=?2",
                params![serde_json::to_string(&pin)?, note],
            )?;
            tx.event(
                "note.pin",
                place.issue(),
                place.event(json!({"note":note, "spot":original})),
                now,
            )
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
            if let PinnedTo::Page {
                page,
                version,
                from,
                to,
                quote,
                seen,
            } = &mut pin
            {
                let page = *page;
                let owner = crate::pages::for_note(tx.conn, ctx.actor, page)?;
                if !hashes.is_empty() {
                    return Err(CoreError::Invalid(
                        "Add the picture to the page, then write your note.".into(),
                    ));
                }
                let text = crate::pages::note_text(tx.conn, page, Some(*version))?;
                *quote = code::quote(&text, *from, *to)?;
                *seen = None;
                let place = Place::Page(page);
                let who = recipient(tx.conn, &place, new.for_who.as_deref(), owner, &author)?
                    .or_else(|| (author != "owner").then(|| "owner".to_owned()));
                return add_pinned(tx, None, &pin, &new.body, who.as_deref());
            }
            let PinnedTo::Canvas { canvas, spot } = &mut pin else {
                return Err(CoreError::Invalid(
                    "Specify the file and line numbers for this note.".into(),
                ));
            };
            let canvas = *canvas;
            let place = canvas::get(tx.conn, ctx.actor, canvas)?;
            let made_by = canvas::spots::check(tx.conn, &place, spot)?;
            let place = Place::Canvas(Box::new(place));
            let who = recipient(tx.conn, &place, new.for_who.as_deref(), made_by, &author)?;
            let place = canvas::get(tx.conn, ctx.actor, canvas)?;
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

    /// The lines of a note on code are those of the day it was written. Only whoever may read the disk
    /// can say where they are now.
    pub fn notes(&self, actor: Actor, of: NotesOf) -> Result<Vec<NoteView>, CoreError> {
        Ok(self.notes_part(actor, of)?.lines)
    }

    pub fn notes_part(
        &self,
        actor: Actor,
        of: NotesOf,
    ) -> Result<nonlinear_wire::NotesPart, CoreError> {
        self.read(|conn| {
            let mut canvas = None;
            let mut page = None;
            let mut issue = None;
            let mut who = None;
            let mut made = None;
            let mut part = None;
            match of {
                NotesOf::PagePart { page: id, before, limit, selected } => {
                    crate::pages::for_note(conn, actor, id)?;
                    page = Some(id);
                    part = Some((before, limit, selected));
                }
                NotesOf::All => (),
                NotesOf::Page(id) => {
                    crate::pages::for_note(conn, actor, id)?;
                    page = Some(id);
                }
                NotesOf::Canvas(id) => {
                    canvas::get(conn, actor, id)?;
                    canvas = Some(id);
                }
                NotesOf::Filed { canvas: id, issue: name } => {
                    canvas::get(conn, actor, id)?;
                    canvas = Some(id);
                    // The same words for an issue that isn't there and for one that this agent may not see.
                    made = match crate::issues::find_issue(conn, &name) {
                        Ok(found) if crate::access::can_see_team(conn, actor, found.team)? => Some(found.id),
                        Ok(_) | Err(CoreError::NotFound(_)) => return Err(no_issue()),
                        Err(error) => return Err(error),
                    };
                }
                NotesOf::Issue(name) => issue = Some(crate::issues::find_issue(conn, &name)?.id),
                NotesOf::For(name) => who = Some(people::person(conn, &json!(name))?.crew.map_or(Actor::Owner, Actor::Crew).author()?),
            }
            let sql = format!(
                "SELECT id,pin,state,body,author,at,for_who,picture,plain FROM notes WHERE trashed_at IS NULL AND NOT ({})
                AND (?1 IS NULL OR (pin_kind='canvas' AND pin_ref=?1)) AND (?2 IS NULL OR issue_id=?2) AND (?3 IS NULL OR for_who=?3)
                AND (?4 IS NULL OR (pin_kind='page' AND pin_ref=?4)) AND (?5 IS NULL OR made_issue=?5) ORDER BY id",
                crate::pages::IS_SUGGESTION
            );
            let mut stmt = conn.prepare(&sql)?;
            let mut rows = stmt.query(params![canvas, issue, who, page, made])?;
            let mut texts = std::collections::HashMap::new();
            let mut described = std::collections::HashSet::new();
            let mut result = Vec::new();
            while let Some(r) = rows.next()? {
                let id = r.get(0)?;
                let place = match place_of(conn, actor, id) {
                    Ok(place) => place,
                    Err(CoreError::NotFound(_)) => continue,
                    Err(err) => return Err(err),
                };
                let mut outside = place.outside(conn)?;
                let mut pin = serde_json::from_str(&r.get::<_, String>(1)?)?;
                let mut now = None;
                let (found, to_fill, part_by, versions) = match &mut pin {
                    PinnedTo::Page { page, from, to, quote, seen, .. } => {
                        use std::collections::hash_map::Entry;
                        let text = match texts.entry(*page) {
                            Entry::Occupied(known) => known.into_mut(),
                            Entry::Vacant(new) => new.insert(crate::pages::note_text(conn, *page, None)?),
                        };
                        let (at, found) = code::find_lines(quote, seen.as_ref(), text, *from);
                        if let Some((first, last)) = at {
                            *from = first;
                            *to = last;
                            if found == nonlinear_wire::Found::Guess {
                                now = code::quote(text, first, last).ok();
                            }
                        }
                        (found, vec![], None, None)
                    }
                    PinnedTo::Canvas { canvas, spot } => {
                        // First: what is found again below names the HTML of today.
                        let versions = canvas::versions(conn, *canvas, spot)?;
                        let found = canvas::spots::locate(conn, *canvas, spot)?;
                        let part_by = match spot.on.iter().find(|on| on.part.is_some()).and_then(|on| on.html) {
                            Some(html) => {
                                outside |= canvas::from_file(conn, html)?;
                                canvas::designer(conn, html)?.map(|by| shown(conn, by)).transpose()?
                            }
                            None => None,
                        };
                        (found, canvas::to_fill(conn, *canvas, id)?, part_by, versions)
                    }
                    PinnedTo::Lines(spot) => {
                        if let Place::Code(issue) = &place {
                            spot.issue.clone_from(&issue.name);
                        }
                        (nonlinear_wire::Found::Sure, vec![], None, None)
                    }
                };
                let (to_fill, fill_sizes) = to_fill.into_iter().unzip();
                let state = match r.get::<_, String>(2)?.as_str() {
                    "settled" => NoteState::Settled,
                    "did" => NoteState::Did,
                    _ => NoteState::Open,
                };
                // Once per canvas in this answer. Read after checking access, on
                // the same snapshot as the notes, including later requests for fixes.
                let styles = match &place {
                    Place::Canvas(at) if matches!(actor, Actor::Crew(_)) && described.insert(at.row.id) => {
                        canvas::look::of_project(conn, at.project)?
                            .map(|look| look.in_short(&format!("To see all values, run `non canvas look {}`.", at.row.id)))
                    }
                    _ => None,
                };
                let mut note = NoteView {
                    styles,
                    outside,
                    now,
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
                    fill_sizes,
                    versions,
                    replies: vec![],
                    seen_by: vec![],
                    hears: hears(conn, &place, id)?.map(|who| shown(conn, who)).transpose()?,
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
            let total = result.len();
            let mut needed = 0;
            let mut through = 0;
            let mut attention = Vec::new();
            let mut more = false;
            if let Some((before, limit, selected)) = part {
                // A reply or a moved passage can change priority between two
                // requests. Keep the cursor independent of that priority.
                let needs = |n: &NoteView| n.state != NoteState::Settled
                    && (n.state == NoteState::Did || n.found != nonlinear_wire::Found::Sure
                        || n.for_who.as_deref() == Some("owner")
                        || n.replies.last().is_some_and(|r| r.author != "owner"));
                result.sort_by_key(|n| (Some(n.id) != selected, std::cmp::Reverse(n.id)));
                for (index, note) in result.iter().enumerate() {
                    if needs(note) {
                        needed += 1;
                        through = index + 1;
                    }
                }
                if let Some(id) = before {
                    let at = result.iter().position(|n| n.id == id).ok_or_else(|| {
                        CoreError::Invalid(format!("Note {id} is no longer on this page. Open the page again."))
                    })?;
                    result.drain(..=at);
                }
                more = result.len() > limit as usize;
                result.truncate(limit as usize);
                attention.extend(result.iter().filter(|n| needs(n)).map(|n| n.id));
            }
            Ok(nonlinear_wire::NotesPart { total, needed, through, attention, more, lines: result })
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
            let mut change_ref = change_ref;
            if matches!(place, Place::Suggestion(_)) {
                if did {
                    return Err(CoreError::Invalid(
                        "This is a suggestion. Nobody marks it as done. Send your reply without that.".into(),
                    ));
                }
                // What was read, and no step: nothing is decided by a reply.
                crate::pages::may_reply(tx.conn, ctx, note, change_ref.take(), tx.now)?;
            }
            if let Some(reference) = change_ref {
                match &place {
                    Place::Canvas(canvas) if reference.parse::<i64>().is_ok_and(|n| n > 0 && n <= canvas.row.change) => (),
                    Place::Canvas(_) => return Err(CoreError::Invalid("Use a change number from this canvas.".into())),
                    Place::Code(_) => return Err(CoreError::Invalid("Only canvas notes use change numbers. Send your reply without one.".into())),
                    Place::Suggestion(_) => (),
                    Place::Page(page) => {
                        let number = reference.parse::<u32>().map_err(|_| CoreError::Invalid("Use a version number from this page.".into()))?;
                        crate::pages::note_text(tx.conn, *page, Some(number))?;
                    }
                }
            }
            tx.conn.execute(
                "INSERT INTO note_replies(note_id,author,body,change_ref,at) VALUES(?1,?2,?3,?4,?5)",
                params![note, ctx.actor.author()?, text, change_ref, tx.now],
            )?;
            let id = tx.conn.last_insert_rowid();
            if ctx.actor == Actor::Owner && matches!(place, Place::Canvas(_) | Place::Page(_)) {
                hears_back(tx, &place, note)?;
            }
            tx.conn.execute("UPDATE notes SET state=?1 WHERE id=?2 AND state<>'settled'", (if did { "did" } else { "open" }, note))?;
            crate::pages::link_text(tx.conn, nonlinear_wire::PageSource::Reply(id), text)?;
            if ctx.actor == Actor::Owner && matches!(place, Place::Canvas(_)) {
                not_yet(tx.conn, note)?;
            }
            tx.event("note.answer", place.issue(), Value::Null, place.event(json!({"note":note,"reply":id})))?;
            if let Place::Canvas(canvas) = &place {
                tell_on_canvas(tx, canvas, note)?;
            }
            // To accept a suggestion without a word is nothing that somebody answers.
            if let Place::Page(page) | Place::Suggestion(page) = place && tx.conn.prepare_cached(
                "SELECT 1 FROM notes WHERE id=?1 AND (author='owner' OR for_who='owner'
                    OR EXISTS(SELECT 1 FROM note_replies WHERE note_id=?1 AND author='owner' AND body<>''))"
            )?.exists([note])? {
                tell_on_page(tx, nonlinear_wire::InboxKind::PageNote, page)?;
            }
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
            if matches!(place, Place::Suggestion(_)) {
                return Err(CoreError::Invalid(
                    "This is a suggestion. Accept or decline it instead.".into(),
                ));
            }
            let before = decision(tx.conn, &place, note)?;
            let state = if settled { "settled" } else { "open" };
            if before["state"] != state {
                tx.conn.execute(
                    "UPDATE notes SET state=?1,settled_at=?2 WHERE id=?3",
                    params![state, settled.then_some(tx.now), note],
                )?;
            }
            // “Not yet” can reject a newer preview even when the note is already open.
            if !settled && matches!(place, Place::Canvas(_)) {
                not_yet(tx.conn, note)?;
            }
            let after = decision(tx.conn, &place, note)?;
            if after == before {
                return Ok(());
            }
            tx.event("note.state", place.issue(), before, after)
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
                page: None,
                canvas: None,
                note: None,
                change: None,
                issue: None,
            };
            if let Actor::Crew(crew) = actor
                && let Some(first) = waiting(conn, crew, canvas)?
                    .into_iter()
                    .find(|one| !matches!(one.on, On::Suggestion(..)))
            {
                news.note = Some(first.note);
                match first.on {
                    On::Canvas(id) => news.canvas = Some(id),
                    On::Page(id) | On::Suggestion(id, _) => news.page = Some(id),
                    On::Lines(spot) => news.issue = Some(spot.issue),
                }
                return Ok(news);
            }
            let Some(after) = after else { return Ok(news) };
            let mut stmt = conn.prepare(&format!(
                "SELECT id,after ->> 'canvas',after ->> 'note',after ->> 'change' FROM events WHERE id>?1 AND {}
                AND kind IN ('canvas.change','canvas.pick','note.add','note.answer','note.settle','note.state') AND actor IS NOT ?2 AND (?3 IS NULL OR after ->> 'canvas'=?3)
                ORDER BY id", crate::undo_rules::still_says("events")
            ))?;
            let author = match actor {
                Actor::ReadOnly => None,
                _ => Some(actor.author()?),
            };
            let mut rows = stmt.query(params![after, author, canvas])?;
            while let Some(r) = rows.next()? {
                let Some(id) = r.get(1)? else {
                    let note = r.get(2)?;
                    match place_of(conn, actor, note) {
                        Ok(Place::Page(page)) if concerns(conn, actor, note)? => {
                            news.at = r.get(0)?;
                            news.note = Some(note);
                            news.page = Some(page);
                            break;
                        }
                        Ok(Place::Code(issue)) if concerns(conn, actor, note)? => {
                            news.at = r.get(0)?;
                            news.note = Some(note);
                            news.issue = Some(issue.name);
                            break;
                        }
                        Ok(_) | Err(CoreError::NotFound(_)) => continue,
                        Err(err) => return Err(err),
                    }
                };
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

/// A note that its agent hasn't heard of.
pub(crate) struct Due {
    pub note: i64,
    /// The last reply, or 0 for the note itself.
    pub reply: i64,
    pub on: On,
}

pub(crate) enum On {
    Canvas(i64),
    Lines(Box<CodeSpot>),
    Page(i64),
    /// With what was done with it since, if anything was: the last step, whose it was, and why.
    Suggestion(i64, Option<Step>),
}

pub(crate) struct Step {
    pub what: String,
    /// The name of an agent. Nobody if it was the owner.
    pub by: Option<String>,
    pub why: String,
}

/// The last thing that somebody else did with a suggestion and that its author hasn't heard.
fn step(conn: &Connection, note: i64, who: &str) -> Result<Option<Step>, CoreError> {
    let found: Option<(String, String, String)> = conn
        .prepare_cached(
            "SELECT change_ref,author,body FROM note_replies WHERE note_id=?1 AND author<>?2
             AND change_ref IS NOT NULL AND trashed_at IS NULL
             AND id>coalesce((SELECT reply_id FROM note_seen WHERE note_id=?1 AND who=?2),0)
             ORDER BY id DESC LIMIT 1",
        )?
        .query_row(params![note, who], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })
        .optional()?;
    let Some((what, author, why)) = found else {
        return Ok(None);
    };
    let by = (author != "owner")
        .then(|| shown(conn, author))
        .transpose()?;
    Ok(Some(Step { what, by, why }))
}

/// Whom a note on code is for besides its author: whoever works on the issue now, and whoever it was
/// written for, unless that one had the issue and somebody else has it since.
const FOR_CREW: &str = "(n.author=:who OR n.for_who=:who AND (n.pin_kind<>'lines'
        OR NOT EXISTS(SELECT 1 FROM claims WHERE issue_id=n.issue_id AND crew_id=:crew AND ended_at IS NOT NULL)
        OR NOT EXISTS(SELECT 1 FROM claims WHERE issue_id=n.issue_id AND crew_id<>:crew AND kind='work' AND ended_at IS NULL))
    OR n.pin_kind='lines' AND n.state='open' AND n.for_who IS NOT 'owner'
        AND EXISTS(SELECT 1 FROM claims WHERE issue_id=n.issue_id AND crew_id=:crew AND kind='work' AND ended_at IS NULL))";

fn concerns(conn: &Connection, actor: Actor, note: i64) -> Result<bool, CoreError> {
    let Actor::Crew(crew) = actor else {
        return Ok(true);
    };
    let sql = format!("SELECT 1 FROM notes n WHERE n.id=:note AND {FOR_CREW}");
    let who = actor.author()?;
    Ok(conn
        .prepare_cached(&sql)?
        .exists(named_params! {":note":note,":who":who,":crew":crew})?)
}

// A receipt covers only the replies already there when the notice was made.
pub(crate) fn waiting(
    conn: &Connection,
    crew: i64,
    canvas: Option<i64>,
) -> Result<Vec<Due>, CoreError> {
    let who = Actor::Crew(crew).author()?;
    let mut stmt = conn.prepare_cached(&format!(
        "SELECT n.id,coalesce((SELECT max(id) FROM note_replies r WHERE r.note_id=n.id
        AND r.author<>:who AND r.trashed_at IS NULL),0) AS last_reply,n.pin FROM notes n
        LEFT JOIN note_seen s ON s.note_id=n.id AND s.who=:who
        WHERE n.trashed_at IS NULL AND {FOR_CREW}
        AND (:canvas IS NULL OR (n.pin_kind='canvas' AND n.pin_ref=:canvas)) AND (n.author<>:who OR last_reply>0)
        AND last_reply>coalesce(s.reply_id,-1) ORDER BY n.id"
    ))?;
    let mut rows = stmt.query(named_params! {":who":who,":crew":crew,":canvas":canvas})?;
    let mut pending = Vec::new();
    while let Some(r) = rows.next()? {
        let note = r.get(0)?;
        let on = match place_of(conn, Actor::Crew(crew), note) {
            Ok(Place::Canvas(canvas)) => On::Canvas(canvas.row.id),
            Ok(Place::Page(page)) => On::Page(page),
            Ok(Place::Suggestion(page)) => On::Suggestion(page, step(conn, note, &who)?),
            Ok(Place::Code(issue)) => match serde_json::from_str(&r.get::<_, String>(2)?)? {
                PinnedTo::Lines(spot) => On::Lines(Box::new(CodeSpot {
                    issue: issue.name,
                    ..spot
                })),
                PinnedTo::Canvas { .. } | PinnedTo::Page { .. } => continue,
            },
            Err(CoreError::NotFound(_)) => continue,
            Err(err) => return Err(err),
        };
        pending.push(Due {
            note,
            reply: r.get(1)?,
            on,
        });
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
    for Due {
        note: id, reply, ..
    } in waiting(tx.conn, crew, None)?
    {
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

// A reopened canvas finding also remembers which screen version was rejected.
// Keep that number, never the pin's text or picture, with the decision.
fn decision(conn: &Connection, place: &Place, note: i64) -> Result<Value, CoreError> {
    let (state, at, pin): (String, Option<i64>, String) = conn.query_row(
        "SELECT state,settled_at,pin FROM notes WHERE id=?1",
        [note],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    let mut side = place.event(json!({"note":note,"state":state,"at":at}));
    if matches!(place, Place::Canvas(_)) {
        let pin: PinnedTo = serde_json::from_str(&pin)?;
        if let PinnedTo::Canvas { spot, .. } = pin
            && let Some(preview) = spot.on.first().and_then(|on| on.preview.as_ref())
        {
            side["rejected_through"] = json!(preview.rejected_through);
        }
    }
    Ok(side)
}

pub(crate) fn take_back(tx: &Tx, event: &crate::undo::Event) -> Result<String, CoreError> {
    let note = event.after["note"].as_i64().ok_or_else(missing)?;
    let place = place_of(tx.conn, tx.ctx.actor, note)?;
    let followed = tx
        .conn
        .prepare_cached(
            "SELECT 1 FROM events WHERE id>?1 AND kind GLOB 'note.*' AND kind!='note.seen'
         AND (after ->> 'note'=?2 OR before ->> 'note'=?2)",
        )?
        .exists((crate::undo_rules::last_of(tx.conn, event.id)?, note))?;
    if followed || decision(tx.conn, &place, note)? != event.after {
        return Err(CoreError::Invalid(
            "Someone replied to or changed this note. Open the thread to review it.".into(),
        ));
    }
    let before = &event.before;
    if before["rejected_through"] != event.after["rejected_through"] {
        let stored: String =
            tx.conn
                .query_row("SELECT pin FROM notes WHERE id=?1", [note], |r| r.get(0))?;
        let mut pin: PinnedTo = serde_json::from_str(&stored)?;
        if let PinnedTo::Canvas { spot, .. } = &mut pin
            && let Some(preview) = spot.on.first_mut().and_then(|on| on.preview.as_mut())
        {
            preview.rejected_through = serde_json::from_value(before["rejected_through"].clone())?;
            tx.conn.execute(
                "UPDATE notes SET pin=?1 WHERE id=?2",
                (serde_json::to_string(&pin)?, note),
            )?;
        }
    }
    tx.conn.execute(
        "UPDATE notes SET state=?1,settled_at=?2 WHERE id=?3",
        params![
            before["state"].as_str().ok_or_else(missing)?,
            before["at"].as_i64(),
            note
        ],
    )?;
    tx.event(
        "note.state",
        place.issue(),
        event.after.clone(),
        before.clone(),
    )?;
    Ok("Restored the note’s previous status.".into())
}
