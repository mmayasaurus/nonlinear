//! The labels of issues and projects: how one is written, which ones a team has, and what
//! putting one on something does.

use std::collections::HashMap;

use nonlinear_wire::name_key;
use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::edit_events::Said;
use crate::edit_forms::{Diff, object};
use crate::issues::{Found, breaks_line};
use crate::sizes::{LABEL, LABELS, SHORTER, at_most};
use crate::{Actor, Change, CoreError, Field, Tx};

/// The label that means the owner checks the work in person.
pub(crate) const OWNER_CHECKS: &str = "I want to see it";

/// A label as someone wrote it.
pub(crate) struct Label<'a> {
    pub written: &'a str,
    group: Option<&'a str>,
    name: &'a str,
    pub key: LabelKey,
}

/// A label's group, if it has one, and its name, in the form names are compared
/// in. Compared here because SQLite only ignores capitals in plain English
/// letters.
pub(crate) type LabelKey = (Option<String>, String);

fn label_key(group: Option<&str>, name: &str) -> LabelKey {
    (group.map(name_key), name_key(name))
}

/// The labels that a team's issues can have, and those that one issue or project has.
/// Read once for however many labels it is given.
#[derive(Default)]
pub(crate) struct Labels {
    pub known: HashMap<LabelKey, i64>,
    /// How each of them is written, by its number. Two of them can be written the same.
    keys: HashMap<i64, LabelKey>,
    /// By the form it is compared in.
    groups: HashMap<String, Group>,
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

pub(crate) fn parse_label(written: &str) -> Result<Label<'_>, CoreError> {
    at_most(LABEL, written, "A label", SHORTER)?;
    let (group, name) = match written.split_once('›') {
        Some((group, name)) => (Some(group.trim()), name.trim()),
        None => (None, written.trim()),
    };
    // A part that shows as nothing is as good as missing.
    let blank = |part: &str| name_key(part).is_empty();
    if blank(name)
        || group.is_some_and(blank)
        || name.contains('›')
        || written.chars().any(breaks_line)
    {
        return Err(not_a_label(written));
    }
    Ok(Label {
        written,
        group,
        name,
        key: label_key(group, name),
    })
}

fn not_a_label(written: &str) -> CoreError {
    CoreError::Invalid(format!(
        "\"{written}\" isn't a label. Write it on one line, as Name or as Group › Name."
    ))
}

/// The two parts of a label that were given one by one, each as it is stored.
pub(crate) fn clean_label<'a>(
    group: Option<&'a str>,
    name: &'a str,
) -> Result<(Option<&'a str>, &'a str), CoreError> {
    let (group, name) = (group.map(str::trim), name.trim());
    let written = in_group(group, name);
    let read = parse_label(&written)?;
    // Written together they have to come apart where they were put together.
    if (read.group, read.name) != (group, name) {
        return Err(not_a_label(&written));
    }
    Ok((group, name))
}

/// A label as it is shown.
pub(crate) fn in_group(group: Option<&str>, name: &str) -> String {
    match group {
        Some(group) => format!("{group} › {name}"),
        None => name.to_owned(),
    }
}

/// Whether that is the label for the owner's own look.
pub(crate) fn own_look(group: Option<&str>, name: &str) -> bool {
    label_key(group, name) == label_key(None, OWNER_CHECKS)
}

/// The labels someone wrote, each of them once: spelled as at first, and in the
/// place where it is last, because the last one of a pick-one group stays.
pub(crate) fn parse_labels(written: &[String]) -> Result<Vec<Label<'_>>, CoreError> {
    let mut found: HashMap<LabelKey, (usize, Label)> = HashMap::new();
    for (place, written) in written.iter().enumerate() {
        let label = parse_label(written)?;
        found
            .entry(label.key.clone())
            .and_modify(|(last, _)| *last = place)
            .or_insert((place, label));
        if found.len() > LABELS {
            return Err(CoreError::Invalid(format!(
                "An issue can have {LABELS} labels at most. Leave out the ones that matter least."
            )));
        }
    }
    let mut found: Vec<(usize, Label)> = found.into_values().collect();
    found.sort_by_key(|(last, _)| *last);
    Ok(found.into_iter().map(|(_, label)| label).collect())
}

