//! Putting things into the trash and back. What is there shows nowhere else, and nothing of
//! it is gone.
//!
//! Only the thing itself is marked. What is on it or in it can't be seen without it, so
//! that comes and goes along. A project is another matter: an issue can be without one, so
//! each of its issues is marked too, with the project that it went along with.
//! A mention can be seen on another issue. named_in checks the comment, issue and team
//! each time, so putting any of them back needs no new reading of the text.

use std::cmp::Reverse;
use std::collections::HashSet;

use nonlinear_wire::name_key;
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::json;

use crate::claims::{end_in_the_trash, holding};
use crate::edit_events::Said;
use crate::issues::{known_issue, touch};
use crate::label_names::in_group;
use crate::label_settings::{comes_back, lies_there_again, one_of_each_group, others_allow};
use crate::labels::On;
use crate::sizes::changed_at_once;
use crate::store::newest_event;
use crate::things::begin;
use crate::undo::Event;
use crate::undo_ends::came_in_since;
use crate::undo_rules::{events_of_step, last_of, original_step};
use crate::{
    Actor, ChangedSince, CoreError, Ctx, HeldIssue, Store, ToTrash, TrashId, TrashKind, Tx, brain,
    given_back, retired,
};

impl Store {
    /// Puts something into the trash. Owner only, as everything here.
    ///
    /// An issue that somebody works on doesn't go there like this, and neither does a project
    /// or a team with one. For those and for retirement, use `trash_all` and set `had`
    /// to the claims the owner saw in `before_trash`.
    pub fn trash(&self, ctx: &Ctx, kind: TrashKind, id: &str) -> Result<(), CoreError> {
        let one = ToTrash {
            kind,
            id: id.into(),
            had: Default::default(),
            held_by: None,
        };
        self.trash_all(ctx, &[one]).map(drop)
    }

    /// The same for several things, all of them or none, as one step. An issue also goes if
    /// somebody has it, as long as that is the very claim that `held_by` says: the claim ends
    /// then. Gives back the numbers of the events that can be taken back.
    pub fn trash_all(&self, ctx: &Ctx, these: &[ToTrash]) -> Result<Vec<i64>, CoreError> {
        may_use_it(ctx)?;
        changed_at_once(these.len())?;
        self.write(ctx, "trash", &these, |tx| {
            let since = newest_event(tx.conn)?;
            let (mut found, mut agreed) = (Vec::new(), Vec::new());
            for one in these {
                let it = Binned::find(tx.conn, one.kind, &one.id)?;
                agreed.push((it.id, one));
                found.push(it);
            }
            let mut found = each_once(found)
                .into_iter()
                .map(|one| one.outside(tx.conn))
                .collect::<Result<Vec<_>, _>>()?;
            // What is on something goes before it, or it couldn't come back before it.
            order(tx.conn, &mut found, true)?;
            // Before anything is written, so that everybody is named.
            nobody_works_there(tx.conn, &found, &agreed)?;
            for one in &found {
                if matches!(one.kind, TrashKind::Team | TrashKind::Project) {
                    for held in holding(tx.conn, one.kind, one.id)? {
                        end_in_the_trash(tx, known_issue(tx.conn, &held.id)?.0.id)?;
                    }
                }
                put_in(tx, one, None)?;
            }
            events_of_step(tx.conn, since)
        })
    }

    /// Puts something back where it was, with everything that was on it and tied to it.
    pub fn put_back(&self, ctx: &Ctx, kind: TrashKind, id: &str) -> Result<(), CoreError> {
        let one = TrashId {
            kind,
            id: id.into(),
        };
        self.put_all_back(ctx, &[one]).map(drop)
    }

    /// The same for several things, with the events to undo and who needs an account.
    pub fn put_all_back(
        &self,
        ctx: &Ctx,
        these: &[TrashId],
    ) -> Result<nonlinear_wire::CameBack, CoreError> {
        may_use_it(ctx)?;
        changed_at_once(these.len())?;
        self.write(ctx, "put_back", &these, |tx| {
            let find = |one: &TrashId| Binned::find(tx.conn, one.kind, &one.id);
            restore(tx, these.iter().map(find).collect::<Result<_, _>>()?)
        })
    }

    /// The list of Trash never includes retired crew members. They come back
    /// through the crew screen, which also gives them their new keys.
    pub fn restore_shown(
        &self,
        ctx: &Ctx,
        these: &[nonlinear_wire::ShownInTrash],
    ) -> Result<nonlinear_wire::CameBack, CoreError> {
        may_use_it(ctx)?;
        changed_at_once(these.len())?;
        self.write(ctx, "put_back", &these, |tx| {
            let by = crate::trash_list::who_put_it_there(tx.conn)?;
            let mut found = Vec::new();
            for shown in these {
                if shown.kind == TrashKind::Crew {
                    return Err(CoreError::Invalid(
                        "Reactivate this agent in Crew and accounts.".into(),
                    ));
                }
                let one = Binned::find(tx.conn, shown.kind, &shown.id)?.inside()?;
                if by.get(&(one.kind, one.id)).map_or(0, |(id, _)| *id) != shown.event {
                    return Err(CoreError::Invalid(format!(
                        "{} was moved to Trash again. Check the list and try again.",
                        begin(&one.name)
                    )));
                }
                found.push(one);
            }
            restore(tx, found)
        })
    }
}

fn restore(tx: &Tx, found: Vec<Binned>) -> Result<nonlinear_wire::CameBack, CoreError> {
    let since = newest_event(tx.conn)?;
    let mut found = each_once(found);
    order(tx.conn, &mut found, false)?;
    let projects: Vec<i64> = found
        .iter()
        .filter(|one| one.kind == TrashKind::Project)
        .map(|one| one.id)
        .collect();
    // An issue that went along with its project comes back with that.
    found.retain(|one| !one.with.is_some_and(|with| projects.contains(&with)));
    let mut crew = Vec::new();
    for one in found {
        if one.kind == TrashKind::Crew {
            crew.push(one.id);
        }
        take_out(tx, &one.inside()?, &mut Vec::new())?;
    }
    Ok(nonlinear_wire::CameBack {
        events: events_of_step(tx.conn, since)?,
        needs_account: crate::accounts::without_account(tx.conn, &crew)?,
    })
}

/// Each of these only once, whatever it was called.
fn each_once(mut these: Vec<Binned>) -> Vec<Binned> {
    let mut seen = HashSet::new();
    these.retain(|one| seen.insert((one.kind, one.id)));
    these
}

fn order(conn: &Connection, found: &mut [Binned], into_trash: bool) -> Result<(), CoreError> {
    let mut depths = std::collections::HashMap::new();
    for one in found.iter().filter(|one| one.kind == TrashKind::Page) {
        let depth: u32 = conn
            .prepare_cached(
                "WITH RECURSIVE ancestors(id) AS (SELECT parent_id FROM pages WHERE id=?1
                     UNION SELECT parent_id FROM pages JOIN ancestors ON pages.id=ancestors.id)
                     SELECT count(id) FROM ancestors",
            )?
            .query_row([one.id], |r| r.get(0))?;
        depths.insert(one.id, depth);
    }
    let key = |one: &Binned| {
        (
            holds(one.kind),
            (one.kind == TrashKind::Page).then(|| depths[&one.id]),
        )
    };
    if into_trash {
        found.sort_by_key(|one| Reverse(key(one)));
    } else {
        found.sort_by_key(key);
    }
    Ok(())
}

