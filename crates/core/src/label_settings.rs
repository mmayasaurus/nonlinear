//! The settings of labels: adding one, its name and its color, and the group it is in.
//!
//! A group is all labels with the same group's name, in any capitals: those of one team
//! and those for every team. If any of them says so, an issue or a project has one label
//! of it at most.

use std::collections::{BTreeMap, BTreeSet};

use nonlinear_wire::{hex, name_key};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::edit::{Purpose, nobody_knows};
use crate::edit_events::Said;
use crate::edit_forms::{GroupSeen, object};
use crate::edit_issue::set_proof_level;
use crate::edit_rules::{Kind, Rule};
use crate::issues::touch;
use crate::label_names::{OWNER_CHECKS, clean_label, in_group, own_look};
use crate::labels::{
    Labels, On, in_trash_since, level_since, note_swap, one_shows, own_looks, take_off,
};
use crate::projects::clean_color;
use crate::teams::team_id;
use crate::things::{Thing, begin};
use crate::undo::Event;
use crate::{Actor, Change, ChangedSince, CoreError, Ctx, Field, NewLabel, Store, Tx};

impl Store {
    /// Adds a label to a team, or to every team, and gives back its number. Owner only.
    pub fn add_label_to_team(&self, ctx: &Ctx, new: NewLabel) -> Result<i64, CoreError> {
        // Checked here because a repeated request never reaches the change.
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner adds a label for others to use. You can put one on an issue that \
                 you have, and it is made if there is none like it."
                    .into(),
            ));
        }
        let (group, name) = clean_label(new.group.as_deref(), &new.name)?;
        let color = clean_color(new.color.as_deref())?;
        self.write(ctx, "add_label_to_team", &new, |tx| {
            let team = new.team.as_deref();
            let team = team.map(|prefix| team_id(tx.conn, prefix)).transpose()?;
            let labels = Known::read(tx.conn, team)?;
            labels.refuse_same(group, name, None)?;
            let group = group.map(|group| labels.group(group, None, Comes::With(None)));
            let (group, pick_one) = group.unzip();
            tx.conn.execute(
                "INSERT INTO labels(team_id, grp, pick_one, name, color)
                 VALUES(?1, ?2, ?3, ?4, ?5)",
                params![team, group, pick_one.unwrap_or(false), name, color],
            )?;
            let id = tx.conn.last_insert_rowid();
            tx.event(
                "label.create",
                None,
                Value::Null,
                json!({ "label": id, "team": team, "group": group, "name": name }),
            )?;
            Ok(id)
        })
    }
}

/// A label for every team can have the same name as an older one of the source team.
/// The new team already has it.
pub(crate) fn copy_labels(tx: &Tx, source: i64, team: i64) -> Result<usize, CoreError> {
    let shared = Labels::of_team(tx.conn, team)?;
    let of_source = Labels::of_team(tx.conn, source)?;
    let known = of_source.known.iter();
    let mut missing: BTreeSet<i64> = known
        .filter_map(|(key, id)| (!shared.known.contains_key(key)).then_some(*id))
        .collect();
    // That a group allows one label at most can stand on a single one, and just that one may
    // stay behind. Then another one of the group says it, or else it comes along after all.
    let mut say_so = BTreeSet::new();
    for group in of_source.allow_one() {
        if shared.allow_one().any(|one| one == group) {
            continue;
        }
        let is_in = |id: &&i64| of_source.is_in(**id, group);
        let one = missing.iter().find(is_in).copied();
        // One of the team itself: only that can say something else than those of every team.
        let own = |id: &&i64| !shared.known.values().any(|one| one == *id) && is_in(id);
        let own = || of_source.known.values().filter(own).min().copied();
        say_so.extend(one.or_else(own));
    }
    missing.extend(&say_so);
    Ok(tx.conn.execute(
        "INSERT INTO labels(team_id, grp, pick_one, name, color)
         SELECT ?2, grp, pick_one OR id IN (SELECT value FROM json_each(?3)), name, color
         FROM labels WHERE id IN (SELECT value FROM json_each(?1)) ORDER BY id",
        params![
            serde_json::to_string(&missing)?,
            team,
            serde_json::to_string(&say_so)?
        ],
    )?)
}

struct Label {
    outside: bool,
    id: i64,
    team: Option<i64>,
    group: Option<String>,
    name: String,
    pick_one: bool,
}

