//! An offline pass over a finished fetch. IDs in a Batch are Linear's own.
//! Keep the small lookup tables between passes, never a second set of bodies.
use crate::{
    Error, Kind, Progress, RawRead,
    people::People,
    text::{Links, Text},
};
use nonlinear_core::{
    Actor, Batch, By, CommentIn, Ctx, FileIn, ImportEffect, IssueIn, LINEAR, LabelIn, LinkIn,
    ParentIn, PastIn, ProjectIn, RelationIn, StatusIn, Store, TeamIn,
};
use nonlinear_wire::{
    Estimates, Scale, hex, is_readable_line, name_key, pasted::TITLE_LIMIT, stripped,
};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

pub use nonlinear_wire::{Choices, PersonId, StatusKind};

/// How a team estimates in Linear. Whether it takes 0 or has longer steps isn't asked there, so
/// a number that isn't a step here stays as it came. Nothing if Linear doesn't say.
fn scale(called: &str) -> Option<Estimates> {
    let scale = match called {
        "" => return None,
        "notUsed" => Scale::Off,
        "fibonacci" => Scale::Fibonacci,
        "exponential" => Scale::Doubling,
        "linear" => Scale::Even,
        "tShirt" => Scale::Shirts,
        // A new one of theirs. Its numbers show all the same.
        _ => Scale::Any,
    };
    Some(Estimates {
        scale,
        ..Estimates::default()
    })
}

pub fn suggest(raw: &dyn RawRead) -> Result<Choices, Error> {
    let mut choices = Choices::default();
    pages(raw, Kind::User, |rows| {
        for (id, user) in rows {
            if user["isMe"] == true && user["app"] != true {
                choices.me = Some(id);
            }
        }
        Ok(())
    })?;
    pages(raw, Kind::Label, |rows| {
        for (id, label) in rows {
            if label["isGroup"] == true {
                match name_key(word(&label, "name")).as_str() {
                    "TYPE" => choices.type_group = Some(id),
                    "AREA" => choices.area_group = Some(id),
                    _ => {}
                }
            }
        }
        Ok(())
    })?;
    Ok(choices)
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Odd {
    pub kind: Kind,
    /// The first example. Repeated fields have one line for the whole kind.
    pub id: String,
    pub what: String,
    pub why: String,
    pub count: u32,
    /// This note prevents saying that everything arrived.
    pub incomplete: bool,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Translated {
    /// Counts of source records, even when a record makes several rows here.
    pub made: BTreeMap<Kind, u32>,
    pub kept_only: BTreeMap<Kind, u32>,
    pub odd: Vec<Odd>,
    // The window groups equal notes. Comparison needs every source ID.
    pub(crate) kept_here: BTreeSet<(Kind, String)>,
    pub(crate) refused: BTreeMap<(Kind, String), String>,
    pub(crate) kept: BTreeSet<(Kind, String)>,
    pub(crate) uploads: BTreeMap<String, String>,
}

impl Translated {
    pub(crate) fn note(&mut self, kind: Kind, id: &str, what: &str, why: &str) {
        self.record_note(kind, id, what, why, false);
    }

    pub(crate) fn record_note(
        &mut self,
        kind: Kind,
        id: &str,
        what: &str,
        why: &str,
        incomplete: bool,
    ) {
        if let Some(old) = self.odd.iter_mut().find(|o| {
            o.incomplete == incomplete
                && o.kind == kind
                && o.what == what
                && (!incomplete || o.why == why)
        }) {
            old.count = old.count.saturating_add(1);
        } else {
            self.odd.push(Odd {
                kind,
                id: id.into(),
                what: what.into(),
                why: why.into(),
                count: 1,
                incomplete,
            });
        }
    }

    fn kept(&mut self, kind: Kind, id: &str, what: &str, why: &str) {
        self.kept.insert((kind, id.to_owned()));
        let n = self.kept_only.entry(kind).or_default();
        *n = n.saturating_add(1);
        self.note(kind, id, what, why);
    }

    // Name what was left in the original, including fields added after this reader.
    fn fields(&mut self, kind: Kind, id: &str, row: &Value, used: &str) {
        let Some(object) = row.as_object() else {
            return;
        };
        for key in object.keys() {
            if key != "id" && !used.split_ascii_whitespace().any(|s| s == key) {
                self.note(
                    kind,
                    id,
                    key,
                    "This field is available only in the original record.",
                );
            }
        }
    }

    pub(crate) fn line(&mut self, kind: Kind, id: &str, field: &str, original: &str) -> String {
        let limit = if kind == Kind::Issue && field == "title" {
            TITLE_LIMIT
        } else {
            nonlinear_core::IMPORT_LINE
        };
        let mut line: String = original.trim().chars().take(limit).collect();
        if !is_readable_line(&line) {
            line = stripped(&line, false);
        }
        if line != original || line.is_empty() {
            self.note(
                kind,
                id,
                field,
                "The text was shortened for readability. See the original for the exact wording.",
            );
        }
        line
    }

    fn time(&mut self, kind: Kind, id: &str, v: &Value, key: &str) -> Option<i64> {
        if v[key].is_null() && key != "createdAt" {
            return None;
        }
        let time = word(v, key).parse::<jiff::Timestamp>().ok();
        if time.is_none() {
            self.record_note(
                kind,
                id,
                key,
                "The time is missing or unreadable. Check the original record.",
                !v[key].is_null(),
            );
        }
        time.map(|t| t.as_millisecond())
    }
}

fn word<'a>(row: &'a Value, key: &str) -> &'a str {
    row[key].as_str().unwrap_or_default()
}

fn reference<'a>(row: &'a Value, key: &str) -> Option<&'a str> {
    row[key]["id"].as_str()
}

fn ids<'a>(row: &'a Value, key: &str) -> impl Iterator<Item = &'a str> {
    row[key]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
}

const OWNER: Ctx = Ctx {
    actor: Actor::Owner,
    session: None,
    request_id: None,
};
const BATCH: usize = 200;
const ISSUES: usize = 50;

struct Copy<'a> {
    store: &'a Store,
    stop: &'a crate::Stop,
    tell: &'a dyn Fn(Progress),
    saved: &'a dyn Fn(&str) -> Result<Option<String>, Error>,
    report: Translated,
    people: People,
    links: Links,
    teams: BTreeMap<String, String>,
    states: BTreeMap<String, String>,
    projects: BTreeMap<String, (String, Vec<String>)>,
    labels: BTreeMap<String, (String, String)>,
    trashed_projects: BTreeMap<String, String>,
    trash: BTreeSet<String>,
    archived: BTreeSet<String>,
    file_names: BTreeMap<String, BTreeSet<String>>,
    previous_files: BTreeMap<i64, String>,
    partial: BTreeMap<(Kind, String, String), BTreeSet<String>>,
    edited: BTreeSet<String>,
    since: BTreeMap<String, (i64, String)>,
}

