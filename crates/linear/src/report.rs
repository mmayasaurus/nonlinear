//! Count the chosen lists again. Only source IDs count, even when two teams
//! share a project or one history entry made several lines here.
use crate::{
    Error, Fetched, Hidden, Kind, Linear, Odd, RawRead, Stop, Translated,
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
    /// None if any part of the list could not be counted.
    pub linear: Option<u32>,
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
    /// Records protected by a local change or claim, once per source ID.
    pub kept_here: usize,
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
    fn of(kind: Kind, row: &Value) -> Result<Self, Error> {
        let time = |key: &str| match &row[key] {
            Value::Null => Ok(None),
            Value::String(s) => s.parse().map(Some).map_err(|_| Error::Answer),
            _ => Err(Error::Answer),
        };
        Ok(Self {
            created: time("createdAt")?,
            updated: time("updatedAt")?,
            // In history this flag describes what happened to the issue.
            trash: matches!(
                kind,
                Kind::Issue | Kind::Project | Kind::Document | Kind::Initiative
            ) && row["trashed"] == true,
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
                let (mut data, _) =
                    self.ask(query, vars.clone(), &mut first, false, stop, &|_| {})?;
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

    fn recount(
        &self,
        teams: &[String],
        stop: &Stop,
        hidden: &mut Vec<Hidden>,
        odd: &mut Vec<Odd>,
    ) -> Result<Counts, Error> {
        let mut all = Counts::new();
        let mut labels = BTreeSet::new();
        for team in teams {
            let (data, _) = self.ask(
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
                .insert(team.clone(), Stamp::of(Kind::Team, row)?);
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
                let mut issues = BTreeMap::new();
                let result = self.count_list(
                    query,
                    name,
                    json!({"team":team}),
                    None,
                    stop,
                    |id, mut row| {
                        let stamp = Stamp::of(kind, &row)?;
                        let children: &[_] = match kind {
                            Kind::Issue => {
                                issues.insert(id.clone(), stamp.trash);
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
                            Kind::Label => {
                                if let Some(group) = row["parent"]["id"].as_str() {
                                    labels.insert(group.to_owned());
                                }
                                &[]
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
                            let result = self.count_list(
                                more,
                                field,
                                json!({"id":id}),
                                Some(row[field].take()),
                                stop,
                                |key, item| {
                                    let mut stamp = Stamp::of(child, &item)?;
                                    if child == Kind::Comment {
                                        stamp.issue = Some(id.clone());
                                    }
                                    all.entry(child).or_default().insert(key, stamp);
                                    Ok(())
                                },
                            );
                            record_gap(result, hidden, child, Some(team), Some(&id))?;
                        }
                        all.entry(kind).or_default().insert(id, stamp);
                        Ok(())
                    },
                );
                if matches!(kind, Kind::Project | Kind::TeamMembership) {
                    record_gap(result, hidden, kind, Some(team), None)?;
                } else {
                    result?;
                }
                if kind == Kind::Issue && issues.len() as u64 != total {
                    let active = issues.values().filter(|&&trashed| !trashed).count();
                    if active as u64 != total {
                        let noun = if total == 1 { "issue" } else { "issues" };
                        odd.push(Odd {
                            kind, id: team.clone(), what: "Issue counts differ".into(),
                            why: format!("Linear reports {total} {noun}. Its list has {active} without the trash and {} with it. Check the team in Linear.", issues.len()),
                            count: 1, incomplete: true,
                        });
                    }
                }
            }
        }
        // A team can use a parent team's label without listing it.
        let listed = all.entry(Kind::Label).or_default();
        while let Some(id) = labels.pop_first() {
            if let std::collections::btree_map::Entry::Vacant(entry) = listed.entry(id) {
                if hidden
                    .iter()
                    .any(|h| h.kind == Kind::Label && h.id.as_ref() == Some(entry.key()))
                {
                    continue;
                }
                let result = self
                    .ask(
                        Query::CountLabel,
                        json!({"id":entry.key()}),
                        &mut 0,
                        false,
                        stop,
                        &|_| {},
                    )
                    .and_then(|(data, _)| {
                        let label = &data["issueLabel"];
                        if label["id"] != *entry.key() {
                            return Err(Error::Answer);
                        }
                        if let Some(group) = label["parent"]["id"].as_str() {
                            labels.insert(group.to_owned());
                        }
                        Stamp::of(Kind::Label, label)
                    });
                match result {
                    Ok(stamp) => {
                        entry.insert(stamp);
                    }
                    Err(error) => {
                        record_gap(Err(error), hidden, Kind::Label, None, Some(entry.key()))?
                    }
                }
            }
        }
        for &(kind, fetch, query, name) in WORKSPACE {
            let result = self.count_list(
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
                        .or_insert(Stamp::of(kind, &row)?);
                    Ok(())
                },
            );
            record_gap(result, hidden, kind, None, None)?;
        }
        Ok(all)
    }
}

// An optional list may be closed to this key. A failure of the whole
// connection, the key itself or the server still stops the comparison.
fn record_gap(
    result: Result<(), Error>,
    hidden: &mut Vec<Hidden>,
    kind: Kind,
    team: Option<&str>,
    id: Option<&str>,
) -> Result<(), Error> {
    match result {
        Err(reason) if reason.unreadable() && reason != Error::Server => {
            hidden.push(Hidden {
                kind,
                team: team.map(String::from),
                team_key: None,
                id: id.map(String::from),
                reason,
            });
            Ok(())
        }
        other => other,
    }
}

// Read the copy at one moment. People have their own source IDs, and history
// uses the ID of the source entry, not the key of each line it produced.
type LocalIds = BTreeMap<Kind, BTreeSet<String>>;

fn here(store: &Store) -> Result<(LocalIds, BTreeMap<String, u64>), Error> {
    store.read(|conn| {
        let mut all = LocalIds::new();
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
                WHEN 'parent' THEN 0
                WHEN 'history' THEN 0
                WHEN 'file' THEN 0
                ELSE 1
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
                // An unfamiliar mapping cannot tell us whether a record arrived.
                _ => return Ok(None),
            };
            all.entry(kind).or_default().insert(key);
        }
        // A file in the trash is still here. Its mapping outlives even emptying.
        let mut statement = conn.prepare(
            "SELECT m.theirs, v.size FROM imported_ids m JOIN attachments a ON a.id=m.ours
             JOIN attachment_versions v ON v.attachment_id=a.id
             WHERE m.source=?1 AND m.kind='file' AND a.emptied_at IS NULL
               AND v.version=(SELECT max(version) FROM attachment_versions WHERE attachment_id=a.id)"
        )?;
        let files = statement.query_map([LINEAR], |r| Ok((r.get(0)?,r.get::<_,i64>(1)?.unsigned_abs())))?
            .collect::<Result<_, _>>()?;
        Ok(Some((all, files)))
    }).map_err(|_| Error::Save)?.ok_or_else(|| Error::Storage(
        "The copy has a kind of record this version cannot count. Check for an update.".into()
    ))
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
    let mut report = Report {
        odd: translated.odd.clone(),
        kept_here: translated.kept_here.len(),
        ..Report::default()
    };
    let mut gaps = Vec::new();
    let mut current = linear.recount(&fetched.teams, stop, &mut gaps, &mut report.odd)?;
    let (mut local, files) = here(store)?;
    let mut uncounted = BTreeSet::new();
    for gap in &gaps {
        uncounted.insert(gap.kind);
        if gap.kind == Kind::Project {
            uncounted.extend([Kind::ProjectLink, Kind::ProjectRelation]);
        }
    }
    // Issue comments were counted even if the separate shared list was closed.
    let mut counted_issues = BTreeSet::new();
    if uncounted.contains(&Kind::Comment)
        && let Some(issues) = current.get(&Kind::Issue)
    {
        counted_issues.extend(issues.keys().cloned());
        for gap in &gaps {
            if gap.kind == Kind::Comment
                && let Some(issue) = &gap.id
            {
                counted_issues.remove(issue);
            }
        }
    }
    let mut seen = BTreeSet::new();
    for (hidden, what) in fetched
        .hidden
        .iter()
        .map(|h| (h, "Could not read during the copy"))
        .chain(gaps.iter().map(|h| (h, "Could not count")))
    {
        if !seen.insert((hidden.kind, &hidden.team, &hidden.id)) {
            continue;
        }
        report.odd.push(Odd {
            kind: hidden.kind,
            id: hidden
                .id
                .clone()
                .or_else(|| hidden.team_key.clone())
                .or_else(|| hidden.team.clone())
                .unwrap_or_default(),
            what: what.into(),
            why: hidden.to_string(),
            count: 1,
            incomplete: true,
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
            linear: (!uncounted.contains(&kind)).then_some(0),
            fetched: 0,
            here: 0,
            kept_only: 0,
        };
        if let Some(total) = &mut line.linear {
            for stamp in now.values() {
                if stamp.trash {
                    *report.trash.entry(kind).or_default() += 1;
                } else {
                    *total += 1;
                }
            }
        }
        // A group is shown on its labels. There is no group row in the copy.
        if matches!(kind, Kind::Label | Kind::ProjectLabel) {
            pages(raw, kind, |rows| {
                for (id, row) in rows {
                    if made.contains(&id)
                        && !translated.refused.contains_key(&(kind, id))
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
                let old = Stamp::of(kind, &row)?;
                let live = now.remove(&id);
                let changed = match live {
                    // A gap in the recount is no evidence of removal.
                    None if line.linear.is_some()
                        || (kind == Kind::Comment
                            && old
                                .issue
                                .as_ref()
                                .is_some_and(|i| counted_issues.contains(i))) =>
                    {
                        Some("No longer listed")
                    }
                    Some(ref stamp) if *stamp != old => Some("Changed"),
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
                // An older version can still be here after the update was refused.
                if refusal.is_none() && made.contains(&id) {
                    line.here += 1;
                } else if refusal.is_none()
                    && (translated.kept.contains(&key)
                        || (kind.originals_only() && translated.kept_only.contains_key(&kind)))
                {
                    line.kept_only += 1;
                } else if live
                    .as_ref()
                    .map_or(changed.is_none(), |stamp| !stamp.trash)
                {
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
        let refusal = translated.refused.get(&(Kind::File, id.clone()));
        if let Some(size) = files.get(id)
            && refusal.is_none()
        {
            report.files.0 += 1;
            report.files.1 += size;
        } else {
            report.missing.push(Missing {
                kind: Kind::File,
                id: id.clone(),
                name: name.clone(),
                why: refusal.cloned().unwrap_or_else(|| {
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
    pub fn all_there(&self) -> bool {
        !self.lines.is_empty()
            && self.missing.is_empty()
            && self.kept_here == 0
            && self.changed_meanwhile.is_empty()
            && !self.odd.iter().any(|note| note.incomplete)
            && self.lines.iter().all(|line| {
                line.linear == Some(line.fetched)
                    && line.here.checked_add(line.kept_only) == Some(line.fetched)
            })
    }

    pub fn markdown(&self) -> String {
        // Keep names and IDs on one line, even when a name contains Markdown.
        let plain = |s: &str| nonlinear_wire::stripped(s, true);
        let span = |s: &str| {
            let text = plain(s);
            if text.is_empty() {
                String::new()
            } else {
                format!(" `{text}`")
            }
        };
        let mut out = String::from("# Practice copy\n\n");
        if self.all_there() {
            out.push_str("Everything arrived.");
        } else {
            let unknown = self
                .lines
                .iter()
                .filter(|line| line.linear.is_none())
                .count();
            match self.missing.len() {
                0 => {}
                1 => out.push_str("1 item is missing. "),
                n => out.push_str(&format!("{n} items are missing. ")),
            }
            match self.kept_here {
                0 => {}
                1 => out.push_str(
                    "1 record stayed as it was here because someone changed or claimed it. ",
                ),
                n => out.push_str(&format!(
                    "{n} records stayed as they were here because someone changed or claimed them. "
                )),
            }
            match self.changed_meanwhile.len() {
                0 => {}
                1 => out.push_str("1 record changed in Linear during the copy. "),
                n => out.push_str(&format!("{n} records changed in Linear during the copy. ")),
            }
            match unknown {
                0 if self.missing.is_empty()
                    && self.kept_here == 0
                    && self.changed_meanwhile.is_empty() =>
                {
                    out.push_str("The copy could not be verified. ")
                }
                0 => {}
                1 => out.push_str("1 kind of record could not be counted. "),
                n => out.push_str(&format!("{n} kinds of records could not be counted. ")),
            }
            out.push_str("Check the details below.");
        }
        out.push_str("\n\n| Records | Linear | Fetched | Here | Kept only |\n| --- | ---: | ---: | ---: | ---: |\n");
        for line in &self.lines {
            out.push_str(&format!(
                "| {} | {} | {} | {} | {} |\n",
                line.kind,
                line.linear
                    .map_or_else(|| "Not counted".into(), |n| n.to_string()),
                line.fetched,
                line.here,
                line.kept_only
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
        if !self.missing.is_empty() {
            out.push_str(&format!("\n## Missing ({})\n\n", self.missing.len()));
        }
        for m in &self.missing {
            let id = span(&m.id);
            let name = span(&m.name);
            let name = if name == id { "" } else { &name };
            out.push_str(&format!("- {}{id}{name} —{}\n", m.kind, span(&m.why)));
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
                    "- {}{} —{} ({}) —{}\n",
                    note.kind,
                    span(&note.id),
                    span(&note.what),
                    note.count,
                    span(&note.why)
                ));
            }
        }
        out
    }
}
