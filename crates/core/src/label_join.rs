//! Joining two labels into one. Everything that has the first gets the second, and the first
//! goes into the trash with nothing on it.
//!
//! It is one step. The history has a line for the two labels, one for each issue and project
//! that changed, and one for the label that went. Taking any of them back takes back all of it,
//! each issue and project by itself: so what somebody changed on one of them since is seen, as
//! with any other change to labels.

use std::collections::BTreeSet;

use nonlinear_wire::hex;
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::edit_events::Said;
use crate::edit_forms::{Diff, object};
use crate::edit_rules::Kind;
use crate::history::label_names;
use crate::issues::{is_there, touch};
use crate::label_names::{OWNER_CHECKS, in_group, own_look};
use crate::labels::{Labels, On, note_swap, put_on, shown_now, take_off};
use crate::store::newest_event;
use crate::things::{Thing, begin};
use crate::trash::{Binned, put_in};
use crate::undo::Event;
use crate::undo_rules::{events_of_step, last_about, original_step};
use crate::{Actor, ChangedSince, CoreError, Ctx, Field, Joining, Store, TrashKind, Tx, What};

impl Store {
    /// What joining the label `from` into the label `into` would do, for whoever is about to
    /// ask for it.
    pub fn before_join(&self, from: i64, into: i64) -> Result<Joining, CoreError> {
        self.read(|conn| Ok(Plan::of(conn, from, into)?.joining()))
    }

    /// Joins the label `from` into the label `into`: every issue and project with the first
    /// has the second afterwards, those in the trash too, and the first is in the trash. Gives
    /// back the numbers of the events that can be taken back. Owner only.
    ///
    /// Where the second is in a group that allows one label at most, it takes the place of
    /// another one of that group. `seen` is the mark of what the owner was shown beforehand.
    /// If what would lose which label is another list by now, nothing happens, and the
    /// refusal gives the numbers and the mark of that.
    pub fn join_labels(
        &self,
        ctx: &Ctx,
        from: i64,
        into: i64,
        seen: Option<&str>,
    ) -> Result<Vec<i64>, CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner joins labels. Leave a comment on an issue if two of them mean \
                 the same."
                    .into(),
            ));
        }
        self.write(ctx, "join_labels", &(from, into, seen), |tx| {
            let since = newest_event(tx.conn)?;
            let plan = Plan::of(tx.conn, from, into)?;
            let now = plan.joining();
            // A number says too little: as many can lose a label, and others than were shown.
            let knows = seen == Some(now.mark.as_str());
            if now.lose_issues + now.lose_projects > 0 && !knows {
                let (issues, projects) = (now.lose_issues, now.lose_projects);
                return Err(CoreError::Changed {
                    what: plan.into.called,
                    field: Field::Labels,
                    now: json!({ "issues": issues, "projects": projects, "mark": now.mark }),
                    asked: None,
                });
            }
            // The one that goes stands before, and the one that everything has instead after.
            let done = json!({ "into": into, "issues": now.issues, "projects": now.projects });
            tx.event(JOIN, None, json!({ "label": from }), done)?;
            plan.apply(tx)?;
            let gone = Binned::numbered(tx.conn, TrashKind::Label, from)?.outside(tx.conn)?;
            put_in(tx, &gone, None)?;
            events_of_step(tx.conn, since)
        })
    }
}

/// The line of the history that says which two labels were joined.
const JOIN: &str = "label.join";
/// And the one that says that taking it back made them two again.
const APART: &str = "label.unjoin";

/// Whether an event of this kind says that two labels were joined, or parted again.
pub(crate) fn is_of_a_join(kind: &str) -> bool {
    [JOIN, APART].contains(&kind)
}

/// A label that isn't in the trash.
struct Known {
    id: i64,
    team: Option<i64>,
    group: Option<String>,
    name: String,
    /// What a sentence calls it.
    called: String,
}

/// As in other refusals, refer to a label from outside by number.
fn written(
    conn: &Connection,
    id: i64,
    group: Option<&str>,
    name: &str,
) -> Result<String, CoreError> {
    if crate::imported::from_outside(conn, "label", id)? {
        Ok(format!("number {id}"))
    } else {
        Ok(format!("\"{}\"", in_group(group, name)))
    }
}