/// A place in an order in which everything comes before what is in it or on it.
fn holds(kind: TrashKind) -> usize {
    match kind {
        TrashKind::Team => 0,
        TrashKind::Project => 1,
        TrashKind::Issue => 2,
        TrashKind::Note | TrashKind::File => 4,
        _ => 3,
    }
}

pub(crate) fn may_use_it(ctx: &Ctx) -> Result<(), CoreError> {
    // Checked here because a repeated request never reaches the change.
    if ctx.actor == Actor::Owner {
        return Ok(());
    }
    Err(CoreError::Forbidden(
        "Only the owner can use Trash. Leave a comment to request removal or restoration.".into(),
    ))
}

// ---- What it is ----

/// Where something is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Place {
    /// Where it belongs.
    Outside,
    /// In the trash since then.
    Inside,
    /// It was removed for good.
    Nowhere,
}

/// Something that can be in the trash.
#[derive(Debug, Clone)]
pub(crate) struct Binned {
    pub kind: TrashKind,
    /// The number of its row.
    pub id: i64,
    /// What a sentence calls it.
    pub name: String,
    place: Place,
    /// The issue that it is on.
    pub issue: Option<i64>,
    /// The project that it is in, and the team. Only those that decide where it shows.
    project: Option<i64>,
    team: Option<i64>,
    /// The project that it went along with.
    with: Option<i64>,
}

/// What the history calls the number of such a thing, the table with its row, and what a
/// sentence calls one of them.
fn known_as(kind: TrashKind) -> [&'static str; 3] {
    match kind {
        TrashKind::Issue => ["issue", "issues", "issue"],
        TrashKind::Comment => ["comment", "comments", "comment"],
        TrashKind::Link => ["link", "links", "link"],
        TrashKind::File => ["attachment", "attachments", "file"],
        TrashKind::Project => ["project", "projects", "project"],
        TrashKind::Initiative => ["initiative", "initiatives", "initiative"],
        TrashKind::Automation => ["automation", "automations", "automation"],
        TrashKind::HouseRule => ["house_rule", "house_rules", "rule"],
        TrashKind::Milestone => ["milestone", "milestones", "milestone"],
        TrashKind::Template => ["template", "templates", "template"],
        TrashKind::Status => ["status", "statuses", "status"],
        TrashKind::Label => ["label", "labels", "label"],
        TrashKind::Fact => ["brain", "brain", "fact"],
        TrashKind::Crew => ["crew", "crew", "crew member"],
        TrashKind::Team => ["team", "teams", "team"],
        TrashKind::View => ["view", "saved_views", "view"],
        TrashKind::OwnField => ["own_field", "own_fields", "field"],
        TrashKind::Message => ["message", "messages", "message"],
        TrashKind::DocsFolder => ["docs_folder", "docs_folders", "folder"],
        TrashKind::Page => ["page", "pages", "page"],
        TrashKind::Canvas => ["canvas", "canvases", "canvas"],
        TrashKind::Note => ["note", "notes", "note"],
        TrashKind::Chat => ["chat", "chats", "chat"],
        TrashKind::Look => ["look", "looks", "look"],
        TrashKind::Font => ["font", "fonts", "font"],
    }
}

pub(crate) fn in_events(kind: TrashKind) -> &'static str {
    known_as(kind)[0]
}

pub(crate) fn table(kind: TrashKind) -> &'static str {
    known_as(kind)[1]
}

pub(crate) fn word(kind: TrashKind) -> &'static str {
    known_as(kind)[2]
}

impl Binned {
    /// Finds something, wherever it is.
    pub(crate) fn find(conn: &Connection, kind: TrashKind, id: &str) -> Result<Binned, CoreError> {
        let word = word(kind);
        let number = match kind {
            TrashKind::Issue => known_issue(conn, id)?.0.id,
            TrashKind::Team => {
                let sql = "SELECT id FROM teams WHERE prefix = ?1";
                let found = conn.query_row(sql, [id], |r| r.get(0)).optional()?;
                found.ok_or_else(|| {
                    CoreError::NotFound(format!(
                        "There is no team with the prefix \"{}\".",
                        given_back(id)
                    ))
                })?
            }
            _ => id.parse().map_err(|_| {
                CoreError::Invalid(format!(
                    "\"{}\" isn't the number of a {word}.",
                    given_back(id)
                ))
            })?,
        };
        Binned::numbered(conn, kind, number)
    }