impl Label {
    fn is_in(&self, group: &str) -> bool {
        let own = self.group.as_deref();
        own.is_some_and(|own| name_key(own) == name_key(group))
    }
}

/// How a label comes into a group.
#[derive(Clone, Copy)]
pub(crate) enum Comes {
    /// With what the same edit says that the group allows, if it says so. That counts if
    /// the group begins with this label.
    With(Option<bool>),
    /// Back to where it was. This is the setting that it had itself, and what the others
    /// there allowed, if there were any. If they still do, all is as it was. If not,
    /// somebody has set that since, and then it goes by them.
    Back { itself: bool, others: Option<bool> },
}

impl Comes {
    /// Back to the group that it left with this event.
    pub(crate) fn back(conn: &Connection, event: i64) -> Result<Comes, CoreError> {
        let sql = "SELECT before ->> 'itself', before ->> 'others' FROM events WHERE id = ?1";
        let back = conn.query_row(sql, [event], |r| {
            Ok(Comes::Back {
                itself: r.get(0)?,
                others: r.get(1)?,
            })
        })?;
        Ok(back)
    }
}

/// The labels that aren't in the trash, as a label of one team, or of all, sees them.
struct Known {
    team: Option<i64>,
    all: Vec<Label>,
}

impl Known {
    fn read(conn: &Connection, team: Option<i64>) -> Result<Known, CoreError> {
        let mut statement = conn.prepare(
            "SELECT labels.id, team_id, grp, labels.name, pick_one,
             EXISTS(SELECT 1 FROM imported_ids WHERE kind='label' AND ours=labels.id)
             FROM labels LEFT JOIN teams ON teams.id = team_id
             WHERE labels.trashed_at IS NULL AND teams.trashed_at IS NULL ORDER BY labels.id",
        )?;
        let all = statement
            .query_map([], |r| {
                Ok(Label {
                    outside: r.get(5)?,
                    id: r.get(0)?,
                    team: r.get(1)?,
                    group: r.get(2)?,
                    name: r.get(3)?,
                    pick_one: r.get(4)?,
                })
            })?
            .collect::<Result<_, _>>()?;
        Ok(Known { team, all })
    }

    /// The labels of its own team, or those for every team if it is one of them.
    fn own(&self) -> impl Iterator<Item = &Label> {
        self.all.iter().filter(|label| label.team == self.team)
    }

    /// Those that can meet it on an issue. For one that is for every team that is all.
    fn meet(&self) -> impl Iterator<Item = &Label> {
        let theirs = |label: &&Label| label.team.is_none() || label.team == self.team;
        let any = self.team.is_none();
        self.all.iter().filter(move |label| any || theirs(label))
    }

    /// Refuses a label that is written like another one. A team can have one like one for
    /// every team only if it was there first.
    fn refuse_same(
        &self,
        group: Option<&str>,
        name: &str,
        own: Option<i64>,
    ) -> Result<(), CoreError> {
        let key = |group: Option<&str>, name: &str| (group.map(name_key), name_key(name));
        let wanted = key(group, name);
        let same = self
            .all
            .iter()
            .filter(|label| label.team.is_none() || label.team == self.team)
            .find(|label| {
                Some(label.id) != own && key(label.group.as_deref(), &label.name) == wanted
            });
        match same {
            None => Ok(()),
            Some(there) if there.outside => Err(CoreError::Invalid(format!(
                "Label number {} already has that name. Choose another.",
                there.id
            ))),
            Some(there) => Err(CoreError::Invalid(format!(
                "The label \"{}\" is there already.",
                in_group(there.group.as_deref(), &there.name)
            ))),
        }
    }

    /// The other labels of a group that decide what one that comes into it allows. Those of
    /// one team don't decide for a label that is for every team.
    fn beside(&self, group: &str, own: Option<i64>) -> Vec<&Label> {
        let others = |label: &&Label| Some(label.id) != own && label.is_in(group);
        match self.team {
            Some(_) => self.meet().filter(others).collect(),
            None => self.own().filter(others).collect(),
        }
    }

    /// Whether these others allow one label at most. Nothing if there are none.
    fn others_allow_one(&self, group: &str, own: i64) -> Option<bool> {
        let others = self.beside(group, Some(own));
        (!others.is_empty()).then(|| others.iter().any(|label| label.pick_one))
    }

