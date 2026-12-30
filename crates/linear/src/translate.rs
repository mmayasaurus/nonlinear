//! An offline pass over a finished fetch. IDs in a Batch are Linear's own.
//! Keep the small lookup tables between passes, never a second set of bodies.
use crate::{Error, Kind, Progress, RawRead, people::People, text::Links};
use nonlinear_core::{
    Actor, Batch, By, CommentIn, Ctx, FileIn, IssueIn, LINEAR, LabelIn, LinkIn, ParentIn, PastIn,
    ProjectIn, RelationIn, StatusIn, Store, TeamIn,
};
use nonlinear_wire::{hex, is_readable_line, name_key, pasted::TITLE_LIMIT, stripped};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

pub type PersonId = String;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StatusKind {
    Progress,
    Review,
    NeedsCheck,
}

#[derive(Clone, Debug, Default)]
pub struct Choices {
    /// User IDs only. External users and programs never speak for the owner.
    pub me: Option<PersonId>,
    pub crew: BTreeMap<PersonId, String>,
    pub started: BTreeMap<String, StatusKind>,
    pub type_group: Option<String>,
    pub area_group: Option<String>,
}

pub fn suggest(raw: &dyn RawRead) -> Result<Choices, Error> {
    let mut choices = Choices::default();
    for (id, user) in raw.records(Kind::User)? {
        if user["isMe"] == true && user["app"] != true {
            choices.me = Some(id);
        }
    }
    for (id, label) in raw.records(Kind::Label)? {
        if label["isGroup"] == true {
            match name_key(word(&label, "name")).as_str() {
                "TYPE" => choices.type_group = Some(id),
                "AREA" => choices.area_group = Some(id),
                _ => {}
            }
        }
    }
    Ok(choices)
}

#[derive(Debug, PartialEq, Eq)]
pub struct Odd {
    pub kind: Kind,
    /// The first example. Repeated fields have one line for the whole kind.
    pub id: String,
    pub what: String,
    pub why: String,
    pub count: u32,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Translated {
    /// Counts of source records, even when a record makes several rows here.
    pub made: BTreeMap<Kind, u32>,
    pub kept_only: BTreeMap<Kind, u32>,
    pub odd: Vec<Odd>,
}

impl Translated {
    pub(crate) fn note(&mut self, kind: Kind, id: &str, what: &str, why: &str) {
        if let Some(old) = self
            .odd
            .iter_mut()
            .find(|o| o.kind == kind && o.what == what)
        {
            old.count += 1;
        } else {
            self.odd.push(Odd {
                kind,
                id: id.into(),
                what: what.into(),
                why: why.into(),
                count: 1,
            });
        }
    }

    fn kept(&mut self, kind: Kind, id: &str, what: &str, why: &str) {
        *self.kept_only.entry(kind).or_default() += 1;
        self.note(kind, id, what, why);
    }

    // Name what was left in the original, including fields added after this reader.
    fn fields(&mut self, kind: Kind, id: &str, row: &Value, used: &str) {
        let Some(object) = row.as_object() else {
            return;
        };
        for key in object.keys() {
            if key != "id" && !used.split_ascii_whitespace().any(|s| s == key) {
                self.note(kind, id, key, "Only the original record holds this field.");
            }
        }
    }