    /// The same by the number of its row.
    pub(crate) fn numbered(
        conn: &Connection,
        kind: TrashKind,
        id: i64,
    ) -> Result<Binned, CoreError> {
        // Its name, its issue, its project, its team, and what it went along with.
        let columns = match kind {
            TrashKind::Issue => {
                "(SELECT prefix FROM teams WHERE teams.id = team_id) || '-' || number, NULL,
                 project_id, team_id, trashed_with, emptied_at"
            }
            TrashKind::Comment => "'', issue_id, NULL, NULL, NULL, emptied_at",
            TrashKind::Link => "title, issue_id, NULL, NULL, NULL, emptied_at",
            TrashKind::File => "name, issue_id, NULL, NULL, NULL, emptied_at",
            TrashKind::Project => "name, NULL, NULL, team_id, NULL, emptied_at",
            TrashKind::Automation | TrashKind::Template | TrashKind::Label | TrashKind::Status => {
                "name, NULL, NULL, team_id, NULL, emptied_at"
            }
            TrashKind::HouseRule => "'', NULL, NULL, NULL, NULL, emptied_at",
            TrashKind::Fact => "'', NULL, project_id, team_id, NULL, emptied_at",
            TrashKind::Crew => "name, NULL, NULL, NULL, NULL, NULL",
            TrashKind::Team => "prefix, NULL, NULL, NULL, NULL, emptied_at",
            // Never by its name: that is made of the owner's words.
            TrashKind::View => {
                "name, NULL, project_id, iif(project_id IS NULL, team_id, NULL), NULL, emptied_at"
            }
            TrashKind::OwnField => "name, NULL, NULL, team_id, NULL, emptied_at",
            TrashKind::Message => {
                "'', NULL, (SELECT project_id FROM rooms WHERE rooms.id=messages.room_id), NULL, NULL, emptied_at"
            }
            TrashKind::Milestone | TrashKind::DocsFolder | TrashKind::Page => {
                "name, NULL, project_id, NULL, NULL, emptied_at"
            }
            TrashKind::Canvas => "'', issue_id, project_id, NULL, NULL, emptied_at",
            TrashKind::Note => "'', issue_id, project_id, team_id, NULL, emptied_at",
            TrashKind::Chat => "'', NULL, NULL, NULL, NULL, emptied_at",
            TrashKind::Initiative | TrashKind::Look | TrashKind::Font => {
                "name, NULL, NULL, NULL, NULL, emptied_at"
            }
        };
        let sql = format!(
            "SELECT trashed_at, {columns} FROM {} WHERE id = ?1",
            table(kind)
        );
        let found = conn.query_row(&sql, [id], |r| {
            let (trashed, emptied): (Option<i64>, Option<i64>) = (r.get(0)?, r.get(6)?);
            let name: String = r.get(1)?;
            Ok(Binned {
                kind,
                id,
                place: match (trashed, emptied) {
                    (_, Some(_)) => Place::Nowhere,
                    (Some(_), _) => Place::Inside,
                    _ => Place::Outside,
                },
                name: match kind {
                    TrashKind::Issue => name,
                    TrashKind::Comment => format!("comment number {id}"),
                    TrashKind::Fact => format!("fact number {id}"),
                    TrashKind::Link => format!("link number {id}"),
                    TrashKind::File => format!("the file \"{name}\""),
                    TrashKind::Project => format!("the project \"{name}\""),
                    TrashKind::Initiative => format!("the initiative “{name}”"),
                    TrashKind::Automation => format!("the automation \"{name}\""),
                    TrashKind::HouseRule => format!("rule number {id}"),
                    TrashKind::Milestone => format!("the milestone \"{name}\""),
                    TrashKind::Template => format!("the template \"{name}\""),
                    TrashKind::Status => format!("the status \"{name}\""),
                    TrashKind::Label => format!("the label \"{name}\""),
                    TrashKind::Crew => format!("\"{name}\""),
                    TrashKind::Team => format!("the team {name}"),
                    TrashKind::View => format!("the view “{name}”"),
                    TrashKind::OwnField => format!("the field “{name}”"),
                    TrashKind::Message => format!("message m{id}"),
                    TrashKind::DocsFolder => format!("folder number {id}"),
                    TrashKind::Page => format!("page number {id}"),
                    TrashKind::Note => format!("note {id}"),
                    TrashKind::Canvas => format!("canvas {id}"),
                    TrashKind::Chat => format!("chat number {id}"),
                    TrashKind::Look => format!("the look \"{name}\""),
                    TrashKind::Font => format!("the font \"{name}\""),
                },
                issue: r.get(2)?,
                project: r.get(3)?,
                team: r.get(4)?,
                with: r.get(5)?,
            })
        });
        let mut found = found.optional()?.ok_or_else(|| {
            CoreError::NotFound(format!("There is no {} number {id}.", word(kind)))
        })?;
        if matches!(kind, TrashKind::Label | TrashKind::Project)
            && crate::imported::from_outside(conn, word(kind), id)?
        {
            found.name = format!("the {} number {id}", word(kind));
        } else if kind == TrashKind::File
            && conn.query_row(
                &format!(
                    "SELECT {} FROM attachments WHERE id = ?1",
                    crate::views::file_is_outside("attachments")
                ),
                [id],
                |r| r.get::<_, bool>(0),
            )?
        {
            found.name = format!("the file number {id}");
        } else if kind == TrashKind::Label {
            let sql = "SELECT grp, name FROM labels WHERE id = ?1";
            let (group, name): (Option<String>, String) =
                conn.query_row(sql, [id], |r| Ok((r.get(0)?, r.get(1)?)))?;
            found.name = format!("the label \"{}\"", in_group(group.as_deref(), &name));
        }
        Ok(found)
    }

    pub(crate) fn removed(&self) -> CoreError {
        let what = match self.kind {
            // Its ID says what it was.
            TrashKind::Issue | TrashKind::Team => begin(&self.name),
            kind => format!("{} number {}", begin(word(kind)), self.id),
        };
        CoreError::NotFound(format!("{what} was permanently removed."))
    }

