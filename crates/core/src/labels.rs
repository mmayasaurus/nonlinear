//! The labels of issues and projects: which ones a team has, and what putting one on
//! something does. How one is written is in `label_names.rs`.

use std::collections::HashMap;

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::edit::Purpose;
use crate::edit_events::{Said, name_of};
use crate::edit_forms::{Diff, object};
use crate::edit_issue::one_was_there;
use crate::issues::{Found, issue_name};
use crate::label_names::{Label, LabelKey, OWNER_CHECKS, in_group, label_key, parse_label};
use crate::sizes::LABELS;
use crate::things::begin;
use crate::trash::Binned;
use crate::undo::Event;
use crate::views::shown;
use crate::{Actor, Change, ChangedSince, CoreError, Field, Ms, TrashKind, Tx, given_back};

/// The labels that a team's issues can have, and those that one issue or project has.
/// Read once for however many labels it is given.
#[derive(Default)]
pub(crate) struct Labels {
    pub known: HashMap<LabelKey, i64>,
    /// How each of them is written, by its number. Two of them can be written the same.
    keys: HashMap<i64, LabelKey>,
    /// Those that are in the trash, by their numbers, as a person reads them.
    in_the_trash: HashMap<i64, String>,
    /// Those of other teams, each with its team's prefix. Not read for a new issue, which
    /// names its labels in words.
    elsewhere: HashMap<i64, (String, String)>,
    /// By the form it is compared in.
    groups: HashMap<String, Group>,
    /// The highest number that a label has. None is ever deleted, so each number up to this
    /// one is a label's, of any team or in the trash. Not read for a new issue, which has none
    /// to take off.
    newest: i64,
    /// What has them, as a sentence begins.
    wearer: &'static str,
    pub worn: Vec<Worn>,
}

/// What can have labels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub(crate) enum On {
    Issue(i64),
    Project(i64),
}

impl On {
    /// The table that says which labels it has, the column with its number there, and
    /// that number.
    fn stored(self) -> (&'static str, &'static str, i64) {
        match self {
            On::Issue(id) => ("issue_labels", "issue_id", id),
            On::Project(id) => ("project_labels", "project_id", id),
        }
    }

    /// As a sentence begins with it.
    pub(crate) fn called(self, conn: &Connection) -> Result<String, CoreError> {
        match self {
            On::Issue(id) => issue_name(conn, id),
            On::Project(id) => Ok(begin(&Binned::numbered(conn, TrashKind::Project, id)?.name)),
        }
    }
}

/// A group of labels.
struct Group {
    /// As it was first written.
    name: String,
    /// Decided for the group as a whole: one label with the flag is enough.
    pick_one: bool,
}

/// A label that the issue or project has.
#[derive(Debug, Clone)]
pub(crate) struct Worn {
    pub id: i64,
    pub key: LabelKey,
    /// It isn't in the trash, so it shows.
    pub shows: bool,
    /// It is one for every team.
    pub everywhere: bool,
}

impl Worn {
    pub(crate) fn is_own_look(&self) -> bool {
        self.key == label_key(None, OWNER_CHECKS)
    }
}

/// A label that is to be put on. One that isn't there yet has no number.
struct Wanted<'a> {
    id: Option<i64>,
    key: LabelKey,
    new: Option<Label<'a>>,
}

/// What putting some labels on and taking others off comes to, before it is done.
pub(crate) struct Swap<'a> {
    on: Vec<Wanted<'a>>,
    pub off: Vec<i64>,
}

impl Swap<'_> {
    pub(crate) fn is_nothing(&self) -> bool {
        self.on.is_empty() && self.off.is_empty()
    }
}

