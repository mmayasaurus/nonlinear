//! Putting things into the trash and back. What is there shows nowhere else, and nothing of
//! it is gone.
//!
//! Only the thing itself is marked. What is on it or in it can't be seen without it, so
//! that comes and goes along. A project is another matter: an issue can be without one, so
//! each of its issues is marked too, with the project that it went along with.

use std::cmp::Reverse;
use std::collections::HashSet;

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
use crate::undo_rules::events_of_step;
use crate::{
    Actor, ChangedSince, CoreError, Ctx, HeldIssue, Ms, Store, ToTrash, TrashId, TrashKind, Tx,
    brain, given_back, retired,
};

impl Store {
    /// Puts something into the trash. Owner only, as everything here.
    ///
    /// An issue that somebody works on doesn't go there like this, and neither does a project
    /// or a team with one: the refusal names everybody. A crew member is retired: its work ends
    /// as if it had let go, and its key stops working at once.
    pub fn trash(&self, ctx: &Ctx, kind: TrashKind, id: &str) -> Result<(), CoreError> {
        let one = ToTrash {
            kind,
            id: id.into(),
            held_by: None,
        };
        self.trash_all(ctx, &[one]).map(drop)
    }

    /// The same for several things, all of them or none, as one step. An issue also goes if
    /// somebody has it, as long as that is who `held_by` names: the claim ends then. Gives back
    /// the numbers of the events that can be taken back.
    pub fn trash_all(&self, ctx: &Ctx, these: &[ToTrash]) -> Result<Vec<i64>, CoreError> {
        may_use_it(ctx)?;
        changed_at_once(these.len())?;
        self.write(ctx, "trash", &these, |tx| {
            let since = newest_event(tx.conn)?;
            let (mut found, mut agreed) = (Vec::new(), Vec::new());
            for one in these {
                let it = Binned::find(tx.conn, one.kind, &one.id)?;
                if let (TrashKind::Issue, Some(name)) = (one.kind, &one.held_by) {
                    agreed.push((it.id, name.as_str()));
                }
                found.push(it);
            }
            let mut found = each_once(found)
                .into_iter()
                .map(|one| one.outside(tx.conn))
                .collect::<Result<Vec<_>, _>>()?;
            // What is on something goes before it, or it couldn't come back before it.
            found.sort_by_key(|one| Reverse(holds(one.kind)));
            // Before anything is written, so that everybody is named.
            nobody_works_there(tx.conn, &found, &agreed)?;
            for one in &found {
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

    /// The same for several things, all of them or none, as one step. Gives back the numbers
    /// of the events that can be taken back.
    pub fn put_all_back(&self, ctx: &Ctx, these: &[TrashId]) -> Result<Vec<i64>, CoreError> {
        may_use_it(ctx)?;
        changed_at_once(these.len())?;
        self.write(ctx, "put_back", &these, |tx| {
            let since = newest_event(tx.conn)?;
            let find = |one: &TrashId| Binned::find(tx.conn, one.kind, &one.id);
            let mut found = each_once(these.iter().map(find).collect::<Result<_, _>>()?);
            found.sort_by_key(|one| holds(one.kind));
            let projects: Vec<i64> = found
                .iter()
                .filter(|one| one.kind == TrashKind::Project)
                .map(|one| one.id)
                .collect();
            // An issue that went along with its project comes back with that.
            found.retain(|one| !one.with.is_some_and(|with| projects.contains(&with)));
            for one in found {
                take_out(tx, &one.inside()?)?;
            }
            events_of_step(tx.conn, since)
        })
    }
}

/// Each of these only once, whatever it was called.
fn each_once(mut these: Vec<Binned>) -> Vec<Binned> {
    let mut seen = HashSet::new();
    these.retain(|one| seen.insert((one.kind, one.id)));
    these
}

/// A place in an order in which everything comes before what is in it or on it.
fn holds(kind: TrashKind) -> usize {
    match kind {
        TrashKind::Team => 0,
        TrashKind::Project => 1,
        TrashKind::Issue => 2,
        _ => 3,
    }
}

pub(crate) fn may_use_it(ctx: &Ctx) -> Result<(), CoreError> {
    // Checked here because a repeated request never reaches the change.
    if ctx.actor == Actor::Owner {
        return Ok(());
    }
    Err(CoreError::Forbidden(
        "Only the owner uses the trash. Leave a comment if something should go there or come \
         back."
            .into(),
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
    /// Since when it is in the trash.
    pub since: Option<Ms>,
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
        TrashKind::Label => ["label", "labels", "label"],
        TrashKind::Fact => ["brain", "brain", "fact"],
        TrashKind::Crew => ["crew", "crew", "crew member"],
        TrashKind::Team => ["team", "teams", "team"],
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
            TrashKind::Label => "name, NULL, NULL, team_id, NULL, emptied_at",
            TrashKind::Fact => "'', NULL, project_id, team_id, NULL, emptied_at",
            TrashKind::Crew => "name, NULL, NULL, NULL, NULL, NULL",
            TrashKind::Team => "prefix, NULL, NULL, NULL, NULL, emptied_at",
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
                since: trashed,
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
                    TrashKind::Label => format!("the label \"{name}\""),
                    TrashKind::Crew => format!("\"{name}\""),
                    TrashKind::Team => format!("the team {name}"),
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
        CoreError::NotFound(format!("{what} was removed for good."))
    }

    /// What it is on or in, however far up, if that is in the trash.
    fn lies_in(&self, conn: &Connection) -> Result<Option<Binned>, CoreError> {
        for (kind, id) in [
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
                    "{} is in the trash, and {} went there with it.",
                    begin(&above.name),
                    self.name
                ))),
            },
            (Place::Nowhere, _) => Err(self.removed()),
            (Place::Inside, TrashKind::Crew) => Err(CoreError::Invalid(format!(
                "{} is retired already.",
                begin(&self.name)
            ))),
            (Place::Inside, _) => Err(CoreError::Invalid(format!(
                "{} is in the trash already.",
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
                "{} isn't in the trash, so nothing changed.",
                begin(&self.name)
            ))),
        }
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
        tx.conn.execute(&sql, params![since, self.id])?;
        Ok(())
    }
}

// ---- In ----

/// Refuses all of it if somebody works on any of it. `agreed` has the issues whose claim may
/// end, by their numbers, each with the name of who has it.
fn nobody_works_there(
    conn: &Connection,
    these: &[Binned],
    agreed: &[(i64, &str)],
) -> Result<(), CoreError> {
    let mut held = Vec::new();
    let mut what = Vec::new();
    for one in these {
        // Whoever is retired lets go of what it has.
        let mut there = match one.kind {
            TrashKind::Crew => Vec::new(),
            _ => holding(conn, one.kind, one.id)?,
        };
        if one.kind == TrashKind::Issue {
            there.retain(|held| !agreed.contains(&(one.id, &held.crew)));
        }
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
    Err(CoreError::Held {
        message: held_words(&what, &held),
        held,
    })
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
        "{} can't go to the trash now: {all}. {instead} Nothing was changed.",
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
        TrashKind::Crew => return retired::retire(tx, one.id),
        TrashKind::Fact => return brain::trash(tx, None, one.id),
        TrashKind::Project => {
            one.mark(tx, Some(tx.now))?;
            one.said().save(tx, "project.trash")?;
            for issue in issues_in(tx.conn, one.id, None)? {
                tx.conn.execute(
                    "UPDATE issues SET trashed_at = ?1, trashed_with = ?2 WHERE id = ?3",
                    params![tx.now, one.id, issue],
                )?;
                went_along(one.id, issue).save(tx, "issue.trash")?;
            }
            return Ok(());
        }
        TrashKind::Team => pass_projects(tx.conn, one.id, Lead::Trash)?,
        TrashKind::Issue
        | TrashKind::Comment
        | TrashKind::Link
        | TrashKind::File
        | TrashKind::Label => {}
    }
    if one.kind == TrashKind::Issue {
        end_in_the_trash(tx, one.id)?;
    }
    one.mark(tx, Some(tx.now))?;
    if let Some(issue) = one.issue {
        touch(tx, issue)?;
    }
    let kind = match one.kind {
        TrashKind::Issue => "issue.trash",
        TrashKind::Comment => "comment.trash",
        TrashKind::Link => "link.trash",
        TrashKind::File => "attachment.trash",
        TrashKind::Label => "label.trash",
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
pub(crate) fn take_out(tx: &Tx, one: &Binned) -> Result<(), CoreError> {
    let conn = tx.conn;
    let (name, went_with) = (begin(&one.name), one.went_with());
    if let Some(project) = went_with {
        let project = Binned::numbered(conn, TrashKind::Project, project)?;
        return Err(CoreError::Invalid(format!(
            "{name} went to the trash with {}. Put that back, and all of it comes back.",
            project.name
        )));
    }
    if let Some(above) = one.lies_in(conn)? {
        return Err(CoreError::Invalid(format!(
            "{} is in the trash, so {} can't come back alone. Put that back first.",
            begin(&above.name),
            one.name
        )));
    }
    let mut said = one.said();
    let kind = match one.kind {
        TrashKind::Crew => return retired::bring_back(tx, one.id),
        TrashKind::Label => {
            said = comes_back(tx, one.id, said)?;
            "label.put_back"
        }
        TrashKind::Issue => "issue.put_back",
        TrashKind::Comment => "comment.put_back",
        TrashKind::Link => "link.put_back",
        TrashKind::File => "attachment.put_back",
        TrashKind::Project => "project.put_back",
        TrashKind::Fact => "brain.put_back",
        TrashKind::Team => {
            pass_projects(conn, one.id, Lead::PutBack)?;
            "team.put_back"
        }
    };
    one.mark(tx, None)?;
    if let Some(issue) = one.issue {
        touch(tx, issue)?;
    }
    said.save(tx, kind)?;

    // Whoever changed a group of labels meanwhile wasn't told of what is in the trash.
    let mut back = Vec::new();
    let mut team = one.team;
    match one.kind {
        TrashKind::Issue => back.push(On::Issue(one.id)),
        TrashKind::Project => {
            back.push(On::Project(one.id));
            for issue in issues_in(conn, one.id, Some(one.id))? {
                conn.execute(
                    "UPDATE issues SET trashed_at = NULL, trashed_with = NULL WHERE id = ?1",
                    [issue],
                )?;
                went_along(one.id, issue).save(tx, "issue.put_back")?;
                back.push(On::Issue(issue));
            }
        }
        TrashKind::Team => {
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
        _ => event.before[name].as_i64(),
    };
    Binned::numbered(conn, kind, id.unwrap_or_default())
}

/// Ends the claim on an issue that an event has put back, before anything of that goes back.
/// Otherwise another status would end it, and its agent wouldn't hear of the trash.
pub(crate) fn let_go_first(tx: &Tx, event: &Event) -> Result<(), CoreError> {
    match event.issue {
        Some(issue) if event.kind == "issue.put_back" => end_in_the_trash(tx, issue),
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
        take_out(tx, &one)?;
        return Ok((format!("{name} is back."), Vec::new()));
    }
    let one = one.outside(tx.conn)?;
    if is_crew {
        return retired::retire_again(tx, &name, one.id, event.id, step);
    }
    // Whoever has an issue by now stands in the question, and that claim is over already.
    nobody_works_there(tx.conn, std::slice::from_ref(&one), &[])?;
    let (more, went) = came_in_since(tx.conn, &one, step)?.unzip();
    put_in(tx, &one, Some(event))?;
    let went = went.unwrap_or_default();
    Ok((
        format!("{name} is in the trash again.{went}"),
        Vec::from_iter(more),
    ))
}