    /// What it is on or in, however far up, if that is in the trash.
    pub(crate) fn lies_in(&self, conn: &Connection) -> Result<Option<Binned>, CoreError> {
        if self.kind == TrashKind::File && self.issue.is_none() {
            // A file can still be reached through any other page that shares it.
            let mut pages =
                conn.prepare_cached("SELECT page_id FROM page_files WHERE attachment_id=?1")?;
            let mut hidden = None;
            for id in pages.query_map([self.id], |r| r.get(0))? {
                let page = Binned::numbered(conn, TrashKind::Page, id?)?;
                hidden = if page.place == Place::Outside {
                    page.lies_in(conn)?
                } else {
                    Some(page)
                };
                if hidden.is_none() {
                    break;
                }
            }
            return Ok(hidden);
        }
        if self.kind == TrashKind::Page {
            let above = conn
                .query_row(
                    "WITH RECURSIVE ancestors(id) AS (
                        SELECT parent_id FROM pages WHERE id=?1
                        UNION SELECT parent_id FROM pages JOIN ancestors ON pages.id=ancestors.id)
                     SELECT pages.id FROM pages JOIN ancestors USING(id)
                     WHERE trashed_at IS NOT NULL LIMIT 1",
                    [self.id],
                    |r| r.get(0),
                )
                .optional()?;
            if let Some(id) = above {
                return Binned::numbered(conn, TrashKind::Page, id).map(Some);
            }
        }
        let (canvas, page) = if self.kind == TrashKind::Note {
            conn.query_row(
                "SELECT CASE WHEN pin_kind='canvas' THEN pin_ref END, CASE WHEN pin_kind='page' THEN pin_ref END FROM notes WHERE id=?1",
                [self.id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?
        } else {
            (None, None)
        };
        for (kind, id) in [
            (TrashKind::Canvas, canvas),
            (TrashKind::Page, page),
            (TrashKind::Issue, self.issue),
            (TrashKind::Project, self.project),
            (TrashKind::Team, self.team),
        ] {
            let Some(id) = id else { continue };
            let above = Binned::numbered(conn, kind, id)?;
            if above.place != Place::Outside {
                return Ok(Some(above));
            }
            if let Some(more) = above.lies_in(conn)? {
                return Ok(Some(more));
            }
        }
        Ok(None)
    }

    /// Refuses it unless it is where it belongs, and what it is on or in too.
    pub(crate) fn outside(self, conn: &Connection) -> Result<Binned, CoreError> {
        match (self.place, self.kind) {
            (Place::Outside, _) => match self.lies_in(conn)? {
                None => Ok(self),
                Some(above) => Err(CoreError::Invalid(format!(
                    "{} is in Trash, and {} went there with it.",
                    begin(&above.name),
                    self.name
                ))),
            },
            (Place::Nowhere, _) => Err(self.removed()),
            (Place::Inside, TrashKind::Crew) => Err(CoreError::Invalid(format!(
                "{} is already retired.",
                begin(&self.name)
            ))),
            (Place::Inside, _) => Err(CoreError::Invalid(format!(
                "{} is already in Trash.",
                begin(&self.name)
            ))),
        }
    }

    /// Refuses it unless it is in the trash.
    pub(crate) fn inside(self) -> Result<Binned, CoreError> {
        match (self.place, self.kind) {
            (Place::Inside, _) => Ok(self),
            (Place::Nowhere, _) => Err(self.removed()),
            (Place::Outside, TrashKind::Crew) => Err(CoreError::Invalid(format!(
                "{} isn't retired, so nothing changed.",
                begin(&self.name)
            ))),
            (Place::Outside, _) => Err(CoreError::Invalid(format!(
                "{} isn't in Trash, so nothing changed.",
                begin(&self.name)
            ))),
        }
    }

    pub(crate) fn is_inside(&self) -> bool {
        self.place == Place::Inside
    }

    pub(crate) fn is_outside(&self) -> bool {
        self.place == Place::Outside
    }

    /// Whether it stands in the list of the trash, and didn't only go along with something.
    pub(crate) fn is_there_by_itself(&self) -> bool {
        self.place == Place::Inside && self.with.is_none()
    }

    /// The project that it went along with, if it has no place of its own in the trash.
    pub(crate) fn went_with(&self) -> Option<i64> {
        self.with
    }

    fn said(&self) -> Said {
        match self.kind {
            TrashKind::Issue => Said::of_issue(self.id),
            _ => {
                let said = Said::of(in_events(self.kind), self.id);
                match self.issue {
                    Some(issue) => said.on_issue(issue),
                    None => said,
                }
            }
        }
    }

    fn mark(&self, tx: &Tx, since: Option<i64>) -> Result<(), CoreError> {
        let sql = format!(
            "UPDATE {} SET trashed_at = ?1 WHERE id = ?2",
            table(self.kind)
        );
        if since.is_some() {
            crate::reviews::removing(tx, self.kind, self.id)?;
        }
        tx.conn.execute(&sql, params![since, self.id])?;
        if self.kind == TrashKind::View {
            // On return, start with what fits then. Nothing waits in the trash.
            tx.conn.execute(
                "UPDATE saved_views SET bell_matches=NULL,bell_due=NULL,bell_day=NULL WHERE id=?1",
                [self.id],
            )?;
        }
        if self.kind == TrashKind::OwnField {
            crate::own_fields::refresh(tx.conn, self.id)?;
        }
        Ok(())
    }
}

// ---- In ----

/// Only claims the owner saw may end. A claim that began since then is another one,
/// even if it belongs to the same agent.
pub(crate) fn nobody_works_there(
    conn: &Connection,
    these: &[Binned],
    agreed: &[(i64, &ToTrash)],
) -> Result<(), CoreError> {
    let mut held = Vec::new();
    let mut what = Vec::new();
    for one in these {
        let mut there = holding(conn, one.kind, one.id)?;
        there.retain(|held| {
            !agreed.iter().any(|(id, shown)| {
                if *id != one.id || shown.kind != one.kind {
                    return false;
                }
                let had = match one.kind {
                    TrashKind::Issue => shown.held_by.as_ref(),
                    TrashKind::Crew | TrashKind::Team | TrashKind::Project => {
                        shown.had.get(&held.id)
                    }
                    _ => None,
                };
                had.is_some_and(|had| {
                    name_key(&had.crew) == name_key(&held.crew) && had.since == held.since
                })
            })
        });
        if !there.is_empty() {
            what.push(one.name.clone());
        }
        for one in there {
            if !held.contains(&one) {
                held.push(one);
            }
        }
    }
    if held.is_empty() {
        return Ok(());
    }
    let message = match these {
        [one] if one.kind == TrashKind::Crew => retired_words(&one.name, &held),
        // Undo shows nobody's claims first, so it has to name them.
        _ if !agreed.is_empty()
            && these
                .iter()
                .any(|one| matches!(one.kind, TrashKind::Team | TrashKind::Project)) =>
        {
            "The claims have changed. Review who is working on each issue and try again.".into()
        }
        _ => held_words(&what, &held),
    };
    Err(CoreError::Held { message, held })
}

/// The owner said yes to other claims than the ones that would end now.
fn retired_words(name: &str, held: &[HeldIssue]) -> String {
    let ids: Vec<&str> = held.iter().map(|one| one.id.as_str()).collect();
    format!(
        "{} wasn't retired, because its work has changed since you looked. It has {} now. Look at \
         what it has, then retire it.",
        begin(name),
        ids.join(", ")
    )
}

fn held_words(what: &[String], held: &[HeldIssue]) -> String {
    let has = |one: &HeldIssue| {
        let does = if one.check { "checks" } else { "has" };
        format!("{} {does} {}", one.crew, one.id)
    };
    let all = held.iter().map(has).collect::<Vec<_>>().join(", ");
    let instead = match held.len() {
        1 => "Wait until the work is done, or end that claim first.",
        _ => "Wait until they are done, or end their claims first.",
    };
    format!(
        "{} can't be moved to Trash right now: {all}. {instead} Nothing was changed.",
        begin(&what.join(", "))
    )
}

#[derive(Clone, Copy)]
pub(crate) enum Lead<'a> {
    Trash,
    PutBack,
    Empty(&'a str),
}

/// The next team in the order in which the project named them.
pub(crate) fn next_leads(
    conn: &Connection,
    team: i64,
    change: Lead<'_>,
) -> Result<Vec<(i64, i64, String)>, CoreError> {
    let sql = if matches!(change, Lead::PutBack) {
        "SELECT p.id,t.id,t.prefix FROM project_teams m JOIN projects p ON p.id=m.project_id
         JOIN teams t ON t.id=p.team_id WHERE m.team_id=?1 AND m.was_lead AND p.emptied_at IS NULL ORDER BY p.id"
    } else {
        "SELECT p.id,t.id,t.prefix FROM projects p JOIN teams t ON t.id=(
            SELECT m.team_id FROM project_teams m JOIN teams other ON other.id=m.team_id
            WHERE m.project_id=p.id AND m.team_id<>p.team_id AND other.emptied_at IS NULL
              AND (other.trashed_at IS NULL OR ?2 IS NOT NULL)
              AND other.id NOT IN (SELECT value FROM json_each(?2))
            ORDER BY m.rowid LIMIT 1)
         WHERE p.team_id=?1 AND p.emptied_at IS NULL ORDER BY p.id"
    };
    let mut statement = conn.prepare(sql)?;
    let mut rows = match change {
        Lead::PutBack => statement.query([team])?,
        Lead::Trash => statement.query((team, None::<&str>))?,
        Lead::Empty(chosen) => statement.query((team, chosen))?,
    };
    let mut leads = Vec::new();
    while let Some(row) = rows.next()? {
        leads.push((row.get(0)?, row.get(1)?, row.get(2)?));
    }
    Ok(leads)
}

// Swap the two seats, keeping the order for the next change and for Undo.
pub(crate) fn pass_projects(
    conn: &Connection,
    team: i64,
    change: Lead<'_>,
) -> Result<(), CoreError> {
    let back = matches!(change, Lead::PutBack);
    for (project, other, _) in next_leads(conn, team, change)? {
        let (from, to) = if back { (other, team) } else { (team, other) };
        // An earlier import could also list the lead as its own partner.
        conn.execute(
            "DELETE FROM project_teams WHERE project_id=?1 AND team_id=?2",
            (project, from),
        )?;
        conn.execute(
            "UPDATE project_teams SET team_id=?1,was_lead=?4 WHERE project_id=?2 AND team_id=?3",
            (from, project, to, !back),
        )?;
        conn.execute("UPDATE projects SET team_id=?1 WHERE id=?2", [to, project])?;
        conn.execute(
            "UPDATE brain SET team_id=?1 WHERE project_id=?2 AND team_id IS NOT NULL",
            [to, project],
        )?;
        conn.execute(
            "UPDATE imported_ids SET team_id=?1 WHERE kind='project' AND ours=?2",
            [to, project],
        )?;
    }
    Ok(())
}