impl Copy<'_> {
    fn ours(&self, kind: &str, id: &str) -> Result<Option<i64>, Error> {
        self.store
            .ours(LINEAR, kind, id, 0)
            .map_err(|_| Error::Save)
    }

    fn people(&mut self) -> Result<(), Error> {
        for chunk in std::mem::take(&mut self.people.pending).chunks(BATCH) {
            let batch = Batch {
                people: chunk.to_vec(),
                ..Default::default()
            };
            self.write(Kind::User, batch)?;
        }
        Ok(())
    }

    fn save(&mut self, kind: Kind, batch: &mut Batch) -> Result<(), Error> {
        self.people()?;
        self.write(kind, std::mem::take(batch))
    }

    fn write(&mut self, kind: Kind, mut batch: Batch) -> Result<(), Error> {
        self.stop.check()?;
        let n = batch.records();
        if n == 0 {
            return Ok(());
        }
        batch.source = LINEAR.into();
        let saved = self.store.import(&OWNER, batch).map_err(|_| Error::Save)?;
        for note in saved.notes {
            let mut id = note.theirs.as_str();
            let synthetic =
                note.kind == "person" && !id.starts_with("external:") && !id.starts_with("user:");
            let source = match note.kind.as_str() {
                "team" => Kind::Team,
                "person" if id.starts_with("external:") => Kind::ExternalUser,
                _ => kind,
            };
            if note.kind == "person" || (kind == Kind::Relation && note.kind == "link") {
                id = id.split_once(':').map_or(id, |(_, tail)| tail);
            }
            if note.effect == ImportEffect::KeptHere {
                self.report.kept_here.insert((source, id.to_owned()));
            }
            // Both passes can notice the same omission, or just one can.
            if !note.left_out && note.effect != ImportEffect::Notice {
                self.partial
                    .entry((source, note.kind, note.why))
                    .or_default()
                    .insert(id.to_owned());
                continue;
            }
            let refused = note.left_out && note.kind != "parent";
            let what = if refused {
                format!("refused {}", note.kind)
            } else {
                note.kind
            };
            self.report
                .record_note(source, id, &what, &note.why, note.left_out);
            if refused && !synthetic {
                self.report
                    .refused
                    .insert((source, id.to_owned()), note.why);
                match source {
                    Kind::Team => {
                        self.teams.remove(id);
                    }
                    Kind::Issue => {
                        self.links.issues.remove(id);
                    }
                    Kind::Project => {
                        self.projects.remove(id);
                    }
                    Kind::Label | Kind::ProjectLabel => {
                        self.labels.remove(id);
                    }
                    _ => {}
                }
            }
        }
        (self.tell)(Progress {
            kind,
            records: n,
            waits_until: None,
        });
        Ok(())
    }
}

pub fn translate(
    raw: &dyn RawRead,
    choices: &Choices,
    into: &Store,
    tell: &dyn Fn(Progress),
) -> Result<Translated, Error> {
    translate_with_files(raw, choices, into, tell, &|_| Ok(None))
}

/// For each upload in a text, give the hash returned by the copy's
/// Store::save_blob, or None if the file could not be fetched.
pub fn translate_with_files(
    raw: &dyn RawRead,
    choices: &Choices,
    into: &Store,
    tell: &dyn Fn(Progress),
    saved: &dyn Fn(&str) -> Result<Option<String>, Error>,
) -> Result<Translated, Error> {
    translate_until(raw, choices, into, tell, saved, &crate::Stop::default())
}

