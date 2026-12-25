//! The labels of issues: how one is written, which ones a team has, and what
//! putting one on an issue does.

use std::collections::HashMap;

use nonlinear_wire::name_key;
use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::issues::{Found, breaks_line};
use crate::sizes::{LABEL, LABELS, SHORTER, at_most};
use crate::{CoreError, Tx};

/// The label that means the owner checks the work in person.
const OWNER_CHECKS: &str = "I want to see it";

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

/// The labels that a team's issues can have, and those that one issue has. Read
/// once for however many labels the issue is given.
#[derive(Default)]
pub(crate) struct Labels {
    pub known: HashMap<LabelKey, i64>,
    /// By the form it is compared in.
    groups: HashMap<String, Group>,
    pub worn: Vec<Worn>,
}

/// A group of labels.
struct Group {
    /// As it was first written.
    name: String,
    /// Decided for the group as a whole: one label with the flag is enough.
    pick_one: bool,
}

/// A label that the issue has.
pub(crate) struct Worn {
    id: i64,
    group: Option<String>,
    /// It isn't in the trash, so it shows.
    shows: bool,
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
        return Err(CoreError::Invalid(format!(
            "\"{written}\" isn't a label. Write it on one line, as Name or as Group › Name."
        )));
    }
    Ok(Label {
        written,
        group,
        name,
        key: label_key(group, name),
    })
}

fn too_many_labels() -> CoreError {
    CoreError::Invalid(format!(
        "An issue can have {LABELS} labels at most. Leave out the ones that matter least."
    ))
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
            return Err(too_many_labels());
        }
    }
    let mut found: Vec<(usize, Label)> = found.into_values().collect();
    found.sort_by_key(|(last, _)| *last);
    Ok(found.into_iter().map(|(_, label)| label).collect())
}

/// The labels an issue has, those in the trash too.
pub(crate) fn worn(conn: &Connection, issue: i64) -> Result<Vec<Worn>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT labels.id, labels.grp, labels.trashed_at IS NULL FROM issue_labels
         JOIN labels ON labels.id = issue_labels.label_id
         WHERE issue_labels.issue_id = ?1",
    )?;
    let worn = statement
        .query_map([issue], |r| {
            Ok(Worn {
                id: r.get(0)?,
                group: r.get::<_, Option<String>>(1)?.as_deref().map(name_key),
                shows: r.get(2)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(worn)
}

impl Labels {
    /// The team's own labels and those for every team, leaving out the trash, for
    /// an issue that has none yet. Where two are the same, the team's own counts.
    pub(crate) fn of_team(conn: &Connection, team: i64) -> Result<Labels, CoreError> {
        let mut labels = Labels::default();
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

    /// Puts a label on the issue, making it if there is none like it. In a
    /// pick-one group, this takes away the issue's other labels of that group.
    /// Says whether anything changed.
    pub(crate) fn put(&mut self, tx: &Tx, issue: &Found, label: &Label) -> Result<bool, CoreError> {
        let there = self.known.get(&label.key).copied();
        if there.is_some_and(|id| self.worn.iter().any(|worn| worn.id == id)) {
            return Ok(false);
        }
        let group = &label.key.0;
        // A new group is pick-one, also one whose labels are all in the trash.
        let pick_one = group.as_ref().is_some_and(|group| {
            let there = self.groups.get(group);
            there.is_none_or(|group| group.pick_one)
        });
        let (replaced, kept): (Vec<&Worn>, Vec<&Worn>) = self
            .worn
            .iter()
            .partition(|worn| pick_one && worn.group == *group);
        let shown = |of: &[&Worn]| of.iter().filter(|worn| worn.shows).count();
        // It may have more than that already, and then it can still swap one.
        if shown(&kept) >= LABELS && shown(&replaced) == 0 {
            // No call takes a label away, so nobody can be told to do that.
            return Err(CoreError::Invalid(format!(
                "An issue can have {LABELS} labels at most, and this one has no room for \
                 another. Say it in a comment instead."
            )));
        }
        let replaced: Vec<i64> = replaced.iter().map(|worn| worn.id).collect();
        let id = match there {
            Some(id) => id,
            None => self.make(tx, issue.team, label)?,
        };
        for old in &replaced {
            tx.conn.execute(
                "DELETE FROM issue_labels WHERE issue_id = ?1 AND label_id = ?2",
                [issue.id, *old],
            )?;
        }
        tx.conn.execute(
            "INSERT INTO issue_labels(issue_id, label_id) VALUES(?1, ?2)",
            [issue.id, id],
        )?;
        self.worn.retain(|worn| !replaced.contains(&worn.id));
        self.worn.push(Worn {
            id,
            group: group.clone(),
            shows: true,
        });
        let mut before = json!({ "labels": replaced });
        let mut after = json!({ "labels": [id] });
        if label.key == label_key(None, OWNER_CHECKS) {
            // The issue's own level, which is nothing while it follows the rules.
            let own: Option<String> = tx.conn.query_row(
                "SELECT proof_level FROM issues WHERE id = ?1",
                [issue.id],
                |r| r.get(0),
            )?;
            tx.conn.execute(
                "UPDATE issues SET proof_level = 'owner' WHERE id = ?1",
                [issue.id],
            )?;
            before["proof_level"] = json!(own);
            after["proof_level"] = json!("owner");
        }
        tx.event("issue.label", Some(issue.id), before, after)?;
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
        tx.event(
            "label.create",
            None,
            Value::Null,
            json!({ "label": id, "team": team, "group": name, "name": label.name }),
        )?;
        Ok(id)
    }
}
