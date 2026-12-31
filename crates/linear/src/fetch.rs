//! Finish every list hanging off a page before advancing that page's marker.
//! After a break we can ask for the parent again and reuse markers for longer lists.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};

use crate::queries::Query;
use crate::{Error, Kind, Linear, Mark, Page, Raw, Stop};

pub struct Who {
    pub url_key: String,
    pub email: Option<String>,
    pub id: String,
    pub name: String,
    pub teams: Vec<Team>,
}

pub struct Team {
    pub issue_count: u64,
    pub id: String,
    pub key: String,
    pub name: String,
}

#[derive(Debug)]
pub struct Progress {
    pub kind: Kind,
    pub records: usize,
    /// Wall clock time in milliseconds since 1970.
    pub waits_until: Option<u64>,
}

#[derive(Debug)]
pub struct Hidden {
    pub kind: Kind,
    pub reason: Error,
    /// The team ID for a team list, or None for a workspace list.
    pub team: Option<String>,
    pub team_key: Option<String>,
    /// One missing record. None means the list itself failed.
    pub id: Option<String>,
}

impl std::fmt::Display for Hidden {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self.kind {
            Kind::Comment if self.team.is_none() => f.write_str("Comments on shared work")?,
            Kind::Project => f.write_str("Projects, their links and relations")?,
            kind => write!(f, "{kind}")?,
        }
        if let Some(team) = self.team_key.as_ref().or(self.team.as_ref()) {
            write!(f, " for team {team}")?;
        }
        if let Some(id) = &self.id {
            write!(f, " ({id})")?;
        }
        write!(f, ". {}", self.reason)
    }
}

impl Error {
    // A bad page can affect just one list. Never hide a failure to save or connect.
    pub(crate) fn unreadable(&self) -> bool {
        matches!(
            self,
            Self::Hidden
                | Self::Refused
                | Self::Changed
                | Self::Answer
                | Self::TooLarge
                | Self::Server
        )
    }
}

pub struct Fetched {
    pub(crate) teams: Vec<String>,
    pub(crate) started_ms: u64,
    /// Lists and individual records that couldn't be read.
    pub hidden: Vec<Hidden>,
}

fn text(value: &Value) -> Result<String, Error> {
    value
        .as_str()
        .filter(|s| !s.is_empty())
        .map(String::from)
        .ok_or(Error::Answer)
}

pub(crate) fn records(nodes: &mut Value) -> Result<Vec<(String, Value)>, Error> {
    nodes
        .as_array_mut()
        .ok_or(Error::Answer)?
        .drain(..)
        .map(|node| Ok((text(&node["id"])?, node)))
        .collect()
}

pub(crate) fn marker(list: &Value, seen: &mut BTreeSet<String>) -> Result<Mark, Error> {
    let info = &list["pageInfo"];
    let done = !info["hasNextPage"].as_bool().ok_or(Error::Answer)?;
    let cursor = match &info["endCursor"] {
        Value::Null if done => None,
        other => Some(text(other)?),
    };
    if !done
        && let Some(next) = &cursor
        && !seen.insert(next.clone())
    {
        return Err(Error::Answer);
    }
    Ok(Mark { cursor, done })
}

impl Linear {
    pub fn who(&self, stop: &Stop) -> Result<Who, Error> {
        self.account(stop, &|_| {}, &mut |_| Ok(()))
            .map(|(who, _)| who)
    }