/// As for a translation by hand, but a running copy can stop between batches.
pub fn translate_until(
    raw: &dyn RawRead,
    choices: &Choices,
    into: &Store,
    tell: &dyn Fn(Progress),
    saved: &dyn Fn(&str) -> Result<Option<String>, Error>,
    stop: &crate::Stop,
) -> Result<Translated, Error> {
    stop.check()?;
    let mut report = Translated::default();
    let people = People::new(into, choices, &mut report)?;
    let mut copy = Copy {
        store: into,
        stop,
        tell,
        saved,
        report,
        people,
        links: Links::default(),
        teams: BTreeMap::new(),
        states: BTreeMap::new(),
        projects: BTreeMap::new(),
        labels: BTreeMap::new(),
        trashed_projects: BTreeMap::new(),
        trash: BTreeSet::new(),
        archived: BTreeSet::new(),
        file_names: BTreeMap::new(),
        previous_files: BTreeMap::new(),
        partial: BTreeMap::new(),
        edited: BTreeSet::new(),
        since: BTreeMap::new(),
    };
    let mut counts = BTreeMap::new();
    let mut teams = Vec::new();
    counts.insert(
        Kind::Team,
        pages(raw, Kind::Team, |rows| {
            for (id, team) in rows {
                copy.report.fields(
                    Kind::Team,
                    &id,
                    &team,
                    "key name issueCount organization issueEstimationType",
                );
                copy.teams
                    .insert(id.clone(), word(&team, "key").to_ascii_uppercase());
                if let Some(key) = team["organization"]["urlKey"].as_str() {
                    copy.links.workspaces.insert(key.into());
                }
                let scale = scale(word(&team, "issueEstimationType"));
                teams.push((id, word(&team, "name").to_owned(), scale));
            }
            Ok(())
        })?,
    );
    for kind in [Kind::User, Kind::ExternalUser] {
        counts.insert(
            kind,
            pages(raw, kind, |rows| {
                for (id, row) in rows {
                    copy.report
                        .fields(kind, &id, &row, "name displayName url isMe");
                    copy.people
                        .register(kind, &id, &row, &mut copy.links, &mut copy.report);
                }
                copy.people()
            })?,
        );
    }
    let mut highest = BTreeMap::new();
    let mut used = BTreeMap::<String, BTreeSet<String>>::new();
    let mut order = Vec::new();
    counts.insert(
        Kind::Issue,
        pages(raw, Kind::Issue, |rows| {
            for (id, i) in rows {
                let team = word(&i["team"], "id");
                let number = i["number"].as_i64().filter(|n| *n > 0 && *n < i64::MAX);
                if let Some(n) = number {
                    let high = highest.entry(team.to_owned()).or_insert(0);
                    *high = n.max(*high);
                }
                if i["trashed"] == true {
                    copy.report.kept(
                        Kind::Issue,
                        &id,
                        "trash",
                        "The issue is in Linear's trash. Its number stays reserved.",
                    );
                    copy.trash.insert(id);
                    continue;
                }
                if !i["archivedAt"].is_null() {
                    copy.archived.insert(id.clone());
                }
                if !i["botActor"].is_null()
                    || !i["externalUserCreator"].is_null()
                    || reference(&i, "creator") != choices.me.as_deref()
                    || choices.me.is_none()
                    || copy.links.outside_mention(word(&i, "description"))
                {
                    copy.edited.insert(id.clone());
                }
                for label in ids(&i, "labelIds") {
                    used.entry(label.into()).or_default().insert(team.into());
                }
                copy.links
                    .titles
                    .insert(id.clone(), word(&i, "title").into());
                order.push((number.unwrap_or(0), id, team.to_owned()));
            }
            Ok(())
        })?,
    );
    counts.insert(
        Kind::State,
        copy.teams_and_states(raw, teams, &highest, choices)?,
    );
    // Only accepted teams reserve numbers. Reserve all current numbers before
    // considering any old ones, even when the old number occurs on an earlier page.
    order.retain(|(number, id, team)| {
        if let Some(prefix) = copy.teams.get(team).filter(|_| *number > 0) {
            let name = format!("{prefix}-{number}");
            copy.links.targets.insert(name.clone(), id.clone());
            copy.links.issues.insert(id.clone(), name);
            true
        } else {
            let (what, why) = if *number == 0 {
                (
                    "number",
                    "The issue needs a valid number. Check it in Linear.",
                )
            } else {
                (
                    "team",
                    "The team was not copied. Check its name and prefix.",
                )
            };
            copy.report
                .refused
                .insert((Kind::Issue, id.clone()), why.into());
            copy.report.record_note(Kind::Issue, id, what, why, true);
            false
        }
    });
    counts.insert(Kind::Label, copy.labels(raw, Kind::Label, &used)?);
    drop(used);
    counts.insert(
        Kind::ProjectLabel,
        copy.labels(raw, Kind::ProjectLabel, &BTreeMap::new())?,
    );
    let mut goals = Vec::new();
    counts.insert(
        Kind::Project,
        pages(raw, Kind::Project, |rows| {
            goals.extend(copy.projects(rows)?);
            Ok(())
        })?,
    );
    pages(raw, Kind::History, |rows| {
        for (_, h) in rows {
            if let Some(issue) = reference(&h, "issue") {
                // A grouped edit can have several writers. An empty list on a
                // changed description is not evidence that only the owner wrote it.
                let writers = match &h["descriptionUpdatedBy"] {
                    Value::Null => &[][..],
                    Value::Array(writers) => writers.as_slice(),
                    writer => std::slice::from_ref(writer),
                };
                let changed = h["updatedDescription"] == true || !writers.is_empty();
                let only_owner = !writers.is_empty()
                    && writers.iter().all(|person| {
                        person["id"]
                            .as_str()
                            .is_some_and(|id| Some(id) == choices.me.as_deref())
                    });
                let by_owner = choices.me.is_some()
                    && h["actorId"].as_str() == choices.me.as_deref()
                    && h["botActor"].is_null();
                let changed_title = !h["fromTitle"].is_null() || !h["toTitle"].is_null();
                let changed_group = ["addedLabelIds", "removedLabelIds"]
                    .into_iter()
                    .flat_map(|field| ids(&h, field))
                    .any(|label| {
                        let group = copy.labels.get(label).map(|(g, _)| g);
                        [&choices.type_group, &choices.area_group]
                            .into_iter()
                            .flatten()
                            .any(|chosen| group.is_none_or(|g| g == chosen))
                    });
                if (changed && !only_owner)
                    || (!by_owner && (changed || changed_title || changed_group))
                {
                    copy.edited.insert(issue.to_owned());
                }
                if let Some(state) = h["toStateId"].as_str()
                    && let Ok(at) = word(&h, "createdAt").parse::<jiff::Timestamp>()
                {
                    let when = at.as_millisecond();
                    if copy.since.get(issue).is_none_or(|(old, _)| when > *old) {
                        copy.since.insert(issue.into(), (when, state.into()));
                    }
                }
            }
        }
        Ok(())
    })?;
    // Only inside issues can establish a new spelling for an area.
    order.sort_by_key(|(number, id, _)| {
        (
            choices.area_group.is_some() && copy.edited.contains(id),
            *number,
        )
    });
    copy.issues(raw, order, choices)?;
    copy.edited.clear();
    copy.since.clear();
    // A project must exist before its issues, but only now do we know
    // which of the issue links in the goal can be local.
    let mut batch = Batch::default();
    for page in goals.chunks_mut(BATCH) {
        let ids: Vec<_> = page.iter().map(|p| p.theirs.as_str()).collect();
        let rows = raw.by_id(Kind::Project, &ids)?;
        for (project, (id, row)) in page.iter_mut().zip(rows) {
            if copy.projects.contains_key(&id) {
                let text = word(&row, "description");
                project.goal = copy.links.rewrite(
                    text,
                    &copy.links.parse(text),
                    Kind::Project,
                    &id,
                    "",
                    &mut copy.report,
                );
                batch.projects.push(std::mem::take(project));
            }
        }
        copy.save(Kind::Project, &mut batch)?;
    }
    drop(goals);
    counts.insert(
        Kind::Relation,
        pages(raw, Kind::Relation, |rows| copy.relations(rows))?,
    );
    copy.trash.clear();
    counts.insert(Kind::Comment, copy.comments(raw)?);
    copy.links.files.clear();
    copy.file_names.clear();
    copy.previous_files.clear();
    copy.links.targets.clear();
    copy.links.titles.clear();
    copy.links.profiles.clear();
    counts.insert(
        Kind::Link,
        pages(raw, Kind::Link, |rows| copy.web_links(rows))?,
    );
    counts.insert(
        Kind::History,
        pages(raw, Kind::History, |rows| copy.history(rows))?,
    );
    for &kind in Kind::ALL {
        if !kind.originals_only() {
            continue;
        }
        let mut first = None;
        let total = pages(raw, kind, |rows| {
            if first.is_none() {
                first = rows.into_iter().next().map(|(id, _)| id);
            }
            Ok(())
        })?;
        if let Some(id) = first {
            copy.report.kept_only.insert(kind, total);
            copy.report.note(
                kind,
                &id,
                "records",
                "Nonlinear can't display these yet. See the original records.",
            );
        }
    }
    for ((kind, what, why), ids) in copy.partial {
        if let Some(id) = ids.first() {
            copy.report.odd.push(Odd {
                kind,
                id: id.clone(),
                what,
                why,
                count: u32::try_from(ids.len()).unwrap_or(u32::MAX),
                incomplete: true,
            });
        }
    }
    for &(kind, _) in copy.report.refused.keys() {
        let n = copy.report.kept_only.entry(kind).or_default();
        *n = n.saturating_add(1);
    }
    for (kind, n) in counts {
        let kept = copy.report.kept_only.get(&kind).copied().unwrap_or(0);
        if n > 0 {
            copy.report.made.insert(kind, n.saturating_sub(kept));
        }
    }
    Ok(copy.report)
}

type Records = Vec<(String, Value)>;