impl Known {
    fn find(conn: &Connection, id: i64) -> Result<Known, CoreError> {
        // Refuses one in the trash, in the words that every edit has for that.
        let thing = Thing::find(conn, &What::Label(id))?;
        let sql = "SELECT grp, name FROM labels WHERE id = ?1";
        let (group, name) = conn.query_row(sql, [id], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(Known {
            id,
            team: thing.team,
            group,
            name,
            called: thing.name,
        })
    }

    fn is_own_look(&self) -> bool {
        own_look(self.group.as_deref(), &self.name)
    }
}

/// Something that has the first label, and what joining does to it.
struct Wearer {
    on: On,
    /// It gets the second one. Not if it has that already.
    gets: bool,
    /// What comes off: the first, and what the second can't stand beside.
    off: Vec<i64>,
}

impl Wearer {
    fn change(&self, tx: &Tx, into: i64) -> Result<(), CoreError> {
        for label in &self.off {
            take_off(tx.conn, self.on, *label)?;
        }
        if self.gets {
            put_on(tx.conn, self.on, into)?;
        }
        let on: &[i64] = if self.gets { &[into] } else { &[] };
        said_of(tx, self.on, on, &self.off)
    }
}

/// Says in the history which labels came on and off something, as an edit of them does.
fn said_of(tx: &Tx, on: On, came: &[i64], went: &[i64]) -> Result<(), CoreError> {
    match on {
        On::Issue(id) => {
            touch(tx, id)?;
            note_swap(Said::of_issue(id), came, went).save(tx, "issue.label")
        }
        On::Project(id) => {
            note_swap(Said::of("project", id), came, went).save(tx, "project.labels")
        }
    }
}

/// All that joining two labels does, before any of it is done.
struct Plan {
    from: i64,
    into: Known,
    wearers: Vec<Wearer>,
}

impl Plan {
    fn of(conn: &Connection, from: i64, into: i64) -> Result<Plan, CoreError> {
        let (from, into) = (Known::find(conn, from)?, Known::find(conn, into)?);
        let refuse = |why: String| Err(CoreError::Invalid(why));
        if from.id == into.id {
            return refuse("A label can't be joined with itself. Name two labels.".into());
        }
        if from.is_own_look() || into.is_own_look() {
            return refuse(format!(
                "The label \"{OWNER_CHECKS}\" means that you check the work in person, so it \
                 can't be joined with another one."
            ));
        }
        // Everything that has the first has to be able to have the second.
        let named = |l: &Known| written(conn, l.id, l.group.as_deref(), &l.name);
        let (first, second) = (named(&from)?, named(&into)?);
        match (from.team, into.team) {
            (_, None) => {}
            (Some(one), Some(other)) if one == other => {}
            (None, Some(_)) => {
                return refuse(format!(
                    "{} is a label for every team, and {second} is one team's own, \
                     so not every issue with the first can have the second. Join {second} \
                     into {first} instead.",
                    begin(&first)
                ));
            }
            (Some(_), Some(_)) => {
                return refuse(format!(
                    "{} and {second} are labels of two teams, so no issue can have \
                     both. Nothing was joined.",
                    begin(&first)
                ));
            }
        }
        let mut wearers = Vec::new();
        type Of = fn(i64) -> On;
        for (on, sql) in [
            (
                On::Issue as Of,
                "SELECT issue_id, team_id FROM issue_labels worn
                 JOIN issues ON issues.id = issue_id WHERE label_id = ?1 ORDER BY issue_id",
            ),
            (
                On::Project as Of,
                "SELECT project_id, team_id FROM project_labels worn
                 JOIN projects ON projects.id = project_id WHERE label_id = ?1
                 ORDER BY project_id",
            ),
        ] {
            let mut statement = conn.prepare(sql)?;
            let found = statement.query_map([from.id], |r| Ok((r.get(0)?, r.get(1)?)))?;
            for one in found.collect::<Result<Vec<(i64, i64)>, _>>()? {
                let (id, team) = one;
                wearers.push(Wearer::of(conn, on(id), team, from.id, into.id)?);
            }
        }
        Ok(Plan {
            from: from.id,
            into,
            wearers,
        })
    }