    /// How a group is written, and whether it allows one label at most, for a label that
    /// comes into it. It is written as the others write it, but what comes back is written as
    /// it was. One that begins with this label allows what that comes with, and otherwise
    /// one, whatever another team has under that name.
    /// One for every team doesn't decide for a team that has such a group already: it
    /// allows as many as that one.
    fn group(&self, group: &str, own: Option<i64>, comes: Comes) -> (String, bool) {
        let comes_back = matches!(comes, Comes::Back { .. });
        let as_written_by = |other: Option<&Label>| {
            let other = other.filter(|_| !comes_back);
            let written = other.and_then(|label| label.group.clone());
            written.unwrap_or_else(|| group.into())
        };
        // In it already, and only written in another way: then it allows what it did.
        let mut itself = self.all.iter().filter(|label| Some(label.id) == own);
        let itself = itself.find(|label| label.is_in(group));
        let has = itself.map(|label| label.pick_one);
        let beside = self.beside(group, own);
        if let Some(first) = beside.first() {
            let allows_one = beside.iter().any(|label| label.pick_one);
            let pick_one = match comes {
                Comes::Back { itself, others } if others == Some(allows_one) => itself,
                _ => has.unwrap_or(allows_one),
            };
            return (as_written_by(Some(first)), pick_one);
        }
        let begins = has.or(match comes {
            Comes::With(pick_one) => pick_one,
            Comes::Back { itself, .. } => Some(itself),
        });
        if self.team.is_some() {
            return (group.into(), begins.unwrap_or(true));
        }
        // Only for one that is for every team: each team's own group with that name.
        let others = |label: &&Label| Some(label.id) != own && label.is_in(group);
        let mut teams: BTreeMap<Option<i64>, bool> = BTreeMap::new();
        for label in self.all.iter().filter(others) {
            *teams.entry(label.team).or_default() |= label.pick_one;
        }
        let written = as_written_by(self.all.iter().find(|label| others(label)));
        let pick_one = begins.unwrap_or_else(|| teams.values().all(|pick_one| *pick_one));
        (written, pick_one)
    }
}

// ---- What is there ----

/// What is there, written as an edit takes it.
pub(crate) fn now(conn: &Connection, label: &Thing, field: Field) -> Result<Value, CoreError> {
    match field {
        Field::Name => label.column(conn, "name"),
        Field::Color => label.column(conn, "color"),
        Field::Group => label.column(conn, "grp"),
        Field::PickOne => {
            // What holds for it. A group of that name for every team decides too.
            let group = label.column(conn, "grp")?;
            let group = group.as_str().unwrap_or_default();
            let known = Known::read(conn, label.team)?;
            let decides = |one: &Label| one.team.is_none() || one.team == label.team;
            let mut deciding = known.all.iter().filter(|one| decides(one));
            Ok(json!(deciding.any(|one| one.pick_one && one.is_in(group))))
        }
        _ => Err(nobody_knows(label, field)),
    }
}

/// A value as it will be kept. See `edit::tidied`. A group goes by the others in it, so
/// that is worked out where it is compared.
pub(crate) fn tidied(field: Field, to: &Value) -> Result<Option<Value>, CoreError> {
    Ok(Some(match field {
        Field::Name => json!(to.as_str().unwrap_or_default().trim()),
        Field::Color => json!(clean_color(to.as_str())?),
        _ => return Ok(None),
    }))
}

/// What is there, if that is something else than the asker saw. For a change that lets
/// things lose a label, a yes belongs only to those things and those labels.
pub(crate) fn not_as_seen(
    tx: &Tx,
    label: &Thing,
    change: &Change,
    comes: Comes,
) -> Result<Option<Value>, CoreError> {
    let Change { field, from, to } = change;
    let now = now(tx.conn, label, *field)?;
    let wanted = match (field, to.as_str()) {
        (Field::Group, Some(group)) => {
            // It can be spelled as the others in that group spell it.
            let known = Known::read(tx.conn, label.team)?;
            json!(known.group(group.trim(), Some(label.id), comes).0)
        }
        _ => to.clone(),
    };
    if now == wanted {
        return Ok(None);
    }
    let losing = match field {
        Field::PickOne if *to == json!(true) => {
            let group = label.column(tx.conn, "grp")?;
            match group.as_str() {
                Some(group) => losing(tx.conn, label, group, Because::PickOne)?,
                None => Losing::new(),
            }
        }
        Field::Group => match to.as_str() {
            Some(group) => {
                let known = Known::read(tx.conn, label.team)?;
                let (_, pick_one) = known.group(group, Some(label.id), comes);
                losing(tx.conn, label, group, Because::Joins { pick_one })?
            }
            None => Losing::new(),
        },
        _ => Losing::new(),
    };
    let seen = object::<GroupSeen>(from);
    let value = seen
        .as_ref()
        .map_or_else(|| from.clone(), |seen| seen.value(*field));
    if losing.is_empty() {
        return Ok((value != now).then_some(now));
    }
    let projects = losing
        .keys()
        .filter(|on| matches!(on, On::Project(_)))
        .count();
    let issues = losing.len() - projects;
    // The same counts can mean another issue, or another label on it. The map
    // puts issues and projects in a fixed order, each with the labels coming off.
    let losses: Vec<_> = losing.iter().collect();
    let said = json!([label.id, field, wanted, losses]).to_string();
    let mark = hex(&Sha256::digest(said)[..8]);
    if value == now
        && seen.is_some_and(|seen| {
            seen.mark.as_deref() == Some(&mark)
                && seen.issues == issues as u64
                && seen.projects == projects as u64
        })
    {
        return Ok(None);
    }
    let name = if *field == Field::Group {
        "group"
    } else {
        "pick_one"
    };
    Ok(Some(
        json!({ name: now, "issues": issues, "projects": projects, "mark": mark }),
    ))
}