/// Puts one thing in. That nobody works there is clear by now, or that the claim on an issue
/// may end. `again` is the event that put it back, if that is taken back.
pub(crate) fn put_in(tx: &Tx, one: &Binned, again: Option<&Event>) -> Result<(), CoreError> {
    match one.kind {
        TrashKind::Status => crate::team_settings::can_trash_status(tx.conn, one.id)?,
        TrashKind::Crew => return retired::retire(tx, one.id),
        TrashKind::Fact => return brain::trash(tx, None, one.id),
        TrashKind::Project => {
            one.mark(tx, Some(tx.now))?;
            crate::chat_context::revoke(tx, "project", one.id)?;
            tx.conn.execute(
                "UPDATE docs_folders SET agents=0,write_allowed=0,revision=revision+1 WHERE project_id=?1 AND (agents OR write_allowed)",
                [one.id],
            )?;
            one.said().save(tx, "project.trash")?;
            for issue in issues_in(tx.conn, one.id, None)? {
                tx.conn.execute(
                    "UPDATE issues SET trashed_at = ?1, trashed_with = ?2 WHERE id = ?3",
                    params![tx.now, one.id, issue],
                )?;
                crate::pulls::issue_link_changed(tx, issue)?;
                went_along(one.id, issue).save(tx, "issue.trash")?;
                crate::canvas::filed::settle(tx, issue)?;
            }
            return Ok(());
        }
        TrashKind::Team => {
            crate::permissions::revoke(tx, "team", one.id)?;
            pass_projects(tx.conn, one.id, Lead::Trash)?;
            // Only projects with no other live team still have this lead.
            let mut projects = tx
                .conn
                .prepare("SELECT id FROM projects WHERE team_id=?1")?;
            for project in projects.query_map([one.id], |r| r.get(0))? {
                crate::chat_context::revoke(tx, "project", project?)?;
            }
            tx.conn.execute("UPDATE docs_folders SET agents=0,write_allowed=0,revision=revision+1 WHERE (agents OR write_allowed) AND project_id IN (SELECT id FROM projects WHERE team_id=?1)", [one.id])?;
        }
        TrashKind::Issue
        | TrashKind::Comment
        | TrashKind::Link
        | TrashKind::File
        | TrashKind::Label
        | TrashKind::View
        | TrashKind::OwnField
        | TrashKind::Message
        | TrashKind::DocsFolder
        | TrashKind::Page
        | TrashKind::Canvas
        | TrashKind::Note
        | TrashKind::Initiative
        | TrashKind::Automation
        | TrashKind::HouseRule
        | TrashKind::Template
        | TrashKind::Milestone
        | TrashKind::Look
        | TrashKind::Font => {}
        TrashKind::Chat => crate::permissions::revoke(tx, "chat", one.id)?,
    }
    if one.kind == TrashKind::Issue {
        end_in_the_trash(tx, one.id)?;
    }
    one.mark(tx, Some(tx.now))?;
    match one.kind {
        TrashKind::Team => {
            crate::pulls::forget_unlinked(tx, one.id, None)?;
            crate::canvas::filed::settle_team(tx, one.id)?;
        }
        TrashKind::Issue => {
            crate::pulls::issue_link_changed(tx, one.id)?;
            crate::canvas::filed::settle(tx, one.id)?;
        }
        _ => {}
    }
    if let Some(issue) = one.issue {
        touch(tx, issue)?;
    }
    let kind = match one.kind {
        TrashKind::Issue => "issue.trash",
        TrashKind::Comment => "comment.trash",
        TrashKind::Link => "link.trash",
        TrashKind::File => "attachment.trash",
        TrashKind::Initiative => "initiative.trash",
        TrashKind::Automation => "automation.trash",
        TrashKind::HouseRule => "house_rule.trash",
        TrashKind::Template => "template.trash",
        TrashKind::Milestone => "milestone.trash",
        TrashKind::Status => "status.trash",
        TrashKind::Label => "label.trash",
        TrashKind::View => "view.trash",
        TrashKind::OwnField => "own_field.trash",
        TrashKind::Message => "message.trash",
        TrashKind::DocsFolder => {
            // Restoring the connection must never restore an old grant to agents.
            tx.conn.execute(
                "UPDATE docs_folders SET agents=0,write_allowed=0,revision=revision+1 WHERE id=?1",
                [one.id],
            )?;
            "docs_folder.trash"
        }
        TrashKind::Page => "page.trash",
        TrashKind::Canvas => "canvas.trash",
        TrashKind::Note => "note.trash",
        TrashKind::Chat => {
            crate::handoff::cancel(tx, one.id)?;
            "chat.trash"
        }
        TrashKind::Look => "look.trash",
        TrashKind::Font => "font.trash",
        _ => "team.trash",
    };
    let mut said = one.said();
    if one.kind == TrashKind::Label {
        let others = match again {
            Some(event) => lies_there_again(tx.conn, one.id, event)?,
            None => others_allow(tx.conn, one.id)?,
        };
        let others = json!(others);
        said = said.note("others", others.clone(), others);
    }
    said.save(tx, kind)
}

/// The issues of a project that aren't in the trash, or those that went there with it.
fn issues_in(conn: &Connection, project: i64, with: Option<i64>) -> Result<Vec<i64>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT id FROM issues WHERE project_id = ?1 AND trashed_with IS ?2
             AND (trashed_at IS NULL) = (?2 IS NULL) ORDER BY id",
    )?;
    let issues = statement
        .query_map(params![project, with], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(issues)
}

/// An event of an issue that only goes where its project goes.
fn went_along(project: i64, issue: i64) -> Said {
    let with = json!({ "project": project });
    Said::of_issue(issue).note("with", with.clone(), with)
}

// ---- And out ----