/// The labels that an issue or project has, those in the trash too, in the order in
/// which they were put on.
fn worn(conn: &Connection, on: On) -> Result<Vec<Worn>, CoreError> {
    let (table, column, id) = on.stored();
    let mut statement = conn.prepare(&format!(
        "SELECT labels.id, labels.grp, labels.name, labels.trashed_at IS NULL, labels.team_id IS NULL
         FROM {table} worn
         JOIN labels ON labels.id = worn.label_id
         WHERE worn.{column} = ?1 ORDER BY worn.id"
    ))?;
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

/// The numbers of the labels that show, the lowest first.
pub(crate) fn shown_now(conn: &Connection, on: On) -> Result<Value, CoreError> {
    let worn = worn(conn, on)?;
    let mut shown: Vec<i64> = worn.iter().filter(|w| w.shows).map(|w| w.id).collect();
    shown.sort_unstable();
    Ok(json!(shown))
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
        if matches!(on, On::Project(_)) {
            labels.wearer = "A project";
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
            "SELECT id, grp, name, pick_one FROM labels
             WHERE (team_id = ?1 OR team_id IS NULL) AND trashed_at IS NULL
             ORDER BY team_id IS NULL, id",
        )?;
        let mut rows = statement.query([team])?;
        while let Some(row) = rows.next()? {
            let (id, group, name): (i64, Option<String>, String) =
                (row.get(0)?, row.get(1)?, row.get(2)?);
            let pick_one: bool = row.get(3)?;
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
        self.swap_on_issue(tx, issue, swap)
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
                    let (id, key) = known.ok_or_else(|| {
                        CoreError::Invalid(format!(
                            "The labels name number {label}, and this team has no such label."
                        ))
                    })?;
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
    /// off, but not one that nobody has heard of: that is a slip.
    fn ones_meant(&self, label: &Value) -> Result<Vec<i64>, CoreError> {
        let Some(words) = label.as_str() else {
            return Ok(label.as_i64().into_iter().collect());
        };
        let key = parse_label(words)?.key;
        let on = self.worn.iter().filter(|worn| worn.key == key);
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
                stay.retain(|worn| worn.key.0 != one.key.0);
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

    /// Whether an edit finds what it expects. Two who change different ones don't undo each
    /// other, so that is only about what would come off: all of it has to be spoken of, in
    /// the edit itself or in what it expects to find there.
    pub(crate) fn as_seen(&self, change: &Change) -> Result<bool, CoreError> {
        let (Some(seen), Some(diff)) = (object(&change.from), object(&change.to)) else {
            return Ok(true);
        };
        Ok(!self.takes_more_off(&self.asked(&diff)?, &diff, &seen))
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
    /// own look brings its level of proof along, and takes it away again.
    pub(crate) fn swap_on_issue(
        &mut self,
        tx: &Tx,
        issue: &Found,
        swap: Swap,
    ) -> Result<bool, CoreError> {
        if swap.is_nothing() {
            return Ok(false);
        }
        let own_look = label_key(None, OWNER_CHECKS);
        let comes = swap.on.iter().any(|wanted| wanted.key == own_look);
        let goes = |worn: &Worn| worn.key == own_look && swap.off.contains(&worn.id);
        let goes = self.worn.iter().any(goes);
        if goes && tx.ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(format!(
                "Only the owner takes the label \"{OWNER_CHECKS}\" off an issue. Leave a \
                 comment if nobody has to look."
            )));
        }
        let added = self.do_swap(tx, On::Issue(issue.id), issue.team, &swap)?;
        let mut said = note_swap(Said::of_issue(issue.id), &added, &swap.off);
        // The issue's own level, which is nothing while it follows the rules.
        let sql = "SELECT proof_level FROM issues WHERE id = ?1";
        let own: Option<String> = tx.conn.query_row(sql, [issue.id], |r| r.get(0))?;
        let level = match own.as_deref() {
            _ if comes => Some("owner"),
            Some("owner") if goes => None,
            own => own,
        };
        if comes || level != own.as_deref() {
            tx.conn.execute(
                "UPDATE issues SET proof_level = ?1 WHERE id = ?2",
                params![level, issue.id],
            )?;
            said = said.field(Field::ProofLevel, json!(own), json!(level));
        }
        said.save(tx, "issue.label")?;
        Ok(true)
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
