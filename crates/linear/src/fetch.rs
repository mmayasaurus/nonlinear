//! Finish every list hanging off a page before advancing that page's marker.
//! After a break we can ask for the parent again and skip finished children.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};

use crate::queries::Query;
use crate::{Error, Linear, Stop};

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Kind {
    Team,
    State,
    Label,
    User,
    ExternalUser,
    Project,
    ProjectStatus,
    ProjectLabel,
    Milestone,
    Cycle,
    Issue,
    Relation,
    Comment,
    Link,
    History,
    Document,
    ProjectUpdate,
    Initiative,
    InitiativeProject,
    Template,
    View,
    Customer,
    CustomerNeed,
}

pub struct Page {
    pub kind: Kind,
    pub of: Option<String>,
    pub records: Vec<(String, Value)>,
    pub cursor: Option<String>,
    pub done: bool,
}

#[derive(Clone, Default, PartialEq, Eq)]
pub struct Mark {
    pub cursor: Option<String>,
    pub done: bool,
}

pub trait Raw {
    /// Upsert by (kind, id) and save the marker in the same change.
    /// A relation may arrive from either end. Keep only one copy.
    fn keep(&self, page: &Page) -> Result<(), Error>;
    /// An empty owner means the whole selection. Use the same teams on resuming.
    fn marks(&self) -> Result<BTreeMap<(Kind, String), Mark>, Error>;
}

pub struct Who {
    pub id: String,
    pub name: String,
    pub teams: Vec<Team>,
}

pub struct Team {
    pub id: String,
    pub key: String,
    pub name: String,
}

#[derive(Debug)]
pub struct Progress {
    pub kind: Kind,
    pub records: usize,
}

pub struct Fetched {
    /// Lists that this key couldn't read. They have no completion marker.
    pub hidden: Vec<Kind>,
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
    pub fn who(&self) -> Result<Who, Error> {
        self.account(&Stop::default(), &mut |_| Ok(()))
    }

    fn account(
        &self,
        stop: &Stop,
        keep: &mut dyn FnMut(Value) -> Result<(), Error>,
    ) -> Result<Who, Error> {
        let mut teams = Vec::new();
        let mut after = None::<String>;
        let mut seen = BTreeSet::new();
        let mut first = Query::Who.size();
        loop {
            let mut data = self.ask(Query::Who, json!({"after":after}), &mut first, stop)?;
            let list = &mut data["teams"];
            let mark = marker(list, &mut seen)?;
            for (id, team) in records(&mut list["nodes"])? {
                teams.push(Team {
                    id,
                    key: text(&team["key"])?,
                    name: text(&team["name"])?,
                });
                keep(team)?;
            }
            if mark.done {
                return Ok(Who {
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
        self.account(stop, &mut |team| {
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
            linear: self,
            raw,
            tell,
            stop,
            marks: raw.marks()?,
        };
        for (id, team) in selected {
            if !run.start(Kind::Team, Some(&id)).done {
                run.keep(
                    Kind::Team,
                    Some(&id),
                    vec![(id.clone(), team)],
                    Mark {
                        done: true,
                        cursor: None,
                    },
                )?;
            }
            for (kind, query, name) in [
                (Kind::State, Query::States, "workflowStates"),
                (Kind::Cycle, Query::Cycles, "cycles"),
                (Kind::Issue, Query::Issues, "issues"),
                (Kind::History, Query::Histories, "issues"),
                (Kind::Comment, Query::Comments, "comments"),
            ] {
                run.pages(kind, query, name, Some(&id), json!({"team":id}))
                    .map_err(|e| if e == Error::Hidden { Error::Team } else { e })?;
            }
        }
        let mut hidden = Vec::new();
        for (kind, query, name) in [
            (Kind::Label, Query::Labels, "issueLabels"),
            (Kind::User, Query::Users, "users"),
            (Kind::ExternalUser, Query::ExternalUsers, "externalUsers"),
            (Kind::Project, Query::Projects, "projects"),
            (
                Kind::ProjectStatus,
                Query::ProjectStatuses,
                "projectStatuses",
            ),
            (Kind::ProjectLabel, Query::ProjectLabels, "projectLabels"),
            (Kind::Milestone, Query::Milestones, "projectMilestones"),
            (Kind::Document, Query::Documents, "documents"),
            (Kind::ProjectUpdate, Query::Updates, "projectUpdates"),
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
                Query::Projects
                | Query::Milestones
                | Query::Documents
                | Query::Updates
                | Query::Needs => json!({"teams":teams}),
                _ => json!({}),
            };
            match run.pages(kind, query, name, None, vars) {
                Err(Error::Hidden) => hidden.push(kind),
                other => other?,
            }
        }
        Ok(Fetched { hidden })
    }
}

struct Run<'a> {
    linear: &'a Linear,
    raw: &'a dyn Raw,
    tell: &'a dyn Fn(Progress),
    stop: &'a Stop,
    marks: BTreeMap<(Kind, String), Mark>,
}

impl Run<'_> {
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
        });
        self.stop.check()
    }

    fn pages(
        &mut self,
        kind: Kind,
        query: Query,
        name: &str,
        of: Option<&str>,
        mut vars: Value,
    ) -> Result<(), Error> {
        let mut mark = self.start(kind, of);
        let mut seen = mark.cursor.iter().cloned().collect();
        let mut first = query.size();
        while !mark.done {
            if query != Query::Templates {
                vars["after"] = json!(mark.cursor);
            }
            let mut data = self
                .linear
                .ask(query, vars.clone(), &mut first, self.stop)?;
            let list = &mut data[name];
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
                    Query::Issues => {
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
                    Query::Projects => self.project_teams(id, &mut node["teams"])?,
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
        let owner = if query == Query::Inverse {
            format!("inverse:{id}")
        } else {
            id.to_owned()
        };
        let of = Some(owner.as_str());
        let mut mark = self.start(kind, of);
        let mut seen = mark.cursor.iter().cloned().collect();
        let mut first = query.size();
        while !mark.done {
            let mut list = if mark.cursor.is_none() {
                node[name].clone()
            } else {
                let mut data = self.linear.ask(
                    query,
                    json!({"id":id,"after":mark.cursor}),
                    &mut first,
                    self.stop,
                )?;
                data["issue"].get_mut(name).ok_or(Error::Answer)?.take()
            };
            mark = marker(&list, &mut seen)?;
            self.keep(kind, of, records(&mut list["nodes"])?, mark.clone())?;
        }
        Ok(())
    }

    // Membership has no record of its own. Keep the project only once all its
    // teams are there, even the ones the owner didn't choose.
    fn project_teams(&self, id: &str, teams: &mut Value) -> Result<(), Error> {
        let mut seen = BTreeSet::new();
        let mut first = Query::ProjectTeams.size();
        loop {
            let mark = marker(teams, &mut seen)?;
            let nodes = teams["nodes"].as_array_mut().ok_or(Error::Answer)?;
            if mark.done {
                return Ok(());
            }
            let mut data = self.linear.ask(
                Query::ProjectTeams,
                json!({"id":id,"after":mark.cursor}),
                &mut first,
                self.stop,
            )?;
            let more = data["project"].get_mut("teams").ok_or(Error::Answer)?;
            nodes.append(
                more.get_mut("nodes")
                    .and_then(Value::as_array_mut)
                    .ok_or(Error::Answer)?,
            );
            teams["pageInfo"] = more["pageInfo"].take();
        }
    }
}
