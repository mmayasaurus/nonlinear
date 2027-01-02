//! A small world in which anything can happen that the owner and three agents can
//! do, for what has to hold whatever came before. And a look at how SQLite runs
//! what the store asks.
#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

pub mod asked;
pub mod bin;
pub mod edited;
pub mod edits;
pub mod kinds;

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    ChatFind, CopyKind, Ctx, Edit, Field, Flag, GAP, InboxFilter, NewAsk, NewIssue, Part,
    PullState, RepoFacts, RepoSeen, SeenPull, What, WhoChecks,
};
use proptest::prelude::*;
use rusqlite::trace::{TraceEvent, TraceEventCodes};
use rusqlite::types::Value;
use serde_json::json;

pub const MINUTE: i64 = 60_000;

/// Only the owner checks an agent's work, in every team, written into the table by hand.
pub const OWNER_CHECKS: &str = "INSERT INTO who_checks(team_id, project_id, type, issues)
    SELECT id, 0, '*', 'owner' FROM teams WHERE true
    ON CONFLICT(team_id, project_id, type) DO UPDATE SET issues = excluded.issues";
/// And an agent of another kind of model again, as at first.
pub const AGENTS_CHECK: &str = "INSERT INTO who_checks(team_id, project_id, type, issues)
    SELECT id, 0, '*', 'other_kind' FROM teams WHERE true
    ON CONFLICT(team_id, project_id, type) DO UPDATE SET issues = excluded.issues";

/// A team's own line of who checks an agent's work, as an edit writes it.
pub fn who(issues: &str) -> serde_json::Value {
    json!({ "project": null, "type": null, "issues": issues, "pulls": null })
}
pub const DAY: i64 = 24 * 60 * MINUTE;

/// A few cases here, or as many as the night asks for. Failures stay in the log.
pub fn proptest_cases(usual: u32) -> ProptestConfig {
    let mut config = ProptestConfig::default();
    if std::env::var_os("PROPTEST_CASES").is_none() {
        config.cases = usual;
    }
    config.failure_persistence = None;
    config
}

const AGENTS: usize = 3;

/// Changes the database the way a later call will, and says so in the history as
/// an event of this kind.
pub fn seed(b: &Bench, kind: &str, sql: &str) {
    b.store
        .write(&owner_ctx(), "seed", &(kind, sql), |tx| {
            tx.conn.execute_batch(sql)?;
            tx.event(kind, None, json!(null), json!(null))
        })
        .unwrap();
}

/// Keeps a choice, or a draft over whatever is there by then: for tests that aren't about
/// two windows with the same draft.
pub fn keep(
    b: &Bench,
    key: &str,
    value: serde_json::Value,
) -> Result<(), nonlinear_core::CoreError> {
    if !key.starts_with("draft.") {
        return b.store.set_pref(&owner_ctx(), key, value);
    }
    let there = b.store.drafts_named(&[key.to_owned()])?;
    let text = there.first().and_then(|draft| draft.value["text"].as_str());
    b.store.set_draft(&owner_ctx(), key, text, value, None)
}

pub fn new_issue(title: &str) -> NewIssue {
    NewIssue {
        fields: Vec::new(),
        team: Some("TST".into()),
        title: title.into(),
        description: String::new(),
        kind: None,
        area: None,
        priority: 0,
        project: None,
        milestone: None,
        parent: None,
        labels: Vec::new(),
        done_means: Vec::new(),
        touches: Vec::new(),
        outside: false,
        status: None,
        owners: Vec::new(),
        cycle: None,
        estimate: None,
        starts_on: None,
        due_on: None,
        files: Vec::new(),
    }
}

pub fn create(b: &Bench, new: NewIssue) -> String {
    b.store.create_issue(&owner_ctx(), new, true).unwrap()
}

pub fn question(issue: &str) -> NewAsk {
    NewAsk {
        issue: issue.into(),
        question: "Which one?".into(),
        choices: Vec::new(),
        pick: None,
        reason: None,
        meanwhile: None,
    }
}

/// The database's own number of an issue.
pub fn row_id(b: &Bench, id: &str) -> i64 {
    b.store
        .read(|c| {
            Ok(c.query_row(
                "SELECT issues.id FROM issues JOIN teams ON teams.id = team_id
                 WHERE prefix || '-' || number = ?1
                 UNION SELECT issue_id FROM issue_aliases WHERE old = ?1",
                [id],
                |r| r.get(0),
            )?)
        })
        .unwrap()
}