    fn account(
        &self,
        stop: &Stop,
        tell: &dyn Fn(Progress),
        keep: &mut dyn FnMut(Value) -> Result<(), Error>,
    ) -> Result<(Who, u64), Error> {
        let mut started_ms = self.now_ms();
        let mut teams = Vec::new();
        let mut after = None::<String>;
        let mut seen = BTreeSet::new();
        let mut first = Query::Who.size();
        loop {
            let (mut data, date) = self.ask(
                Query::Who,
                json!({"after":after}),
                &mut first,
                false,
                stop,
                &|until| {
                    tell(Progress {
                        kind: Kind::Team,
                        records: 0,
                        waits_until: Some(until),
                    })
                },
            )?;
            // Use the clock that dates the records, from the first page only.
            if after.is_none() {
                started_ms = date.unwrap_or(started_ms);
            }
            let list = &mut data["teams"];
            let mark = marker(list, &mut seen)?;
            for (id, team) in records(&mut list["nodes"])? {
                teams.push(Team {
                    issue_count: team["issueCount"].as_u64().ok_or(Error::Answer)?,
                    id,
                    key: text(&team["key"])?,
                    name: text(&team["name"])?,
                });
                keep(team)?;
            }
            if mark.done {
                return Ok((
                    Who {
                        url_key: text(&data["organization"]["urlKey"])?,
                        email: data["viewer"]["email"].as_str().map(String::from),
                        id: text(&data["viewer"]["id"])?,
                        name: text(&data["viewer"]["name"])?,
                        teams,
                    },
                    started_ms,
                ));
            }
            after = mark.cursor;
        }
    }

    pub fn fetch(
        &self,
        teams: &[String],
        raw: &dyn Raw,
        tell: &dyn Fn(Progress),
        stop: &Stop,
    ) -> Result<Fetched, Error> {
        stop.check()?;
        if teams.is_empty() {
            return Err(Error::Team);
        }
        let mut selected = BTreeMap::new();
        let (account, started_ms) = self
            .account(stop, tell, &mut |team| {
                let id = text(&team["id"])?;
                if teams.contains(&id) {
                    selected.insert(id, team);
                }
                Ok(())
            })
            .map_err(|e| if e == Error::Hidden { Error::Team } else { e })?;
        if teams.iter().any(|id| !selected.contains_key(id)) {
            return Err(Error::Team);
        }
        let mut run = Run {
            hidden: Vec::new(),
            details: true,
            team_keys: account.teams.into_iter().map(|t| (t.id, t.key)).collect(),
            labels: BTreeSet::new(),
            groups: BTreeSet::new(),
            linear: self,
            raw,
            tell,
            stop,
            marks: raw.marks()?,
        };
        run.remember_labels(&raw.records(Kind::Label)?);
        // Keep the whole selection in one change, even if stopped after the first team.
        let ids: Vec<_> = selected.keys().cloned().collect();
        let selection = json!(ids).to_string();
        if run
            .marks
            .keys()
            .any(|(kind, of)| *kind == Kind::Team && *of != selection)
        {
            return Err(Error::Selection);
        }
        // The team page is saved whole, so its marker is free to remember
        // when the first attempt began, even across a stop and a restart.
        let started_ms = match run.start(Kind::Team, Some(&selection)).cursor {
            Some(at) => at.parse().map_err(|_| Error::Save)?,
            None => started_ms,
        };
        // The issue count can change during a break.
        run.keep(
            Kind::Team,
            Some(&selection),
            selected.into_iter().collect(),
            Mark {
                done: true,
                cursor: Some(started_ms.to_string()),
            },
        )?;
        for id in &ids {
            for (kind, query, name) in [
                (Kind::State, Query::States, "workflowStates"),
                (Kind::Cycle, Query::Cycles, "cycles"),
                (Kind::Label, Query::Labels, "issueLabels"),
                (Kind::Issue, Query::Issues, "issues"),
                (Kind::History, Query::Histories, "issues"),
                (Kind::Comment, Query::Comments, "comments"),
                (Kind::TeamMembership, Query::TeamMemberships, "memberships"),
                (Kind::Project, Query::Projects, "projects"),
            ] {
                run.pages(kind, query, name, Some(id), json!({"team":id}))
                    .map_err(|e| match e {
                        Error::Hidden => Error::TeamList(kind),
                        Error::Refused => Error::List(kind),
                        other => other,
                    })?;
            }
        }
        // A group can belong to a team outside the selection. On a resume
        // the label may already be saved while its group is still missing.
        while let Some(id) = run.groups.pop_first() {
            run.label(id)?;
        }
        for &(kind, query, _, name) in WORKSPACE {
            run.pages(kind, query, name, None, workspace_vars(query, teams))?;
        }
        Ok(Fetched {
            teams: ids,
            started_ms,
            hidden: run.hidden,
        })
    }
}