    fn time(&mut self, kind: Kind, id: &str, v: &Value, key: &str) -> Option<i64> {
        if v[key].is_null() && key != "createdAt" {
            return None;
        }
        let time = word(v, key).parse::<jiff::Timestamp>().ok();
        if time.is_none() {
            self.note(
                kind,
                id,
                key,
                "The time is missing or unreadable. Check the original record.",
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
    tell: &'a dyn Fn(Progress),
    saved: &'a dyn Fn(&str) -> Result<Option<String>, Error>,
    report: Translated,
    people: People,
    links: Links,
    teams: BTreeMap<String, String>,
    states: BTreeMap<String, String>,
    projects: BTreeMap<String, (String, Vec<String>)>,
    labels: BTreeMap<String, (String, String)>,
    issues: BTreeSet<String>,
    refused: BTreeSet<(Kind, String)>,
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
        let n = batch.records();
        if n == 0 {
            return Ok(());
        }
        batch.source = LINEAR.into();
        let saved = self.store.import(&OWNER, batch).map_err(|_| Error::Save)?;
        for note in saved.notes {
            let mut id = note.theirs.as_str();
            let source = match note.kind.as_str() {
                "team" => Kind::Team,
                "person" if id.starts_with("external:") => Kind::ExternalUser,
                _ => kind,
            };
            if note.kind == "person" || (kind == Kind::Relation && note.kind == "link") {
                id = id.split_once(':').map_or(id, |(_, tail)| tail);
            }
            self.report.note(source, id, &note.kind, &note.why);
            if note.left_out && note.kind != "parent" {
                self.refused.insert((source, id.to_owned()));
                match source {
                    Kind::Issue => {
                        self.issues.remove(id);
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
    let mut report = Translated::default();
    let people = People::new(into, choices, &mut report)?;
    let mut copy = Copy {
        store: into,
        tell,
        saved,
        report,
        people,
        links: Links::default(),
        teams: BTreeMap::new(),
        states: BTreeMap::new(),
        projects: BTreeMap::new(),
        labels: BTreeMap::new(),
        issues: BTreeSet::new(),
        refused: BTreeSet::new(),
        edited: BTreeSet::new(),
        since: BTreeMap::new(),
    };
    let mut counts = BTreeMap::new();
    let mut read = |kind| {
        let rows = raw.records(kind)?;
        counts.insert(kind, rows.len() as u32);
        Ok::<_, Error>(rows)
    };
    let teams = read(Kind::Team)?;
    for (id, team) in &teams {
        copy.teams
            .insert(id.clone(), word(team, "key").to_ascii_uppercase());
        if let Some(key) = team["organization"]["urlKey"].as_str() {
            copy.links.workspaces.insert(key.into());
        }
    }
    let mut highest = BTreeMap::new();
    let mut used = BTreeMap::<String, BTreeSet<String>>::new();
    for (id, i) in read(Kind::Issue)? {
        let Some(team) = reference(&i, "team") else {
            continue;
        };
        let Some(prefix) = copy.teams.get(team) else {
            continue;
        };
        let Some(number) = i["number"].as_i64().filter(|n| *n > 0 && *n < i64::MAX) else {
            continue;
        };
        let high = highest.entry(team.to_owned()).or_insert(0);
        *high = number.max(*high);
        if i["trashed"] == true {
            continue;
        }
        let name = format!("{prefix}-{number}");
        for key in [id.as_str(), name.as_str()]
            .into_iter()
            .chain(ids(&i, "previousIdentifiers"))
        {
            copy.links.issues.insert(key.into(), name.clone());
        }
        copy.issues.insert(id);
        for label in ids(&i, "labelIds") {
            used.entry(label.into()).or_default().insert(team.into());
        }
    }
    copy.teams_and_states(teams, read(Kind::State)?, &highest, choices)?;
    copy.labels(Kind::Label, read(Kind::Label)?, &used)?;
    copy.labels(
        Kind::ProjectLabel,
        read(Kind::ProjectLabel)?,
        &BTreeMap::new(),
    )?;
    for kind in [Kind::User, Kind::ExternalUser] {
        for (id, row) in read(kind)? {
            copy.report
                .fields(kind, &id, &row, "name displayName url isMe");
            copy.people
                .register(kind, &id, &row, &mut copy.links, &mut copy.report);
        }
        copy.people()?;
    }
    let goals = copy.projects(read(Kind::Project)?)?;
    for (_, h) in read(Kind::History)? {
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
            if changed && (!only_owner || !h["botActor"].is_null()) {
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
    copy.issues(read(Kind::Issue)?, choices)?;
    // A project must exist before its issues, but only now do we know
    // which of the issue links in the goal can be local.
    let mut batch = Batch::default();
    for mut project in goals {
        if copy.projects.contains_key(&project.theirs) {
            project.goal = copy.links.rewrite(
                &project.goal,
                Kind::Project,
                &project.theirs,
                "",
                &mut copy.report,
            );
            batch.projects.push(project);
            if batch.projects.len() == BATCH {
                copy.save(Kind::Project, &mut batch)?;
            }
        }
    }
    copy.save(Kind::Project, &mut batch)?;
    copy.relations(read(Kind::Relation)?)?;
    copy.comments(read(Kind::Comment)?)?;
    copy.web_links(read(Kind::Link)?)?;
    copy.history(read(Kind::History)?)?;
    for &kind in Kind::ALL {
        if counts.contains_key(&kind) || kind == Kind::File {
            continue;
        }
        let rows = raw.records(kind)?;
        if let Some((id, _)) = rows.first() {
            copy.report.kept_only.insert(kind, rows.len() as u32);
            copy.report.note(
                kind,
                id,
                "records",
                "There is no place for these yet. See the original records.",
            );
        }
    }
    for (kind, _) in copy.refused {
        *copy.report.kept_only.entry(kind).or_default() += 1;
    }
    for (kind, n) in counts {
        let kept = copy.report.kept_only.get(&kind).copied().unwrap_or(0);
        if n > 0 {
            copy.report
                .made
                .insert(kind, n.checked_sub(kept).ok_or(Error::Save)?);
        }
    }
    Ok(copy.report)
}

type Records = Vec<(String, Value)>;

impl Copy<'_> {
    fn teams_and_states(
        &mut self,
        teams: Records,
        states: Records,
        highest: &BTreeMap<String, i64>,
        choices: &Choices,
    ) -> Result<(), Error> {
        let mut by_team = BTreeMap::<String, Vec<(f64, StatusIn)>>::new();
        for (id, s) in states {
            self.report
                .fields(Kind::State, &id, &s, "team name position type");
            let Some(team) = reference(&s, "team").filter(|t| self.teams.contains_key(*t)) else {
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
                    self.report.note(
                        Kind::State,
                        &id,
                        "type",
                        "This type is unknown. Check the status under To do.",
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
        // Supply the real names before the core fills any missing statuses.
        let mut batch = Batch::default();
        for (id, t) in teams {
            self.report
                .fields(Kind::Team, &id, &t, "key name issueCount organization");
            let mut states = by_team.remove(&id).unwrap_or_default();
            // Linear has fractional positions. The core stores their order as integers.
            states.sort_by(|a, b| a.0.total_cmp(&b.0));
            if batch.statuses.len() + batch.teams.len() + states.len() + 1 > BATCH {
                self.save(Kind::State, &mut batch)?;
            }
            batch.teams.push(TeamIn {
                theirs: id.clone(),
                name: word(&t, "name").into(),
                prefix: self.teams[&id].clone(),
                highest: highest.get(&id).copied().unwrap_or(0),
            });
            for (position, (_, mut status)) in states.into_iter().enumerate() {
                status.position = position as i64;
                batch.statuses.push(status);
                if batch.statuses.len() + batch.teams.len() == BATCH {
                    self.save(Kind::State, &mut batch)?;
                }
            }
        }
        self.save(Kind::State, &mut batch)
    }

    fn labels(
        &mut self,
        kind: Kind,
        rows: Records,
        used: &BTreeMap<String, BTreeSet<String>>,
    ) -> Result<(), Error> {
        let mut groups = BTreeMap::new();
        for (id, v) in &rows {
            if v["isGroup"] == true {
                let one = match v["groupType"].as_str() {
                    Some("multiSelect") => false,
                    None | Some("singleSelect") => true,
                    _ => {
                        self.report.note(
                            kind,
                            id,
                            "groupType",
                            "The group type is unknown. Check the labels in this group.",
                        );
                        false
                    }
                };
                groups.insert(id.clone(), (word(v, "name").to_owned(), one));
            }
        }
        let mut batch = Batch::default();
        let mut shown = BTreeSet::new();
        for (id, v) in rows {
            self.report
                .fields(kind, &id, &v, "name team parent isGroup groupType color");
            if groups.contains_key(&id) {
                continue;
            }
            let parent = reference(&v, "parent");
            let group = parent.and_then(|p| groups.get(p));
            if parent.is_some() && group.is_none() {
                self.report.note(
                    kind,
                    &id,
                    "parent",
                    "The label group is missing. The label stands on its own.",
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
                        teams.extend(others.iter().cloned().map(Some));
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
            if let Some(parent) = parent {
                shown.insert(parent.to_owned());
            }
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
        self.save(kind, &mut batch)
    }

    fn labels_on(&mut self, kind: Kind, id: &str, row: &Value) -> Vec<String> {
        ids(row, "labelIds")
            .filter_map(|label| {
                if self.labels.contains_key(label) {
                    Some(label.into())
                } else {
                    self.report.note(
                        kind,
                        id,
                        "labelIds",
                        "A label was not copied. Check the labels in the original record.",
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
                self.report.note(
                    kind,
                    id,
                    "priority",
                    "The priority was outside the range 0 to 4. Choose a priority.",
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
                    "teams",
                    "No team of this project was copied. Check the selection.",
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
                    self.report.note(
                        kind,
                        &id,
                        "status",
                        "The status is unknown. Check the project under Planned.",
                    );
                    "planned"
                }
            };
            self.projects
                .insert(id.clone(), (word(&v, "name").into(), teams.clone()));
            let project = ProjectIn {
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
            if project.goal.contains("linear.app/") {
                if self.ours("project", &project.theirs)?.is_none() {
                    batch.projects.push(project.clone());
                }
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
        if v["trashed"] == true {
            self.report.kept(
                kind,
                id,
                "trash",
                "The issue is in Linear's trash. Its number stays reserved.",
            );
            return None;
        }
        if !self.issues.contains(id) {
            self.report.kept(
                kind,
                id,
                "number",
                "The team or number is missing. Check the original issue.",
            );
            return None;
        }
        self.report.fields(
            kind, id, v,
            "identifier number previousIdentifiers title description team state project priority \
             labelIds parent assignee delegate creator externalUserCreator botActor estimate dueDate \
             sortOrder createdAt updatedAt completedAt canceledAt trashed relations inverseRelations attachments url",
        );
        let team = word(&v["team"], "id");
        let original = word(v, "title");
        let mut title: String = original.trim().chars().take(TITLE_LIMIT).collect();
        if !is_readable_line(&title) {
            title = stripped(&title, false);
        }
        if name_key(&title).is_empty() {
            title = self.links.issues[id].clone();
        }
        if title != original {
            self.report.note(
                kind,
                id,
                "title",
                "The title needed a shorter, readable line. See the original for the exact text.",
            );
        }
        if v["identifier"].is_string() && v["identifier"] != self.links.issues[id] {
            self.report.note(
                kind,
                id,
                "identifier",
                "The ID differs from the team's prefix and number. Check the original issue.",
            );
        }
        let project = reference(v, "project").and_then(|p| {
            if self
                .projects
                .get(p)
                .is_some_and(|(_, teams)| teams.iter().any(|t| t == team))
            {
                Some(p.into())
            } else {
                self.report.note(
                    kind,
                    id,
                    "project",
                    "The project was not copied for this team. Check the original issue.",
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
            aliases: ids(v, "previousIdentifiers").map(String::from).collect(),
            description: word(v, "description").into(),
        })
    }

    fn issues(&mut self, mut rows: Records, choices: &Choices) -> Result<(), Error> {
        // Only an inside issue can introduce a new area. Establish those
        // spellings first, or a replay could fill in more than the first run.
        if choices.area_group.is_some() && choices.me.is_some() {
            rows.sort_by_cached_key(|(id, v)| {
                reference(v, "creator") != choices.me.as_deref()
                    || !v["botActor"].is_null()
                    || !v["externalUserCreator"].is_null()
                    || self.edited.contains(id)
            });
        }
        let mut parents = Vec::new();
        let mut later = Vec::new();
        let mut batch = Batch::default();
        for (id, row) in rows {
            let Some(issue) = self.issue(&id, &row, choices) else {
                continue;
            };
            if let Some(parent) = reference(&row, "parent") {
                parents.push(ParentIn {
                    child: id.clone(),
                    parent: Some(parent.into()),
                });
            }
            if issue.description.contains("linear.app/") {
                // A file needs its issue, and a link needs its target to have
                // been accepted. Never put the old address back on a replay.
                if self.ours("issue", &id)?.is_none() {
                    batch.issues.push(issue.clone());
                }
                later.push(issue);
            } else {
                batch.issues.push(issue);
            }
            if batch.issues.len() == ISSUES {
                self.save(Kind::Issue, &mut batch)?;
            }
        }
        self.save(Kind::Issue, &mut batch)?;
        let refused: BTreeSet<_> = self
            .refused
            .iter()
            .filter(|(kind, _)| *kind == Kind::Issue)
            .filter_map(|(_, id)| self.links.issues.get(id).cloned())
            .collect();
        self.links.issues.retain(|_, name| !refused.contains(name));
        later.sort_by(|a, b| (a.number, &a.theirs).cmp(&(b.number, &b.theirs)));
        for mut issue in later {
            if !self.issues.contains(&issue.theirs) {
                continue;
            }
            self.files(
                &issue.theirs,
                &issue.description,
                &issue.by,
                issue.created_at,
            )?;
            issue.description = self.links.rewrite(
                &issue.description,
                Kind::Issue,
                &issue.theirs,
                &issue.theirs,
                &mut self.report,
            );
            batch.issues.push(issue);
            if batch.issues.len() == ISSUES {
                self.save(Kind::Issue, &mut batch)?;
            }
        }
        self.save(Kind::Issue, &mut batch)?;
        for parent in parents {
            if self.issues.contains(&parent.child) {
                batch.parents.push(parent);
                if batch.parents.len() == BATCH {
                    self.save(Kind::Issue, &mut batch)?;
                }
            }
        }
        self.save(Kind::Issue, &mut batch)
    }

    fn files(&mut self, issue: &str, text: &str, by: &By, at: i64) -> Result<(), Error> {
        if !text.contains("uploads.linear.app/") {
            return Ok(());
        }
        let urls = crate::text::uploads(text).into_iter().collect::<Vec<_>>();
        for chunk in urls.chunks(BATCH) {
            let mut batch = Batch::default();
            let mut pending = Vec::new();
            for url in chunk {
                if self
                    .links
                    .files
                    .get(issue)
                    .is_some_and(|links| links.contains_key(url))
                {
                    continue;
                }
                // Different uploads can have identical bytes. Keep the address
                // out of the ID, which survives emptying the trash.
                let theirs = format!("{issue}:{}", hex(&Sha256::digest(url)));
                if let Some(sha) = (self.saved)(url)? {
                    let name = url
                        .split(['?', '#'])
                        .next()
                        .and_then(|path| path.rsplit('/').next())
                        .filter(|s| !s.is_empty())
                        .unwrap_or("File");
                    batch.files.push(FileIn {
                        theirs: theirs.clone(),
                        issue: issue.into(),
                        name: name.into(),
                        sha,
                        at,
                        by: by.clone(),
                        outside: true,
                    });
                }
                pending.push((url, theirs));
            }
            self.save(Kind::File, &mut batch)?;
            for (url, theirs) in pending {
                if let Some(number) = self.ours("file", &theirs)? {
                    self.links
                        .files
                        .entry(issue.into())
                        .or_default()
                        .insert(url.clone(), number);
                    *self.report.made.entry(Kind::File).or_default() += 1;
                }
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
            let here = (self.issues.contains(from), self.issues.contains(to));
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
                    "relation",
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
                            "relation",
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
                        title: format!(
                            "{} {}",
                            word(away, "identifier"),
                            stripped(word(away, "title"), false)
                        ),
                        subtitle: Some(word(&v, "type").into()),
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

    fn comments(&mut self, mut rows: Records) -> Result<(), Error> {
        let kind = Kind::Comment;
        let mut authors = BTreeMap::new();
        for (id, c) in &rows {
            if let Some(issue) = c["issueId"].as_str().filter(|i| self.issues.contains(*i)) {
                let by = self.people.author(kind, id, c, &mut self.report);
                let at = self
                    .report
                    .time(kind, id, c, "createdAt")
                    .unwrap_or_default();
                authors.insert(id.clone(), (issue.to_owned(), by, at));
            } else {
                self.report.kept(
                    kind,
                    id,
                    "issueId",
                    "This comment is not on a copied issue. See the original record.",
                );
            }
        }
        // Use the source ID to break ties, including replies on another page.
        rows.sort_by_key(|(id, _)| authors.get(id).map(|(_, _, at)| *at));
        let mut batch = Batch::default();
        for (id, c) in rows {
            let Some((issue, by, at)) = authors.get(&id) else {
                continue;
            };
            self.report.fields(
                kind,
                &id,
                &c,
                "issueId parentId quotedText body createdAt user externalUser botActor",
            );
            self.files(issue, word(&c, "body"), by, *at)?;
            self.files(issue, word(&c, "quotedText"), by, *at)?;
            let mut body = String::new();
            if let Some(parent) = c["parentId"].as_str() {
                let name = if let Some((_, who, _)) =
                    authors.get(parent).filter(|(place, _, _)| place == issue)
                {
                    self.people.name(who)
                } else {
                    self.report.note(
                        kind,
                        &id,
                        "parentId",
                        "The earlier comment is missing. Check the original thread.",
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
                        .rewrite(quote, kind, &id, issue, &mut self.report)
                        .replace('\n', "\n> "),
                );
                body.push_str("\n\n");
            }
            let outside = !body.is_empty() || !c["onBehalfOf"].is_null();
            body.push_str(&self.links.rewrite(
                word(&c, "body"),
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
                at: *at,
            });
            if batch.comments.len() == BATCH {
                self.save(kind, &mut batch)?;
            }
        }
        self.save(kind, &mut batch)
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
            let Some(issue) = reference(&v, "issue").filter(|i| self.issues.contains(*i)) else {
                self.report.kept(
                    kind,
                    &id,
                    "issue",
                    "The issue was not copied. See the original link.",
                );
                continue;
            };
            batch.links.push(LinkIn {
                issue: issue.into(),
                url: word(&v, "url").into(),
                title: word(&v, "title").into(),
                subtitle: v["subtitle"].as_str().map(String::from),
                by: self.people.author(kind, &id, &v, &mut self.report),
                outside: false,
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
            let Some(issue) = reference(&v, "issue").filter(|i| self.issues.contains(*i)) else {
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
                            "Only the original history holds this field.",
                        );
                        continue;
                    }
                };
                if value.as_array().is_some_and(Vec::is_empty)
                    || (field.is_none() && value == false)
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
