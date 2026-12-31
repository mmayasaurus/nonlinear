//! A room is a place to read and leave messages. On an issue both the text and
//! the number are the comment's, whichever screen or command wrote it.
mod read;
pub(crate) mod told;

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::claims::{holder, may_work_in};
use crate::issues::{Found, add_comment, find_issue};
use crate::sizes::{ATTACH, LONG, at_most};
use crate::views::{self, shown};
use crate::{
    Actor, CoreError, Ctx, Ms, RoomId, RoomLine, RoomPage, RoomView, Said, SaidId, SaidView, Say,
    Store, Tx,
};

enum Place {
    Issue(Found),
    // Zero until the first message. A look never creates a room.
    Room(i64),
}

pub(crate) fn room_id(project: Option<i64>, a: Option<i64>, b: Option<i64>) -> RoomId {
    match (project, a, b) {
        (Some(project), _, _) => RoomId::Project(project),
        (_, Some(a), Some(b)) => RoomId::Pair(a, b),
        (_, Some(a), _) => RoomId::One(a),
        _ => RoomId::Everyone,
    }
}

fn missing() -> CoreError {
    CoreError::NotFound("This room isn’t available. Choose another room.".into())
}

fn agent_name(conn: &Connection, id: i64) -> Result<String, CoreError> {
    conn.query_row(
        "SELECT name FROM crew WHERE id=?1 AND trashed_at IS NULL",
        [id],
        |r| r.get(0),
    )
    .optional()?
    .ok_or_else(missing)
}

fn actor_crew(actor: Actor) -> Result<Option<i64>, CoreError> {
    match actor {
        Actor::Owner => Ok(None),
        Actor::Crew(id) => Ok(Some(id)),
        _ => Err(CoreError::Forbidden(
            "Use your own key to open Rooms.".into(),
        )),
    }
}