// Fetch and check the same selection, including comments outside the issue lists.
pub(crate) const WORKSPACE: &[(Kind, Query, Query, &str)] = &[
    (
        Kind::Comment,
        Query::SharedComments,
        Query::CountSharedComments,
        "comments",
    ),
    (
        Kind::InitiativeUpdate,
        Query::InitiativeUpdates,
        Query::CountInitiativeUpdates,
        "initiativeUpdates",
    ),
    (Kind::User, Query::Users, Query::CountUsers, "users"),
    (Kind::Emoji, Query::Emojis, Query::CountEmojis, "emojis"),
    (
        Kind::ExternalUser,
        Query::ExternalUsers,
        Query::CountExternalUsers,
        "externalUsers",
    ),
    (
        Kind::ProjectStatus,
        Query::ProjectStatuses,
        Query::CountProjectStatuses,
        "projectStatuses",
    ),
    (
        Kind::ProjectLabel,
        Query::ProjectLabels,
        Query::CountProjectLabels,
        "projectLabels",
    ),
    (
        Kind::Milestone,
        Query::Milestones,
        Query::CountMilestones,
        "projectMilestones",
    ),
    (
        Kind::Document,
        Query::Documents,
        Query::CountDocuments,
        "documents",
    ),
    (
        Kind::ProjectUpdate,
        Query::Updates,
        Query::CountUpdates,
        "projectUpdates",
    ),
    (
        Kind::InitiativeLabel,
        Query::InitiativeLabels,
        Query::CountInitiativeLabels,
        "initiativeLabels",
    ),
    (
        Kind::Initiative,
        Query::Initiatives,
        Query::CountInitiatives,
        "initiatives",
    ),
    (
        Kind::InitiativeProject,
        Query::InitiativeProjects,
        Query::CountInitiativeProjects,
        "initiativeToProjects",
    ),
    (
        Kind::Template,
        Query::Templates,
        Query::CountTemplates,
        "templates",
    ),
    (Kind::View, Query::Views, Query::CountViews, "customViews"),
    (
        Kind::Customer,
        Query::Customers,
        Query::CountCustomers,
        "customers",
    ),
    (
        Kind::CustomerNeed,
        Query::Needs,
        Query::CountNeeds,
        "customerNeeds",
    ),
];

pub(crate) fn workspace_vars(query: Query, teams: &[String]) -> Value {
    match query {
        Query::SharedComments
        | Query::Milestones
        | Query::Documents
        | Query::Updates
        | Query::Needs => json!({"teams":teams}),
        _ => json!({}),
    }
}

struct Run<'a> {
    hidden: Vec<Hidden>,
    // A refusal applies only to the current team list and its nested pages.
    details: bool,
    team_keys: BTreeMap<String, String>,
    labels: BTreeSet<String>,
    groups: BTreeSet<String>,
    linear: &'a Linear,
    raw: &'a dyn Raw,
    tell: &'a dyn Fn(Progress),
    stop: &'a Stop,
    marks: BTreeMap<(Kind, String), Mark>,
}