/// Puts one thing back. It is clear by now that it is in the trash.
pub(crate) fn take_out(
    tx: &Tx,
    one: &Binned,
    over: &mut Vec<ChangedSince>,
) -> Result<(), CoreError> {
    let conn = tx.conn;
    let (name, went_with) = (begin(&one.name), one.went_with());
    if let Some(project) = went_with {
        let project = Binned::numbered(conn, TrashKind::Project, project)?;
        return Err(CoreError::Invalid(format!(
            "{name} moved to Trash with {}. Restore that item to restore everything that went with it.",
            project.name
        )));
    }
    if let Some(above) = one.lies_in(conn)? {
        return Err(CoreError::Invalid(format!(
            "{} is in Trash. Restore it before restoring {}.",
            begin(&above.name),
            one.name
        )));
    }
    let mut said = one.said();
    let kind = match one.kind {
        TrashKind::Crew => return retired::bring_back(tx, one.id),
        TrashKind::Initiative => "initiative.put_back",
        TrashKind::Automation => "automation.put_back",
        TrashKind::HouseRule => "house_rule.put_back",
        TrashKind::Template => {
            crate::templates::can_restore(conn, one.id)?;
            "template.put_back"
        }
        TrashKind::Milestone => {
            crate::milestones::can_restore(conn, one.id)?;
            "milestone.put_back"
        }
        TrashKind::Label => {
            said = comes_back(tx, one.id, said, over)?;
            "label.put_back"
        }
        TrashKind::Status => "status.put_back",
        TrashKind::Issue => "issue.put_back",
        TrashKind::Comment => "comment.put_back",
        TrashKind::Link => "link.put_back",
        TrashKind::File => "attachment.put_back",
        TrashKind::Project => "project.put_back",
        TrashKind::Fact => "brain.put_back",
        TrashKind::Team => {
            pass_projects(conn, one.id, Lead::PutBack)?;
            crate::cycles::restore_team(tx, one.id)?;
            "team.put_back"
        }
        TrashKind::View => "view.put_back",
        TrashKind::OwnField => "own_field.put_back",
        TrashKind::Message => "message.put_back",
        TrashKind::DocsFolder => {
            crate::docs_folders::can_restore(conn, one.id)?;
            "docs_folder.put_back"
        }
        TrashKind::Page => "page.put_back",
        TrashKind::Canvas => "canvas.put_back",
        TrashKind::Note => "note.put_back",
        TrashKind::Chat => {
            conn.execute(
                "UPDATE chats SET restored_at=?1 WHERE id=?2 AND EXISTS
                 (SELECT 1 FROM chat_retention WHERE days IS NOT NULL)",
                (tx.now, one.id),
            )?;
            "chat.put_back"
        }
        TrashKind::Look => {
            crate::looks::comes_back(conn, one.id)?;
            "look.put_back"
        }
        TrashKind::Font => "font.put_back",
    };
    one.mark(tx, None)?;
    if let Some(issue) = one.issue {
        touch(tx, issue)?;
    }
    said.save(tx, kind)?;
    if one.kind == TrashKind::Team {
        crate::docs_folders::new_team(tx, None, Some(one.id))?;
    }
    if matches!(one.kind, TrashKind::Team | TrashKind::Automation) {
        crate::automations::after_restore(tx, Some(one))?;
    }

    // Whoever changed a group of labels meanwhile wasn't told of what is in the trash.
    let mut back = Vec::new();
    let mut team = one.team;
    match one.kind {
        TrashKind::Issue => {
            crate::pulls::issue_link_changed(tx, one.id)?;
            crate::canvas::filed::settle(tx, one.id)?;
            back.push(On::Issue(one.id));
        }
        TrashKind::Project => {
            back.push(On::Project(one.id));
            for issue in issues_in(conn, one.id, Some(one.id))? {
                conn.execute(
                    "UPDATE issues SET trashed_at = NULL, trashed_with = NULL WHERE id = ?1",
                    [issue],
                )?;
                crate::pulls::issue_link_changed(tx, issue)?;
                went_along(one.id, issue).save(tx, "issue.put_back")?;
                crate::canvas::filed::settle(tx, issue)?;
                back.push(On::Issue(issue));
            }
        }
        TrashKind::Team => {
            crate::git_work::check_team_links(conn, one.id)?;
            crate::canvas::filed::settle_team(tx, one.id)?;
            team = Some(one.id);
            // The lead could have gone into the trash while every other
            // team was there too. Now there is somebody to take over.
            let leads = conn.prepare(
                "SELECT DISTINCT p.team_id FROM project_teams m JOIN projects p ON p.id=m.project_id
                 JOIN teams t ON t.id=p.team_id WHERE m.team_id=?1 AND t.trashed_at IS NOT NULL
                 AND p.emptied_at IS NULL")?
                .query_map([one.id], |r| r.get::<_,i64>(0))?
                .collect::<Result<Vec<_>,_>>()?;
            for lead in leads {
                pass_projects(conn, lead, Lead::Trash)?;
            }
            for (table, on) in [
                ("issues", On::Issue as fn(i64) -> On),
                ("projects", On::Project),
            ] {
                let sql =
                    format!("SELECT id FROM {table} WHERE team_id = ?1 AND trashed_at IS NULL");
                let mut statement = conn.prepare(&sql)?;
                let ids = statement
                    .query_map([one.id], |r| r.get(0))?
                    .collect::<Result<Vec<i64>, _>>()?;
                back.extend(ids.into_iter().map(on));
            }
        }
        _ => {}
    }
    if matches!(
        one.kind,
        TrashKind::View | TrashKind::Project | TrashKind::Team
    ) {
        crate::views_saved::check_names(conn)?;
    }
    crate::pages::resolve_links(conn, one.id, Some(one.kind))?;
    for on in back {
        one_of_each_group(conn, team.unwrap_or_default(), on)?;
    }
    Ok(())
}

// ---- Taking that back ----

/// Which thing an event of the trash is about.
fn thing_of(conn: &Connection, event: &Event) -> Result<Binned, CoreError> {
    let (name, _) = event.kind.split_once('.').unwrap_or_default();
    let kind = TrashKind::ALL
        .into_iter()
        .find(|kind| in_events(*kind) == name)
        .unwrap_or(TrashKind::Issue);
    let id = match kind {
        TrashKind::Issue => event.issue,
        _ if event.kind.ends_with(".add") || event.kind.ends_with(".new") => {
            event.after[name].as_i64()
        }
        _ => event.before[name].as_i64(),
    };
    Binned::numbered(conn, kind, id.unwrap_or_default())
}

/// Ends the claim on an issue that an event has put back, before anything of that goes back.
/// Otherwise another status would end it, and its agent wouldn't hear of the trash.
pub(crate) fn let_go_first(tx: &Tx, event: &Event) -> Result<(), CoreError> {
    match event.issue {
        Some(issue) if event.kind == "issue.put_back" => {
            // This may take the filing back again. Check before ending even one claim.
            let first = original_step(tx.conn, event.id)?;
            let filed: bool = tx.conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM events WHERE step = ?1 AND kind = 'issue.create' AND issue_id = ?2)",
                params![first, issue], |r| r.get(0))?;
            if filed {
                as_it_was_filed(tx.conn, &thing_of(tx.conn, event)?, first)?;
            }
            end_in_the_trash(tx, issue)
        }
        _ => Ok(()),
    }
}

/// Puts back what an event of this step has put into the trash, or into the trash what it has
/// put back, with the same refusals. Gives back a sentence that says so, and what came about
/// since then that would go too. Whoever takes it back hasn't seen that.
pub(crate) fn turn_around(
    tx: &Tx,
    event: &Event,
    step: &[i64],
    back: bool,
) -> Result<(String, Vec<ChangedSince>), CoreError> {
    let one = thing_of(tx.conn, event)?;
    let name = begin(&one.name);
    let is_crew = one.kind == TrashKind::Crew;
    if back {
        let one = one.inside()?;
        if is_crew {
            return Ok((
                retired::bring_back_again(tx, &name, one.id, step)?,
                Vec::new(),
            ));
        }
        let mut over = Vec::new();
        take_out(tx, &one, &mut over)?;
        return Ok((format!("{name} is back."), over));
    }
    let one = one.outside(tx.conn)?;
    if is_crew {
        return retired::retire_again(tx, &name, one.id, event.id, step);
    }
    if event.kind == "issue.create" {
        as_it_was_filed(tx.conn, &one, step.first().copied())?;
    }
    if matches!(event.kind.as_str(), "comment.add" | "comment.put_back")
        && let Some(what) = comment_since(tx.conn, event.id)?
    {
        let on = crate::issues::issue_name(tx.conn, event.issue.unwrap_or_default())?;
        return Err(CoreError::Invalid(format!(
            "You can’t undo this, because the comment on {on} was {what} since. It stays, and so does \
             everything else that was added with it."
        )));
    }
    // Whoever has an issue by now stands in the question, and that claim is over already.
    nobody_works_there(tx.conn, std::slice::from_ref(&one), &[])?;
    let (more, went) = came_in_since(tx.conn, &one, step)?.unzip();
    if let Some(first) = added_in(tx.conn, &one, event)? {
        let batch = tx.call.filter(|call| call.op == "undo_since");
        let batch = batch.map(|call| call.step);
        unchanged_since_add(tx.conn, &one, first, batch, more.is_some())?;
    }
    put_in(tx, &one, Some(event))?;
    let went = went.unwrap_or_default();
    // Something new hasn't been there before.
    let again = match event.kind.as_str() {
        "issue.create" | "team.add" | "canvas.new" | "project.add" | "page.new" | "status.add"
        | "comment.add" | "link.add" | "attachment.add" => "",
        _ => " again",
    };
    Ok((
        format!("{name} is in Trash{again}.{went}"),
        Vec::from_iter(more),
    ))
}