impl Place {
    fn find(
        conn: &Connection,
        actor: Actor,
        room: &RoomId,
        create: bool,
    ) -> Result<Self, CoreError> {
        let crew = actor_crew(actor)?;
        let (project, a, b) = match room {
            RoomId::Issue(id) => {
                let issue = find_issue(conn, id)?;
                if let Some(c) = crew
                    && !crate::access::in_team_or_holds(conn, c, &issue)?
                {
                    return Err(missing());
                }
                return Ok(Self::Issue(issue));
            }
            RoomId::Everyone => (None, None, None),
            RoomId::Project(id) => {
                let team = conn
                    .query_row(
                        "SELECT p.team_id FROM projects p JOIN teams t ON t.id=p.team_id
                    WHERE p.id=?1 AND p.trashed_at IS NULL AND t.trashed_at IS NULL",
                        [id],
                        |r| r.get(0),
                    )
                    .optional()?
                    .ok_or_else(missing)?;
                if let Some(c) = crew
                    && !may_work_in(conn, c, team)?
                    && !conn.query_row(
                        "SELECT EXISTS(SELECT 1 FROM project_teams p JOIN crew_teams c USING(team_id)
                     JOIN teams t ON t.id=p.team_id WHERE p.project_id=?1 AND c.crew_id=?2 AND t.trashed_at IS NULL)",
                        (id, c),
                        |r| r.get::<_, bool>(0),
                    )?
                {
                    return Err(missing());
                }
                (Some(*id), None, None)
            }
            RoomId::One(id) => {
                if crew.is_some_and(|c| c != *id) {
                    return Err(missing());
                }
                agent_name(conn, *id)?;
                (None, Some(*id), None)
            }
            RoomId::Pair(a, b) => {
                if a == b || crew.is_some_and(|c| c != *a && c != *b) {
                    return Err(missing());
                }
                agent_name(conn, *a)?;
                agent_name(conn, *b)?;
                (None, Some(*a.min(b)), Some(*a.max(b)))
            }
        };
        let key = (project, a, b);
        if create {
            conn.execute("INSERT INTO rooms(project_id,crew_a,crew_b) VALUES(?1,?2,?3) ON CONFLICT DO NOTHING", key)?;
        }
        Ok(Self::Room(
            conn.query_row(
                "SELECT id FROM rooms WHERE ifnull(project_id,0)=ifnull(?1,0)
            AND ifnull(crew_a,0)=ifnull(?2,0) AND ifnull(crew_b,0)=ifnull(?3,0)",
                key,
                |r| r.get(0),
            )
            .optional()?
            .unwrap_or_default(),
        ))
    }

    fn issue(&self) -> Option<i64> {
        match self {
            Self::Issue(i) => Some(i.id),
            Self::Room(_) => None,
        }
    }

    fn room(&self) -> Option<i64> {
        match self {
            Self::Room(id) => Some(*id),
            Self::Issue(..) => None,
        }
    }

    fn posts(&self) -> (&'static str, &'static str, i64) {
        match self {
            Self::Issue(i) => ("comments", "issue_id", i.id),
            Self::Room(id) => ("messages", "room_id", *id),
        }
    }

    fn said(&self, id: i64) -> SaidId {
        match self {
            Self::Issue(..) => SaidId::Comment(id),
            Self::Room(_) => SaidId::Message(id),
        }
    }

    fn number(&self, id: SaidId) -> Result<i64, CoreError> {
        match (self, id) {
            (Self::Issue(..), SaidId::Comment(n)) | (Self::Room(_), SaidId::Message(n)) => Ok(n),
            _ => Err(missing()),
        }
    }

    fn check(&self, conn: &Connection, id: SaidId) -> Result<i64, CoreError> {
        let n = self.number(id)?;
        let (table, col, place) = self.posts();
        conn.query_row(
            &format!("SELECT id FROM {table} WHERE id=?1 AND {col}=?2 AND trashed_at IS NULL"),
            (n, place),
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| CoreError::Invalid("Choose a message in this room.".into()))
    }

    fn upto(&self, conn: &Connection, who: &str) -> Result<i64, CoreError> {
        Ok(conn
            .query_row(
                "SELECT upto FROM room_seen WHERE who=?1 AND room_id IS ?2 AND issue_id IS ?3",
                (who, self.room(), self.issue()),
                |r| r.get(0),
            )
            .optional()?
            .unwrap_or_default())
    }

    fn seen(&self, tx: &Tx, upto: i64, listed: bool) -> Result<bool, CoreError> {
        Ok(tx.conn.execute(
            "INSERT INTO room_seen(who,room_id,issue_id,upto,listed) VALUES(?1,?2,?3,?4,?5)
            ON CONFLICT DO UPDATE SET upto=max(upto,excluded.upto),listed=max(listed,excluded.listed)
            WHERE upto<excluded.upto OR listed<excluded.listed",
            params![tx.ctx.actor.author()?, self.room(), self.issue(), upto, listed],
        )? > 0)
    }

    fn post_column(&self) -> &'static str {
        match self {
            Self::Issue(_) => "comment_id",
            Self::Room(_) => "message_id",
        }
    }

    // A targeted read can be ahead of the room cursor. Its receipt covers
    // only that message, never the general conversation before it.
    fn unread(&self) -> String {
        let (table, col, _) = self.posts();
        let post = self.post_column();
        format!(
            "FROM {table} WHERE {col}=?1 AND trashed_at IS NULL AND id>?2 AND author<>?3
            AND (?4 IS NULL OR NOT EXISTS (SELECT 1 FROM room_names n
                WHERE n.{post}={table}.id AND n.crew_id=?4 AND n.read_at IS NOT NULL))"
        )
    }

    fn earlier(&self, conn: &Connection, before: i64, limit: u32) -> Result<Vec<i64>, CoreError> {
        let (table, col, place) = self.posts();
        let mut q = conn.prepare_cached(&format!(
            "SELECT id FROM {table} WHERE {col}=?1 AND trashed_at IS NULL
            AND id<?2 ORDER BY id DESC LIMIT ?3"
        ))?;
        Ok(q.query_map(params![place, before, limit], |r| r.get(0))?
            .collect::<Result<_, _>>()?)
    }

    fn view(&self, conn: &Connection, n: i64, now: Ms) -> Result<SaidView, CoreError> {
        self.views(conn, &[n], now)?.pop().ok_or_else(missing)
    }

    fn views(&self, conn: &Connection, ids: &[i64], now: Ms) -> Result<Vec<SaidView>, CoreError> {
        if ids.is_empty() {
            return Ok(Vec::new());
        }
        let (table, col, place) = self.posts();
        let (fields, join) = if self.issue().is_some() {
            (
                format!(
                    ", a.id,a.name,p.attachment_version,
                (SELECT max(version) FROM attachment_versions WHERE attachment_id=a.id),{}",
                    views::file_is_outside("a")
                ),
                "LEFT JOIN attachments a ON a.id=p.attachment_id AND a.trashed_at IS NULL",
            )
        } else {
            (String::new(), "")
        };
        let mut q = conn.prepare_cached(&format!(
            "SELECT p.id,p.author,p.at,p.body,p.outside,p.answers{fields}
             FROM json_each(?1) ids CROSS JOIN {table} p ON p.id=ids.value {join}
             WHERE p.{col}=?2 AND p.trashed_at IS NULL ORDER BY p.id"
        ))?;
        let mut names = told::names(conn, self, ids, now)?;
        let mut authors = std::collections::HashMap::new();
        let mut rows = q.query((serde_json::to_string(ids)?, place))?;
        let mut posts = Vec::new();
        while let Some(r) = rows.next()? {
            let n = r.get(0)?;
            let author: String = r.get(1)?;
            if !authors.contains_key(&author) {
                authors.insert(author.clone(), shown(conn, author.clone())?);
            }
            let file = if self.issue().is_some() {
                views::attached(r, 6)?
            } else {
                None
            };
            posts.push(SaidView {
                id: self.said(n),
                by: authors[&author].clone(),
                at: r.get(2)?,
                text: r.get(3)?,
                outside: r.get(4)?,
                answers: r.get::<_, Option<i64>>(5)?.map(|n| self.said(n)),
                names: names.remove(&n).unwrap_or_default(),
                files: file.into_iter().collect(),
            });
        }
        Ok(posts)
    }
}

