//! Count the chosen lists again. Only source IDs count, even when two teams
//! share a project or one history entry made several lines here.
use crate::{
    Error, Fetched, Kind, Linear, Odd, RawRead, Stop, Translated,
    fetch::{WORKSPACE, marker, records, workspace_vars},
    queries::Query,
    translate::pages,
};
use nonlinear_core::{LINEAR, Store};
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};
use std::time::{Duration, Instant};

#[derive(Debug, PartialEq, Eq)]
pub struct Line {
    pub kind: Kind,
    pub linear: u32,
    pub fetched: u32,
    pub here: u32,
    pub kept_only: u32,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Missing {
    pub kind: Kind,
    pub id: String,
    pub name: String,
    pub why: String,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Report {
    pub lines: Vec<Line>,
    pub missing: Vec<Missing>,
    pub changed_meanwhile: Vec<String>,
    pub odd: Vec<Odd>,
    /// Files on copied issues and their size in bytes.
    pub files: (u32, u64),
    /// Linear's trash is outside the totals above.
    pub trash: BTreeMap<Kind, u32>,
    pub took: Duration,
}

// Times tell a new record from one the first list missed. No titles or bodies
// travel with the count, including on the longer lists under an issue.
#[derive(PartialEq, Eq)]
struct Stamp {
    created: Option<jiff::Timestamp>,
    updated: Option<jiff::Timestamp>,
    trash: bool,
    issue: Option<String>,
}

impl Stamp {
    fn of(row: &Value) -> Result<Self, Error> {
        let time = |key: &str| match &row[key] {
            Value::Null => Ok(None),
            Value::String(s) => s.parse().map(Some).map_err(|_| Error::Answer),
            _ => Err(Error::Answer),
        };
        Ok(Self {
            created: time("createdAt")?,
            updated: time("updatedAt")?,
            trash: row["trashed"] == true,
            issue: row["issueId"].as_str().map(String::from),
        })
    }

    fn since(&self, start: u64) -> bool {
        [self.created, self.updated]
            .into_iter()
            .flatten()
            .any(|at| u64::try_from(at.as_millisecond()).is_ok_and(|t| t >= start))
    }
}

type Counts = BTreeMap<Kind, BTreeMap<String, Stamp>>;

impl Linear {
    // The first page of a child list comes with its parent. Every other page
    // has its own cursor, including each direction of a relation.
    fn count_list(
        &self,
        query: Query,
        name: &str,
        mut vars: Value,
        mut initial: Option<Value>,
        stop: &Stop,
        mut visit: impl FnMut(String, Value) -> Result<(), Error>,
    ) -> Result<(), Error> {
        let mut seen = BTreeSet::new();
        let mut first = query.size();
        loop {
            let mut list = if let Some(page) = initial.take() {
                page
            } else {
                let mut data = self.ask(query, vars.clone(), &mut first, false, stop, &|_| {})?;
                if query == Query::CountTemplates {
                    for (id, row) in records(&mut data[name])? {
                        visit(id, row)?;
                    }
                    return Ok(());
                }
                let root = match query {
                    Query::CountProjects | Query::CountTeamMemberships => &mut data["team"],
                    Query::CountProjectLinks
                    | Query::CountProjectRelations
                    | Query::CountProjectInverse => &mut data["project"],
                    Query::CountComments
                    | Query::CountLinks
                    | Query::CountRelations
                    | Query::CountInverse
                    | Query::CountHistory => &mut data["issue"],
                    _ => &mut data,
                };
                root.get_mut(name).ok_or(Error::Answer)?.take()
            };
            let next = marker(&list, &mut seen)?;
            for (id, row) in records(&mut list["nodes"])? {
                visit(id, row)?;
            }
            if next.done {
                return Ok(());
            }
            vars["after"] = json!(next.cursor);
        }
    }

    fn recount(&self, teams: &[String], stop: &Stop) -> Result<Counts, Error> {
        let mut all = Counts::new();
        let mut labels = BTreeSet::new();
        for team in teams {
            let data = self.ask(
                Query::CountTeam,
                json!({"id":team}),
                &mut 0,
                false,
                stop,
                &|_| {},
            )?;
            let row = &data["team"];
            if row["id"] != *team {
                return Err(Error::Team);
            }
            let total = row["issueCount"].as_u64().ok_or(Error::Answer)?;
            all.entry(Kind::Team)
                .or_default()
                .insert(team.clone(), Stamp::of(row)?);
            for (kind, query, name) in [
                (Kind::State, Query::CountStates, "workflowStates"),
                (Kind::Cycle, Query::CountCycles, "cycles"),
                (Kind::Label, Query::CountLabels, "issueLabels"),
                (
                    Kind::TeamMembership,
                    Query::CountTeamMemberships,
                    "memberships",
                ),
                (Kind::Project, Query::CountProjects, "projects"),
                (Kind::Issue, Query::CountIssues, "issues"),
            ] {
                let mut issues = BTreeSet::new();
                self.count_list(
                    query,
                    name,
                    json!({"team":team}),
                    None,
                    stop,
                    |id, mut row| {
                        let children: &[_] = match kind {
                            Kind::Issue => {
                                issues.insert(id.clone());
                                for label in row["labelIds"].as_array().ok_or(Error::Answer)? {
                                    labels.insert(label.as_str().ok_or(Error::Answer)?.to_owned());
                                }
                                &[
                                    (Kind::Comment, Query::CountComments, "comments"),
                                    (Kind::Relation, Query::CountRelations, "relations"),
                                    (Kind::Relation, Query::CountInverse, "inverseRelations"),
                                    (Kind::Link, Query::CountLinks, "attachments"),
                                    (Kind::History, Query::CountHistory, "history"),
                                ]
                            }
                            Kind::Project => &[
                                (Kind::ProjectLink, Query::CountProjectLinks, "externalLinks"),
                                (
                                    Kind::ProjectRelation,
                                    Query::CountProjectRelations,
                                    "relations",
                                ),
                                (
                                    Kind::ProjectRelation,
                                    Query::CountProjectInverse,
                                    "inverseRelations",
                                ),
                            ],
                            _ => &[],
                        };
                        for &(child, more, field) in children {
                            self.count_list(
                                more,
                                field,
                                json!({"id":id}),
                                Some(row[field].take()),
                                stop,
                                |key, item| {
                                    let mut stamp = Stamp::of(&item)?;
                                    if child == Kind::Comment {
                                        stamp.issue = Some(id.clone());
                                    }
                                    all.entry(child).or_default().insert(key, stamp);
                                    Ok(())
                                },
                            )?;
                        }
                        all.entry(kind).or_default().insert(id, Stamp::of(&row)?);
                        Ok(())
                    },
                )?;
                if kind == Kind::Issue && issues.len() as u64 != total {
                    // A number alone can't tell us which issue to name.
                    return Err(Error::Answer);
                }
            }
        }
        // A team can use a parent team's label without listing it.
        let listed = all.entry(Kind::Label).or_default();
        for id in labels {
            if let std::collections::btree_map::Entry::Vacant(entry) = listed.entry(id) {
                let data = self.ask(
                    Query::CountLabel,
                    json!({"id":entry.key()}),
                    &mut 0,
                    false,
                    stop,
                    &|_| {},
                )?;
                if data["issueLabel"]["id"] != *entry.key() {
                    return Err(Error::Answer);
                }
                entry.insert(Stamp::of(&data["issueLabel"])?);
            }
        }
        for &(kind, fetch, query, name) in WORKSPACE {
            self.count_list(
                query,
                name,
                workspace_vars(fetch, teams),
                None,
                stop,
                |id, row| {
                    // Keep the issue ID if the same comment came both ways.
                    all.entry(kind)
                        .or_default()
                        .entry(id)
                        .or_insert(Stamp::of(&row)?);
                    Ok(())
                },
            )?;
        }
        Ok(all)
    }
}

// Read the copy at one moment. People have their own source IDs, and history
// uses the ID of the source entry, not the key of each line it produced.
fn here(store: &Store) -> Result<BTreeMap<Kind, BTreeSet<String>>, Error> {
    store.read(|conn| {
        let mut all = BTreeMap::<Kind, BTreeSet<String>>::new();
        let mut statement = conn.prepare(
            "SELECT kind,theirs FROM imported_ids WHERE source=?1 AND CASE kind
                WHEN 'team' THEN EXISTS(SELECT 1 FROM teams WHERE id=ours AND emptied_at IS NULL)
                WHEN 'status' THEN EXISTS(SELECT 1 FROM statuses WHERE id=ours)
                WHEN 'label' THEN EXISTS(SELECT 1 FROM labels WHERE id=ours AND emptied_at IS NULL)
                WHEN 'project' THEN EXISTS(SELECT 1 FROM projects WHERE id=ours AND emptied_at IS NULL)
                WHEN 'issue' THEN EXISTS(SELECT 1 FROM issues WHERE id=ours AND emptied_at IS NULL)
                WHEN 'relation' THEN EXISTS(SELECT 1 FROM relations WHERE id=ours)
                WHEN 'comment' THEN EXISTS(SELECT 1 FROM comments WHERE id=ours AND emptied_at IS NULL)
                WHEN 'link' THEN EXISTS(SELECT 1 FROM links WHERE id=ours AND emptied_at IS NULL)
             END
             UNION ALL SELECT 'person',theirs FROM people WHERE source=?1
             UNION ALL SELECT 'history',theirs FROM imported_history WHERE source=?1 AND emptied_at IS NULL"
        )?;
        let mut rows = statement.query([LINEAR])?;
        while let Some(row) = rows.next()? {
            let id: String = row.get(1)?;
            let (kind, key) = match row.get::<_,String>(0)?.as_str() {
                "team" => (Kind::Team, id),
                "status" => (Kind::State, id),
                "label" => {
                    all.entry(Kind::ProjectLabel).or_default().insert(id.clone());
                    (Kind::Label, id)
                }
                "project" => (Kind::Project, id),
                "issue" => (Kind::Issue, id),
                "comment" => (Kind::Comment, id),
                "history" => (Kind::History, id),
                "relation" => (Kind::Relation, id),
                "link" => match id.strip_prefix("relation:") {
                    Some(other) => (Kind::Relation, other.into()),
                    None => (Kind::Link, id),
                },
                "person" => match id.split_once(':') {
                    Some(("user", key)) => (Kind::User, key.into()),
                    Some(("external", key)) => (Kind::ExternalUser, key.into()),
                    _ => continue,
                },
                _ => continue,
            };
            all.entry(kind).or_default().insert(key);
        }
        Ok(all)
    }).map_err(|_| Error::Save)
}

fn name(kind: Kind, id: &str, row: &Value, stamp: &Stamp) -> String {
    let name = match kind {
        Kind::Issue => &row["identifier"],
        Kind::Comment => {
            return stamp
                .issue
                .as_deref()
                .map_or_else(|| id.into(), |issue| format!("Comment on {issue}"));
        }
        Kind::Document | Kind::Link => &row["title"],
        _ => &row["name"],
    };
    name.as_str().unwrap_or(id).to_owned()
}

/// Use the results of the same fetch and translation. The database doesn't
/// keep the reasons for refused records, or the names of unsuccessful uploads.
pub fn compare(
    linear: &Linear,
    raw: &dyn RawRead,
    store: &Store,
    fetched: &Fetched,
    translated: &Translated,
    stop: &Stop,
) -> Result<Report, Error> {
    let start = Instant::now();
    let mut current = linear.recount(&fetched.teams, stop)?;
    let mut local = here(store)?;
    let mut report = Report {
        odd: translated.odd.clone(),
        ..Report::default()
    };
    for hidden in &fetched.hidden {
        report.odd.push(Odd {
            kind: hidden.kind,
            id: hidden
                .id
                .clone()
                .or_else(|| hidden.team.clone())
                .unwrap_or_default(),
            what: "Could not read during the copy".into(),
            why: hidden.to_string(),
            count: 1,
        });
    }
    for &kind in Kind::ALL {
        if kind == Kind::File {
            continue;
        }
        let mut now = current.remove(&kind).unwrap_or_default();
        let mut made = local.remove(&kind).unwrap_or_default();
        let mut line = Line {
            kind,
            linear: 0,
            fetched: 0,
            here: 0,
            kept_only: 0,
        };
        for stamp in now.values() {
            if stamp.trash {
                *report.trash.entry(kind).or_default() += 1;
            } else {
                line.linear += 1;
            }
        }
        // A group is shown on its labels. There is no group row in the copy.
        if matches!(kind, Kind::Label | Kind::ProjectLabel) {
            pages(raw, kind, |rows| {
                for (id, row) in rows {
                    if made.contains(&id)
                        && let Some(group) = row["parent"]["id"].as_str()
                    {
                        made.insert(group.to_owned());
                    }
                }
                Ok(())
            })?;
        }
        pages(raw, kind, |rows| {
            stop.check()?;
            for (id, row) in rows {
                let old = Stamp::of(&row)?;
                let live = now.remove(&id);
                let changed = match live {
                    None => Some("No longer listed"),
                    Some(ref stamp) if *stamp != old || stamp.since(fetched.started_ms) => {
                        Some("Changed")
                    }
                    _ => None,
                };
                if let Some(why) = changed {
                    report
                        .changed_meanwhile
                        .push(format!("{why} in Linear ({kind}) {id}"));
                }
                if old.trash {
                    continue;
                }
                line.fetched += 1;
                let key = (kind, id.clone());
                let refusal = translated.refused.get(&key);
                if made.contains(&id) {
                    line.here += 1;
                } else if refusal.is_none()
                    && (translated.kept.contains(&key)
                        || (!translated.made.contains_key(&kind)
                            && translated.kept_only.contains_key(&kind)))
                {
                    line.kept_only += 1;
                } else if changed.is_none() {
                    report.missing.push(Missing {
                        kind,
                        name: name(kind, &id, &row, &old),
                        id,
                        why: refusal.cloned().unwrap_or_else(|| {
                            "Only the original arrived. Check the copy and try again.".into()
                        }),
                    });
                }
            }
            Ok(())
        })?;
        for (id, stamp) in now {
            if stamp.since(fetched.started_ms) {
                report
                    .changed_meanwhile
                    .push(format!("New or changed in Linear ({kind}) {id}"));
            } else if !stamp.trash {
                // With no time on a new ID we can't say the first list missed it.
                if stamp.created.is_none() && stamp.updated.is_none() {
                    return Err(Error::Answer);
                }
                if made.contains(&id) {
                    line.here += 1;
                }
                report.missing.push(Missing {
                    kind,
                    name: name(kind, &id, &Value::Null, &stamp),
                    id,
                    why: "The original record is missing. Check access and copy again.".into(),
                });
            }
        }
        report.lines.push(line);
    }
    for (id, name) in &translated.uploads {
        stop.check()?;
        if let Some(n) = store.ours(LINEAR, "file", id, 0).map_err(|_| Error::Save)? {
            let file = store.attached_file(n, None).map_err(|_| Error::Save)?;
            report.files.0 += 1;
            report.files.1 += file.size;
        } else {
            report.missing.push(Missing {
                kind: Kind::File,
                id: id.clone(),
                name: name.clone(),
                why: translated
                    .refused
                    .get(&(Kind::File, id.clone()))
                    .cloned()
                    .unwrap_or_else(|| {
                        "This file did not arrive. Check its link in Linear.".into()
                    }),
            });
        }
    }
    stop.check()?;
    report
        .missing
        .sort_by(|a, b| (a.kind, &a.id).cmp(&(b.kind, &b.id)));
    report.changed_meanwhile.sort();
    report.took = start.elapsed();
    Ok(report)
}

impl Report {
    pub fn markdown(&self) -> String {
        // Keep names and IDs on one line, even when a name contains Markdown.
        let plain = |s: &str| nonlinear_wire::stripped(s, true);
        let mut out = String::from(
            "# Practice copy\n\n| Records | Linear | Fetched | Here | Kept only |\n| --- | ---: | ---: | ---: | ---: |\n",
        );
        for line in &self.lines {
            out.push_str(&format!(
                "| {} | {} | {} | {} | {} |\n",
                line.kind, line.linear, line.fetched, line.here, line.kept_only
            ));
        }
        out.push_str(&format!(
            "\nFiles here — {} ({} bytes). The count took {:.2} seconds.\n",
            self.files.0,
            self.files.1,
            self.took.as_secs_f64()
        ));
        out.push_str("\nKept only means the original is here, but the board cannot show it yet.\n");
        for (kind, count) in &self.trash {
            out.push_str(&format!(
                "\nCounted separately in Linear's trash — {kind} ({count}).\n"
            ));
        }
        out.push_str(&format!("\n## Missing ({})\n\n", self.missing.len()));
        for m in &self.missing {
            let name = if m.name == m.id {
                String::new()
            } else {
                format!(" `{}`", plain(&m.name))
            };
            out.push_str(&format!(
                "- {} `{}`{name} — `{}`\n",
                m.kind,
                plain(&m.id),
                plain(&m.why)
            ));
        }
        if !self.changed_meanwhile.is_empty() {
            out.push_str(
                "\n## Changed during the copy\n\nCheck these in Linear and copy again.\n\n",
            );
            for change in &self.changed_meanwhile {
                out.push_str(&format!("- `{}`\n", plain(change)));
            }
        }
        if !self.odd.is_empty() {
            out.push_str("\n## Things to check\n\n");
            for note in &self.odd {
                out.push_str(&format!(
                    "- {} `{}` — `{}` ({}) — `{}`\n",
                    note.kind,
                    plain(&note.id),
                    plain(&note.what),
                    note.count,
                    plain(&note.why)
                ));
            }
        }
        out
    }
}