impl Run<'_> {
    fn ask(
        &mut self,
        kind: Kind,
        query: Query,
        mut vars: Value,
        first: &mut usize,
        saved: bool,
    ) -> Result<Value, Error> {
        let optional = matches!(query, Query::Issues | Query::Histories | Query::History);
        if optional {
            vars["details"] = json!(self.details);
        }
        let mut ask = |vars| {
            self.linear
                .ask(query, vars, first, saved, self.stop, &|until| {
                    (self.tell)(Progress {
                        kind,
                        records: 0,
                        waits_until: Some(until),
                    })
                })
                .map(|(data, _)| data)
        };
        // A refusal at a saved cursor already gets a fresh start in walk or
        // children. Never save a partial response or skip a required list.
        if optional && self.details && !saved {
            match ask(vars.clone()) {
                Err(Error::Hidden) => vars["details"] = json!(false),
                other => return other,
            }
            let data = ask(vars)?;
            self.details = false;
            return Ok(data);
        }
        ask(vars)
    }

    fn start(&self, kind: Kind, of: Option<&str>) -> Mark {
        self.marks
            .get(&(kind, of.unwrap_or_default().into()))
            .cloned()
            .unwrap_or_default()
    }

    fn keep(
        &mut self,
        kind: Kind,
        of: Option<&str>,
        records: Vec<(String, Value)>,
        mark: Mark,
    ) -> Result<(), Error> {
        self.stop.check()?;
        let page = Page {
            kind,
            of: of.map(String::from),
            records,
            cursor: mark.cursor.clone(),
            done: mark.done,
        };
        self.raw.keep(&page)?;
        if kind == Kind::Label {
            self.remember_labels(&page.records);
        }
        self.marks
            .insert((kind, of.unwrap_or_default().into()), mark);
        (self.tell)(Progress {
            kind,
            records: page.records.len(),
            waits_until: None,
        });
        self.stop.check()
    }

    fn pages(
        &mut self,
        kind: Kind,
        query: Query,
        name: &str,
        of: Option<&str>,
        vars: Value,
    ) -> Result<(), Error> {
        match self.walk(kind, query, name, of, vars) {
            Err(reason)
                if reason.unreadable()
                    && (of.is_none() || matches!(kind, Kind::Project | Kind::TeamMembership)) =>
            {
                self.hidden.push(Hidden {
                    kind,
                    team: of.map(String::from),
                    team_key: of.and_then(|id| self.team_keys.get(id)).cloned(),
                    id: None,
                    reason,
                });
                Ok(())
            }
            other => other,
        }
    }

    fn walk(
        &mut self,
        kind: Kind,
        query: Query,
        name: &str,
        of: Option<&str>,
        mut vars: Value,
    ) -> Result<(), Error> {
        self.details = true;
        let mut mark = self.start(kind, of);
        let mut saved = mark.cursor.is_some();
        let mut seen: BTreeSet<_> = mark.cursor.iter().cloned().collect();
        let mut first = query.size();
        let mut retried = BTreeSet::new();
        let before = self.hidden.len();
        let mut unfinished = None;
        let team_key = of.and_then(|id| self.team_keys.get(id)).cloned();
        while !mark.done {
            if query != Query::Templates {
                vars["after"] = json!(mark.cursor);
            }
            let page = self
                .ask(kind, query, vars.clone(), &mut first, saved)
                .and_then(|mut data| {
                    if query == Query::Templates {
                        return Ok((
                            Mark {
                                cursor: None,
                                done: true,
                            },
                            records(&mut data[name])?,
                        ));
                    }
                    let list = if matches!(query, Query::Projects | Query::TeamMemberships) {
                        data["team"].get_mut(name).ok_or(Error::Answer)?
                    } else {
                        &mut data[name]
                    };
                    Ok((marker(list, &mut seen)?, records(&mut list["nodes"])?))
                });
            let (next, rows) = match page {
                Err(e) if saved && e.unreadable() && e != Error::Server => {
                    saved = false;
                    mark = Mark::default();
                    seen.clear();
                    first = query.size();
                    continue;
                }
                other => other?,
            };
            saved = false;
            let mut kept = Vec::new();
            let refreshed = !retried.is_empty();
            let parent = if query == Query::Histories {
                Kind::Issue
            } else {
                kind
            };
            let missing = |id, reason| Hidden {
                kind: parent,
                team: of.map(String::from),
                team_key: team_key.clone(),
                id: Some(id),
                reason,
            };
            for (id, mut node) in rows {
                if refreshed {
                    retried.remove(&id);
                    if self.hidden[before..].iter().any(|h| {
                        h.kind == parent && h.id.as_ref() == Some(&id) && h.reason != Error::Details
                    }) {
                        continue;
                    }
                }
                match self.follow(query, &id, &mut node) {
                    Ok(()) => {
                        // The outer history page contains issue IDs, not history records.
                        if query != Query::Histories {
                            kept.push((id, node));
                        }
                    }
                    Err(reason) if reason.unreadable() => {
                        if refreshed || reason == Error::Server {
                            self.hidden.push(missing(id, reason));
                        } else {
                            retried.insert(id);
                        }
                    }
                    Err(e) => return Err(e),
                }
            }
            // A parent may have disappeared. One fresh page checks all of them.
            if !refreshed && !retried.is_empty() {
                if let Some(cursor) = &next.cursor {
                    seen.remove(cursor);
                }
                continue;
            }
            for id in std::mem::take(&mut retried) {
                self.hidden.push(missing(id, Error::Changed));
            }
            // A stop loses the report. Revisit the first gap on the next run
            // so that it is either filled or reported again.
            if (!self.details || self.hidden.len() > before) && unfinished.is_none() {
                unfinished = Some(mark);
            }
            mark = next;
            self.keep(kind, of, kept, unfinished.as_ref().unwrap_or(&mark).clone())?;
        }
        if !self.details {
            self.hidden.push(Hidden {
                kind,
                team: of.map(String::from),
                team_key,
                id: None,
                reason: Error::Details,
            });
        }
        Ok(())
    }

    fn follow(&mut self, query: Query, id: &str, node: &mut Value) -> Result<(), Error> {
        match query {
            Query::Issues => {
                for label in node["labelIds"].as_array().ok_or(Error::Answer)? {
                    self.label(text(label)?)?;
                }
                if self.details {
                    match self.complete(id, node, Query::IssueReleases) {
                        Err(Error::Hidden) => {
                            // A later page of releases can be refused on its own.
                            node.as_object_mut()
                                .ok_or(Error::Answer)?
                                .remove("releases");
                            self.hidden.push(Hidden {
                                kind: Kind::Issue,
                                team: None,
                                team_key: None,
                                id: Some(id.into()),
                                reason: Error::Details,
                            });
                        }
                        other => other?,
                    }
                }
                self.complete(id, node, Query::IssueSubscribers)?;
                self.children(id, node, "relations", Query::Relations, Kind::Relation)?;
                self.children(id, node, "inverseRelations", Query::Inverse, Kind::Relation)?;
                self.children(id, node, "attachments", Query::Links, Kind::Link)?;
            }
            Query::Histories => {
                self.children(id, node, "history", Query::History, Kind::History)?
            }
            Query::Documents => self.complete(id, node, Query::DocumentSubscribers)?,
            Query::Initiatives => {
                self.complete(id, node, Query::InitiativeLinks)?;
                self.complete(id, node, Query::InitiativeHistory)?;
            }
            Query::Projects => {
                self.complete(id, node, Query::ProjectHistory)?;
                self.complete(id, node, Query::ProjectMembers)?;
                self.complete(id, node, Query::ProjectAttachments)?;
                self.complete(id, node, Query::ProjectTeams)?;
                self.children(
                    id,
                    node,
                    "externalLinks",
                    Query::ProjectLinks,
                    Kind::ProjectLink,
                )?;
                self.children(
                    id,
                    node,
                    "relations",
                    Query::ProjectRelations,
                    Kind::ProjectRelation,
                )?;
                self.children(
                    id,
                    node,
                    "inverseRelations",
                    Query::ProjectInverse,
                    Kind::ProjectRelation,
                )?;
            }
            _ => {}
        }
        Ok(())
    }

    fn children(
        &mut self,
        id: &str,
        node: &Value,
        name: &str,
        query: Query,
        kind: Kind,
    ) -> Result<(), Error> {
        // Both directions produce Relation records, but have independent cursors.
        let owner = if matches!(query, Query::Inverse | Query::ProjectInverse) {
            format!("inverse:{id}")
        } else {
            id.to_owned()
        };
        let of = Some(owner.as_str());
        let mut mark = self.start(kind, of);
        let mut list = node[name].clone();
        let mut seen = BTreeSet::new();
        let initial = marker(&list, &mut seen)?;
        let rows = records(&mut list["nodes"])?;
        let mut saved = false;
        if !mark.done && mark.cursor.is_some() && mark != initial && !initial.done {
            // A whole page of new children may hide more before the saved place.
            for (child, _) in &rows {
                if self.raw.get(kind, child)?.is_some() {
                    saved = true;
                    break;
                }
            }
        }
        if !saved {
            mark = initial.clone();
        }
        if let Some(cursor) = &mark.cursor {
            seen.insert(cursor.clone());
        }
        // The parent may have changed since we kept its first few children.
        self.keep(kind, of, rows, mark.clone())?;
        let mut first = query.size();
        while !mark.done {
            let page = self
                .ask(
                    kind,
                    query,
                    json!({"id":id,"after":mark.cursor}),
                    &mut first,
                    saved,
                )
                .and_then(|mut data| {
                    let root = if matches!(kind, Kind::ProjectLink | Kind::ProjectRelation) {
                        "project"
                    } else {
                        "issue"
                    };
                    let list = data[root].get_mut(name).ok_or(Error::Answer)?;
                    Ok((marker(list, &mut seen)?, records(&mut list["nodes"])?))
                });
            let (next, rows) = match page {
                Err(e) if saved && e.unreadable() && e != Error::Server => {
                    saved = false;
                    mark = initial.clone();
                    seen = mark.cursor.iter().cloned().collect();
                    first = query.size();
                    continue;
                }
                other => other?,
            };
            saved = false;
            mark = next;
            self.keep(kind, of, rows, mark.clone())?;
        }
        Ok(())
    }

    fn remember_labels(&mut self, rows: &[(String, Value)]) {
        for (id, row) in rows {
            self.labels.insert(id.clone());
            if let Some(group) = row["parent"]["id"].as_str() {
                self.groups.insert(group.into());
            }
        }
    }

    fn label(&mut self, id: String) -> Result<(), Error> {
        let owner = format!("label:{id}");
        if self.labels.contains(&id)
            || self
                .hidden
                .iter()
                .any(|h| h.kind == Kind::Label && h.id.as_ref() == Some(&id))
        {
            return Ok(());
        }
        let answer = self
            .ask(Kind::Label, Query::Label, json!({"id":id}), &mut 0, false)
            .and_then(|mut data| {
                let row = data["issueLabel"].take();
                if row["id"] == id {
                    Ok(row)
                } else {
                    Err(Error::Answer)
                }
            });
        let row = match answer {
            Err(reason) if reason.unreadable() => {
                self.hidden.push(Hidden {
                    kind: Kind::Label,
                    team: None,
                    team_key: None,
                    id: Some(id),
                    reason,
                });
                return Ok(());
            }
            other => other?,
        };
        self.keep(
            Kind::Label,
            Some(&owner),
            vec![(id, row)],
            Mark {
                done: true,
                cursor: None,
            },
        )
    }

    // These lists stay inside the parent. Save it only after their last page.
    fn complete(&mut self, id: &str, node: &mut Value, query: Query) -> Result<(), Error> {
        let (kind, root, name) = match query {
            Query::IssueReleases => (Kind::Issue, "issue", "releases"),
            Query::ProjectMembers => (Kind::Project, "project", "members"),
            Query::ProjectAttachments => (Kind::Project, "project", "attachments"),
            Query::ProjectHistory => (Kind::Project, "project", "history"),
            Query::InitiativeLinks => (Kind::Initiative, "initiative", "links"),
            Query::InitiativeHistory => (Kind::Initiative, "initiative", "history"),
            Query::ProjectTeams => (Kind::Project, "project", "teams"),
            Query::IssueSubscribers => (Kind::Issue, "issue", "subscribers"),
            Query::DocumentSubscribers => (Kind::Document, "document", "subscribers"),
            _ => return Err(Error::Answer),
        };
        let list = &mut node[name];
        let mut seen = BTreeSet::new();
        let mut first = query.size();
        loop {
            let mark = marker(list, &mut seen)?;
            let nodes = list["nodes"].as_array_mut().ok_or(Error::Answer)?;
            if mark.done {
                return Ok(());
            }
            let mut data = self.ask(
                kind,
                query,
                json!({"id":id,"after":mark.cursor}),
                &mut first,
                false,
            )?;
            if data.get(root).is_some_and(Value::is_null) {
                return Err(Error::Changed);
            }
            let more = data[root].get_mut(name).ok_or(Error::Answer)?;
            nodes.append(
                more.get_mut("nodes")
                    .and_then(Value::as_array_mut)
                    .ok_or(Error::Answer)?,
            );
            list["pageInfo"] = more["pageInfo"].take();
        }
    }
}