impl Store {
    pub fn say(&self, ctx: &Ctx, say: &Say) -> Result<Said, CoreError> {
        self.write(ctx, "say", say, |tx| {
            let place = Place::find(tx.conn, ctx.actor, &say.room, true)?;
            if say.files.is_empty() && say.text.trim().is_empty() {
                return Err(CoreError::Invalid("Write a message before sending.".into()));
            }
            at_most(if ctx.actor == Actor::Owner { LONG } else { 2000 }, &say.text, "A message", ATTACH)?;
            let answers = say.answers.map(|id| place.check(tx.conn, id)).transpose()?;
            let id = match &place {
                Place::Issue(issue) => {
                    let file = match &say.files[..] {
                        [] => None,
                        [one] => Some(crate::proof::usable(tx, issue, *one)?),
                        _ => return Err(CoreError::Invalid("Attach one file per comment.".into())),
                    };
                    let id = add_comment(tx, issue.id, "comment", &say.text, file)?;
                    if let Some(parent) = answers {
                        tx.conn.execute("UPDATE comments SET answers=?1 WHERE id=?2", (parent, id))?;
                    }
                    SaidId::Comment(id)
                }
                Place::Room(room) => {
                    if !say.files.is_empty() {
                        return Err(CoreError::Invalid("Attach files to an issue and share its ID here.".into()));
                    }
                    tx.conn.execute(
                        "INSERT INTO messages(room_id,author,at,body,answers) VALUES(?1,?2,?3,?4,?5)",
                        params![room, ctx.actor.author()?, tx.now, say.text, answers],
                    )?;
                    let id = tx.conn.last_insert_rowid();
                    crate::pages::link_text(tx.conn, nonlinear_wire::PageSource::Message(id), &say.text)?;
                    tx.event("room.say", None, Value::Null, json!({"room":room,"message":id}))?;
                    SaidId::Message(id)
                }
            };
            told::address(tx, &place, id, say)?;
            let n = place.number(id)?;
            Ok(Said {
                id,
                names: told::names(tx.conn, &place, &[n], tx.now)?.remove(&n).unwrap_or_default(),
            })
        })
    }