/// What each issue and project would lose.
type Losing = BTreeMap<On, Vec<i64>>;

/// Why something can lose a label.
#[derive(Clone, Copy)]
enum Because {
    /// The group allows one at most from now on.
    PickOne,
    /// The label comes into the group, and has this setting there itself.
    Joins { pick_one: bool },
}

/// What would lose a label of a group: of several, the one that was put on last stays. That
/// goes by what holds in the team of each issue and project, because a label for every team
/// comes to the groups of all of them. What is in the trash stays as it is.
fn losing(
    conn: &Connection,
    label: &Thing,
    group: &str,
    because: Because,
) -> Result<Losing, CoreError> {
    let known = Known::read(conn, label.team)?;
    let of_group = known.meet().filter(|one| one.is_in(group));
    let mut labels: Vec<i64> = of_group.map(|one| one.id).collect();
    if !labels.contains(&label.id) {
        labels.push(label.id);
    }
    // Where the others allow one at most already: in these teams, or for every team.
    let others = known.all.iter().filter(|one| one.id != label.id);
    let others = others.filter(|one| one.pick_one && one.is_in(group));
    let others: BTreeSet<Option<i64>> = others.map(|one| one.team).collect();
    // Whether something of this team with these labels keeps only one of them.
    let one_stays = |team: i64, labels: &[i64]| match because {
        Because::PickOne => true,
        // Nothing has two of the others there, so it is only about this one.
        Because::Joins { .. } if others.contains(&None) || others.contains(&Some(team)) => {
            labels.contains(&label.id)
        }
        Because::Joins { pick_one } => pick_one,
    };
    let labels = serde_json::to_string(&labels)?;
    let mut worn: BTreeMap<(On, i64), Vec<i64>> = BTreeMap::new();
    type Of = fn(i64) -> On;
    for (on, sql) in [
        (
            On::Issue as Of,
            "SELECT issue_id, it.team_id, label_id FROM issue_labels worn
             JOIN issues it ON it.id = issue_id JOIN teams ON teams.id = it.team_id
             JOIN labels l ON l.id = worn.label_id
             WHERE label_id IN (SELECT value FROM json_each(?1)) AND (?2 IS NULL OR it.team_id = ?2)
               AND (l.team_id IS NULL OR l.team_id = it.team_id)
               AND it.trashed_at IS NULL AND teams.trashed_at IS NULL ORDER BY worn.id",
        ),
        (
            On::Project as Of,
            "SELECT project_id, it.team_id, label_id FROM project_labels worn
             JOIN projects it ON it.id = project_id JOIN teams ON teams.id = it.team_id
             JOIN labels l ON l.id = worn.label_id
             WHERE label_id IN (SELECT value FROM json_each(?1)) AND (?2 IS NULL OR it.team_id = ?2)
               AND (l.team_id IS NULL OR l.team_id = it.team_id)
               AND it.trashed_at IS NULL AND teams.trashed_at IS NULL ORDER BY worn.id",
        ),
    ] {
        let mut statement = conn.prepare(sql)?;
        let mut rows = statement.query(params![labels, label.team])?;
        while let Some(row) = rows.next()? {
            let on = (on(row.get(0)?), row.get(1)?);
            worn.entry(on).or_default().push(row.get(2)?);
        }
    }
    worn.retain(|(_, team), labels| labels.len() > 1 && one_stays(*team, labels));
    let losing = worn.into_iter().map(|((on, _), mut labels)| {
        labels.pop();
        (on, labels)
    });
    Ok(losing.collect())
}