/// Refuses to take back that an issue was filed once anything has happened to it: a line in
/// its history, or something that hangs on it. Nobody is asked here. The trash shows first what
/// goes along, and that is the way then.
///
/// Taking this very filing back, and that back again, isn't something that has happened to it.
fn as_it_was_filed(conn: &Connection, one: &Binned, first: Option<i64>) -> Result<(), CoreError> {
    let happened = changed_since_filing(conn, &[one.id], first)?;
    if !happened {
        return Ok(());
    }
    Err(CoreError::Invalid(format!(
        "You can’t undo creating {} because it’s changed. Move it to Trash instead. You’ll see \
         what else will move before you confirm.",
        one.name
    )))
}

/// What happened to a comment since a note or a design was added to its issue with it. `event`: the one
/// that wrote it or brought it back. The rule is that of a new issue: with somebody’s work in it, it
/// doesn’t go as a whole.
pub(crate) fn comment_since(conn: &Connection, event: i64) -> Result<Option<String>, CoreError> {
    let Some(first) = original_step(conn, event)? else {
        return Ok(None);
    };
    Ok(conn
        .prepare_cached(
            "SELECT CASE
                 WHEN EXISTS(SELECT 1 FROM events WHERE issue_id=c.issue_id AND kind='comment.body'
                     AND id>?2 AND after ->> 'comment'=c.id) THEN 'edited'
                 WHEN EXISTS(SELECT 1 FROM comments WHERE issue_id=c.issue_id AND answers=c.id
                     AND trashed_at IS NULL) THEN 'answered' END
             FROM events e JOIN comments c ON c.id=coalesce(e.after ->> 'comment',e.before ->> 'comment')
             WHERE e.id=?1 AND (SELECT op FROM events WHERE id=?2)='add_to_issue'",
        )?
        .query_row([event, first], |r| r.get(0))
        .optional()?
        .flatten())
}

/// History checks the whole step in one query, using the same rules as Undo.
pub(crate) fn changed_since_filing(
    conn: &Connection,
    issues: &impl serde::Serialize,
    first: Option<i64>,
) -> Result<bool, CoreError> {
    // A tie has a line in the history of both issues, and so has everything else that is
    // said on an issue. A part is only in its own, and what was removed for good or never had
    // a line is still in its table. A part filed in this step goes back with it.
    let sql = "WITH RECURSIVE back_and_forth(step) AS (
                   SELECT ?2 UNION
                   SELECT events.step FROM events JOIN back_and_forth
                       ON events.undoes = back_and_forth.step)
               SELECT EXISTS(SELECT 1 FROM json_each(?1) ids JOIN issues i ON i.id = ids.value
                 WHERE i.trashed_at IS NOT NULL
                   OR EXISTS(SELECT 1 FROM events WHERE issue_id = i.id AND id > ?2
                       AND (step IS NULL OR step NOT IN (SELECT step FROM back_and_forth)))
                   OR EXISTS(SELECT 1 FROM issues part WHERE parent_id = i.id
                       AND NOT EXISTS(SELECT 1 FROM events WHERE step = ?2
                           AND kind = 'issue.create' AND issue_id = part.id))
                   OR EXISTS(SELECT 1 FROM claims WHERE issue_id = i.id)
                   OR EXISTS(SELECT 1 FROM comments c WHERE c.issue_id = i.id
                       AND NOT EXISTS(SELECT 1 FROM events e WHERE e.step = ?2
                           AND e.kind = 'comment.add' AND e.after ->> 'comment' = c.id))
                   OR EXISTS(SELECT 1 FROM handoffs WHERE issue_id = i.id)
                   OR EXISTS(SELECT 1 FROM asks WHERE issue_id = i.id))";
    Ok(conn
        .prepare_cached(sql)?
        .query_row(params![serde_json::to_string(issues)?, first], |r| r.get(0))?)
}

/// Find the creation even on a second Undo after Redo. A manual restore has its own
/// rules, including the question about anything that came into a project since.
fn added_in(conn: &Connection, one: &Binned, event: &Event) -> Result<Option<i64>, CoreError> {
    let kind = match one.kind {
        TrashKind::Status => "status.add",
        TrashKind::Comment => "comment.add",
        TrashKind::Project => "project.add",
        TrashKind::Team => "team.add",
        TrashKind::Page => "page.new",
        TrashKind::File => "attachment.add",
        TrashKind::Link => "link.add",
        _ => return Ok(None),
    };
    let first = original_step(conn, event.id)?;
    Ok(conn.query_row(
        "SELECT step FROM events WHERE step=?1 AND kind=?2 AND after ->> ?3=?4
         AND op IN ('comment','say','add_project','add_team','add_team_like','add_status','new_page','duplicate_page','attach','attach_printed','attach_to_page','add_link')",
        params![first,kind,in_events(one.kind),one.id], |r| r.get(0)
    ).optional()?)
}