    pub fn room(
        &self,
        ctx: &Ctx,
        room: &RoomId,
        before: Option<SaidId>,
        limit: u32,
    ) -> Result<RoomPage, CoreError> {
        self.read(|conn| {
            let place = Place::find(conn, ctx.actor, room, false)?;
            let before = before
                .map(|id| place.number(id))
                .transpose()?
                .unwrap_or(i64::MAX);
            let limit = limit.clamp(1, 100);
            let mut ids = place.earlier(conn, before, limit + 1)?;
            let more = ids.len() > limit as usize;
            ids.truncate(limit as usize);
            let mut lines: Vec<_> = place
                .views(conn, &ids, self.now())?
                .into_iter()
                .map(RoomLine::Said)
                .collect();
            if before == i64::MAX {
                if let Some(i) = place.issue() {
                    lines.extend(
                        crate::asks::of_issue(conn, i)?
                            .0
                            .into_iter()
                            .map(|ask| RoomLine::Asks(Box::new(ask))),
                    );
                    lines.extend(views::handoffs(conn, i)?.into_iter().map(RoomLine::Handoff));
                } else if let RoomId::Project(project) = room
                    && ctx.actor == Actor::Owner
                {
                    lines.extend(
                        crate::asks::views(
                            conn,
                            "i.project_id=?1 AND i.trashed_at IS NULL AND t.trashed_at IS NULL",
                            [project],
                        )?
                        .into_iter()
                        .map(|(a, _)| RoomLine::Asks(Box::new(a))),
                    );
                }
                lines.sort_by_key(|line| match line {
                    RoomLine::Said(s) => s.at,
                    RoomLine::Asks(a) => a.asked_at,
                    RoomLine::Handoff(h) => h.at,
                });
            }
            Ok(RoomPage { lines, more })
        })
    }

    pub fn seen_room(&self, ctx: &Ctx, room: &RoomId, upto: SaidId) -> Result<(), CoreError> {
        self.write(ctx, "seen_room", &(room, upto), |tx| {
            let place = Place::find(tx.conn, ctx.actor, room, false)?;
            let n = place.check(tx.conn, upto)?;
            let seen = place.seen(tx, n, false)?;
            let read = told::mark_read(tx, &place, n, true)?;
            if seen || read {
                tx.event(
                    "room.read",
                    place.issue(),
                    Value::Null,
                    json!({"room":place.room(),"upto":upto.to_string()}),
                )?;
            }
            Ok(())
        })
    }

    pub fn list_room(&self, ctx: &Ctx, id: &str) -> Result<(), CoreError> {
        self.write(ctx, "list_room", &id, |tx| {
            let place = Place::find(tx.conn, ctx.actor, &RoomId::Issue(id.into()), false)?;
            if place.seen(tx, 0, true)? {
                tx.event("room.list", place.issue(), Value::Null, json!({"issue":id}))?;
            }
            Ok(())
        })
    }