    fn apply(&self, tx: &Tx) -> Result<(), CoreError> {
        for wearer in &self.wearers {
            wearer.change(tx, self.into.id)?;
        }
        Ok(())
    }

    fn joining(&self) -> Joining {
        let count = |issues: bool, which: &dyn Fn(&Wearer) -> bool| {
            let of_kind = |wearer: &&Wearer| matches!(wearer.on, On::Issue(_)) == issues;
            let these = self.wearers.iter().filter(of_kind);
            these.filter(|wearer| which(wearer)).count() as u64
        };
        let gets = |wearer: &Wearer| wearer.gets;
        let loses = |wearer: &Wearer| wearer.off.len() > 1;
        Joining {
            issues: count(true, &gets),
            projects: count(false, &gets),
            lose_issues: count(true, &loses),
            lose_projects: count(false, &loses),
            mark: self.mark(false),
        }
    }

    /// A short mark of what would lose which label: each such issue and project with the
    /// labels that come off it. For these two labels only.
    /// On a repeat join, the question covers everyone, even beyond the names shown.
    fn mark(&self, everyone: bool) -> String {
        let losing = self
            .wearers
            .iter()
            .filter(|wearer| everyone || wearer.off.len() > 1);
        let one = |wearer: &Wearer| {
            let (is_issue, id) = match wearer.on {
                On::Issue(id) => (true, id),
                On::Project(id) => (false, id),
            };
            let mut off = wearer.off.clone();
            off.sort_unstable();
            if everyone {
                json!([is_issue, id, off, wearer.gets]).to_string()
            } else {
                json!([is_issue, id, off]).to_string()
            }
        };
        let mut all: Vec<String> = losing.map(one).collect();
        all.sort_unstable();
        let said = json!([self.from, self.into.id, all]).to_string();
        hex(&Sha256::digest(said)[..8])
    }
}

impl Wearer {
    /// What putting the second label on and taking the first off comes to here, by the rules
    /// of the team that this is in. One in the trash goes by them too: it would not come out
    /// of there with two labels of a group that allows one.
    fn of(conn: &Connection, on: On, team: i64, from: i64, into: i64) -> Result<Wearer, CoreError> {
        let labels = Labels::on(conn, on, team)?;
        let gets = !labels.worn.iter().any(|worn| worn.id == into);
        let diff = Diff {
            add: vec![json!(into)],
            remove: vec![json!(from)],
        };
        let off = labels.asked(&diff)?.off;
        Ok(Wearer { on, gets, off })
    }
}

// ---- Taking it back ----

/// What had its labels changed by an event.
fn wearer_of(event: &Event) -> Option<On> {
    match event.kind.as_str() {
        "issue.label" => event.issue.map(On::Issue),
        "project.labels" => event.after["project"].as_i64().map(On::Project),
        _ => None,
    }
}

/// The kind of thing whose labels an event of this kind changes, if it does that.
pub(crate) fn wears(kind: &str) -> Option<Kind> {
    match kind {
        "issue.label" => Some(Kind::Issue),
        "project.labels" => Some(Kind::Project),
        _ => None,
    }
}

/// Whether what an event changed the labels of is in the trash by now, by itself or with its
/// project or its team. No edit reaches it there.
pub(crate) fn lies_in_the_trash(conn: &Connection, event: &Event) -> Result<bool, CoreError> {
    Ok(match wearer_of(event) {
        Some(On::Issue(id)) => !is_there(conn, id)?,
        Some(On::Project(id)) => {
            let sql = "SELECT coalesce(projects.trashed_at, teams.trashed_at) IS NOT NULL
                       FROM projects JOIN teams ON teams.id = team_id WHERE projects.id = ?1";
            conn.query_row(sql, [id], |r| r.get(0))?
        }
        None => false,
    })
}

/// A refusal for one of the many things that a join changed, with the name of that thing
/// before it. Without it nobody could tell which one stands in the way. `event` is what
/// changed its labels.
pub(crate) fn held_up_by(conn: &Connection, event: &Event, why: CoreError) -> CoreError {
    let CoreError::Invalid(words) = &why else {
        return why;
    };
    let Some(on) = wearer_of(event) else {
        return why;
    };
    let what = match on.called(conn) {
        Ok(name) => begin(&name),
        Err(error) => return error,
    };
    if let On::Issue(issue) = on {
        // An issue can have changed teams since the join. Find the label
        // it would get back by its number, even in its former team.
        let sql = "SELECT labels.id, teams.prefix FROM labels
                   JOIN teams ON teams.id = labels.team_id
                   WHERE labels.id IN (SELECT value FROM json_each(?1))
                     AND labels.team_id <> (SELECT team_id FROM issues WHERE id = ?2)
                     AND labels.emptied_at IS NULL ORDER BY labels.id LIMIT 1";
        let add = &event.before["fields"]["labels"]["add"];
        let label = conn
            .query_row(sql, params![add.to_string(), issue], |r| {
                Ok((r.get(0)?, r.get::<_, String>(1)?))
            })
            .optional();
        match label {
            Ok(Some((id, team))) => {
                let name = match Binned::numbered(conn, TrashKind::Label, id) {
                    Ok(label) => label.name,
                    Err(error) => return error,
                };
                return CoreError::Invalid(format!(
                    "{what} can't have {name}. Move the issue back to {team} first."
                ));
            }
            Err(error) => return error.into(),
            Ok(None) => {}
        }
    }
    CoreError::Invalid(format!(
        "{what} can't have its labels as they were. {words}"
    ))
}

/// Gives something in the trash the labels again that an event of a join took off it, and
/// takes off what that put on. No edit reaches it there, and still this goes by the rules of
/// one: what its team knows, and what its groups allow. Somebody may have changed its labels
/// before it went there. If another label has to go for that, whoever takes it back has to
/// see it first, and it comes back as a question.
pub(crate) fn worn_again(tx: &Tx, event: &Event) -> Result<Option<ChangedSince>, CoreError> {
    let Some(on) = wearer_of(event) else {
        return Ok(None);
    };
    let back: Diff = object(&event.before["fields"]["labels"]).unwrap_or_default();
    let (sql, id) = match on {
        On::Issue(id) => ("SELECT team_id FROM issues WHERE id = ?1", id),
        On::Project(id) => ("SELECT team_id FROM projects WHERE id = ?1", id),
    };
    let team = tx.conn.query_row(sql, [id], |r| r.get(0))?;
    let mut labels = Labels::on(tx.conn, on, team)?;
    let swap = labels.asked(&back)?;
    if swap.is_nothing() {
        return Ok(None);
    }
    let was = shown_now(tx.conn, on)?;
    let meant = |label: &i64| back.remove.contains(&json!(label));
    let all_fit = labels.all_come_on(&swap, &back);
    let loses_more = !swap.off.iter().all(meant);
    let came = labels.do_swap(tx, on, team, &swap)?;
    said_of(tx, on, &came, &swap.off)?;
    if all_fit && !loses_more {
        return Ok(None);
    }
    let what = on.called(tx.conn)?;
    let why = if all_fit {
        "It would lose another label, because a group allows only one."
    } else {
        "Some labels can't come back together. Their group allows only one, so only the last would come back."
    };
    Ok(Some(ChangedSince {
        also: Some(format!("{what} is in the trash. {why}")),
        what,
        field: Some(Field::Labels),
        called: Field::Labels.called().into(),
        now: label_names(tx.conn, &was)?,
        back: label_names(tx.conn, &shown_now(tx.conn, on)?)?,
        by: None,
        at: None,
    }))
}

/// Says in the history that two labels are two again, or one again, and gives back a
/// sentence that says so. `event` is the line that said the opposite, and `step` has all
/// events of its step.
///
/// Where they are joined again, whatever got the first label in between gets the second
/// instead. Whoever takes it back hasn't seen that, so it comes back as a question too.
pub(crate) fn turned_around(
    tx: &Tx,
    event: &Event,
    step: &[i64],
    over: &mut Vec<ChangedSince>,
) -> Result<(String, Option<String>), CoreError> {
    let (from, into) = (&event.before["label"], &event.after["into"]);
    let name = |label: &Value| -> Result<String, CoreError> {
        let sql = "SELECT id, grp, name FROM labels WHERE id = ?1";
        let (id, group, name): (i64, Option<String>, String) =
            tx.conn.query_row(sql, [label.as_i64()], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })?;
        written(tx.conn, id, group.as_deref(), &name)
    };
    let (first, second) = (name(from)?, name(into)?);
    let (kind, mut so) = match event.kind.as_str() {
        JOIN => (
            APART,
            format!("{} and {second} are two labels again.", begin(&first)),
        ),
        _ => (
            JOIN,
            format!("{} is joined into {second} again.", begin(&first)),
        ),
    };
    tx.event(
        kind,
        None,
        json!({ "label": from }),
        json!({ "into": into }),
    )?;
    if kind == APART {
        return Ok((so, None));
    }
    // The old changes say who got the first label back, but only today's labels
    // say what has to change. Even something that had both may need the second now.
    let plan = Plan::of(
        tx.conn,
        from.as_i64().unwrap_or_default(),
        into.as_i64().unwrap_or_default(),
    )?;
    let mut statement = tx.conn.prepare(
        "SELECT issue_id, after ->> 'project' FROM events
         WHERE step = ?1 AND kind IN ('issue.label', 'project.labels')
         AND ?2 IN (SELECT value FROM json_each(after, '$.fields.labels.add'))",
    )?;
    let earlier = statement
        .query_map(params![step.first(), plan.from], |row| {
            Ok(match row.get(0)? {
                Some(id) => On::Issue(id),
                None => On::Project(row.get(1)?),
            })
        })?
        .collect::<Result<BTreeSet<_>, _>>()?;
    let mut later = Vec::new();
    for wearer in &plan.wearers {
        if !earlier.contains(&wearer.on) {
            later.push(wearer.on.called(tx.conn)?);
        }
        if wearer.off.len() > 1 {
            let what = wearer.on.called(tx.conn)?;
            let extra: Vec<_> = wearer.off.iter().filter(|id| **id != plan.from).collect();
            let lost = label_names(tx.conn, &json!(extra))?.unwrap_or_default();
            let mut any_outside = false;
            let mut safe = Vec::with_capacity(extra.len());
            for &&id in &extra {
                let (grp, name): (Option<String>, String) =
                    tx.conn
                        .query_row("SELECT grp, name FROM labels WHERE id = ?1", [id], |r| {
                            Ok((r.get(0)?, r.get(1)?))
                        })?;
                if crate::imported::from_outside(tx.conn, "label", id)? {
                    any_outside = true;
                    safe.push(format!("label number {id}"));
                } else {
                    safe.push(format!("\"{}\"", in_group(grp.as_deref(), &name)));
                }
            }
            let lost_in_sentence = if any_outside {
                safe.join(", ")
            } else {
                format!("\"{lost}\"")
            };
            over.push(ChangedSince {
                also: Some(format!(
                    "{what} would lose {lost_in_sentence} because its group allows only one label."
                )),
                what,
                field: Some(Field::Labels),
                called: Field::Labels.called().into(),
                now: Some(lost),
                back: Some(in_group(plan.into.group.as_deref(), &plan.into.name)),
                by: None,
                at: None,
            });
        }
    }
    let mark = Some(plan.mark(true));
    plan.apply(tx)?;
    if later.is_empty() {
        return Ok((so, mark));
    }
    let which = some_of(&later);
    so.push_str(&format!(
        " {which} got {first} since then, and {} {second} instead.",
        if later.len() == 1 { "has" } else { "have" }
    ));
    let since = ChangedSince {
        what: format!("the label {first}"),
        field: None,
        called: "contents".into(),
        also: Some(format!(
            "By now {which} {} the label {first} too. {} would have {second} instead.",
            if later.len() == 1 { "has" } else { "have" },
            if later.len() == 1 { "It" } else { "They" },
        )),
        now: Some(which),
        back: None,
        by: None,
        at: None,
    };
    over.push(since);
    Ok((so, mark))
}