pub(crate) fn pages(
    raw: &dyn RawRead,
    kind: Kind,
    mut visit: impl FnMut(Records) -> Result<(), Error>,
) -> Result<u32, Error> {
    let mut after = String::new();
    let mut count = 0u32;
    loop {
        let rows = raw.after(kind, &after, BATCH)?;
        let Some((last, _)) = rows.last() else { break };
        if last <= &after {
            return Err(Error::Changed);
        }
        after.clone_from(last);
        count = count.saturating_add(rows.len() as u32);
        let done = rows.len() < BATCH;
        visit(rows)?;
        if done {
            break;
        }
    }
    Ok(count)
}

impl Copy<'_> {
    fn teams_and_states(
        &mut self,
        raw: &dyn RawRead,
        teams: Vec<(String, String, Option<Estimates>)>,
        highest: &BTreeMap<String, i64>,
        choices: &Choices,
    ) -> Result<u32, Error> {
        let mut by_team = BTreeMap::<String, Vec<(f64, StatusIn)>>::new();
        let count = pages(raw, Kind::State, |states| {
            for (id, s) in states {
                self.report
                    .fields(Kind::State, &id, &s, "team name position type");
                let Some(team) = reference(&s, "team").filter(|t| self.teams.contains_key(*t))
                else {
                    self.report.kept(
                        Kind::State,
                        &id,
                        "team",
                        "The team was not copied. Check the selection.",
                    );
                    continue;
                };
                let kind = match word(&s, "type") {
                    "unstarted" => "todo",
                    "started" => match choices.started.get(&id) {
                        Some(StatusKind::Review) => "review",
                        Some(StatusKind::NeedsCheck) => "needs_check",
                        _ => "progress",
                    },
                    "completed" => "done",
                    other @ ("backlog" | "triage" | "duplicate" | "canceled") => other,
                    _ => {
                        self.report.record_note(
                            Kind::State,
                            &id,
                            "type",
                            "This type is unknown. Check the status under To do.",
                            true,
                        );
                        "todo"
                    }
                };
                self.states.insert(id.clone(), word(&s, "name").into());
                by_team.entry(team.into()).or_default().push((
                    s["position"].as_f64().unwrap_or_default(),
                    StatusIn {
                        theirs: id,
                        team: team.into(),
                        name: word(&s, "name").into(),
                        kind: kind.into(),
                        position: 0,
                    },
                ));
            }
            Ok(())
        })?;
        // Supply the real names before the core fills any missing statuses.
        let mut batch = Batch::default();
        for (id, name, estimates) in teams {
            let mut states = by_team.remove(&id).unwrap_or_default();
            // Linear has fractional positions. The core stores their order as integers.
            states.sort_by(|a, b| a.0.total_cmp(&b.0));
            if batch.statuses.len() + batch.teams.len() + states.len() + 1 > BATCH {
                self.save(Kind::State, &mut batch)?;
            }
            batch.teams.push(TeamIn {
                theirs: id.clone(),
                name,
                prefix: self.teams[&id].clone(),
                highest: highest.get(&id).copied().unwrap_or(0),
                estimates,
            });
            for (position, (_, mut status)) in states.into_iter().enumerate() {
                status.position = position as i64;
                batch.statuses.push(status);
                if batch.statuses.len() + batch.teams.len() == BATCH {
                    self.save(Kind::State, &mut batch)?;
                }
            }
        }
        self.save(Kind::State, &mut batch)?;
        Ok(count)
    }

    fn labels(
        &mut self,
        raw: &dyn RawRead,
        kind: Kind,
        used: &BTreeMap<String, BTreeSet<String>>,
    ) -> Result<u32, Error> {
        let mut groups = BTreeMap::new();
        pages(raw, kind, |rows| {
            for (id, v) in &rows {
                if v["isGroup"] == true {
                    let one = match v["groupType"].as_str() {
                        Some("multiSelect") => false,
                        None | Some("singleSelect") => true,
                        _ => {
                            self.report.record_note(
                                kind,
                                id,
                                "groupType",
                                "The group type is unknown. Check the labels in this group.",
                                true,
                            );
                            false
                        }
                    };
                    groups.insert(id.clone(), (word(v, "name").to_owned(), one));
                }
            }
            Ok(())
        })?;
        let mut batch = Batch::default();
        let count = pages(raw, kind, |rows| {
            for (id, v) in rows {
                self.report
                    .fields(kind, &id, &v, "name team parent isGroup groupType color");
                if groups.contains_key(&id) {
                    continue;
                }
                let parent = reference(&v, "parent");
                let group = parent.and_then(|p| groups.get(p));
                if parent.is_some() && group.is_none() {
                    self.report.record_note(
                        kind,
                        &id,
                        "parent",
                        "The label group is missing. The label is ungrouped.",
                        true,
                    );
                }
                let mut teams = BTreeSet::new();
                match reference(&v, "team") {
                    None => {
                        teams.insert(None);
                    }
                    Some(team) => {
                        if self.teams.contains_key(team) {
                            teams.insert(Some(team.to_owned()));
                        }
                        if let Some(others) = used.get(&id) {
                            teams.extend(
                                others
                                    .iter()
                                    .filter(|t| self.teams.contains_key(*t))
                                    .cloned()
                                    .map(Some),
                            );
                        }
                    }
                }
                if teams.is_empty() {
                    self.report.kept(
                        kind,
                        &id,
                        "team",
                        "The label belongs to a team outside the copy.",
                    );
                    continue;
                }
                let name = word(&v, "name");
                self.labels
                    .insert(id.clone(), (parent.unwrap_or_default().into(), name.into()));
                for team in teams {
                    batch.labels.push(LabelIn {
                        theirs: id.clone(),
                        team,
                        name: name.into(),
                        group: group.map(|(name, _)| name.clone()),
                        pick_one: group.is_some_and(|(_, one)| *one),
                        color: v["color"].as_str().map(String::from),
                    });
                    if batch.labels.len() == BATCH {
                        self.save(kind, &mut batch)?;
                    }
                }
            }
            Ok(())
        })?;
        // Only labels accepted by the core can show their group.
        self.save(kind, &mut batch)?;
        let shown: BTreeSet<_> = self.labels.values().map(|(group, _)| group).collect();
        for id in groups.keys() {
            if !shown.contains(id) {
                self.report.kept(
                    kind,
                    id,
                    "group",
                    "No copied label uses this group. See the original group.",
                );
            }
        }
        Ok(count)
    }

    fn labels_on(&mut self, kind: Kind, id: &str, row: &Value) -> Vec<String> {
        ids(row, "labelIds")
            .filter_map(|label| {
                if self.labels.contains_key(label) {
                    Some(label.into())
                } else {
                    self.report.record_note(
                        kind,
                        id,
                        "labelIds",
                        "A label was not copied. Check the labels in the original record.",
                        true,
                    );
                    None
                }
            })
            .collect()
    }

    fn priority(&mut self, kind: Kind, id: &str, row: &Value) -> u8 {
        match row["priority"].as_u64() {
            Some(n @ 0..=4) => n as u8,
            _ if row["priority"].is_null() => 0,
            _ => {
                self.report.record_note(
                    kind,
                    id,
                    "priority",
                    "The priority was outside the range 0 to 4. Choose a priority.",
                    true,
                );
                0
            }
        }
    }

    fn projects(&mut self, rows: Records) -> Result<Vec<ProjectIn>, Error> {
        let mut batch = Batch::default();
        let mut goals = Vec::new();
        for (id, v) in rows {
            let kind = Kind::Project;
            self.report.fields(
                kind, &id, &v,
                "name teams description startDate targetDate status priority labelIds lead color trashed",
            );
            if v["trashed"] == true {
                self.trashed_projects
                    .insert(id.clone(), word(&v, "name").into());
                self.report
                    .kept(kind, &id, "trash", "The project is in Linear's trash.");
                continue;
            }
            let mut teams = Vec::new();
            for team in v["teams"]["nodes"].as_array().into_iter().flatten() {
                let t = word(team, "id");
                if self.teams.contains_key(t) {
                    teams.push(t.into())
                } else {
                    self.report.note(
                        kind,
                        &id,
                        "teams",
                        &format!("Team {t} is outside the copy. Check the selection."),
                    );
                }
            }
            if teams.is_empty() {
                self.report.kept(
                    kind,
                    &id,
                    "no copied teams",
                    "None of this project's teams were copied. Check your selection.",
                );
                continue;
            }
            let lead = reference(&v, "lead").and_then(|user| {
                match self.people.user(user, &mut self.report) {
                    By::Crew(n) => Some(n),
                    by => {
                        self.report.note(
                            kind,
                            &id,
                            "lead",
                            &format!(
                                "{} is not in the crew. Choose a project lead.",
                                self.people.name(&by)
                            ),
                        );
                        None
                    }
                }
            });
            let state = match word(&v["status"], "type") {
                "backlog" | "planned" => "planned",
                other @ ("started" | "paused" | "completed" | "canceled") => other,
                _ => {
                    self.report.record_note(
                        kind,
                        &id,
                        "status",
                        "The status is unknown. Check the project under Planned.",
                        true,
                    );
                    "planned"
                }
            };
            self.projects
                .insert(id.clone(), (word(&v, "name").into(), teams.clone()));
            let mut project = ProjectIn {
                name: word(&v, "name").into(),
                goal: word(&v, "description").into(),
                lead,
                state: Some(state.into()),
                teams,
                priority: self.priority(kind, &id, &v),
                starts_on: v["startDate"].as_str().map(String::from),
                due_on: v["targetDate"].as_str().map(String::from),
                color: v["color"].as_str().map(String::from),
                labels: self.labels_on(kind, &id, &v),
                theirs: id,
            };
            if Links::may_have_links(&project.goal) {
                if self.ours("project", &project.theirs)?.is_none() {
                    batch.projects.push(project.clone());
                }
                project.goal = String::new();
                goals.push(project);
            } else {
                batch.projects.push(project);
            }
            if batch.projects.len() == BATCH {
                self.save(kind, &mut batch)?;
            }
        }
        self.save(Kind::Project, &mut batch)?;
        Ok(goals)
    }
}