fn unchanged_since_add(
    conn: &Connection,
    one: &Binned,
    first: i64,
    batch: Option<i64>,
    more: bool,
) -> Result<(), CoreError> {
    // A later edit counts even if somebody has since put the old value back. Undoing
    // and redoing this creation is an exception, and so is what `batch`, which takes back all
    // that an agent did, has taken back with it: a comment goes together with the correction
    // that its author made. References without a history
    // line on the item itself (including replies and proof) count too.
    let used = match one.kind {
        TrashKind::Comment => "EXISTS(SELECT 1 FROM comments WHERE answers=?1)
            OR EXISTS(SELECT 1 FROM brain WHERE from_comment=?1)
            OR EXISTS(SELECT 1 FROM reactions WHERE comment_id=?1)
            OR EXISTS(SELECT 1 FROM votes WHERE opinions ->> '$.source.room.post.comment'=?1)",
        TrashKind::File => "EXISTS(SELECT 1 FROM comments WHERE attachment_id=?1)
            OR EXISTS(SELECT 1 FROM done_means WHERE attachment_id=?1)
            OR EXISTS(SELECT 1 FROM page_files f WHERE f.attachment_id=?1 AND (
                f.page_id IS NOT (SELECT after ->> 'page' FROM events WHERE id=?2)
                OR EXISTS(SELECT 1 FROM later WHERE kind='page.version' AND after ->> 'page'=f.page_id)))
            OR EXISTS(SELECT 1 FROM attachment_versions WHERE attachment_id=?1 AND version>1)",
        TrashKind::Page => "EXISTS(SELECT 1 FROM pages WHERE parent_id IN made AND id NOT IN made)
            OR EXISTS(SELECT 1 FROM notes WHERE pin_kind='page' AND pin_ref IN made)
            OR EXISTS(SELECT 1 FROM page_links WHERE to_page IN made AND page_id NOT IN made)
            OR EXISTS(SELECT 1 FROM text_page_links WHERE to_page IN made)
            OR EXISTS(SELECT 1 FROM votes WHERE opinions ->> '$.source.page.id' IN made)
            OR EXISTS(SELECT 1 FROM later WHERE after ->> 'page' IN made OR before ->> 'page' IN made
                OR (kind='page.move' AND (before ->> 'parent' IN made OR after ->> 'parent' IN made)))",
        TrashKind::Project => "EXISTS(SELECT 1 FROM issues WHERE project_id=?1)
            OR EXISTS(SELECT 1 FROM pages WHERE project_id=?1)
            OR EXISTS(SELECT 1 FROM docs_folders WHERE project_id=?1)
            OR EXISTS(SELECT 1 FROM project_teams WHERE project_id=?1)
            OR EXISTS(SELECT 1 FROM project_links WHERE first_id=?1 OR then_id=?1)
            OR EXISTS(SELECT 1 FROM initiative_projects WHERE project=?1)
            OR EXISTS(SELECT 1 FROM chats WHERE lead_project=?1)
            OR EXISTS(SELECT 1 FROM who_checks WHERE project_id=?1)
            OR EXISTS(SELECT 1 FROM teams t, json_each(t.reviewers,'$.rules') r
                WHERE r.value ->> '$.project'=?1)
            OR EXISTS(SELECT 1 FROM later WHERE kind='owner.chat_context'
                AND (after ->> 'key' GLOB 'chat-context.*.project.' || ?1
                    OR after ->> 'key' GLOB 'chat-context.*.project.' || ?1 || '.*'))
            OR EXISTS(SELECT 1 FROM later WHERE before ->> '$.fields.project'=?1 OR after ->> '$.fields.project'=?1)",
        TrashKind::Team => "EXISTS(SELECT 1 FROM issues WHERE team_id=?1)
            OR EXISTS(SELECT 1 FROM projects WHERE team_id=?1)
            OR EXISTS(SELECT 1 FROM project_teams WHERE team_id=?1)
            OR EXISTS(SELECT 1 FROM crew_teams WHERE team_id=?1)
            OR EXISTS(SELECT 1 FROM cycles WHERE team_id=?1)
            OR EXISTS(SELECT 1 FROM later WHERE kind='owner.chat_context'
                AND after ->> 'key' GLOB 'chat-context.*.team.' || ?1)
            OR EXISTS(SELECT 1 FROM later WHERE kind GLOB 'status.*'
                AND after ->> 'status' IN (SELECT id FROM statuses WHERE team_id=?1))",
        // Issues are looked at by `can_trash_status`.
        TrashKind::Status => "EXISTS(SELECT 1 FROM automations a WHERE a.trashed_at IS NULL
            AND (a.body ->> '$.when.becomes'=?1 OR EXISTS(SELECT 1 FROM json_each(a.body,'$.then') t
                WHERE t.value ->> '$.set.field'='status' AND t.value ->> '$.set.to'=?1)))",
        _ => "0",
    };
    let sql = format!(
        "WITH RECURSIVE chain(step) AS (SELECT ?2 UNION SELECT e.step FROM events e JOIN chain ON e.undoes=chain.step),
         batches(step) AS (SELECT step FROM chain UNION SELECT ?4 WHERE ?4 IS NOT NULL),
         undone(step) AS (SELECT step FROM batches UNION SELECT e.undoes FROM events e JOIN batches ON e.step=batches.step
             WHERE e.op='undo_since' AND e.undoes IS NOT NULL),
         made(id) AS (SELECT after ->> 'page' FROM events WHERE step=?2 AND kind='page.new'),
         later AS (SELECT kind,before,after FROM events WHERE id>?2 AND (step IS NULL OR step NOT IN (SELECT step FROM undone)))
         SELECT EXISTS(SELECT 1 FROM later WHERE (after ->> ?3=?1 OR before ->> ?3=?1)
             AND (?3 IN ('project','team') OR kind GLOB ?3 || '.*')) OR {used}"
    );
    if more
        || conn.query_row(
            &sql,
            params![one.id, first, in_events(one.kind), batch],
            |r| r.get::<_, bool>(0),
        )?
    {
        return Err(CoreError::Invalid(format!(
            "You can’t undo adding {} because someone has since changed or used it. Review it before moving it to Trash.",
            one.name
        )));
    }
    Ok(())
}

/// Check the entire step before reversing any of it. Otherwise putting a child
/// back in Trash would itself look like later work on its parent.
pub(crate) fn check_restored(conn: &Connection, step: &[i64]) -> Result<(), CoreError> {
    let Some(newest) = step.iter().max() else {
        return Ok(());
    };
    // Whoever does a move to Trash again wants it there, as without the undo in between.
    // A batch can hold both, so each event is asked where it comes from.
    let mut restored = Vec::new();
    for event in step {
        let first = original_step(conn, *event)?;
        if conn
            .prepare_cached("SELECT 1 FROM events WHERE id=?1 AND op='put_back'")?
            .exists([first])?
        {
            restored.push(*event);
        }
    }
    if restored.is_empty() {
        return Ok(());
    }
    // Undoing this restore and redoing it isn't later work. Nothing else came in between,
    // or that undo would have been refused.
    let since = last_of(conn, *newest)?;
    // Any number of things can come back in one step, and not all of them belong together.
    let changed = conn
        .prepare_cached(
            "WITH RECURSIVE back AS (SELECT e.* FROM json_each(?1) one JOIN events e ON e.id=one.value),
             issues_back(id) AS (
                SELECT issue_id FROM back WHERE kind='issue.put_back'
                INTERSECT SELECT issue_id FROM back WHERE kind='comment.put_back'),
             pages_back(id) AS (
                SELECT before ->> 'page' FROM back WHERE kind='page.put_back'
                    AND (SELECT count(*) FROM back WHERE kind='page.put_back')>1
                UNION SELECT p.id FROM pages p JOIN pages_back b ON p.parent_id=b.id)
             SELECT 1 FROM events WHERE id>?2 AND (
                issue_id IN issues_back
                OR before ->> 'page' IN pages_back OR after ->> 'page' IN pages_back
                OR (kind GLOB 'link.*' AND before ->> 'link' IN
                    (SELECT before ->> 'link' FROM back WHERE kind='link.put_back')))",
        )?
        .exists(params![serde_json::to_string(&restored)?, since])?;
    if changed {
        return Err(CoreError::Invalid(
            "Someone changed a restored item. Review it before moving it to Trash.".into(),
        ));
    }
    Ok(())
}