/// A label can come out of the trash by hand while its join still holds. Only the
/// history says which joins hold. Work backwards through joins that share a label, even
/// when the owner asks to do one again. Then those that were made before it come first, as
/// they did the first time.
pub(crate) fn current_join(
    conn: &Connection,
    event: &Event,
    at: i64,
) -> Result<(i64, bool), CoreError> {
    let first = original_step(conn, event.id)?
        .ok_or_else(|| CoreError::Invalid("This join can't be found.".into()))?;
    let Some((latest, holds)) =
        last_about(conn, first, at, None)?.filter(|(_, holds)| *holds == (event.kind == JOIN))
    else {
        return Err(CoreError::Invalid(
            "This was taken back already, so nothing changed.".into(),
        ));
    };
    let from = event.before["label"].as_i64();
    let into = event.after["into"].as_i64();
    let label = |id: Option<i64>| -> Result<_, CoreError> {
        let sql = "SELECT grp, name, trashed_at IS NOT NULL, emptied_at IS NOT NULL, id
                   FROM labels WHERE id = ?1";
        let (group, name, trashed, gone, id): (Option<String>, String, bool, bool, i64) = conn
            .query_row(sql, [id], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
            })?;
        Ok((written(conn, id, group.as_deref(), &name)?, trashed, gone))
    };
    // A group that allows one label can cost an issue or project a third label.
    // A repeat can take off different labels. Order joins by when they were last applied.
    let mut later = conn.prepare(
        "SELECT step, before ->> 'label', after ->> 'into' FROM events
         WHERE kind = ?1 AND step > ?2
           AND (before ->> 'label' IN (?3, ?4) OR after ->> 'into' IN (?3, ?4)
             OR step IN (SELECT step FROM events, json_each(events.after, '$.fields.labels.remove')
                         WHERE events.id > ?2 AND kind IN ('issue.label', 'project.labels')
                           AND value IN (?3, ?4)))
         ORDER BY step DESC",
    )?;
    let mut rows = later.query(params![JOIN, latest, from, into])?;
    while let Some(row) = rows.next()? {
        let step = row.get(0)?;
        let Some(original) = original_step(conn, step)? else {
            continue;
        };
        if last_about(conn, original, at, None)? != Some((step, true)) {
            continue;
        }
        let taken = row.get(1)?;
        let (left, in_trash, left_gone) = label(taken)?;
        let kept = row.get(2)?;
        let (right, _, right_gone) = label(kept)?;
        let is_gone = left_gone || right_gone;
        // Joining again starts from today's labels. A join from before is only in the way if it
        // has taken one of the two. The same goes for one that put more into the first label.
        // And one that can never go back can't be asked to go first.
        let took_one = in_trash && [from, into].contains(&taken);
        if !holds && (is_gone || (original < first || kept == from) && !took_one) {
            continue;
        }
        if is_gone {
            return Err(CoreError::Invalid(
                "A later join used a label that was removed for good. Neither join can be taken back.".into(),
            ));
        }
        let next = if in_trash {
            "Take that back first, then this.".into()
        } else {
            format!("Put {left} in the trash again, then take that join back first.")
        };
        return Err(CoreError::Invalid(format!(
            "The label {left} was joined into {right} since then. {next}"
        )));
    }
    if holds {
        let (second, trashed, gone) = label(into)?;
        if gone {
            return Err(CoreError::Invalid(
                "The second label was removed for good. This join can't be taken back.".into(),
            ));
        }
        let (left, in_trash, _) = label(from)?;
        if !in_trash {
            return Err(CoreError::Invalid(format!(
                "Put the label {left} in the trash again, then take this join back."
            )));
        }
        if trashed {
            return Err(CoreError::Invalid(format!(
                "The label {second} is in the trash. Put it back first, then take this back."
            )));
        }
    }
    // An earlier line can be used again. Only the latest step knows who wore what then.
    Ok((latest, !holds))
}

/// A few of these by name, and how many more there are.
fn some_of(names: &[String]) -> String {
    const NAMED: usize = 10;
    let mut some = names
        .iter()
        .take(NAMED)
        .cloned()
        .collect::<Vec<_>>()
        .join(", ");
    if names.len() > NAMED {
        some.push_str(&format!(" and {} more", names.len() - NAMED));
    }
    some
}