impl Copy<'_> {
    fn issue(&mut self, id: &str, v: &Value, choices: &Choices) -> Option<IssueIn> {
        let kind = Kind::Issue;
        self.report.fields(
            kind, id, v,
            "identifier number previousIdentifiers title description team state project priority \
             labelIds parent assignee delegate creator externalUserCreator botActor estimate dueDate \
             sortOrder createdAt updatedAt completedAt canceledAt trashed relations inverseRelations attachments url",
        );
        let team = word(&v["team"], "id");
        let mut title = self.report.line(kind, id, "title", word(v, "title"));
        if name_key(&title).is_empty() {
            title = self.links.issues[id].clone();
        }
        if v["identifier"].is_string() && v["identifier"] != self.links.issues[id] {
            self.report.record_note(
                kind,
                id,
                "identifier",
                "The ID differs from the team's prefix and number. Check the original issue.",
                true,
            );
        }
        let project = reference(v, "project").and_then(|p| {
            if self
                .projects
                .get(p)
                .is_some_and(|(_, teams)| teams.iter().any(|t| t == team))
            {
                Some(p.into())
            } else if let Some(name) = self.trashed_projects.get(p) {
                self.report.note(
                    kind,
                    id,
                    &format!("Project “{name}”"),
                    "This project is in Linear's trash. Check it there.",
                );
                None
            } else {
                self.report.record_note(
                    kind,
                    id,
                    "project",
                    "The project was not copied for this team. Check the original issue.",
                    true,
                );
                None
            }
        });
        let labels = self.labels_on(kind, id, v);
        let mut ty = None;
        let mut area = None;
        for label in &labels {
            let (group, name) = &self.labels[label];
            for (choice, place) in [
                (&choices.type_group, &mut ty),
                (&choices.area_group, &mut area),
            ] {
                if !group.is_empty() && choice.as_ref() == Some(group) {
                    if place.is_some() {
                        self.report.note(
                            kind, id, "group",
                            "Several labels match one field. Check the first choice and the other labels.",
                        );
                    } else {
                        *place = Some(name.clone());
                    }
                }
            }
        }
        let by = self.people.author(kind, id, v, &mut self.report);
        let outside = !matches!(by, By::Owner) || self.edited.contains(id);
        let owners = ["assignee", "delegate"]
            .into_iter()
            .filter_map(|key| reference(v, key))
            .map(|user| self.people.user(user, &mut self.report))
            .collect();
        let created_at = self
            .report
            .time(kind, id, v, "createdAt")
            .unwrap_or_default();
        let updated_at = self
            .report
            .time(kind, id, v, "updatedAt")
            .unwrap_or(created_at);
        let status = word(&v["state"], "id");
        let finished_at = self
            .report
            .time(kind, id, v, "completedAt")
            .or_else(|| self.report.time(kind, id, v, "canceledAt"));
        let mut aliases = Vec::new();
        for old in ids(v, "previousIdentifiers") {
            let Some(alias) = nonlinear_core::import_alias(old) else {
                self.report.record_note(
                    kind,
                    id,
                    "invalid old ID",
                    "An old number is not a valid issue ID. Check the original issue.",
                    true,
                );
                continue;
            };
            if self.links.issues.contains_key(&alias)
                || self
                    .links
                    .targets
                    .get(&alias)
                    .is_some_and(|other| other != id)
            {
                self.report.record_note(
                    kind,
                    id,
                    "old ID in use",
                    "An old number belongs to another issue. Use this issue's current number.",
                    true,
                );
                continue;
            }
            aliases.push(alias);
        }
        Some(IssueIn {
            theirs: id.into(),
            team: team.into(),
            title,
            number: v["number"].as_i64()?,
            kind: ty,
            area,
            owners,
            project,
            labels,
            outside,
            by,
            created_at,
            updated_at,
            finished_at,
            status_since: self
                .since
                .get(id)
                .filter(|(_, state)| state == status)
                .map(|(time, _)| *time),
            status: status.into(),
            priority: self.priority(kind, id, v),
            estimate: v["estimate"].as_f64(),
            due_on: v["dueDate"].as_str().map(String::from),
            order: v["sortOrder"].as_f64().unwrap_or_default(),
            aliases,
            description: word(v, "description").into(),
        })
    }

    fn save_issues(
        &mut self,
        batch: &mut Batch,
        pending: &mut BTreeMap<String, String>,
    ) -> Result<(), Error> {
        self.save(Kind::Issue, batch)?;
        // Only issues that made it into the copy can claim old numbers.
        self.links.targets.extend(
            std::mem::take(pending)
                .into_iter()
                .filter(|(_, id)| self.links.issues.contains_key(id)),
        );
        Ok(())
    }

    fn issues(
        &mut self,
        raw: &dyn RawRead,
        order: Vec<(i64, String, String)>,
        choices: &Choices,
    ) -> Result<(), Error> {
        // Only a previous parent assignment needs a removal. Most issues never had one.
        let previous = self
            .store
            .read(|conn| {
                let mut rows = conn
                    .prepare("SELECT theirs FROM imported_ids WHERE source=?1 AND kind='parent'")?;
                Ok(rows
                    .query_map([LINEAR], |r| r.get(0))?
                    .collect::<Result<BTreeSet<String>, _>>()?)
            })
            .map_err(|_| Error::Save)?;
        let mut parents = Vec::new();
        let mut later = Vec::new();
        let mut batch = Batch::default();
        for page in order.chunks(ISSUES) {
            let mut pending = BTreeMap::new();
            let keys: Vec<_> = page.iter().map(|(_, id, _)| id.as_str()).collect();
            for (id, row) in raw.by_id(Kind::Issue, &keys)? {
                if !pending.is_empty()
                    && ids(&row, "previousIdentifiers")
                        .filter_map(nonlinear_core::import_alias)
                        .any(|old| pending.contains_key(&old))
                {
                    self.save_issues(&mut batch, &mut pending)?;
                }
                let Some(issue) = self.issue(&id, &row, choices) else {
                    continue;
                };
                for alias in &issue.aliases {
                    pending.insert(alias.clone(), id.clone());
                }
                let parent = reference(&row, "parent");
                if parent.is_some()
                    || (row.get("parent").is_some_and(Value::is_null) && previous.contains(&id))
                {
                    parents.push(ParentIn {
                        child: id.clone(),
                        parent: parent.map(String::from),
                    });
                }
                if Links::may_have_links(&issue.description) {
                    // Do not put an old address back, even briefly, on a replay.
                    if self.ours("issue", &id)?.is_none() {
                        batch.issues.push(issue);
                    }
                    later.push(id);
                } else {
                    batch.issues.push(issue);
                }
            }
            self.save_issues(&mut batch, &mut pending)?;
        }
        drop(order);
        for page in later.chunks(ISSUES) {
            let ids: Vec<_> = page
                .iter()
                .filter(|id| self.links.issues.contains_key(*id))
                .map(String::as_str)
                .collect();
            let mut issues = Vec::new();
            // The first pass already counted fields and corrections.
            let report = std::mem::take(&mut self.report);
            for (id, row) in raw.by_id(Kind::Issue, &ids)? {
                if let Some(issue) = self.issue(&id, &row, choices) {
                    let text = self.links.parse(&issue.description);
                    issues.push((issue, text));
                }
            }
            self.report = report;
            self.files(
                issues.iter().map(|(issue, text)| {
                    (issue.theirs.as_str(), text, &issue.by, issue.created_at)
                }),
            )?;
            for (mut issue, text) in issues {
                issue.outside |= text.outside;
                issue.description = self.links.rewrite(
                    &issue.description,
                    &text,
                    Kind::Issue,
                    &issue.theirs,
                    &issue.theirs,
                    &mut self.report,
                );
                batch.issues.push(issue);
            }
            self.save(Kind::Issue, &mut batch)?;
        }
        for parent in parents {
            if self.links.issues.contains_key(&parent.child) {
                batch.parents.push(parent);
                if batch.parents.len() == BATCH {
                    self.save(Kind::Issue, &mut batch)?;
                }
            }
        }
        self.save(Kind::Issue, &mut batch)
    }

    fn files<'a>(
        &mut self,
        texts: impl Iterator<Item = (&'a str, &'a Text, &'a By, i64)>,
    ) -> Result<(), Error> {
        let mut seen = BTreeSet::new();
        let mut pending = Vec::new();
        let mut batch = Batch::default();
        for (issue, text, by, at) in texts {
            for url in text.uploads() {
                if !seen.insert((issue, url))
                    || self
                        .links
                        .files
                        .get(issue)
                        .is_some_and(|m| m.contains_key(url))
                {
                    continue;
                }
                // Different uploads can have identical bytes. The ID survives emptying the trash.
                let theirs = format!("{issue}:{}", hex(&Sha256::digest(url)));
                let sha = (self.saved)(url)?;
                let known = self.ours("file", &theirs)?;
                let original = url
                    .split(['?', '#'])
                    .next()
                    .and_then(|s| s.rsplit(['/', '\\']).next())
                    .unwrap_or_default();
                self.report.uploads.insert(theirs.clone(), original.into());
                if sha.is_none() && known.is_none() {
                    continue;
                }
                // A later fetch can supply a missing picture before one already attached.
                if !self.file_names.contains_key(issue) {
                    let mut names = BTreeSet::new();
                    for (id, name) in self
                        .store
                        .import_file_names(LINEAR, issue)
                        .map_err(|_| Error::Save)?
                    {
                        names.insert(name_key(&name));
                        self.previous_files.insert(id, name);
                    }
                    self.file_names.insert(issue.into(), names);
                }
                let name = if let Some(id) = known {
                    // The source ID survives the trash. Only a visible attachment can be opened.
                    let Some(name) = self.previous_files.remove(&id) else {
                        continue;
                    };
                    name
                } else {
                    let names = self.file_names.entry(issue.into()).or_default();
                    // A long extension may stop fitting as the number grows. Within
                    // either spelling every numbered candidate is distinct.
                    (1..=2 * names.len() + 2)
                        .map(|n| FileIn::numbered_name(original, n))
                        .find(|name| names.insert(name_key(name)))
                        .ok_or(Error::Save)?
                };
                if name != original {
                    self.report.note(
                        Kind::File,
                        issue,
                        "name",
                        "A file needed a new name. Check the files on this issue.",
                    );
                }
                if let Some(sha) = sha {
                    batch.files.push(FileIn {
                        theirs: theirs.clone(),
                        issue: issue.into(),
                        name,
                        sha,
                        at,
                        by: by.clone(),
                        outside: true,
                    });
                }
                pending.push((issue, url, theirs, known));
                if batch.files.len() == BATCH {
                    self.save(Kind::File, &mut batch)?;
                }
            }
        }
        self.save(Kind::File, &mut batch)?;
        for (issue, url, theirs, known) in pending {
            let number = match known {
                Some(n) => Some(n),
                None => self.ours("file", &theirs)?,
            };
            if let Some(n) = number
                && !self.report.refused.contains_key(&(Kind::File, theirs))
            {
                self.links
                    .files
                    .entry(issue.into())
                    .or_default()
                    .insert(url.into(), n);
                let count = self.report.made.entry(Kind::File).or_default();
                *count = count.saturating_add(1);
            }
        }
        Ok(())
    }

    fn relations(&mut self, rows: Records) -> Result<(), Error> {
        let kind = Kind::Relation;
        let mut batch = Batch::default();
        for (id, v) in rows {
            self.report.fields(kind, &id, &v, "type issue relatedIssue");
            let from = word(&v["issue"], "id");
            let to = word(&v["relatedIssue"], "id");
            if self.trash.contains(from) || self.trash.contains(to) {
                self.report.kept(
                    kind,
                    &id,
                    "trash",
                    "One issue is in Linear's trash. The relation stays in the original.",
                );
                continue;
            }
            if !v["archivedAt"].is_null()
                && !self.archived.contains(from)
                && !self.archived.contains(to)
            {
                self.report.kept(
                    kind,
                    &id,
                    "archived relation",
                    "The relation is archived separately from its issues. Check the original record.",
                );
                continue;
            }
            let here = (
                self.links.issues.contains_key(from),
                self.links.issues.contains_key(to),
            );
            match here {
                (true, true) => {
                    let relation = match word(&v, "type") {
                        "similar" => "related",
                        other @ ("related" | "duplicate" | "blocks") => other,
                        _ => {
                            self.report.kept(
                                kind,
                                &id,
                                "type",
                                "This relation is unknown. Check the original issues.",
                            );
                            continue;
                        }
                    };
                    batch.relations.push(RelationIn {
                        theirs: id,
                        from: from.into(),
                        to: to.into(),
                        kind: relation.into(),
                    });
                }
                (false, false) => self.report.kept(
                    kind,
                    &id,
                    "no copied issues",
                    "Neither issue was copied. Check the selection.",
                ),
                _ => {
                    let (issue, away) = if here.0 {
                        (from, &v["relatedIssue"])
                    } else {
                        (to, &v["issue"])
                    };
                    let Some(url) = away["url"].as_str() else {
                        self.report.kept(
                            kind,
                            &id,
                            "missing address",
                            "The other issue was not copied and has no web address.",
                        );
                        continue;
                    };
                    self.report.note(
                        kind,
                        &id,
                        "relation",
                        "Only one issue was copied. See the web link on that issue.",
                    );
                    batch.links.push(LinkIn {
                        theirs: format!("relation:{id}"),
                        issue: issue.into(),
                        url: url.into(),
                        title: self.report.line(
                            kind,
                            &id,
                            "title",
                            &format!("{} {}", word(away, "identifier"), word(away, "title")),
                        ),
                        subtitle: Some(self.report.line(kind, &id, "subtitle", word(&v, "type"))),
                        by: By::System,
                        outside: true,
                        at: self
                            .report
                            .time(kind, &id, &v, "createdAt")
                            .unwrap_or_default(),
                    });
                }
            }
            if batch.relations.len() + batch.links.len() == BATCH {
                self.save(kind, &mut batch)?;
            }
        }
        self.save(kind, &mut batch)
    }

    fn comments(&mut self, raw: &dyn RawRead) -> Result<u32, Error> {
        let kind = Kind::Comment;
        let mut authors = BTreeMap::new();
        let count = pages(raw, kind, |rows| {
            for (id, c) in rows {
                let Some(issue) = c["issueId"]
                    .as_str()
                    .filter(|i| self.links.issues.contains_key(*i))
                else {
                    self.report.kept(
                        kind,
                        &id,
                        "issueId",
                        "This comment is not on a copied issue. See the original record.",
                    );
                    continue;
                };
                if !c["archivedAt"].is_null() && !self.archived.contains(issue) {
                    self.report.kept(
                        kind,
                        &id,
                        "archived comment",
                        "The comment is archived but its issue is not. Check the original thread.",
                    );
                    continue;
                }
                let by = self.people.author(kind, &id, &c, &mut self.report);
                let at = self
                    .report
                    .time(kind, &id, &c, "createdAt")
                    .unwrap_or_default();
                authors.insert(id, (issue.to_owned(), by, at));
            }
            self.people()
        })?;
        // Only IDs, authors and times survive the first pass. Replies can be
        // on another page, or tied with their parent down to the millisecond.
        let mut order: Vec<_> = authors
            .iter()
            .map(|(id, (_, _, at))| (*at, id.as_str()))
            .collect();
        order.sort_unstable();
        let mut batch = Batch::default();
        for page in order.chunks(BATCH) {
            let ids: Vec<_> = page.iter().map(|(_, id)| *id).collect();
            let mut comments = Vec::new();
            for (id, c) in raw.by_id(kind, &ids)? {
                let (issue, by, at) = &authors[&id];
                self.report.fields(
                    kind,
                    &id,
                    &c,
                    "issueId parentId quotedText body createdAt user externalUser botActor",
                );
                let body = self.links.parse(word(&c, "body"));
                let quote = self.links.parse(word(&c, "quotedText"));
                comments.push((id, c, issue, by, *at, body, quote));
            }
            self.files(
                comments
                    .iter()
                    .flat_map(|(_, _, issue, by, at, body, quote)| {
                        [
                            (issue.as_str(), body, *by, *at),
                            (issue.as_str(), quote, *by, *at),
                        ]
                    }),
            )?;
            for (id, c, issue, by, at, text, quoted) in comments {
                let mut body = String::new();
                if let Some(parent) = c["parentId"].as_str() {
                    let name = if let Some((_, who, _)) =
                        authors.get(parent).filter(|(place, _, _)| place == issue)
                    {
                        self.people.name(who)
                    } else if self.report.kept.contains(&(kind, parent.into())) {
                        "an earlier comment"
                    } else {
                        self.report.record_note(
                            kind,
                            &id,
                            "parentId",
                            "The earlier comment is missing. Check the original thread.",
                            true,
                        );
                        "an earlier comment"
                    };
                    body.push_str(&format!("In reply to {}\n\n", stripped(name, false)));
                }
                if let Some(quote) = c["quotedText"].as_str() {
                    body.push_str("> ");
                    body.push_str(
                        &self
                            .links
                            .rewrite(quote, &quoted, kind, &id, issue, &mut self.report)
                            .replace('\n', "\n> "),
                    );
                    body.push_str("\n\n");
                }
                let outside = !body.is_empty() || !c["onBehalfOf"].is_null() || text.outside;
                body.push_str(&self.links.rewrite(
                    word(&c, "body"),
                    &text,
                    kind,
                    &id,
                    issue,
                    &mut self.report,
                ));
                batch.comments.push(CommentIn {
                    theirs: id,
                    issue: issue.clone(),
                    by: by.clone(),
                    body,
                    outside,
                    at,
                });
            }
            self.save(kind, &mut batch)?;
        }
        Ok(count)
    }

    fn web_links(&mut self, rows: Records) -> Result<(), Error> {
        let kind = Kind::Link;
        let mut batch = Batch::default();
        for (id, v) in rows {
            self.report.fields(
                kind,
                &id,
                &v,
                "issue title subtitle url creator externalUserCreator createdAt",
            );
            let Some(issue) = reference(&v, "issue").filter(|i| self.links.issues.contains_key(*i))
            else {
                self.report.kept(
                    kind,
                    &id,
                    "issue",
                    "The issue was not copied. See the original link.",
                );
                continue;
            };
            if !v["archivedAt"].is_null() && !self.archived.contains(issue) {
                self.report.kept(
                    kind,
                    &id,
                    "archived link",
                    "The link is archived but its issue is not. Check the original record.",
                );
                continue;
            }
            batch.links.push(LinkIn {
                issue: issue.into(),
                url: word(&v, "url").into(),
                title: self.report.line(kind, &id, "title", word(&v, "title")),
                subtitle: v["subtitle"]
                    .as_str()
                    .map(|s| self.report.line(kind, &id, "subtitle", s)),
                by: self.people.author(kind, &id, &v, &mut self.report),
                // A program can supply both texts on a link added by the owner.
                outside: true,
                at: self
                    .report
                    .time(kind, &id, &v, "createdAt")
                    .unwrap_or_default(),
                theirs: id,
            });
            if batch.links.len() == BATCH {
                self.save(kind, &mut batch)?;
            }
        }
        self.save(kind, &mut batch)
    }
}