/// Takes off what is lost, each with a line of its own in the history.
fn lose(tx: &Tx, losing: Losing) -> Result<(), CoreError> {
    for (on, labels) in losing {
        for label in &labels {
            take_off(tx.conn, on, *label)?;
        }
        match on {
            On::Issue(id) => {
                touch(tx, id)?;
                note_swap(Said::of_issue(id), &[], &labels).save(tx, "issue.label")?;
            }
            On::Project(id) => {
                note_swap(Said::of("project", id), &[], &labels).save(tx, "project.labels")?;
            }
        }
    }
    Ok(())
}

// ---- Out of the trash ----

/// An issue can itself be in the trash when its label comes back. Give it the
/// level now too, so it still has it when somebody puts the issue back.
fn brings_the_level(tx: &Tx, label: i64, over: &mut Vec<ChangedSince>) -> Result<(), CoreError> {
    let conn = tx.conn;
    // Find when the label went into the trash once for all its issues.
    let Some((gone, step)) = in_trash_since(conn, label, i64::MAX)? else {
        return Ok(());
    };
    let mut statement = conn.prepare(
        "SELECT id, proof_level FROM issues
         WHERE id IN (SELECT issue_id FROM issue_labels WHERE label_id = ?1)
           AND proof_level IS NOT 'owner' ORDER BY id",
    )?;
    let issues = statement.query_map([label], |r| Ok((r.get(0)?, r.get(1)?)))?;
    for (issue, now) in issues.collect::<Result<Vec<_>, _>>()? {
        let Some(change) = level_since(conn, issue, gone, i64::MAX)? else {
            continue;
        };
        if change.beside_label || one_shows(&own_looks(conn, issue)?) {
            continue;
        }
        if change.step != step {
            over.push(change.question(conn, issue, now, Some("owner".into()))?);
        }
        set_proof_level(tx, issue, &json!("owner"))?;
    }
    Ok(())
}

/// Fits a label that is about to come out of the trash to what is there by now: whether its
/// group allows one label at most. Refuses it if something would lose a label then. The event
/// of its return gets a note of what it had in the trash, see `lies_there_again`.
pub(crate) fn comes_back(
    tx: &Tx,
    id: i64,
    said: Said,
    over: &mut Vec<ChangedSince>,
) -> Result<Said, CoreError> {
    let sql = "SELECT team_id, grp, name, pick_one FROM labels WHERE id = ?1";
    let (team, group, name, own): (Option<i64>, Option<String>, String, bool) =
        tx.conn.query_row(sql, [id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })?;
    let known = Known::read(tx.conn, team)?;
    let outside = crate::imported::from_outside(tx.conn, "label", id)?;
    let written = in_group(group.as_deref(), &name);
    if known.refuse_same(group.as_deref(), &name, None).is_err() {
        let same_outside = outside
            || known.all.iter().any(|l| {
                l.outside
                    && (l.team.is_none() || l.team == team)
                    && l.group.as_deref().map(name_key) == group.as_deref().map(name_key)
                    && name_key(&l.name) == name_key(&name)
            });
        if same_outside {
            return Err(CoreError::Invalid(format!(
                "There is another label with that name by now, so label number {id} can't come \
                 back. Give that one another name first, or put it into the trash."
            )));
        }
        return Err(CoreError::Invalid(format!(
            "There is another label \"{written}\" by now, so this one can't come back. Give that \
             one another name first, or put it into the trash."
        )));
    }
    if own_look(group.as_deref(), &name) {
        brings_the_level(tx, id, over)?;
    }
    let Some(group) = group else {
        return Ok(said);
    };
    let label = Thing {
        kind: Kind::Label,
        id,
        team,
        name: if outside {
            format!("the label number {id}")
        } else {
            format!("the label \"{written}\"")
        },
        issue: None,
    };
    let others = allowed_when_it_went(tx.conn, id)?;
    let comes = Comes::Back {
        itself: own,
        others,
    };
    let (_, pick_one) = known.group(&group, Some(id), comes);
    let losing = losing(tx.conn, &label, &group, Because::Joins { pick_one })?;
    if let Some(first) = losing.keys().next() {
        let first = first.called(tx.conn)?;
        let who = match losing.len() - 1 {
            0 => format!("{first} has another label"),
            more => format!("{first} and {more} more have another label"),
        };
        let in_group = if outside || known.all.iter().any(|l| l.outside && l.is_in(&group)) {
            "that group".to_owned()
        } else {
            format!("the group \"{group}\"")
        };
        return Err(CoreError::Invalid(format!(
            "{who} of {in_group} by now, and that allows only one, so nothing was \
             put back. Let the group allow more than one first, or take the other label off."
        )));
    }
    let said = said.note("itself", json!(own), json!(pick_one));
    let said = said.note("others", json!(others), json!(others));
    if pick_one == own {
        return Ok(said);
    }
    label.store(tx, "pick_one", &json!(pick_one))?;
    let has = |it: bool| json!(it.then_some(id).as_slice());
    label
        .said()
        .note("itself", has(own), has(pick_one))
        .field(Field::PickOne, json!(own), json!(pick_one))
        .save(tx, "label.pick_one")?;
    Ok(said)
}