/// The number that an issue has in the database, also if it is in the trash.
pub fn row_number(b: &Bench, id: &str) -> i64 {
    let sql = "SELECT issues.id FROM issues JOIN teams ON teams.id = team_id
               WHERE prefix || '-' || number = ?1";
    let read = b.store.read(|c| Ok(c.query_row(sql, [id], |r| r.get(0))?));
    read.unwrap()
}

/// The number of the newest event.
pub fn newest_event(b: &Bench) -> i64 {
    b.store
        .read(|c| Ok(c.query_row("SELECT max(id) FROM events", [], |r| r.get(0))?))
        .unwrap()
}

/// What a window shows of each part. All of it, so that whatever is another than
/// before is seen.
pub fn parts(b: &Bench) -> BTreeMap<Part, String> {
    let basics = b.store.basics(CopyKind::Test).unwrap();
    // For what no call gives yet: whole rows, so that a new column counts at once.
    let rows = |sql: &str| {
        let read = b.store.read(|c| {
            let mut statement = c.prepare(sql)?;
            let columns = 0..statement.column_count();
            let rows = statement.query_map([], |r| {
                let fields = columns.clone().map(|at| r.get::<_, Value>(at));
                fields.collect::<rusqlite::Result<Vec<_>>>()
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        });
        format!("{:?}", read.unwrap())
    };
    let shown = |part| {
        match part {
            Part::Snooze => format!("{:?}", b.store.snoozed().unwrap()),
            Part::Fields => format!("{:?}", b.store.fields(owner_ctx().actor, None).unwrap()),
            Part::Views => format!(
                "{:?} {:?}",
                b.store.saved_views().unwrap(),
                b.store.favorites().unwrap()
            ),
            Part::Canvases => format!(
                "{:?}",
                b.store
                    .canvases(nonlinear_core::Actor::Owner, nonlinear_wire::CanvasOf::All)
                    .unwrap()
            ),
            Part::Notes => format!(
                "{:?}",
                b.store
                    .notes(nonlinear_core::Actor::Owner, nonlinear_wire::NotesOf::All)
                    .unwrap()
            ),
            Part::Teams => format!(
                "{:?} {}",
                basics.teams,
                rows("SELECT * FROM automations ORDER BY id")
            ),
            Part::Projects => format!(
                "{:?} {} {}",
                basics.projects,
                rows("SELECT * FROM project_links ORDER BY then_id, first_id"),
                rows("SELECT * FROM updates ORDER BY id")
            ),
            Part::Labels => format!("{:?}", basics.labels),
            Part::Crew => {
                // A session runs out by the clock, and no event tells that.
                let mut crew = basics.crew.clone();
                crew.iter_mut().for_each(|one| one.on_shift = false);
                format!(
                    "{crew:?} {:?} {:?} {:?} {:?}",
                    basics.retired,
                    basics.owner_name,
                    b.store.pauses().unwrap(),
                    b.store.crew_talk().unwrap().settings
                )
            }
            Part::Names => rows("SELECT id, name FROM crew ORDER BY id"),
            Part::Prefs => format!("{:?} {}", basics.prefs, b.store.name_folders().unwrap().ask),
            Part::Drafts => format!("{:?}", b.store.drafts().unwrap()),
            Part::Asks => {
                let folders = b.store.name_folders().unwrap().folders;
                let limit = b.store.waiting_on_you().unwrap().waits_for_me;
                format!("{:?} {folders:?} {limit:?}", b.store.open_asks().unwrap())
            }
            // With the names that stand for its numbers.
            Part::Brain => {
                whole_brain(b)
                    + &rows(
                        "SELECT brain.*, writer.name, checker.name FROM brain
                 LEFT JOIN crew writer ON author = 'crew:' || writer.id
                 LEFT JOIN crew checker ON checked_by = 'crew:' || checker.id
                 WHERE brain.trashed_at IS NULL ORDER BY brain.id",
                    )
            }
            // A backup that is made is a file, and no event tells of it.
            Part::Backups => {
                rows("SELECT value FROM settings WHERE key LIKE 'backup.%' ORDER BY key")
            }
            // Every line, and the numbers that are shown beside it.
            Part::Inbox => {
                let all = b.store.inbox(InboxFilter::Everything, None, 1000).unwrap();
                format!("{:?} {:?}", all.lines, all.numbers)
            }
            // Until when backups have it goes by files too.
            Part::Trash => {
                let trash = b.store.trashed().unwrap();
                format!("{:?} {}", trash.items, trash.unfinished)
            }
            // What was counted and what the plans say are readings, and no event tells of them.
            Part::Usage => format!("{}", b.store.counts_tokens().unwrap()),
            // A version or a settled conflict can change without changing the title or the time.
            Part::Pages => format!(
                "{:?} {:?} {} {}",
                b.store.docs_folders(&owner_ctx()).unwrap(),
                b.store.pages(&owner_ctx(), None, "").unwrap(),
                rows("SELECT page_id,version FROM page_versions ORDER BY page_id,version"),
                rows("SELECT id,settled FROM page_beside ORDER BY id")
            ),
            Part::Rooms => format!(
                "{} {} {} {}",
                rows("SELECT * FROM room_reads ORDER BY rowid"),
                rows("SELECT * FROM messages ORDER BY id"),
                rows("SELECT * FROM room_names ORDER BY id"),
                rows("SELECT * FROM room_seen ORDER BY rowid")
            ),
            // Which there are and how they are set. The words of an answer come another way.
            Part::Chats => {
                let list = b.store.chats(&ChatFind::default()).unwrap();
                let pages = list.chats.iter().map(|chat| b.store.chat(chat.id, None));
                let pages: Vec<_> = pages.map(Result::unwrap).collect();
                let usual = rows("SELECT * FROM tuning_usual ORDER BY program, model");
                let mac =
                    rows("SELECT id, usual FROM mac_models WHERE trashed_at IS NULL ORDER BY id");
                let keys = b.store.company_keys().unwrap();
                let picks = b.store.key_picks().unwrap();
                format!("{list:?} {pages:?} {usual} {mac} {keys:?} {picks:?}")
            }
            Part::Rules => format!("{:?}", b.store.house_rules().unwrap()),
            Part::Looks => format!("{:?}", b.store.looks().unwrap()),
            // Kept in `lately.json` by the server, not in the database.
            Part::Lately | Part::Running | Part::Pulls | Part::CanvasAsks => String::new(),
        }
    };
    Part::ALL.map(|part| (part, shown(part))).into()
}

/// What the window is given of the shared brain: all of it. What counts in one project is
/// chosen from these lines by the project and the team that each of them names. Without who
/// used a line last, which no event tells.
fn whole_brain(b: &Bench) -> String {
    let mut lines = b.store.brain(None, None, 1000).unwrap().lines;
    for line in &mut lines {
        (line.last_used_at, line.last_used_by) = (None, None);
    }
    format!("{lines:?}")
}

/// A project that a crew member leads, by hand and by its role. No call makes one yet.
pub fn led_by(b: &Bench, crew: i64) {
    let project = format!(
        "INSERT INTO projects(id, team_id, name, lead_crew_id) VALUES(1, 1, 'A project', {crew});
         INSERT INTO project_roles(project_id, role, crew_id) VALUES(1, 'orchestrator', {crew})"
    );
    seed(b, "seed", &project);
}

// ---- GitHub ----

/// Links repositories to a team that has none.
pub fn link(b: &Bench, team: &str, repos: &[&str]) {
    let team = What::Team(team.into());
    edits::change_it(b, team, Field::Repos, json!([]), json!(repos)).unwrap();
}

/// What is told at 2000 by GitHub's clock happened after everything else until now.
pub fn seen_as(b: &Bench, repo: &str, name: &str) -> RepoSeen {
    RepoSeen {
        linked_as: repo.into(),
        answered_at: 1000,
        ahead: Some(b.store.now() - 1999),
        last_look: None,
        whole: true,
        facts: Some(RepoFacts {
            github_id: 5,
            name: name.into(),
            private: false,
            default_branch: "main".into(),
        }),
    }
}

/// GitHub says that the pull request of this branch is in this state now.
pub fn see_a_pull(b: &Bench, repo: &str, number: u32, branch: &str, state: PullState) {
    let pull = seen_pull(repo, number, branch, state);
    b.store.saw_pulls(&seen_as(b, repo, repo), &[pull]).unwrap();
}

pub fn seen_pull(repo: &str, number: u32, branch: &str, state: PullState) -> SeenPull {
    SeenPull {
        number,
        title: "A title".into(),
        body: String::new(),
        branch: branch.into(),
        base: "main".into(),
        stack_base: None,
        commit: "1234567".into(),
        state,
        from: Some(repo.into()),
        by_a_person: true,
        work: nonlinear_core::SeenWork {
            viewer: true,
            author_id: Some("1".into()),
            checks: Some((1, 0, 0)),
            ..Default::default()
        },
        created_at: 2000,
        merged_at: (state == PullState::Merged).then_some(2000),
        closed_at: matches!(state, PullState::Merged | PullState::Closed).then_some(2000),
        updated_at: 2000,
    }
}

/// GitHub says that a repository has another name now.
pub fn see_a_new_name(b: &Bench, repo: &str, name: &str) {
    b.store.saw_pulls(&seen_as(b, repo, name), &[]).unwrap();
}

// ---- What can happen ----

/// One thing that somebody does. Issues and agents go by their places, and one
/// that isn't there means another. Nobody asks whether it is allowed: a refusal is
/// something that happens too.
#[derive(Debug, Clone)]
pub enum Step {
    Create {
        team: bool,
        kind: usize,
        parent: Option<usize>,
        labels: Vec<usize>,
        done_means: usize,
        touches: Vec<usize>,
        outside: bool,
    },
    Relate(usize, usize, usize),
    Claim(usize, usize),
    Unclaim(usize, usize),
    EndClaim(usize, Option<usize>),
    Done(Option<usize>, usize),
    Check(Option<usize>, usize, bool),
    Status(usize, usize),
    Comment(Option<usize>, usize),
    Ask(usize, usize),
    Answer(usize),
    Stuck(Option<usize>, usize, bool),
    Prove(Option<usize>, usize, u32),
    Attach(usize, usize),
    Label(usize, usize),
    /// The owner changes something of an issue, or of what issues go by. The last number is
    /// another issue, or somebody.
    Edit(usize, usize, usize),
    Place(usize, usize, Option<usize>),
    Unrelate(usize, usize),
    MoveToTeam(usize, bool),
    Rename(usize),
    /// GitHub says how a pull request is: which one, the issue that it names, and its state.
    Pull(u32, usize, usize),
    /// So many times two minutes, in which nobody says anything.
    Pass(i64),
    /// What no call does yet.
    Sql(usize, usize, &'static str),
}

/// What the calls there are can do.
pub fn step() -> impl Strategy<Value = Step> {
    let issue = || 0..12_usize;
    let agent = || 0..AGENTS;
    let anybody = || prop::option::of(0..AGENTS);
    let create = (
        any::<bool>(),
        0..KINDS.len(),
        prop::option::of(issue()),
        prop::collection::vec(0..5_usize, 0..3),
        0..3_usize,
        prop::collection::vec(0..4_usize, 0..3),
        prop::bool::weighted(0.2),
    )
        .prop_map(
            |(team, kind, parent, labels, done_means, touches, outside)| Step::Create {
                team,
                kind,
                parent,
                labels,
                done_means,
                touches,
                outside,
            },
        );
    prop_oneof![
        4 => create,
        3 => (issue(), 0..3_usize, issue()).prop_map(|(a, kind, b)| Step::Relate(a, kind, b)),
        6 => (agent(), issue()).prop_map(|(who, at)| Step::Claim(who, at)),
        1 => (agent(), issue()).prop_map(|(who, at)| Step::Unclaim(who, at)),
        1 => (issue(), anybody()).prop_map(|(at, to)| Step::EndClaim(at, to)),
        3 => (anybody(), issue()).prop_map(|(who, at)| Step::Done(who, at)),
        2 => (anybody(), issue(), any::<bool>()).prop_map(|(who, at, ok)| Step::Check(who, at, ok)),
        4 => (issue(), 0..STATUSES.len()).prop_map(|(at, kind)| Step::Status(at, kind)),
        1 => (anybody(), issue()).prop_map(|(who, at)| Step::Comment(who, at)),
        2 => (agent(), issue()).prop_map(|(who, at)| Step::Ask(who, at)),
        1 => (0..4_usize).prop_map(Step::Answer),
        2 => (anybody(), issue(), any::<bool>()).prop_map(|(who, at, is)| Step::Stuck(who, at, is)),
        2 => (anybody(), issue(), 0..3_u32).prop_map(|(who, at, line)| Step::Prove(who, at, line)),
        1 => (issue(), 0..3_usize).prop_map(|(at, file)| Step::Attach(at, file)),
        1 => (issue(), 0..6_usize).prop_map(|(at, label)| Step::Label(at, label)),
        6 => (issue(), 0..EDITS, issue()).prop_map(|(at, what, to)| Step::Edit(at, what, to)),
        2 => (issue(), 0..18_usize, prop::option::of(issue()))
            .prop_map(|(at, status, after)| Step::Place(at, status, after)),
        1 => (issue(), issue()).prop_map(|(a, b)| Step::Unrelate(a, b)),
        1 => (issue(), any::<bool>()).prop_map(|(at, team)| Step::MoveToTeam(at, team)),
        1 => agent().prop_map(Step::Rename),
        3 => (1..4_u32, issue(), 0..PullState::ALL.len())
            .prop_map(|(number, at, state)| Step::Pull(number, at, state)),
        2 => (1..25_i64).prop_map(Step::Pass),
    ]
}

/// The same, and what later calls will do.
pub fn any_step() -> impl Strategy<Value = Step> {
    let later = prop::sample::select(LATER);
    prop_oneof![
        3 => step(),
        1 => (0..12_usize, 0..AGENTS, later).prop_map(|(at, who, sql)| Step::Sql(at, who, sql)),
    ]
}

const KINDS: [Option<&str>; 4] = [None, Some("bug"), Some("docs"), Some("feature")];

const STATUSES: [&str; 9] = [
    "backlog",
    "todo",
    "progress",
    "review",
    "review",
    "needs_check",
    "done",
    "canceled",
    "duplicate",
];

/// The last one makes the owner check the work.
pub const LABELS: [&str; 6] = [
    "Red",
    "blue",
    "Size › Big",
    "Size › small",
    "élan",
    "I want to see it",
];

/// `{issue}` and `{crew}` are the numbers of an issue and of a crew member.
const LATER: &[&str] = &[
    "INSERT OR IGNORE INTO issue_owners(issue_id, crew_id) VALUES({issue}, {crew})",
    "INSERT OR IGNORE INTO issue_owners(issue_id, crew_id) VALUES({issue}, NULL)",
    "UPDATE issues SET flagged_at = 5 WHERE id = {issue}",
    "UPDATE issues SET due_on = '2026-12-24', project_id = 1 WHERE id = {issue}",
    "UPDATE issues SET trashed_at = 5 WHERE id = {issue}",
    "UPDATE comments SET trashed_at = 5 WHERE issue_id = {issue}",
    "UPDATE attachments SET trashed_at = 5 WHERE issue_id = {issue}",
    "UPDATE labels SET trashed_at = 5 WHERE id = {crew}",
    "INSERT INTO who_checks(team_id, project_id, type, issues)
     SELECT id, 0, '*', 'owner' FROM teams WHERE true
     ON CONFLICT(team_id, project_id, type)
     DO UPDATE SET issues = iif(issues = 'owner', 'other_kind', 'owner')",
    "UPDATE teams SET proof_rules = '{\"*\":\"owner\"}' WHERE prefix = 'OTH'",
];

/// Everything that happened, and who did it.
pub struct World {
    pub b: Bench,
    pub agents: Vec<Agent>,
    /// The IDs of all issues.
    pub issues: Vec<String>,
    asks: Vec<i64>,
    files: Vec<String>,
    renamed: usize,
}

impl World {
    /// Two teams, three agents of two families, and four issues with something of
    /// everything on them, so that what happens next meets it.
    pub fn new() -> World {
        let b = Bench::quick();
        b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
        let agents: Vec<Agent> = [("agent-a", "one"), ("agent-b", "one"), ("agent-c", "two")]
            .map(|(name, family)| b.agent(name, family))
            .into();
        let files = (0..3).map(|n: u8| b.store.save_blob(&owner_ctx(), &[n][..]).unwrap().0);
        let files: Vec<String> = files.collect();
        let issues: Vec<String> = (0..4)
            .map(|n| {
                let mut new = new_issue(&format!("At the start {n}"));
                new.touches = vec![format!("src/{}", n % 2)];
                new.labels = vec![LABELS[n].into(), LABELS[(n + 1) % 4].into()];
                new.done_means = vec!["It works.".into()];
                new.parent = (n == 3).then(|| "TST-1".into());
                let id = create(&b, new);
                b.store.comment(&owner_ctx(), &id, "Hm.").unwrap();
                b.store
                    .attach(&owner_ctx(), &id, "a.txt", &files[0])
                    .unwrap();
                id
            })
            .collect();
        for (from, to) in [(1, 2), (3, 2)] {
            let (from, to) = (&issues[from], &issues[to]);
            b.store.relate(&owner_ctx(), from, "blocks", to).unwrap();
        }
        led_by(&b, agents[0].id);
        let owned = format!(
            "INSERT INTO issue_owners(issue_id, crew_id)
             VALUES(1, {b}), (1, NULL), (1, {a}), (2, {b})",
            a = agents[0].id,
            b = agents[1].id
        );
        seed(&b, "seed", &owned);
        World {
            b,
            agents,
            issues,
            asks: Vec::new(),
            files,
            renamed: 0,
        }
    }

    /// The ID of the issue at this place, or of another one if there aren't so many.
    pub fn issue(&self, at: usize) -> String {
        self.issues[at % self.issues.len()].clone()
    }

    fn who(&self, who: Option<usize>) -> Ctx {
        who.map_or_else(owner_ctx, |who| self.agents[who].ctx())
    }

    /// Lets one thing happen, if it may.
    pub fn take(&mut self, step: &Step) {
        let store = &self.b.store;
        let owner = owner_ctx();
        match step {
            Step::Create {
                team,
                kind,
                parent,
                labels,
                done_means,
                touches,
                outside,
            } => {
                let mut new = new_issue("Another one");
                new.team = Some(if *team { "TST" } else { "OTH" }.into());
                new.kind = KINDS[*kind].map(Into::into);
                new.priority = u8::try_from(*kind).unwrap();
                new.area = (*kind == 1).then(|| "An area".into());
                new.parent = parent.map(|at| self.issue(at));
                new.labels = labels.iter().map(|at| LABELS[*at].into()).collect();
                new.done_means = (0..*done_means).map(|n| format!("Line {n}")).collect();
                new.touches = touches.iter().map(|n| format!("src/{n}")).collect();
                new.outside = *outside;
                self.issues.extend(store.create_issue(&owner, new, true));
            }
            Step::Relate(from, kind, to) => {
                let kind = ["blocks", "blocks", "related"][*kind];
                let _ = store.relate(&owner, &self.issue(*from), kind, &self.issue(*to));
            }
            Step::Claim(who, at) => {
                let ctx = self.agents[*who].ctx();
                let _ = store.claim(&ctx, &self.issue(*at), *at % 2 == 0, &[]);
            }
            Step::Unclaim(who, at) => {
                let ctx = self.agents[*who].ctx();
                let _ = store.unclaim(&ctx, &self.issue(*at), Some("No time."));
            }
            Step::EndClaim(at, to) => {
                // The owner sees who has it.
                let (to, id) = (to.map(|to| self.agents[to].id), self.issue(*at));
                let _ = store.end_claim(&owner, &id, to, self.b.shown(&id).as_ref());
            }
            Step::Done(who, at) => {
                let _ = store.done(&self.who(*who), &self.issue(*at), "Did it.");
            }
            Step::Check(who, at, pass) => {
                let _ = store.check(&self.who(*who), &self.issue(*at), *pass, "Looked.");
            }
            Step::Status(at, kind) => {
                let _ = store.set_status(&owner, &self.issue(*at), STATUSES[*kind]);
            }
            Step::Comment(who, at) => {
                let _ = store.comment(&self.who(*who), &self.issue(*at), "Hm.");
            }
            Step::Ask(who, at) => {
                let ctx = self.agents[*who].ctx();
                self.asks
                    .extend(store.ask(&ctx, question(&self.issue(*at))));
            }
            Step::Answer(at) => {
                if let Some(ask) = self.asks.get(*at) {
                    let _ = store.answer(&owner, *ask, "This one.");
                }
            }
            Step::Stuck(who, at, is) => {
                let why = is.then_some("No idea.");
                let _ = store.stuck(&self.who(*who), &self.issue(*at), why);
            }
            Step::Prove(who, at, line) => {
                let line = (*line > 0).then_some(*line);
                let _ = store.prove(&self.who(*who), &self.issue(*at), line, "Seen.", None);
            }
            Step::Attach(at, file) => {
                let name = format!("{file}.txt");
                let _ = store.attach(&owner, &self.issue(*at), &name, &self.files[*file]);
            }
            Step::Label(at, label) => {
                let _ = store.add_label(&owner, &self.issue(*at), LABELS[*label]);
            }
            Step::Edit(at, what, to) => {
                let id = self.issue(*at);
                if let Some(edit) = an_edit(&self.b, &id, *what, *to, &self.issue(*to)) {
                    edits::edit_and_say_yes(&self.b, edit);
                }
            }
            Step::Place(at, status, after) => {
                let after = after.map(|at| self.issue(at));
                let status = i64::try_from(*status).unwrap() + 1;
                let id = self.issue(*at);
                if store.view_issue(&id).is_ok() {
                    let _ = edits::drag(&self.b, &id, status, after.as_deref());
                }
            }
            Step::Unrelate(from, to) => {
                let _ = store.unrelate(&owner, &self.issue(*from), "blocks", &self.issue(*to));
            }
            Step::MoveToTeam(at, team) => {
                let team = if *team { "TST" } else { "OTH" };
                // The owner sees who has it.
                let ids = [self.issue(*at)];
                for moved in store
                    .move_to_team(&owner, &ids, team, &self.b.shown_all(&ids))
                    .into_iter()
                    .flat_map(|moved| moved.issues)
                {
                    // Half of them go on under the ID that they had. That can be one from
                    // before the last move, so this goes by the place in the list.
                    if at % 2 == 0 {
                        let place = at % self.issues.len();
                        self.issues[place] = moved.to;
                    }
                }
            }
            Step::Rename(who) => {
                self.renamed += 1;
                let name = format!("agent-{}", self.renamed);
                let _ = store.rename_crew(&owner, self.agents[*who].id, &name);
            }
            Step::Pull(number, at, state) => {
                let teams = edits::basics(&self.b).teams;
                if teams
                    .iter()
                    .any(|one| one.prefix == "TST" && one.repos.is_empty())
                {
                    link(&self.b, "TST", &["a/b"]);
                }
                let state = PullState::ALL[*state];
                see_a_pull(&self.b, "a/b", *number, &self.issue(*at), state);
            }
            Step::Pass(times) => {
                for _ in 0..*times {
                    // As long as it can be without passing for a sleep.
                    self.b.clock.advance(GAP);
                    store.tick().unwrap();
                }
            }
            Step::Sql(at, who, sql) => {
                let issue = row_id(&self.b, &self.issue(*at)).to_string();
                let crew = self.agents[*who].id.to_string();
                let sql = sql.replace("{issue}", &issue).replace("{crew}", &crew);
                seed(&self.b, "seed", &sql);
            }
        }
    }
}

/// How many different edits there are below.
pub const EDITS: usize = 16;

/// An edit that the owner could make: of an issue, or of what issues go by. It finds what
/// is there. Nothing if the issue is in the trash.
pub fn an_edit(b: &Bench, id: &str, which: usize, to: usize, other: &str) -> Option<Edit> {
    let view = b.store.view_issue(id).ok()?;
    let row = edits::row(b, id);
    let basics = edits::basics(b);
    let issue = What::Issue(id.into());
    let team = basics.teams.iter().find(|team| team.prefix == row.team)?;
    let somebody = basics.crew.get(to).map_or("owner", |crew| &crew.name);
    let level = ["checks", "agent", "owner"].get(to % 4);
    let flagged = row.flags.contains(&Flag::Flagged);
    let group = basics.labels.iter().find(|label| label.group.is_some());
    let (what, field, from, to) = match which {
        0 => (
            issue,
            Field::Title,
            json!(row.title),
            json!(format!("Title {to}")),
        ),
        1 => (issue, Field::Priority, json!(row.priority), json!(to % 5)),
        2 => (issue, Field::Parent, json!(row.parent), json!(other)),
        3 => (issue, Field::Parent, json!(row.parent), json!(null)),
        4 => {
            let touches = json!([format!("src/{}", to % 3)]);
            (issue, Field::Touches, json!(view.touches), touches)
        }
        5 => (
            issue,
            Field::Owners,
            json!(null),
            edits::add(json!([somebody])),
        ),
        6 => (
            issue,
            Field::Owners,
            json!(null),
            edits::remove(json!([somebody])),
        ),
        7 => (
            issue,
            Field::Type,
            json!(row.kind),
            json!(KINDS[to % KINDS.len()]),
        ),
        8 => (
            issue,
            Field::ProofLevel,
            json!(view.own_proof_level),
            json!(level),
        ),
        9 => (issue, Field::Flagged, json!(flagged), json!(!flagged)),
        10 => (
            issue,
            Field::Labels,
            json!(null),
            edits::remove(json!([LABELS[to % 5]])),
        ),
        11 => {
            let done = &view.done_means;
            let from: Vec<_> = done.iter().map(|line| json!({ "id": line.id })).collect();
            let mut lines: Vec<_> = from.iter().take(to % 3).cloned().collect();
            lines.push(json!({ "text": format!("Line number {to}") }));
            (issue, Field::DoneMeans, json!(from), json!(lines))
        }
        12 => {
            let now = team.who_checks[0].issues;
            let to = match now {
                WhoChecks::Owner => "other_kind",
                _ => "owner",
            };
            let team = What::Team(team.prefix.clone());
            (team, Field::WhoChecks, who(now.word()), who(to))
        }
        13 => {
            let rules = json!({ "*": level.unwrap_or(&"agent") });
            let team_is = What::Team(team.prefix.clone());
            (team_is, Field::ProofRules, json!(team.proof_rules), rules)
        }
        14 => (
            What::Team(team.prefix.clone()),
            Field::WhoChecks,
            who(team.who_checks[0].issues.word()),
            who("any_other"),
        ),
        _ => {
            let (label, is) = (What::Label(group?.id), group?.pick_one);
            (label, Field::PickOne, json!(is), json!(!is))
        }
    };
    Some(edits::edit(what, field, from, to))
}

// ---- How SQLite runs what it is asked ----

/// Writes down everything that `read` asks from now on. As it is asked, with a `?` for
/// each value: with the values written in, SQLite can choose another way.
pub fn listen_to_reading(b: &Bench) -> Arc<Mutex<Vec<String>>> {
    listen(|write_down| {
        b.store
            .with_reader(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(write_down))?))
    })
}

/// The same for everything that is asked in a change.
pub fn listen_to_writing(b: &Bench) -> Arc<Mutex<Vec<String>>> {
    listen(|write_down| {
        b.store
            .with_writer(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(write_down))?))
    })
}