/// The labels that an issue or project has, those in the trash too, in the order in
/// which they were put on.
fn worn(conn: &Connection, on: On) -> Result<Vec<Worn>, CoreError> {
    let (sql, id) = match on {
        On::Issue(id) => (
            "SELECT labels.id, labels.grp, labels.name,
                    labels.trashed_at IS NULL AND teams.trashed_at IS NULL,
                    labels.team_id IS NULL
             FROM issue_labels worn
             JOIN labels ON labels.id = worn.label_id
             LEFT JOIN teams ON teams.id = labels.team_id
             WHERE worn.issue_id = ?1 ORDER BY worn.id",
            id,
        ),
        On::Project(id) => (
            "SELECT labels.id, labels.grp, labels.name,
                    labels.trashed_at IS NULL AND teams.trashed_at IS NULL
                        AND (labels.team_id IS NULL OR labels.team_id = projects.team_id),
                    labels.team_id IS NULL
             FROM project_labels worn
             JOIN projects ON projects.id = worn.project_id
             JOIN labels ON labels.id = worn.label_id
             LEFT JOIN teams ON teams.id = labels.team_id
             WHERE worn.project_id = ?1 ORDER BY worn.id",
            id,
        ),
    };
    let mut statement = conn.prepare(sql)?;
    let worn = statement
        .query_map([id], |r| {
            let (group, name): (Option<String>, String) = (r.get(1)?, r.get(2)?);
            Ok(Worn {
                id: r.get(0)?,
                key: label_key(group.as_deref(), &name),
                shows: r.get(3)?,
                everywhere: r.get(4)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(worn)
}

impl Labels {
    /// A name from outside never goes into a sentence of ours.
    fn called(id: i64, group: Option<&str>, name: &str, outside: bool) -> String {
        if outside {
            format!("Label number {id}")
        } else {
            format!("The label \"{}\"", given_back(&in_group(group, name)))
        }
    }

    fn cant_be_put_on(&self, label: &Value) -> CoreError {
        let id = label.as_i64();
        if let Some(name) = id.and_then(|id| self.in_the_trash.get(&id)) {
            return CoreError::Invalid(format!("{name} is in the trash. Put it back first."));
        }
        // An issue can have gone to another team since it had that label.
        if let Some((name, team)) = id.and_then(|id| self.elsewhere.get(&id)) {
            return CoreError::Invalid(format!(
                "{name} belongs to the team {team}. {} of another team can't have it.",
                self.wearer
            ));
        }
        no_such_number(label)
    }
}

fn no_such_number(label: &Value) -> CoreError {
    CoreError::Invalid(format!(
        "The labels name number {label}, and this team has no such label."
    ))
}

/// The numbers of the labels that show, the lowest first.
pub(crate) fn shown_now(conn: &Connection, on: On) -> Result<Value, CoreError> {
    let worn = worn(conn, on)?;
    let mut shown: Vec<i64> = worn.iter().filter(|w| w.shows).map(|w| w.id).collect();
    shown.sort_unstable();
    Ok(json!(shown))
}

/// The labels for the owner's own look that an issue has, those in the trash too.
pub(crate) fn own_looks(conn: &Connection, issue: i64) -> Result<Vec<Worn>, CoreError> {
    let mut looks = worn(conn, On::Issue(issue))?;
    looks.retain(Worn::is_own_look);
    Ok(looks)
}

/// Whether one of these labels is there to see.
pub(crate) fn one_shows(looks: &[Worn]) -> bool {
    looks.iter().any(|look| look.shows)
}

/// The level of proof that an issue has of its own. Nothing while it follows the rules.
pub(crate) fn own_level(conn: &Connection, issue: i64) -> Result<Option<String>, CoreError> {
    let sql = "SELECT proof_level FROM issues WHERE id = ?1";
    Ok(conn.query_row(sql, [issue], |r| r.get(0))?)
}

/// When the label went into the trash, if it was still there at this point.
pub(crate) fn in_trash_since(
    conn: &Connection,
    label: i64,
    before: i64,
) -> Result<Option<(i64, i64)>, CoreError> {
    let sql = "SELECT id, step FROM events WHERE kind = 'label.trash'
               AND id = (SELECT max(id) FROM events WHERE id < ?2
                   AND kind IN ('label.trash', 'label.put_back') AND after ->> 'label' = ?1)";
    Ok(conn
        .query_row(sql, [label, before], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?)
}

pub(crate) struct LevelChange {
    pub step: i64,
    pub beside_label: bool,
    pub chosen: bool,
    by: String,
    at: Ms,
}

impl LevelChange {
    pub(crate) fn question(
        self,
        conn: &Connection,
        issue: i64,
        now: Option<String>,
        back: Option<String>,
    ) -> Result<ChangedSince, CoreError> {
        Ok(ChangedSince {
            what: issue_name(conn, issue)?,
            field: Some(Field::ProofLevel),
            called: Field::ProofLevel.called().into(),
            now,
            back,
            by: Some(shown(conn, self.by)?),
            at: Some(self.at),
            also: None,
        })
    }
}

/// Follow an undo back to the choice it restored. A move or a label can
/// bring a level on the way back without having changed it on the way there.
pub(crate) fn level_since(
    conn: &Connection,
    issue: i64,
    after: i64,
    mut before: i64,
) -> Result<Option<LevelChange>, CoreError> {
    let mut statement = conn.prepare_cached(
        "SELECT it.step, it.actor, it.at, it.op IS 'edit' AND it.after ->> 'own_look' IS 1,
                original.id, original.before ->> 'own_look' IS 1,
                it.op IS 'edit' AND it.kind = 'issue.proof_level'
         FROM events it LEFT JOIN events original ON original.id = (
             SELECT min(id) FROM events WHERE issue_id = ?1 AND id >= it.undoes
               AND step = it.undoes AND before -> 'fields' -> 'proof_level' IS NOT NULL)
         WHERE it.id = (SELECT max(id) FROM events WHERE issue_id = ?1
             AND id > ?2 AND id < ?3 AND after -> 'fields' -> 'proof_level' IS NOT NULL)",
    )?;
    let mut beside_label = false;
    loop {
        let mut rows = statement.query([issue, after, before])?;
        let Some(row) = rows.next()? else {
            return Ok(None);
        };
        // Go back to the first level change for this issue. A label can
        // have come off earlier in the same step.
        beside_label |= row.get::<_, bool>(5)?;
        if let Some(first) = row.get::<_, Option<i64>>(4)?
            && first > after
            && first < before
        {
            before = first;
            continue;
        }
        return Ok(Some(LevelChange {
            step: row.get(0)?,
            by: row.get(1)?,
            at: row.get(2)?,
            beside_label: beside_label || row.get(3)?,
            chosen: row.get(6)?,
        }));
    }
}

pub(crate) fn changed_in_trash(
    conn: &Connection,
    issue: i64,
    label: i64,
    before: i64,
) -> Result<bool, CoreError> {
    let Some((gone, _)) = in_trash_since(conn, label, before)? else {
        return Ok(false);
    };
    Ok(level_since(conn, issue, gone, before)?.is_some_and(|change| !change.beside_label))
}

/// Whether the owner's level has to come with that label when an undo puts it on again.
/// The history says what the level was when it was on. If somebody chose another level
/// beside the label, it is as they left it. If the history didn't keep that yet, it comes, or an
/// agent could pass what the owner wants to see.
pub(crate) fn owner_comes_along(
    conn: &Connection,
    issue: i64,
    event: &Event,
    worn: &[Worn],
) -> Result<bool, CoreError> {
    let changed = event.before["fields"].get(name_of(Field::ProofLevel));
    let level = changed.or(event.before.get("own_level"));
    // A later level replaces the one in the history. Keep it only if it
    // was chosen beside another visible label.
    if let Some(change) = level_since(conn, issue, event.id, i64::MAX)? {
        return Ok(!change.beside_label);
    }
    if level.is_none_or(|level| level == "owner") {
        return Ok(true);
    }
    for label in worn {
        if label.shows && label.is_own_look() && changed_in_trash(conn, issue, label.id, event.id)?
        {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Whether the step of this event has changed the issue's level by a line of its own. Then it
/// goes back by that one.
fn level_has_its_own_line(conn: &Connection, event: i64) -> Result<bool, CoreError> {
    let sql = "SELECT EXISTS(SELECT 1 FROM events it
                   JOIN events made ON made.issue_id = it.issue_id AND made.id >= it.step
                       AND made.step = it.step
                   WHERE it.id = ?1 AND made.kind = 'issue.proof_level')";
    Ok(conn.query_row(sql, [event], |r| r.get(0))?)
}

/// Which of these labels aren't in the trash, the lowest first.
pub(crate) fn those_that_show(conn: &Connection, labels: &[i64]) -> Result<Vec<i64>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT l.id FROM labels l LEFT JOIN teams t ON t.id=l.team_id
         WHERE l.id IN (SELECT value FROM json_each(?1))
           AND l.trashed_at IS NULL AND t.trashed_at IS NULL ORDER BY l.id",
    )?;
    let shown = statement
        .query_map([json!(labels).to_string()], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(shown)
}

/// Takes one label off, and nothing more.
pub(crate) fn take_off(conn: &Connection, on: On, label: i64) -> Result<(), CoreError> {
    let (table, column, id) = on.stored();
    conn.execute(
        &format!("DELETE FROM {table} WHERE {column} = ?1 AND label_id = ?2"),
        [id, label],
    )?;
    Ok(())
}

/// Puts one label on, and nothing more. It is the last one that was put on then.
pub(crate) fn put_on(conn: &Connection, on: On, label: i64) -> Result<(), CoreError> {
    let (table, column, id) = on.stored();
    conn.execute(
        &format!("INSERT INTO {table}({column}, label_id) VALUES(?1, ?2)"),
        [id, label],
    )?;
    Ok(())
}

/// The event that says which labels came on and off, as an edit has it.
pub(crate) fn note_swap(said: Said, on: &[i64], off: &[i64]) -> Said {
    said.field(
        Field::Labels,
        json!({ "add": off, "remove": on }),
        json!({ "add": on, "remove": off }),
    )
}

impl Labels {
    /// What can be put on something of a team, and what it has.
    pub(crate) fn on(conn: &Connection, on: On, team: i64) -> Result<Labels, CoreError> {
        let mut labels = Labels::of_team(conn, team)?;
        labels.worn = worn(conn, on)?;
        let sql = "SELECT coalesce(max(id), 0) FROM labels";
        labels.newest = conn.query_row(sql, [], |r| r.get(0))?;
        if matches!(on, On::Project(_)) {
            labels.wearer = "A project";
        }
        let mut statement = conn.prepare(
            "SELECT labels.id, grp, labels.name, teams.prefix,
                    EXISTS(SELECT 1 FROM imported_ids WHERE kind='label' AND ours=labels.id)
             FROM labels
             JOIN teams ON teams.id = labels.team_id
             WHERE labels.team_id != ?1 AND labels.emptied_at IS NULL",
        )?;
        let mut rows = statement.query([team])?;
        while let Some(row) = rows.next()? {
            let (group, name): (Option<String>, String) = (row.get(1)?, row.get(2)?);
            let id = row.get(0)?;
            let called = Self::called(id, group.as_deref(), &name, row.get(4)?);
            labels.elsewhere.insert(id, (called, row.get(3)?));
        }
        Ok(labels)
    }

    /// The team's own labels and those for every team, leaving out the trash, for
    /// an issue that has none yet. Where two are the same, the team's own counts.
    pub(crate) fn of_team(conn: &Connection, team: i64) -> Result<Labels, CoreError> {
        let mut labels = Labels {
            wearer: "An issue",
            ..Labels::default()
        };
        let mut statement = conn.prepare(
            "SELECT id, grp, name, pick_one, trashed_at IS NOT NULL FROM labels
             WHERE (team_id = ?1 OR team_id IS NULL) AND emptied_at IS NULL
             ORDER BY team_id IS NULL, id",
        )?;
        let mut rows = statement.query([team])?;
        while let Some(row) = rows.next()? {
            let (id, group, name): (i64, Option<String>, String) =
                (row.get(0)?, row.get(1)?, row.get(2)?);
            let (pick_one, in_the_trash): (bool, bool) = (row.get(3)?, row.get(4)?);
            if in_the_trash {
                let outside = crate::imported::from_outside(conn, "label", id)?;
                let called = Self::called(id, group.as_deref(), &name, outside);
                labels.in_the_trash.insert(id, called);
                continue;
            }
            let key = label_key(group.as_deref(), &name);
            labels.keys.insert(id, key.clone());
            if let (Some(name), Some(key)) = (group, &key.0) {
                labels
                    .groups
                    .entry(key.clone())
                    .and_modify(|group| group.pick_one |= pick_one)
                    .or_insert(Group { name, pick_one });
            }
            labels.known.entry(key).or_insert(id);
        }
        Ok(labels)
    }

    /// Puts a label on an issue, making it if there is none like it. In a pick-one
    /// group, this takes away the issue's other labels of that group. Says whether
    /// anything changed.
    pub(crate) fn put(&mut self, tx: &Tx, issue: &Found, label: Label) -> Result<bool, CoreError> {
        let wanted = self.in_words(label);
        let swap = self.swap(vec![wanted], Vec::new())?;
        self.swap_on_issue(tx, issue, swap, Purpose::Change)
    }

    fn in_words<'a>(&self, label: Label<'a>) -> Wanted<'a> {
        Wanted {
            id: self.known.get(&label.key).copied(),
            key: label.key.clone(),
            new: Some(label),
        }
    }

    /// What an edit asks for: labels by their numbers or in words.
    pub(crate) fn asked<'a>(&self, diff: &'a Diff) -> Result<Swap<'a>, CoreError> {
        let mut off = Vec::new();
        for label in &diff.remove {
            off.extend(self.ones_meant(label)?);
        }
        let mut on = Vec::new();
        for label in &diff.add {
            on.push(match label.as_str() {
                Some(words) => self.in_words(parse_label(words)?),
                None => {
                    let known = label
                        .as_i64()
                        .and_then(|id| Some((id, self.keys.get(&id)?)));
                    let (id, key) = known.ok_or_else(|| self.cant_be_put_on(label))?;
                    Wanted {
                        id: Some(id),
                        key: key.clone(),
                        new: None,
                    }
                }
            });
        }
        self.swap(on, off)
    }

    /// Which of the labels that are on are meant. One that isn't on is as good as taken
    /// off, but not one that nobody has heard of: that is a slip. A name is only ever of one
    /// that shows. A number can also be of one that is in the trash or another team's by now,
    /// so that a change can still be taken back.
    fn ones_meant(&self, label: &Value) -> Result<Vec<i64>, CoreError> {
        let Some(words) = label.as_str() else {
            let id = label.as_i64().filter(|id| *id <= self.newest);
            return Ok(vec![id.ok_or_else(|| no_such_number(label))?]);
        };
        let key = parse_label(words)?.key;
        let on = self
            .worn
            .iter()
            .filter(|worn| worn.shows && worn.key == key);
        let on: Vec<i64> = on.map(|worn| worn.id).collect();
        if on.is_empty() && !self.known.contains_key(&key) {
            return Err(CoreError::Invalid(format!(
                "This team has no label \"{words}\"."
            )));
        }
        Ok(on)
    }

    /// Works out what has to come off so that the others can be put on, one after the
    /// other.
    fn swap<'a>(&self, wanted: Vec<Wanted<'a>>, off: Vec<i64>) -> Result<Swap<'a>, CoreError> {
        let mut stay = self.worn.clone();
        let shown = |worn: &[Worn]| worn.iter().filter(|worn| worn.shows).count();
        let before = shown(&stay);
        stay.retain(|worn| !off.contains(&worn.id));
        let mut on: Vec<Wanted> = Vec::new();
        for one in wanted {
            let there = |id: i64| stay.iter().any(|worn| worn.id == id);
            if one.id.is_some_and(there) || on.iter().any(|other| other.key == one.key) {
                continue;
            }
            if self.one_at_most(&one.key) {
                // One in the trash is in nobody's way. Nobody sees it, so they would lose it
                // without a word.
                stay.retain(|worn| !worn.shows || worn.key.0 != one.key.0);
                on.retain(|other| other.key.0 != one.key.0);
            }
            on.push(one);
        }
        // It may have more than that already, and then it can still swap one.
        let after = shown(&stay) + on.len();
        if after > LABELS && after > before {
            return Err(CoreError::Invalid(format!(
                "{} can have {LABELS} labels at most, and this one has no room for another. Take \
                 one off first, or say it in a comment.",
                self.wearer
            )));
        }
        let off = self.worn.iter().map(|worn| worn.id);
        let off = off.filter(|id| !stay.iter().any(|worn| worn.id == *id));
        Ok(Swap {
            on,
            off: off.collect(),
        })
    }

    /// Whether something can have only one label of this one's group. A new group is so,
    /// also one whose labels are all in the trash.
    pub(crate) fn one_at_most(&self, key: &LabelKey) -> bool {
        key.0.as_ref().is_some_and(|group| {
            let there = self.groups.get(group);
            there.is_none_or(|group| group.pick_one)
        })
    }

    /// The groups that allow one label at most, each in the form that it is compared in.
    pub(crate) fn allow_one(&self) -> impl Iterator<Item = &str> {
        let groups = self.groups.iter().filter(|(_, group)| group.pick_one);
        groups.map(|(key, _)| key.as_str())
    }

    /// Whether this label is in this group, in the form that it is compared in.
    pub(crate) fn is_in(&self, label: i64, group: &str) -> bool {
        let key = self.keys.get(&label);
        key.is_some_and(|key| key.0.as_deref() == Some(group))
    }

    /// How the group of a label is written.
    pub(crate) fn group_of(&self, label: i64) -> Option<&str> {
        let key = self.keys.get(&label)?.0.as_ref()?;
        self.groups.get(key).map(|group| &*group.name)
    }

    /// Which of these labels something can have side by side, in their order: of a group with
    /// one at most the last one. And those for which there is no room.
    pub(crate) fn with_room_for(&self, labels: &[i64]) -> (Vec<i64>, Vec<i64>) {
        let mut taken: Vec<&LabelKey> = Vec::new();
        let (mut stay, mut go) = (Vec::new(), Vec::new());
        for id in labels.iter().rev() {
            // One in the trash is in no group's way.
            if let Some(key) = self.keys.get(id).filter(|key| self.one_at_most(key)) {
                if taken.iter().any(|other| other.0 == key.0) {
                    go.push(*id);
                    continue;
                }
                taken.push(key);
            }
            stay.push(*id);
        }
        stay.reverse();
        (stay, go)
    }

    /// Whether an edit finds what it expects. Two who change different ones don't undo each
    /// other, so that is only about what would come off: all of it has to be spoken of, in
    /// the edit itself or in what it expects to find there.
    ///
    /// On the way back all that came off has to come on again. By now two of them can be in a
    /// group that allows only one.
    pub(crate) fn as_seen(&self, change: &Change, purpose: Purpose) -> Result<bool, CoreError> {
        let (Some(seen), Some(diff)) = (object(&change.from), object(&change.to)) else {
            return Ok(true);
        };
        let swap = self.asked(&diff)?;
        let all_come = match purpose {
            Purpose::Change => true,
            Purpose::TakeBack { .. } => self.all_come_on(&swap, &diff),
        };
        Ok(all_come && !self.takes_more_off(&swap, &diff, &seen))
    }

    pub(crate) fn all_come_on(&self, swap: &Swap, diff: &Diff) -> bool {
        let stays = |id: i64| self.worn.iter().any(|worn| worn.id == id) && !swap.off.contains(&id);
        let comes = |id: i64| swap.on.iter().any(|wanted| wanted.id == Some(id));
        let mut wanted = diff.add.iter().filter_map(Value::as_i64);
        wanted.all(|id| comes(id) || stays(id))
    }

    fn takes_more_off(&self, swap: &Swap, diff: &Diff, seen: &Diff) -> bool {
        let spoken_of = |id: i64| {
            let is_it = |label: &Value| match label.as_str() {
                None => label.as_i64() == Some(id),
                Some(words) => parse_label(words).is_ok_and(|label| {
                    let worn = self.worn.iter().find(|worn| worn.id == id);
                    worn.is_some_and(|worn| worn.key == label.key)
                }),
            };
            diff.remove.iter().chain(&seen.add).any(is_it)
        };
        !swap.off.iter().all(|id| spoken_of(*id))
    }

    /// Does it, and says which labels came on. Those that nobody has are made.
    pub(crate) fn do_swap(
        &mut self,
        tx: &Tx,
        on: On,
        team: i64,
        swap: &Swap,
    ) -> Result<Vec<i64>, CoreError> {
        for label in &swap.off {
            take_off(tx.conn, on, *label)?;
        }
        self.worn.retain(|worn| !swap.off.contains(&worn.id));
        let mut added = Vec::new();
        for wanted in &swap.on {
            let id = match (wanted.id, &wanted.new) {
                (Some(id), _) => id,
                (None, Some(label)) => self.make(tx, team, label)?,
                (None, None) => continue,
            };
            put_on(tx.conn, on, id)?;
            self.worn.push(Worn {
                id,
                key: wanted.key.clone(),
                shows: true,
                everywhere: false,
            });
            added.push(id);
        }
        Ok(added)
    }

    /// Changes an issue's labels and says so in the history. The label for the owner's
    /// own look brings its level of proof along, and the last such label takes it away again.
    ///
    /// On the way back, what became of the level then is in the history too, and goes back by
    /// itself. But the level can be another one since a line that says nothing about it, and the
    /// label never comes back without it.
    pub(crate) fn swap_on_issue(
        &mut self,
        tx: &Tx,
        issue: &Found,
        swap: Swap,
        purpose: Purpose,
    ) -> Result<bool, CoreError> {
        if swap.is_nothing() {
            return Ok(false);
        }
        let own_look = label_key(None, OWNER_CHECKS);
        let comes = swap.on.iter().any(|wanted| wanted.key == own_look);
        let one_goes = |worn: &Worn| worn.is_own_look() && swap.off.contains(&worn.id);
        let one_goes = self.worn.iter().any(one_goes);
        if one_goes && tx.ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(format!(
                "Only the owner takes the label \"{OWNER_CHECKS}\" off an issue. Leave a \
                 comment if nobody has to look."
            )));
        }
        let was_there = one_was_there(tx, issue.id, &own_looks(tx.conn, issue.id)?)?;
        let added = self.do_swap(tx, On::Issue(issue.id), issue.team, &swap)?;
        let mut said = note_swap(Said::of_issue(issue.id), &added, &swap.off);
        let is_there = self
            .worn
            .iter()
            .any(|worn| worn.shows && worn.is_own_look());
        let all_gone = one_goes && !is_there;
        let own = own_level(tx.conn, issue.id)?;
        let level = match (own.as_deref(), purpose) {
            (own, Purpose::TakeBack { event, .. }) => {
                let line = Event::read(tx.conn, event)?;
                let along = comes && owner_comes_along(tx.conn, issue.id, &line, &self.worn)?;
                if along && !level_has_its_own_line(tx.conn, event)? {
                    Some("owner")
                } else {
                    own
                }
            }
            (_, Purpose::Change) if comes => Some("owner"),
            (Some("owner"), Purpose::Change) if all_gone => None,
            (own, Purpose::Change) => own,
        };
        if level == own.as_deref() && (comes || one_goes) {
            said = said.note("own_level", json!(own), json!(level));
        }
        if level != own.as_deref() {
            tx.conn.execute(
                "UPDATE issues SET proof_level = ?1 WHERE id = ?2",
                params![level, issue.id],
            )?;
            // As with a change of the level itself, for whoever takes this back.
            said = said
                .note("own_look", json!(was_there), json!(is_there))
                .field(Field::ProofLevel, json!(own), json!(level));
        }
        said.save(tx, "issue.label")?;
        Ok(true)
    }

    /// The label for the owner's own look, made if there is none yet.
    pub(crate) fn own_look(&mut self, tx: &Tx, team: i64) -> Result<i64, CoreError> {
        let label = parse_label(OWNER_CHECKS)?;
        match self.known.get(&label.key) {
            Some(id) => Ok(*id),
            None => self.make(tx, team, &label),
        }
    }

    /// Makes a label for a team and gives back its id. A group that exists keeps
    /// the way it was first written, and a new one is pick-one. The label isn't
    /// added to `known`: each is put on an issue once.
    fn make(&mut self, tx: &Tx, team: i64, label: &Label) -> Result<i64, CoreError> {
        let group = label.key.0.as_ref().zip(label.group).map(|(key, name)| {
            &*self.groups.entry(key.clone()).or_insert_with(|| Group {
                name: name.into(),
                pick_one: true,
            })
        });
        let name = group.map(|group| &group.name);
        tx.conn.execute(
            "INSERT INTO labels(team_id, grp, pick_one, name) VALUES(?1, ?2, ?3, ?4)",
            params![
                team,
                name,
                group.is_some_and(|group| group.pick_one),
                label.name
            ],
        )?;
        let id = tx.conn.last_insert_rowid();
        self.keys.insert(id, label.key.clone());
        tx.event(
            "label.create",
            None,
            Value::Null,
            json!({ "label": id, "team": team, "group": name, "name": label.name }),
        )?;
        Ok(id)
    }
}