/// Gives a label in the trash the setting again that it had there before it came back, by the
/// note in the event of its return. Also gives back what the others in its group allowed when
/// it went there first, because that is what counts when it comes back the next time. If
/// somebody has changed the setting since, that is left as it is.
pub(crate) fn lies_there_again(
    conn: &Connection,
    id: i64,
    came_back: &Event,
) -> Result<Option<bool>, CoreError> {
    let (had, got) = (&came_back.before, &came_back.after);
    let sql = "UPDATE labels SET pick_one = ?1 WHERE id = ?2 AND pick_one = ?3";
    let setting = |side: &Value| side["itself"].as_bool();
    if conn.execute(sql, params![setting(had), id, setting(got)])? == 0 {
        return others_allow(conn, id);
    }
    Ok(had["others"].as_bool())
}

/// What the others in its group allow when a label goes into the trash. Its event says so,
/// for when it comes back.
pub(crate) fn others_allow(conn: &Connection, id: i64) -> Result<Option<bool>, CoreError> {
    let sql = "SELECT team_id, grp FROM labels WHERE id = ?1";
    let (team, group): (Option<i64>, Option<String>) =
        conn.query_row(sql, [id], |r| Ok((r.get(0)?, r.get(1)?)))?;
    let known = Known::read(conn, team)?;
    Ok(group.and_then(|group| known.others_allow_one(&group, id)))
}

fn allowed_when_it_went(conn: &Connection, id: i64) -> Result<Option<bool>, CoreError> {
    let sql = "SELECT before ->> 'others' FROM events
               WHERE kind = 'label.trash' AND before ->> 'label' = ?1 ORDER BY id DESC LIMIT 1";
    Ok(conn
        .query_row(sql, [id], |r| r.get(0))
        .optional()?
        .flatten())
}

