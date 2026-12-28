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
}

pub struct Fetched {
    /// Lists that this key couldn't read. They have no completion marker.
    pub hidden: Vec<Hidden>,
}

fn text(value: &Value) -> Result<String, Error> {
    value
        .as_str()
        .filter(|s| !s.is_empty())
        .map(String::from)
        .ok_or(Error::Answer)
}

fn records(nodes: &mut Value) -> Result<Vec<(String, Value)>, Error> {
    nodes
        .as_array_mut()
        .ok_or(Error::Answer)?
        .drain(..)
        .map(|node| Ok((text(&node["id"])?, node)))
        .collect()
}

fn marker(list: &Value, seen: &mut BTreeSet<String>) -> Result<Mark, Error> {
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
    }

    fn account(
        &self,
        stop: &Stop,
        tell: &dyn Fn(Progress),
        keep: &mut dyn FnMut(Value) -> Result<(), Error>,
    ) -> Result<Who, Error> {
        let mut teams = Vec::new();
        let mut after = None::<String>;
        let mut seen = BTreeSet::new();
        let mut first = Query::Who.size();
        loop {
            let mut data = self.ask(
                Query::Who,
                json!({"after":after}),
                &mut first,
                stop,
                &|until| {
                    tell(Progress {
                        kind: Kind::Team,
                        records: 0,
                        waits_until: Some(until),
                    })
                },
            )?;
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
                return Ok(Who {
                    url_key: text(&data["organization"]["urlKey"])?,
                    email: data["viewer"]["email"].as_str().map(String::from),
                    id: text(&data["viewer"]["id"])?,
                    name: text(&data["viewer"]["name"])?,
                    teams,
                });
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
        self.account(stop, tell, &mut |team| {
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
        let mut hidden = Vec::new();
        let mut run = Run {
            labels: raw
                .records(Kind::Label)?
                .into_iter()
                .map(|(id, _)| id)
                .collect(),
            linear: self,
            raw,
            tell,
            stop,
            marks: raw.marks()?,
        };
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
        if !run.start(Kind::Team, Some(&selection)).done {
            run.keep(
                Kind::Team,
                Some(&selection),
                selected.into_iter().collect(),
                Mark {
                    done: true,
                    cursor: None,
                },
            )?;
        }
        for id in ids {
            for (kind, query, name) in [
                (Kind::State, Query::States, "workflowStates"),
                (Kind::Cycle, Query::Cycles, "cycles"),
                (Kind::Label, Query::Labels, "issueLabels"),
                (Kind::Issue, Query::Issues, "issues"),
                (Kind::History, Query::Histories, "issues"),
                (Kind::Comment, Query::Comments, "comments"),
            ] {
                run.pages(kind, query, name, Some(&id), json!({"team":id}))
                    .map_err(|e| match e {
                        Error::Hidden => Error::TeamList(kind),
                        Error::Refused => Error::List(kind),
                        other => other,
                    })?;
            }
            match run.pages(
                Kind::Project,
                Query::Projects,
                "projects",
                Some(&id),
                json!({"team":id}),
            ) {
                Err(reason @ (Error::Hidden | Error::Refused)) => hidden.push(Hidden {
                    kind: Kind::Project,
                    reason,
                }),
                other => other?,
            }
        }
        for (kind, query, name) in [
            (Kind::Comment, Query::SharedComments, "comments"),
            (
                Kind::InitiativeUpdate,
                Query::InitiativeUpdates,
                "initiativeUpdates",
            ),
            (Kind::User, Query::Users, "users"),
            (Kind::ExternalUser, Query::ExternalUsers, "externalUsers"),
            (
                Kind::ProjectStatus,
                Query::ProjectStatuses,
                "projectStatuses",
            ),
            (Kind::ProjectLabel, Query::ProjectLabels, "projectLabels"),
            (Kind::Milestone, Query::Milestones, "projectMilestones"),
            (Kind::Document, Query::Documents, "documents"),
            (Kind::ProjectUpdate, Query::Updates, "projectUpdates"),
            (
                Kind::InitiativeLabel,
                Query::InitiativeLabels,
                "initiativeLabels",
            ),
            (Kind::Initiative, Query::Initiatives, "initiatives"),
            (
                Kind::InitiativeProject,
                Query::InitiativeProjects,
                "initiativeToProjects",
            ),
            (Kind::Template, Query::Templates, "templates"),
            (Kind::View, Query::Views, "customViews"),
            (Kind::Customer, Query::Customers, "customers"),
            (Kind::CustomerNeed, Query::Needs, "customerNeeds"),
        ] {
            let vars = match query {
                Query::SharedComments
                | Query::Milestones
                | Query::Documents
                | Query::Updates
                | Query::Needs => json!({"teams":teams}),
                _ => json!({}),
            };
            match run.pages(kind, query, name, None, vars) {
                Err(reason @ (Error::Hidden | Error::Refused)) => {
                    hidden.push(Hidden { kind, reason })
                }
                other => other?,
            }
        }
        Ok(Fetched { hidden })
    }
}

struct Run<'a> {
    labels: BTreeSet<String>,
    linear: &'a Linear,
    raw: &'a dyn Raw,
    tell: &'a dyn Fn(Progress),
    stop: &'a Stop,
    marks: BTreeMap<(Kind, String), Mark>,
}

impl Run<'_> {
    fn ask(
        &self,
        kind: Kind,
        query: Query,
        vars: Value,
        first: &mut usize,
    ) -> Result<Value, Error> {
        self.linear.ask(query, vars, first, self.stop, &|until| {
            (self.tell)(Progress {
                kind,
                records: 0,
                waits_until: Some(until),
            })
        })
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
        // If a parent disappeared while we read its children, refresh the page once.
        match self.walk(kind, query, name, of, vars.clone()) {
            Err(Error::Changed) => self.walk(kind, query, name, of, vars),
            result => result,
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
        let mut mark = self.start(kind, of);
        let mut saved = mark.cursor.is_some();
        let mut seen: BTreeSet<_> = mark.cursor.iter().cloned().collect();
        let mut first = query.size();
        while !mark.done {
            if query != Query::Templates {
                vars["after"] = json!(mark.cursor);
            }
            let mut data = match self.ask(kind, query, vars.clone(), &mut first) {
                // A cursor from last time may have expired. Restart just this list once.
                Err(Error::Refused) if saved => {
                    saved = false;
                    mark = Mark::default();
                    seen.clear();
                    first = query.size();
                    continue;
                }
                other => other?,
            };
            saved = false;
            let list = if query == Query::Projects {
                data["team"].get_mut(name).ok_or(Error::Answer)?
            } else {
                &mut data[name]
            };
            if query == Query::Templates {
                return self.keep(
                    kind,
                    of,
                    records(list)?,
                    Mark {
                        cursor: None,
                        done: true,
                    },
                );
            }
            mark = marker(list, &mut seen)?;
            let mut rows = records(&mut list["nodes"])?;
            for (id, node) in &mut rows {
                match query {
                    Query::Labels => {
                        self.labels.insert(id.clone());
                    }
                    Query::Issues => {
                        self.labels_of(node)?;
                        self.complete(id, node, Query::IssueReleases)?;
                        self.complete(id, node, Query::IssueSubscribers)?;
                        self.children(id, node, "relations", Query::Relations, Kind::Relation)?;
                        self.children(
                            id,
                            node,
                            "inverseRelations",
                            Query::Inverse,
                            Kind::Relation,
                        )?;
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
            }
            // The outer history page contains issue IDs, not history records.
            if query == Query::Histories {
                rows.clear();
            }
            self.keep(kind, of, rows, mark.clone())?;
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
        let mut saved = !mark.done && mark.cursor.is_some() && !initial.done;
        if !saved {
            mark = initial.clone();
        }
        if let Some(cursor) = &mark.cursor {
            seen.insert(cursor.clone());
        }
        // The parent may have changed since we kept its first few children.
        self.keep(kind, of, records(&mut list["nodes"])?, mark.clone())?;
        let mut first = query.size();
        while !mark.done {
            let mut data = match self.ask(
                kind,
                query,
                json!({"id":id,"after":mark.cursor}),
                &mut first,
            ) {
                Err(Error::Refused) if saved => {
                    saved = false;
                    mark = initial.clone();
                    seen = mark.cursor.iter().cloned().collect();
                    first = query.size();
                    continue;
                }
                other => other?,
            };
            saved = false;
            let root = if matches!(kind, Kind::ProjectLink | Kind::ProjectRelation) {
                "project"
            } else {
                "issue"
            };
            if data.get(root).is_some_and(Value::is_null) {
                return Err(Error::Changed);
            }
            let list = data[root].get_mut(name).ok_or(Error::Answer)?;
            mark = marker(list, &mut seen)?;
            self.keep(kind, of, records(&mut list["nodes"])?, mark.clone())?;
        }
        Ok(())
    }

    fn labels_of(&mut self, issue: &Value) -> Result<(), Error> {
        for label in issue["labelIds"].as_array().ok_or(Error::Answer)? {
            let id = text(label)?;
            let owner = format!("label:{id}");
            if !self.labels.insert(id.clone()) || self.start(Kind::Label, Some(&owner)).done {
                continue;
            }
            let mut data = self.ask(Kind::Label, Query::Label, json!({"id":id}), &mut 0)?;
            let row = data["issueLabel"].take();
            if row["id"] != id {
                return Err(Error::Answer);
            }
            self.keep(
                Kind::Label,
                Some(&owner),
                vec![(id, row)],
                Mark {
                    done: true,
                    cursor: None,
                },
            )?;
        }
        Ok(())
    }

    // These lists stay inside the parent. Save it only after their last page.
    fn complete(&self, id: &str, node: &mut Value, query: Query) -> Result<(), Error> {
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