impl Copy<'_> {
    fn history(&mut self, rows: Records) -> Result<(), Error> {
        let kind = Kind::History;
        let mut batch = Batch::default();
        for (id, v) in rows {
            let Some(issue) = reference(&v, "issue").filter(|i| self.links.issues.contains_key(*i))
            else {
                self.report.kept(
                    kind,
                    &id,
                    "issue",
                    "The issue was not copied. See the original history.",
                );
                continue;
            };
            let by = self.people.author(kind, &id, &v, &mut self.report);
            let at = self
                .report
                .time(kind, &id, &v, "createdAt")
                .unwrap_or_default();
            let mut changes = BTreeMap::new();
            for (key, value) in v.as_object().into_iter().flatten() {
                if value.is_null()
                    || matches!(
                        key.as_str(),
                        "id" | "actorId" | "issue" | "botActor" | "createdAt"
                    )
                {
                    continue;
                }
                let field = key.strip_prefix("from").or_else(|| key.strip_prefix("to"));
                let what = match field.unwrap_or(key) {
                    "Title" => "title",
                    "Priority" => "priority",
                    "Estimate" => "estimate",
                    "DueDate" => "due date",
                    "StateId" => "status",
                    "TeamId" => "team",
                    "AssigneeId" => "assignee",
                    "Delegate" => "delegate",
                    "ProjectId" => "project",
                    "CycleId" => "cycle",
                    "ParentId" => "parent",
                    "ProjectMilestone" => "milestone",
                    "ConvertedProjectId" => "converted to project",
                    "SlaBreached" => "service time exceeded",
                    "SlaBreachesAt" => "service deadline",
                    "SlaStartedAt" => "service start",
                    "SlaType" => "service target",
                    "addedLabelIds" => "labels added",
                    "removedLabelIds" => "labels removed",
                    "attachmentId" => "attachment",
                    "customerNeedId" => "customer request",
                    "addedToReleaseIds" => "releases added",
                    "removedFromReleaseIds" => "releases removed",
                    "relationChanges" => "relations",
                    "triageResponsibilityAutoAssigned" => "triage assignment",
                    "archived" => "archived",
                    "autoArchived" => "archived automatically",
                    "autoClosed" => "closed automatically",
                    "trashed" => "trash",
                    "updatedDescription" => "description",
                    "descriptionUpdatedBy" => "description changed by",
                    _ => {
                        self.report.note(
                            kind,
                            &id,
                            key,
                            "This field is available only in the original history.",
                        );
                        continue;
                    }
                };
                if value.as_array().is_some_and(Vec::is_empty)
                    || (field.is_none()
                        && value == false
                        && !matches!(key.as_str(), "archived" | "trashed"))
                {
                    continue;
                }
                let mut shown = |x: &Value| {
                    let Some(s) = x.as_str().or_else(|| x["id"].as_str()) else {
                        return x.to_string();
                    };
                    match what {
                        "parent" => self.links.issues.get(s).cloned(),
                        "team" => self.teams.get(s).cloned(),
                        "status" => self.states.get(s).cloned(),
                        "project" | "converted to project" => {
                            self.projects.get(s).map(|(name, _)| name.clone())
                        }
                        "labels added" | "labels removed" => {
                            self.labels.get(s).map(|(_, n)| n.clone())
                        }
                        "assignee" | "delegate" | "description changed by" => {
                            let user = self.people.user(s, &mut self.report);
                            Some(self.people.name(&user).to_owned())
                        }
                        _ => None,
                    }
                    .unwrap_or_else(|| s.into())
                };
                let text = match value.as_array() {
                    Some(all) => all.iter().map(shown).collect::<Vec<_>>().join(", "),
                    None => shown(value),
                };
                let line = changes.entry(what).or_insert_with(|| PastIn {
                    theirs: id.clone(),
                    issue: issue.into(),
                    by: by.clone(),
                    at,
                    what: what.into(),
                    before: None,
                    after: None,
                    outside: true,
                });
                if key.starts_with("from") {
                    line.before = Some(text);
                } else {
                    line.after = Some(text);
                }
            }
            if changes.is_empty() {
                self.report.kept(
                    kind,
                    &id,
                    "history",
                    "No change could be read. See the original history.",
                );
            }
            for line in changes.into_values() {
                batch.history.push(line);
                if batch.history.len() == BATCH {
                    self.save(kind, &mut batch)?;
                }
            }
        }
        self.save(kind, &mut batch)
    }
}