/// Whether any non-emptied label of this group (in this team, or in any team when `team` is None)
/// came from outside.
fn group_is_outside(conn: &Connection, team: Option<i64>, group: &str) -> Result<bool, CoreError> {
    let key = name_key(group);
    let mut statement = conn.prepare_cached(
        "SELECT l.grp FROM labels l JOIN imported_ids m ON m.kind = 'label' AND m.ours = l.id
         WHERE l.grp IS NOT NULL AND l.emptied_at IS NULL
           AND (?1 IS NULL OR l.team_id IS NULL OR l.team_id = ?1)",
    )?;
    let mut rows = statement.query([team])?;
    while let Some(row) = rows.next()? {
        let grp: String = row.get(0)?;
        if name_key(&grp) == key {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Refuses that something of a team comes out of the trash if it has more than one label of a
/// group that allows no more by now. It would lose one, and nobody has said which.
pub(crate) fn one_of_each_group(conn: &Connection, team: i64, on: On) -> Result<(), CoreError> {
    let labels = Labels::on(conn, on, team)?;
    let shown = labels.worn.iter().filter(|worn| worn.shows);
    let shown: Vec<i64> = shown.map(|worn| worn.id).collect();
    let (_, no_room) = labels.with_room_for(&shown);
    let Some(group) = no_room.first().and_then(|label| labels.group_of(*label)) else {
        return Ok(());
    };
    if group_is_outside(conn, Some(team), group)? {
        return Err(CoreError::Invalid(format!(
            "{} has more than one label of a group that by now allows only one, \
             so nothing was put back. Let the group allow more than one first.",
            on.called(conn)?
        )));
    }
    Err(CoreError::Invalid(format!(
        "{} has more than one label of the group \"{group}\", and by now that allows only one, \
         so nothing was put back. Let the group allow more than one first.",
        on.called(conn)?
    )))
}

// ---- Changing it ----

/// Makes one change to a label.
pub(crate) fn set(
    tx: &Tx,
    label: &Thing,
    rule: &Rule,
    change: &Change,
    comes: Comes,
    purpose: Purpose,
) -> Result<(), CoreError> {
    let Change { field, to, .. } = change;
    let to_text = to.as_str();
    match field {
        Field::Color => {
            label.set_column(tx, rule.event, *field, "color", to.clone())?;
            Ok(())
        }
        Field::Name => {
            let group = label.column(tx.conn, "grp")?;
            let (group, name) = clean_label(group.as_str(), to_text.unwrap_or_default())?;
            keeps_its_name(tx.conn, label, group, name)?;
            let known = Known::read(tx.conn, label.team)?;
            known.refuse_same(group, name, Some(label.id))?;
            label.set_column(tx, rule.event, *field, "name", json!(name))?;
            Ok(())
        }
        Field::Group => set_group(tx, label, rule, to_text, comes),
        Field::PickOne => set_pick_one(tx, label, rule, *to == json!(true), purpose),
        _ => Err(nobody_knows(label, *field)),
    }
}

/// One rule goes by the name of a label. So that one keeps it, and no other gets it.
fn keeps_its_name(
    conn: &Connection,
    label: &Thing,
    group: Option<&str>,
    name: &str,
) -> Result<(), CoreError> {
    let (now, own) = (label.column(conn, "grp")?, label.column(conn, "name")?);
    let own = own.as_str().unwrap_or_default();
    if own_look(now.as_str(), own) == own_look(group, name) {
        return Ok(());
    }
    Err(CoreError::Invalid(format!(
        "The label \"{}\" means that you check the work in person, so it keeps its name, and no \
         other label gets it.",
        OWNER_CHECKS
    )))
}

fn set_group(
    tx: &Tx,
    label: &Thing,
    rule: &Rule,
    to: Option<&str>,
    comes: Comes,
) -> Result<(), CoreError> {
    let before = [
        now(tx.conn, label, Field::Group)?,
        now(tx.conn, label, Field::PickOne)?,
    ];
    let name = label.column(tx.conn, "name")?;
    let name = name.as_str().unwrap_or_default();
    let (group, name) = clean_label(to, name)?;
    keeps_its_name(tx.conn, label, group, name)?;
    let known = Known::read(tx.conn, label.team)?;
    known.refuse_same(group, name, Some(label.id))?;
    let (group, pick_one) = group
        .map(|group| known.group(group, Some(label.id), comes))
        .unzip();
    let pick_one = pick_one.unwrap_or(false);
    let [old_group, held] = before;
    if old_group == json!(group) {
        return Ok(());
    }
    if let Some(group) = &group {
        let because = Because::Joins { pick_one };
        lose(tx, losing(tx.conn, label, group, because)?)?;
    }
    label.store(tx, "grp", &json!(group))?;
    label.store(tx, "pick_one", &json!(pick_one))?;
    let mut itself = known.all.iter().filter(|one| one.id == label.id);
    let itself = itself.any(|one| one.pick_one);
    let others = |group: Option<&str>| known.others_allow_one(group?, label.id);
    label
        .said()
        // What holds is what any of them says. To come back it takes both.
        .note("itself", json!(itself), json!(pick_one))
        .note(
            "others",
            json!(others(old_group.as_str())),
            json!(others(group.as_deref())),
        )
        .field(Field::Group, old_group.clone(), json!(group))
        .field(Field::PickOne, held, now(tx.conn, label, Field::PickOne)?)
        .save(tx, rule.event)
}

/// This holds for the group as a whole, so all of its labels get the setting. Before, only
/// some of them may have had it. The event says which, and on the way back those get it again.
fn set_pick_one(
    tx: &Tx,
    label: &Thing,
    rule: &Rule,
    to: bool,
    purpose: Purpose,
) -> Result<(), CoreError> {
    let before = now(tx.conn, label, Field::PickOne)?;
    if before == json!(to) {
        return Ok(());
    }
    let group = label.column(tx.conn, "grp")?;
    let Some(group) = group.as_str() else {
        return Err(CoreError::Invalid(format!(
            "{} is in no group, so there is nothing to choose from.",
            begin(&label.name)
        )));
    };
    let known = Known::read(tx.conn, label.team)?;
    if to {
        lose(tx, losing(tx.conn, label, group, Because::PickOne)?)?;
    } else if label.team.is_some()
        && let Some(for_all) = known
            .all
            .iter()
            .find(|one| one.team.is_none() && one.is_in(group) && one.pick_one)
    {
        if for_all.outside || known.all.iter().any(|one| one.outside && one.is_in(group)) {
            return Err(CoreError::Invalid(
                "That group is also one for every team, and there it allows one label at most. \
                 Change it there first."
                    .into(),
            ));
        }
        return Err(CoreError::Invalid(format!(
            "The group \"{}\" is also one for every team, and there it allows one label at most. \
             Change it there first.",
            for_all.group.as_deref().unwrap_or_default()
        )));
    }
    let its: Vec<&Label> = known.own().filter(|one| one.is_in(group)).collect();
    let mut gets: BTreeSet<i64> = match purpose {
        Purpose::TakeBack { event, .. } if to => had_it(tx.conn, event)?,
        _ => BTreeSet::new(),
    };
    if to && !its.iter().any(|one| gets.contains(&one.id)) {
        // Or if none of those is in it any more.
        gets = its.iter().map(|one| one.id).collect();
    }
    let which = |has: &dyn Fn(&Label) -> bool| -> Value {
        let have = its.iter().filter(|one| has(one));
        have.map(|one| one.id).collect()
    };
    let said = label.said().note(
        "itself",
        which(&|one| one.pick_one),
        which(&|one| gets.contains(&one.id)),
    );
    for one in &its {
        tx.conn.execute(
            "UPDATE labels SET pick_one = ?1 WHERE id = ?2",
            params![gets.contains(&one.id), one.id],
        )?;
    }
    said.field(Field::PickOne, before, json!(to))
        .save(tx, rule.event)
}

/// Refuses to take back what a group allows, by this event, once the label at which it was set
/// is in another one. Else that other group would be changed, or nothing, and the owner would
/// hear that all is as it was.
///
/// A whole group gets another name when its labels go to a new one. Then no label is left in the
/// old one. If what holds for this one is what is wanted, `to`, there is nothing to take back
/// here, and whatever else the same call did can go back.
pub(crate) fn is_in_that_group(
    conn: &Connection,
    label: &Thing,
    event: i64,
    to: &Value,
) -> Result<(), CoreError> {
    // Where it was then says the first event after that in which it went elsewhere.
    let sql = "SELECT before -> 'fields' ->> 'group' FROM events
               WHERE id > ?1 AND kind = 'label.group' AND after ->> 'label' = ?2
               ORDER BY id LIMIT 1";
    let then: Option<Option<String>> = conn
        .query_row(sql, [event, label.id], |r| r.get(0))
        .optional()?;
    let Some(then) = then.flatten() else {
        return Ok(());
    };
    let now = label.column(conn, "grp")?;
    if now.as_str().map(name_key) == Some(name_key(&then)) {
        return Ok(());
    }
    let outside = crate::imported::from_outside(conn, "label", label.id)?
        || group_is_outside(conn, label.team, &then)?;
    let known = Known::read(conn, label.team)?;
    if !known.own().any(|one| one.is_in(&then)) {
        if self::now(conn, label, Field::PickOne)? == *to {
            return Ok(());
        }
        let called = if outside {
            "That group".to_owned()
        } else {
            format!("The group \"{then}\"")
        };
        return Err(CoreError::Invalid(format!(
            "{called} has no labels any more, so this can't be taken back. What \
             another group allows is set at any label that is in it."
        )));
    }
    let called = if outside {
        "that group".to_owned()
    } else {
        format!("the group \"{then}\"")
    };
    Err(CoreError::Invalid(format!(
        "{} isn't in {called} any more, so this can't be taken back. What that group \
         allows is set at any label that is in it.",
        begin(&label.name)
    )))
}

/// The labels that had the setting of their group themselves before this event.
fn had_it(conn: &Connection, event: i64) -> Result<BTreeSet<i64>, CoreError> {
    let sql = "SELECT before -> 'itself' FROM events WHERE id = ?1";
    let had: Option<String> = conn.query_row(sql, [event], |r| r.get(0))?;
    Ok(had
        .map(|had| serde_json::from_str(&had))
        .transpose()?
        .unwrap_or_default())
}