fn listen(
    begin: impl FnOnce(Box<dyn FnMut(TraceEvent<'_>) + Send>) -> Result<(), nonlinear_core::CoreError>,
) -> Arc<Mutex<Vec<String>>> {
    let heard = Arc::new(Mutex::new(Vec::new()));
    let list = Arc::clone(&heard);
    let write_down = move |event: TraceEvent<'_>| {
        if let TraceEvent::Stmt(statement, _) = event {
            list.lock().unwrap().push(statement.sql().into_owned());
        }
    };
    begin(Box::new(write_down)).unwrap();
    heard
}

/// How SQLite says it will run a query, one for each step. `value` stands for each of
/// its values, because SQLite may look at those too before it chooses.
pub fn plan(b: &Bench, sql: &str, value: Option<i64>) -> Vec<String> {
    b.store
        .read(|c| {
            let mut statement = c.prepare(&format!("EXPLAIN QUERY PLAN {sql}"))?;
            for at in 1..=statement.parameter_count() {
                statement.raw_bind_parameter(at, value)?;
            }
            let steps = statement.raw_query().mapped(|r| r.get(3));
            Ok(steps.collect::<Result<_, _>>()?)
        })
        .unwrap()
}

/// How a window looks that nobody has changed.
pub fn plain_look() -> nonlinear_wire::Look {
    serde_json::from_value(
        serde_json::json!({ "v": 1, "theme": "fleece", "mode": "mac",
        "rows": "roomy", "icons": "pencil" }),
    )
    .unwrap()
}

/// A real font, one of those that come with the app.
pub fn font_file() -> Vec<u8> {
    let web = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../web/fonts");
    std::fs::read(web.join("lexend/Lexend.ttf")).unwrap()
}

/// It is one of the owner's own now. Gives back its number.
pub fn own_font(b: &Bench) -> i64 {
    let owner = nonlinear_core::testing::owner_ctx;
    let (sha, _) = b.store.save_blob(&owner(), &font_file()[..]).unwrap();
    b.store.add_font(&owner(), &sha, "Lexend.ttf").unwrap()
}

pub fn review(b: &Bench, writer: &Agent, id: &str, repo: &str) {
    b.store
        .review(
            &writer.ctx(),
            id,
            &nonlinear_wire::ReviewAction::Request {
                target: nonlinear_wire::ReviewTarget {
                    base: None,
                    repo: repo.into(),
                    branch: id.into(),
                    commit: "a".repeat(40),
                },
                patch: "diff --git a/file b/file\n--- a/file\n+++ b/file\n@@ -1 +1 @@\n-old\n+new"
                    .into(),
            },
        )
        .unwrap();
}
