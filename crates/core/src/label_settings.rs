//! The settings of labels: adding one, its name and its color, and the group it is in.
//!
//! A group is all labels with the same group's name, in any capitals: those of one team
//! and those for every team. If any of them says so, an issue or a project has one label
//! of it at most.

use std::collections::BTreeMap;

use nonlinear_wire::name_key;
use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::edit::nobody_knows;
use crate::edit_events::Said;
use crate::edit_forms::{GroupSeen, object};
use crate::edit_rules::{Kind, Rule};
use crate::issues::touch;
use crate::label_names::{OWNER_CHECKS, clean_label, in_group, own_look};
use crate::labels::{Labels, On, note_swap, take_off};
use crate::projects::clean_color;
use crate::teams::team_id;
use crate::things::Thing;
use crate::{Actor, Change, CoreError, Ctx, Field, NewLabel, Store, Tx};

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
            let group = group.map(|group| labels.group(group, None, None));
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

struct Label {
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

/// The labels that aren't in the trash, as a label of one team, or of all, sees them.
struct Known {
    team: Option<i64>,
    all: Vec<Label>,
}

impl Known {
    fn read(conn: &Connection, team: Option<i64>) -> Result<Known, CoreError> {
        let mut statement = conn.prepare(
            "SELECT labels.id, team_id, grp, labels.name, pick_one
             FROM labels LEFT JOIN teams ON teams.id = team_id
             WHERE labels.trashed_at IS NULL AND teams.trashed_at IS NULL ORDER BY labels.id",
        )?;
        let all = statement
            .query_map([], |r| {
                Ok(Label {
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
            Some(there) => Err(CoreError::Invalid(format!(
                "The label \"{}\" is there already.",
                in_group(there.group.as_deref(), &there.name)
            ))),
        }
    }

    /// How a group is written, and whether it allows one label at most, for a label that
    /// comes into it. One that begins with it allows what `begins` says, and otherwise one.
    /// One for every team doesn't decide for a team that has such a group already: it
    /// allows as many as that one.
    fn group(&self, group: &str, own: Option<i64>, begins: Option<bool>) -> (String, bool) {
        let others = |label: &&Label| Some(label.id) != own && label.is_in(group);
        let in_reach: Vec<&Label> = match self.team {
            Some(_) => self.meet().filter(others).collect(),
            None => self.own().filter(others).collect(),
        };
        if let Some(first) = in_reach.first() {
            let pick_one = in_reach.iter().any(|label| label.pick_one);
            return (first.group.clone().unwrap_or_default(), pick_one);
        }
        // Only for one that is for every team: each team's own group with that name.
        let mut teams: BTreeMap<Option<i64>, bool> = BTreeMap::new();
        for label in self.all.iter().filter(others) {
            *teams.entry(label.team).or_default() |= label.pick_one;
        }
        let written = self.all.iter().find(|label| others(label));
        let written = written.and_then(|label| label.group.clone());
        let pick_one = begins.unwrap_or_else(|| teams.values().all(|pick_one| *pick_one));
        (written.unwrap_or_else(|| group.into()), pick_one)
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
/// things lose a label, that is also how many do: whoever asks has to know it.
pub(crate) fn not_as_seen(
    tx: &Tx,
    label: &Thing,
    change: &Change,
    begins: Option<bool>,
) -> Result<Option<Value>, CoreError> {
    let Change { field, from, to } = change;
    let now = now(tx.conn, label, *field)?;
    let wanted = match (field, to.as_str()) {
        (Field::Group, Some(group)) => {
            // It is spelled as the others in that group spell it.
            let known = Known::read(tx.conn, label.team)?;
            json!(known.group(group.trim(), Some(label.id), None).0)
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
                Some(group) => losing(tx.conn, label, group, false)?,
                None => Losing::new(),
            }
        }
        Field::Group => match to.as_str() {
            Some(group) => {
                let known = Known::read(tx.conn, label.team)?;
                match known.group(group, Some(label.id), begins) {
                    (_, true) => losing(tx.conn, label, group, true)?,
                    _ => Losing::new(),
                }
            }
            None => Losing::new(),
        },
        _ => Losing::new(),
    };
    let projects = losing.keys().filter(|on| matches!(on, On::Project(_)));
    let projects = projects.count();
    let issues = losing.len() - projects;
    let (seen, issues_seen, projects_seen) = match object::<GroupSeen>(from) {
        Some(seen) => (seen.value(*field), seen.issues, seen.projects),
        None => (from.clone(), 0, 0),
    };
    let knows = issues as u64 <= issues_seen && projects as u64 <= projects_seen;
    // A group that comes back can be written in the capitals of another one by now.
    let same = match (field, seen.as_str(), now.as_str()) {
        (Field::Group, Some(seen), Some(now)) => name_key(seen) == name_key(now),
        _ => seen == now,
    };
    if same && knows {
        return Ok(None);
    }
    if losing.is_empty() {
        return Ok(Some(now));
    }
    let name = if *field == Field::Group {
        "group"
    } else {
        "pick_one"
    };
    Ok(Some(
        json!({ name: now, "issues": issues, "projects": projects }),
    ))
}

/// What each issue and project would lose.
type Losing = BTreeMap<On, Vec<i64>>;

/// What would lose a label if a group allowed one at most: of several, the one that was
/// put on last stays. With `joins`, only where the label itself comes to another one of
/// the group. What is in the trash stays as it is.
fn losing(conn: &Connection, label: &Thing, group: &str, joins: bool) -> Result<Losing, CoreError> {
    let known = Known::read(conn, label.team)?;
    let of_group = known.meet().filter(|one| one.is_in(group));
    let mut labels: Vec<i64> = of_group.map(|one| one.id).collect();
    if joins && !labels.contains(&label.id) {
        labels.push(label.id);
    }
    let labels = serde_json::to_string(&labels)?;
    let mut worn: BTreeMap<On, Vec<i64>> = BTreeMap::new();
    type Of = fn(i64) -> On;
    for (on, sql) in [
        (
            On::Issue as Of,
            "SELECT issue_id, label_id FROM issue_labels worn JOIN issues it ON it.id = issue_id
             JOIN teams ON teams.id = it.team_id
             WHERE label_id IN (SELECT value FROM json_each(?1)) AND (?2 IS NULL OR team_id = ?2)
               AND it.trashed_at IS NULL AND teams.trashed_at IS NULL ORDER BY worn.id",
        ),
        (
            On::Project as Of,
            "SELECT project_id, label_id FROM project_labels worn
             JOIN projects it ON it.id = project_id JOIN teams ON teams.id = it.team_id
             WHERE label_id IN (SELECT value FROM json_each(?1)) AND (?2 IS NULL OR team_id = ?2)
               AND it.trashed_at IS NULL AND teams.trashed_at IS NULL ORDER BY worn.id",
        ),
    ] {
        let mut statement = conn.prepare(sql)?;
        let mut rows = statement.query(params![labels, label.team])?;
        while let Some(row) = rows.next()? {
            worn.entry(on(row.get(0)?)).or_default().push(row.get(1)?);
        }
    }
    worn.retain(|_, labels| labels.len() > 1 && (!joins || labels.contains(&label.id)));
    for labels in worn.values_mut() {
        labels.pop();
    }
    Ok(worn)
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

/// Fits a label that is about to come out of the trash to what is there by now: how its
/// group is written, and whether that allows one label at most. Refuses it if something
/// would lose a label then.
pub(crate) fn comes_back(tx: &Tx, id: i64) -> Result<(), CoreError> {
    let sql = "SELECT team_id, grp, name, pick_one FROM labels WHERE id = ?1";
    let (team, group, name, own): (Option<i64>, Option<String>, String, bool) =
        tx.conn.query_row(sql, [id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })?;
    let known = Known::read(tx.conn, team)?;
    let written = in_group(group.as_deref(), &name);
    if known.refuse_same(group.as_deref(), &name, None).is_err() {
        return Err(CoreError::Invalid(format!(
            "There is another label \"{written}\" by now, so this one can't come back. Give that \
             one another name first."
        )));
    }
    let Some(group) = group else {
        return Ok(());
    };
    let label = Thing {
        kind: Kind::Label,
        id,
        team,
        name: format!("the label \"{written}\""),
        issue: None,
    };
    let (as_written, pick_one) = known.group(&group, Some(id), Some(own));
    if pick_one {
        let losing = losing(tx.conn, &label, &group, true)?;
        if let Some(first) = losing.keys().next() {
            let first = first.called(tx.conn)?;
            let who = match losing.len() - 1 {
                0 => format!("{first} has another label"),
                more => format!("{first} and {more} more have another label"),
            };
            return Err(CoreError::Invalid(format!(
                "{who} of the group \"{as_written}\" by now, and that allows only one, so nothing \
                 was put back. Let the group allow more than one first, or take the other label \
                 off."
            )));
        }
    }
    if (&as_written, pick_one) == (&group, own) {
        return Ok(());
    }
    label.store(tx, "grp", &json!(as_written))?;
    label.store(tx, "pick_one", &json!(pick_one))?;
    label
        .said()
        .field(Field::Group, json!(group), json!(as_written))
        .field(Field::PickOne, json!(own), json!(pick_one))
        .save(tx, "label.group")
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
    Err(CoreError::Invalid(format!(
        "{} has more than one label of the group \"{group}\", and by now that allows only one, \
         so nothing was put back. Let the group allow more than one first.",
        on.called(conn)?
    )))
}

// ---- Changing it ----

/// Makes one change to a label. `begins` is what the same edit says about its group, which
/// counts if the group begins with this label.
pub(crate) fn set(
    tx: &Tx,
    label: &Thing,
    rule: &Rule,
    change: &Change,
    begins: Option<bool>,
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
        Field::Group => set_group(tx, label, rule, to_text, begins),
        Field::PickOne => set_pick_one(tx, label, rule, *to == json!(true)),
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
    begins: Option<bool>,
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
        .map(|group| known.group(group, Some(label.id), begins))
        .unzip();
    let pick_one = pick_one.unwrap_or(false);
    let after = [json!(group), json!(pick_one)];
    if before[0] == after[0] {
        return Ok(());
    }
    if let Some(group) = &group
        && pick_one
    {
        lose(tx, losing(tx.conn, label, group, true)?)?;
    }
    label.store(tx, "grp", &after[0])?;
    label.store(tx, "pick_one", &after[1])?;
    let ([group, pick_one], [new_group, new_pick_one]) = (before, after);
    label
        .said()
        .field(Field::Group, group, new_group)
        .field(Field::PickOne, pick_one, new_pick_one)
        .save(tx, rule.event)
}

/// This holds for the group as a whole, so all of its labels get the setting.
fn set_pick_one(tx: &Tx, label: &Thing, rule: &Rule, to: bool) -> Result<(), CoreError> {
    let before = now(tx.conn, label, Field::PickOne)?;
    if before == json!(to) {
        return Ok(());
    }
    let group = label.column(tx.conn, "grp")?;
    let Some(group) = group.as_str() else {
        return Err(CoreError::Invalid(format!(
            "The label \"{}\" is in no group, so there is nothing to choose from.",
            label.column(tx.conn, "name")?.as_str().unwrap_or_default()
        )));
    };
    let known = Known::read(tx.conn, label.team)?;
    if to {
        lose(tx, losing(tx.conn, label, group, false)?)?;
    } else if label.team.is_some()
        && let Some(for_all) = known
            .all
            .iter()
            .find(|one| one.team.is_none() && one.is_in(group) && one.pick_one)
    {
        return Err(CoreError::Invalid(format!(
            "The group \"{}\" is also one for every team, and there it allows one label at most. \
             Change it there first.",
            for_all.group.as_deref().unwrap_or_default()
        )));
    }
    for one in known.own().filter(|one| one.is_in(group)) {
        tx.conn.execute(
            "UPDATE labels SET pick_one = ?1 WHERE id = ?2",
            params![to, one.id],
        )?;
    }
    let said = label.said().field(Field::PickOne, before, json!(to));
    said.save(tx, rule.event)
}