    pub fn rooms(&self, ctx: &Ctx) -> Result<Vec<RoomView>, CoreError> {
        self.read(|conn| {
            let crew = actor_crew(ctx.actor)?;
            let who = ctx.actor.author()?;
            let mut rooms = Vec::new();
            let mut add = |room: RoomId, name: String| -> Result<(), CoreError> {
                let place = match Place::find(conn, ctx.actor, &room, false) {
                    Err(CoreError::NotFound(_)) => return Ok(()),
                    other => other?,
                };
                let (table, col, key) = place.posts();
                let unread = place.unread();
                let upto = place.upto(conn, &who)?;
                let (new, last_at) = conn
                    .prepare_cached(&format!(
                        "SELECT count(*),
                    (SELECT at FROM {table} WHERE {col}=?1 AND trashed_at IS NULL ORDER BY id DESC LIMIT 1)
                    {unread}"
                    ))?
                    .query_row((key, upto, &who, crew), |r| Ok((r.get(0)?, r.get(1)?)))?;
                let open_names = conn
                    .prepare_cached(
                        "SELECT count(*) FROM room_names n LEFT JOIN comments c ON c.id=n.comment_id
                    WHERE n.room_id IS ?1 AND n.issue_id IS ?2 AND n.read_at IS NULL AND c.trashed_at IS NULL",
                    )?
                    .query_row((place.room(), place.issue()), |r| r.get(0))?;
                rooms.push(RoomView {
                    room,
                    name,
                    new,
                    last_at,
                    open_names,
                });
                Ok(())
            };
            add(RoomId::Everyone, "Everyone".into())?;
            let mut projects = conn.prepare("SELECT id,name FROM projects WHERE trashed_at IS NULL ORDER BY name")?;
            for item in projects.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))? {
                let (id, name) = item?;
                add(RoomId::Project(id), name)?;
            }
            let mut issues = conn.prepare(
                "SELECT t.prefix || '-' || i.number, i.title FROM issues i JOIN teams t ON t.id=i.team_id
                WHERE i.trashed_at IS NULL AND t.trashed_at IS NULL AND (EXISTS(
                    SELECT 1 FROM room_seen WHERE who=?1 AND issue_id=i.id AND listed)
                    OR (i.finished_at IS NULL AND (EXISTS(SELECT 1 FROM comments WHERE issue_id=i.id AND trashed_at IS NULL AND at>=?2)
                    OR EXISTS(SELECT 1 FROM room_names n JOIN comments c ON c.id=n.comment_id
                        WHERE n.room_id IS NULL AND n.issue_id=i.id AND n.read_at IS NULL AND c.trashed_at IS NULL))))
                ORDER BY i.updated_at DESC,i.id DESC",
            )?;
            for item in issues.query_map((&who, self.now() - 7 * 86_400_000), |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
                let (id, title) = item?;
                add(RoomId::Issue(id.clone()), format!("{id}, {title}"))?;
            }
            let mut agents = conn.prepare("SELECT id,name FROM crew WHERE trashed_at IS NULL AND (?1 IS NULL OR id=?1) ORDER BY name")?;
            for item in agents.query_map([crew], |r| Ok((r.get(0)?, r.get(1)?)))? {
                let (id, name) = item?;
                add(RoomId::One(id), name)?;
            }
            if let Some(me) = crew {
                let mut others = conn.prepare("SELECT id,name FROM crew WHERE trashed_at IS NULL AND id<>?1 ORDER BY name")?;
                for item in others.query_map([me], |r| Ok((r.get(0)?, r.get(1)?)))? {
                    let (other, name) = item?;
                    add(RoomId::Pair(me, other), name)?;
                }
                return Ok(rooms);
            }
            let mut pairs = conn.prepare(
                "SELECT a.id,b.id,a.name || ' and ' || b.name FROM rooms r
                JOIN crew a ON a.id=r.crew_a JOIN crew b ON b.id=r.crew_b WHERE a.trashed_at IS NULL AND b.trashed_at IS NULL",
            )?;
            for item in pairs.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))? {
                let (a, b, name) = item?;
                add(RoomId::Pair(a, b), name)?;
            }
            Ok(rooms)
        })
    }
}
