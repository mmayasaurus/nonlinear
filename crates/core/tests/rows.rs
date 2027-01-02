//! The small rows that lists are made of, and what they go by.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicI64, Ordering};
use std::time::{Duration, Instant};

use common::{
    AGENTS_CHECK, DAY, MINUTE, OWNER_CHECKS, World, any_step, create, keep, listen_to_reading,
    new_issue, newest_event, plan, question, row_id, seed, who,
};
use nonlinear_core::testing::{Agent, Bench, TestClock, owner_ctx};
use nonlinear_core::{
    Actor, Basics, Clock, CopyKind, CoreError, Ctx, Flag, Home, IssueRow, IssueView, MAX_FILE,
    NewCrew, PullMark, QUIET_UNSEEN, Rows, RowsPage, Sign, Store, TrashKind,
};
use proptest::prelude::*;
use rusqlite::trace::{TraceEvent, TraceEventCodes};
use serde_json::json;
use tempfile::TempDir;

const CURRENT: Rows = Rows::Current { team: None };

fn these(ids: &[&str]) -> Rows {
    Rows::These(ids.iter().map(|id| (*id).into()).collect())
}

fn rows(b: &Bench, which: Rows) -> RowsPage {
    b.store.rows(which).unwrap()
}

fn row(b: &Bench, id: &str) -> IssueRow {
    let page = rows(b, these(&[id]));
    assert_eq!(page.gone, [""; 0]);
    page.rows.into_iter().next().unwrap()
}

fn ids(page: &RowsPage) -> Vec<&str> {
    page.rows.iter().map(|row| row.id.as_str()).collect()
}

fn flags(b: &Bench, id: &str) -> Vec<Flag> {
    row(b, id).flags
}

fn basics(b: &Bench) -> Basics {
    b.store.basics(CopyKind::Test).unwrap()
}

fn set_status(b: &Bench, id: &str, kind: &str) {
    b.store.set_status(&owner_ctx(), id, kind).unwrap();
}

fn claim(b: &Bench, agent: &Agent, id: &str) {
    b.store.claim(&agent.ctx(), id, false, &[]).unwrap();
}

fn invalid<T: std::fmt::Debug>(result: Result<T, CoreError>) -> String {
    match result {
        Err(CoreError::Invalid(message)) => message,
        other => panic!("expected Invalid, got {other:?}"),
    }
}

// ---- Which numbers there are ----

/// The window reads every number as JavaScript does, exactly up to 2 to the power of 53.
/// Nobody chooses the number of a row: they count up from one, so none gets near that.
#[test]
fn the_numbers_fit_into_the_window() {
    const MOST: i64 = 1 << 53;
    let w = World::new();
    let tables: Vec<(String, i64, i64)> =
        w.b.store
            .read(|c| {
                let mut names = c.prepare(
                    "SELECT t.name FROM pragma_table_list t, pragma_table_info(t.name) f
                 WHERE t.schema = 'main' AND t.type = 'table' AND f.name = 'id'
                   AND f.type = 'INTEGER'",
                )?;
                let names: Vec<String> = names
                    .query_map([], |r| r.get(0))?
                    .collect::<Result<_, _>>()?;
                let count = |name: String| {
                    let sql = format!("SELECT count(*), coalesce(max(id), 0) FROM {name}");
                    let (rows, highest) = c.query_row(&sql, [], |r| Ok((r.get(0)?, r.get(1)?)))?;
                    Ok((name, rows, highest))
                };
                names.into_iter().map(count).collect()
            })
            .unwrap();
    let used = tables.iter().filter(|(_, rows, _)| *rows > 0).count();
    assert!(used >= 8, "{tables:?}");
    for (name, rows, highest) in &tables {
        assert_eq!(rows, highest, "the numbers of {name}");
    }
    // The other numbers that can get big are times and the sizes of files.
    assert!(w.b.clock.now() < MOST / 1000);
    assert!(i64::try_from(MAX_FILE).unwrap() < MOST);
}

/// "Filed by" in a list goes by this, and it is a name that can change.
#[test]
fn a_row_says_who_filed_it_by_the_name_of_today() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let own = b.issue("The owner's");
    let theirs = b
        .store
        .create_issue(&a.ctx(), new_issue("An agent's"), true)
        .unwrap();
    assert_eq!(row(&b, &own).created_by, "owner");
    assert_eq!(row(&b, &theirs).created_by, "agent-a");
    assert_eq!(
        row(&b, &theirs).created_by,
        b.store.view_issue(&theirs).unwrap().created_by
    );

    // Whoever holds the row hears that it says another name now.
    let at = newest_event(&b);
    b.store.rename_crew(&owner_ctx(), a.id, "agent-z").unwrap();
    let changes = b.store.changes_since(at).unwrap();
    assert_eq!(changes.issues, std::slice::from_ref(&theirs));
    assert_eq!(row(&b, &theirs).created_by, "agent-z");
}

// ---- How long it takes ----

/// Measure the board in a release build. The query plans and counts below run in both.
#[test]
#[cfg_attr(debug_assertions, ignore = "measure 5,000 rows in a release build")]
fn five_thousand_rows_come_in_under_150_ms() {
    let b = Bench::quick();
    b.fill(5000);
    let best = (0..5)
        .map(|_| {
            let since = Instant::now();
            let page = rows(&b, CURRENT);
            let took = since.elapsed();
            assert_eq!(page.rows.len(), 5000);
            let has =
                |flag: fn(&Flag) -> bool| page.rows.iter().any(|row| row.flags.iter().any(flag));
            assert!(has(|flag| matches!(flag, Flag::SameFiles { .. })));
            assert!(has(|flag| matches!(flag, Flag::Blocked { .. })));

            took
        })
        .min()
        .unwrap();
    assert!(best < Duration::from_millis(150), "{best:?}");
}

/// What may be read from one end to the other, as SQLite calls it: a list that came
/// with the question, the claims that haven't ended, and the few rows that a team
/// has of these.
const SHORT: [&str; 15] = [
    // A verdict and the steps that took it back or put it back.
    "SCAN CONSTANT ROW",
    "SCAN about_it",
    "SCAN these VIRTUAL TABLE",
    "SCAN json_each VIRTUAL TABLE",
    "SCAN claims USING INDEX live_claims_by_expiry",
    "SCAN statuses",
    "SCAN teams",
    "SCAN projects",
    "SCAN milestones USING INDEX project_milestones",
    "SCAN project_labels",
    "SCAN labels",
    "SCAN crew_teams",
    "SCAN crew",
    "SCAN prefs",
    // Only once somebody has a new name.
    "SCAN issue_owners",
];

/// Everything else gets longer for as long as Nonlinear is used: the history, the
/// comments, the claims that ended, the finished issues and what hangs on them.
#[test]
fn what_the_window_asks_reads_no_long_table_through() {
    let b = Bench::quick();
    let agents = b.fill(50);
    let heard = listen_to_reading(&b);
    let page = rows(&b, CURRENT);
    assert_eq!((page.rows[4].comments, page.rows[4].pulls.len()), (4, 2));
    let of_one_team = Some("TST".into());
    rows(&b, Rows::Current { team: of_one_team });
    rows(&b, these(&["TST-1", "TST-2"]));
    let finished = Rows::Finished {
        before: None,
        limit: 5,
    };
    rows(&b, finished);
    basics(&b);
    b.store.drafts().unwrap();
    // More than a comment: these also lead to other issues.
    b.store
        .rename_crew(&owner_ctx(), agents[0].id, "agent-z")
        .unwrap();
    set_status(&b, "TST-4", "done");
    b.store
        .end_claim(&owner_ctx(), "TST-6", None, b.shown("TST-6").as_ref())
        .unwrap();
    let changes = b.store.changes_since(newest_event(&b) - 6).unwrap();
    assert!(changes.issues.len() > 3, "{changes:?}");
    let history = |issue| b.store.history(issue, None, 5).unwrap().len();
    assert_eq!((history(Some("TST-1")), history(None)), (5, 5));

    b.store.write(&owner_ctx(), "seed", &0, |tx| {
        tx.conn.execute("INSERT INTO imported_history(source,issue_id,at,who,what,theirs) VALUES(?1,1,1,'system','x','y')", [nonlinear_core::LINEAR])?;
        tx.event("import.batch", None, json!(null), json!({"count":1}))
    }).unwrap();
    assert_eq!((history(Some("TST-1")), history(None)), (5, 5));
    let heard = std::mem::take(&mut *heard.lock().unwrap());
    assert!(heard.len() > 30, "it was listened to");
    let mut counted = false;
    let mut indexed_pass = false;
    let mut history_lookups = 0;
    let with_values = |sql| [plan(&b, sql, None), plan(&b, sql, Some(1))].concat();
    for sql in &heard {
        for step in with_values(sql) {
            indexed_pass |= step.contains("SEARCH pass USING COVERING INDEX passes_by_issue");
            let short = SHORT.iter().any(|short| step.starts_with(short));
            assert!(short || !step.starts_with("SCAN"), "{step}\n{sql}");
            // An index that is made for one look reads all of it too.
            assert!(!step.contains("AUTOMATIC"), "{step}\n{sql}");
            // By event number for local history, by time when there are earlier lines.
            if let Some(table) =
                ["events", "import_issues", "imported_history"]
                    .iter()
                    .find(|table| {
                        sql.contains(&format!("AND {table}.issue_id = ?4"))
                            && step.starts_with(&format!("SEARCH {table} "))
                    })
            {
                history_lookups += 1;
                let range = if sql.contains(".at<=") {
                    "(issue_id=? AND at<?)"
                } else if *table == "import_issues" {
                    "(issue_id=? AND event<?)"
                } else {
                    "events_by_issue (issue_id=? AND rowid<?)"
                };
                assert!(step.contains(range), "{step}\n{sql}");
            }
            // An issue's comments are only counted, which takes none of their text.
            let of_issue = step.contains("SEARCH comments") && step.contains("(issue_id=?");
            assert!(!of_issue || step.contains("COVERING INDEX"), "{step}");
            counted |= of_issue;
        }
    }
    assert!(counted, "nobody counted the comments");
    assert!(indexed_pass, "the list must find passes by issue");
    // Two local lookups, then the same two and the earlier history, each planned twice.
    assert_eq!(history_lookups, 10);
}

/// Nor does whoever opens the trash, though it is looked for in everything.
#[test]
fn the_trash_is_found_without_reading_everything() {
    let b = Bench::quick();
    b.fill(50);
    let id = b.issue("To the trash");
    b.store.trash(&owner_ctx(), TrashKind::Issue, &id).unwrap();
    let heard = listen_to_reading(&b);
    assert_eq!(b.store.trashed().unwrap().items.len(), 1);
    let heard = std::mem::take(&mut *heard.lock().unwrap());
    let long = ["FROM issues it", "FROM comments it", "FROM attachments it"];
    let looks = |table: &&str| heard.iter().any(|sql| sql.contains(table));
    assert!(long.iter().all(looks));
    for sql in &heard {
        for step in plan(&b, sql, None) {
            let is_long = long.iter().any(|table| sql.contains(table)) || sql.contains("events");
            let by_index = step.contains(" USING ");
            assert!(
                !is_long || by_index || !step.starts_with("SCAN"),
                "{step}\n{sql}"
            );
        }
    }
}

/// Or many issues would take many times as long, which a small test never shows.
#[test]
fn many_rows_take_no_more_questions_than_few() {
    let b = Bench::quick();
    b.fill(50);
    let heard = listen_to_reading(&b);
    let asked = |which: Rows| {
        let page = rows(&b, which);
        let asked = std::mem::take(&mut *heard.lock().unwrap());
        (page.rows.len(), asked.len())
    };
    let (many, for_many) = asked(CURRENT);
    let finished = |limit| Rows::Finished {
        before: None,
        limit,
    };
    let (few, for_few) = asked(finished(1));
    assert!(many == 50 && few < 5, "{many} and {few}");
    assert_eq!(for_many, for_few);
}

// ---- What a row says ----

/// What the row of an issue has to say, by what the issue itself says. `with` are
/// the others that a claim would warn of.
fn expected(view: &IssueView, with: Vec<String>, flagged: bool) -> Vec<Flag> {
    if view.finished_at.is_some() {
        return flagged.then_some(Flag::Flagged).into_iter().collect();
    }
    let nobody = view.claim.is_none();
    let quiet = view.claim.as_ref().is_some_and(|c| c.running_quiet);
    [
        (view.stuck.is_some(), Flag::Stuck),
        (view.waiting, Flag::WaitingOnYou),
        (
            view.status_kind == "needs_check" && nobody && view.owner_accepts,
            Flag::NeedsYourCheck,
        ),
        (view.needs_owner, Flag::NeedsOwner),
        (quiet, Flag::RunningQuiet),
        (
            !view.blocked_by.is_empty(),
            Flag::Blocked {
                by: view.blocked_by.clone(),
            },
        ),
        (!with.is_empty(), Flag::SameFiles { with }),
        (flagged, Flag::Flagged),
    ]
    .into_iter()
    .filter_map(|(is, flag)| is.then_some(flag))
    .collect()
}

fn same_as_the_issue(world: &World) -> Result<(), TestCaseError> {
    let b = &world.b;
    let mut warned = HashMap::new();
    for id in &world.issues {
        let Ok(view) = b.store.view_issue(id) else {
            continue;
        };
        // Whoever has it already is told again what else touches those files.
        if let Some(claim) = &view.claim {
            let crew = basics(b).crew;
            let member = crew.iter().find(|one| one.name == claim.crew).unwrap();
            let agent = world.agents.iter().find(|a| a.id == member.id).unwrap();
            let reply = b.store.claim(&agent.ctx(), id, false, &[]).unwrap();
            prop_assert!(reply.already_yours);
            let with = reply.overlaps.into_iter().map(|one| one.issue).collect();
            warned.insert(id.clone(), with);
        }
    }
    let basics = basics(b);
    let labels: HashMap<i64, String> = basics
        .labels
        .iter()
        .map(|label| {
            let group = label.group.iter().map(|group| format!("{group} › "));
            (label.id, group.collect::<String>() + &label.name)
        })
        .collect();
    let page = rows(b, Rows::These(world.issues.clone()));
    prop_assert_eq!(page.at, newest_event(b));
    prop_assert_eq!(page.rows.len() + page.gone.len(), world.issues.len());
    let mut by_id: HashMap<String, IssueRow> = page
        .rows
        .into_iter()
        .map(|row| (row.id.clone(), row))
        .collect();
    let count = |many: usize| u32::try_from(many).unwrap();
    for id in &world.issues {
        let Ok(view) = b.store.view_issue(id) else {
            prop_assert!(page.gone.contains(id), "{}", id);
            continue;
        };
        // It may have been asked for by an ID that it had before.
        let row = by_id.remove(&view.id).unwrap();
        let flagged: bool = b
            .store
            .read(|c| {
                let sql = "SELECT flagged_at IS NOT NULL FROM issues WHERE id = ?1";
                Ok(c.query_row(sql, [row_id(b, id)], |r| r.get(0))?)
            })
            .unwrap();
        let team = basics.teams.iter().find(|t| t.prefix == view.team).unwrap();
        let status = team.statuses.iter().find(|s| s.id == row.status).unwrap();
        prop_assert_eq!(&status.name, &view.status);
        prop_assert_eq!(&status.kind, &view.status_kind);
        let mut worn: Vec<&String> = row.labels.iter().map(|label| &labels[label]).collect();
        worn.sort();
        let mut seen: Vec<&String> = view.labels.iter().collect();
        seen.sort();
        prop_assert_eq!(worn, seen);
        prop_assert!(row.labels.is_sorted());
        let children = view.links.iter().filter(|link| link.kind == "child");
        let (open, over): (Vec<_>, Vec<_>) = children.partition(|link| link.open);
        let met = view.done_means.iter().filter(|line| line.met_at.is_some());
        let with = warned.remove(id).unwrap_or_default();
        let marks = view.pulls.iter().map(|pull| PullMark {
            status: pull.status.clone(),
            repo: pull.repo.clone(),
            number: pull.number,
            state: pull.state,
            from_outside: pull.from_outside,
        });
        let marks = marks.take(10).collect();
        let same = IssueRow {
            fields: view.fields.as_ref().map(|values| {
                values
                    .iter()
                    .map(|(k, v)| (k.clone(), v.value.clone()))
                    .collect()
            }),
            id: view.id.clone(),
            team: view.team.clone(),
            title: view.title.clone(),
            status: row.status,
            status_kind: view.status_kind.clone(),
            priority: view.priority,
            kind: view.kind.clone(),
            area: view.area.clone(),
            cycle: view.cycle,
            estimate: view.size.as_ref().and(view.estimate),
            project: view.project,
            milestone: view.milestone.as_ref().map(|one| one.id),
            parent: view.parent.clone(),
            labels: row.labels.clone(),
            owners: view.owners.clone(),
            next_for: view.next_for.clone(),
            claim: view.claim.clone(),
            flags: expected(&view, with, flagged),
            done_means: (count(met.count()), count(view.done_means.len())),
            children: (count(over.len()), count(open.len() + over.len())),
            files: count(view.attachments.len()),
            comments: count(view.comments.len()),
            pulls: marks,
            pulls_in_all: count(view.pulls.len()),
            starts_on: view.starts_on.clone(),
            began_at: view.began_at,
            blocked_by: view
                .links
                .iter()
                .filter(|link| link.kind == "blocked_by")
                .map(|link| link.issue.clone())
                .collect(),
            due_on: view.due_on.clone(),
            order: row.order,
            outside: view.outside,
            created_by: view.created_by.clone(),
            created_at: view.created_at,
            updated_at: view.updated_at,
            finished_at: view.finished_at,
            status_since: view.status_since,
        };
        prop_assert_eq!(row, same);
    }
    Ok(())
}

proptest! {
    #![proptest_config(common::proptest_cases(32))]

    #[test]
    fn a_row_says_the_same_as_the_whole_issue(
        steps in prop::collection::vec(any_step(), 1..50)
    ) {
        let mut world = World::new();
        for step in &steps {
            world.take(step);
        }
        same_as_the_issue(&world)?;
    }
}

// ---- Flags ----

#[test]
fn each_flag_has_its_reason() {
    let b = Bench::quick();
    let (a, z) = (b.agent("agent-a", "one"), b.agent("agent-b", "two"));
    let ask = |id: &str| b.store.ask(&a.ctx(), question(id)).unwrap();
    let none: [Flag; 0] = [];

    let id = b.issue("Stuck");
    assert_eq!(flags(&b, &id), none);
    b.store.stuck(&owner_ctx(), &id, Some("No idea.")).unwrap();
    assert_eq!(flags(&b, &id), [Flag::Stuck]);
    b.store.stuck(&owner_ctx(), &id, None).unwrap();
    assert_eq!(flags(&b, &id), none);

    let id = b.issue("Waits for an answer");
    let asked = ask(&id);
    assert_eq!(flags(&b, &id), [Flag::WaitingOnYou]);
    b.store.answer(&owner_ctx(), asked, "Yes.").unwrap();
    assert_eq!(flags(&b, &id), none);

    // An agent can check a feature, so that isn't the owner's to do.
    let id = b.issue("Needs a check");
    set_status(&b, &id, "needs_check");
    assert_eq!(flags(&b, &id), none);
    b.store
        .add_label(&owner_ctx(), &id, "I want to see it")
        .unwrap();
    assert_eq!(flags(&b, &id), [Flag::NeedsYourCheck]);
    let waiting = || b.store.waiting_on_you().unwrap().waiting;
    assert_eq!(waiting(), 1);
    // Nor is it while an agent is at it, which began before the owner did the checks.
    let id = b.issue("Is checked by somebody");
    set_status(&b, &id, "needs_check");
    claim(&b, &z, &id);
    assert_eq!(row(&b, &id).began_at, None);
    seed(&b, "seed", OWNER_CHECKS);
    assert_eq!(flags(&b, &id), none);
    assert_eq!(waiting(), 1);
    b.store.unclaim(&z.ctx(), &id, None).unwrap();
    assert_eq!(flags(&b, &id), [Flag::NeedsYourCheck]);
    assert_eq!(waiting(), 2);
    seed(&b, "seed", AGENTS_CHECK);

    let id = b.issue("In review");
    claim(&b, &a, &id);
    let began = row(&b, &id).began_at.unwrap();
    set_status(&b, &id, "review");
    assert_eq!(flags(&b, &id), none);
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    assert_eq!(flags(&b, &id), [Flag::NeedsOwner]);
    assert_eq!(row(&b, &id).began_at, Some(began));

    let id = b.issue("Blocked");
    let other = b.issue("Blocks it");
    b.store.relate(&owner_ctx(), &other, "blocks", &id).unwrap();
    assert_eq!(
        flags(&b, &id),
        [Flag::Blocked {
            by: vec![other.clone()]
        }]
    );
    assert_eq!(flags(&b, &other), none);
    set_status(&b, &other, "done");
    assert_eq!(row(&b, &id).blocked_by, [other]);
    assert_eq!(flags(&b, &id), none);

    let [one, two, three] = ["One", "Two", "Three"].map(|title| {
        let mut new = new_issue(title);
        new.touches = vec!["src/a.rs".into()];
        create(&b, new)
    });
    claim(&b, &a, &one);
    assert_eq!(flags(&b, &one), none, "nobody works on the others");
    claim(&b, &z, &two);
    let with = |id: &String| {
        [Flag::SameFiles {
            with: vec![id.clone()],
        }]
    };
    assert_eq!(flags(&b, &one), with(&two));
    assert_eq!(flags(&b, &two), with(&one));
    assert_eq!(flags(&b, &three), none, "nobody works on this one");
    // A check changes no files, so it warns nobody and needs no warning.
    set_status(&b, &three, "needs_check");
    claim(&b, &b.agent("agent-c", "two"), &three);
    assert_eq!(flags(&b, &three), none);
    assert_eq!(flags(&b, &one), with(&two));

    let id = b.issue("Flagged");
    let flag = |at: &str| {
        let sql = format!(
            "UPDATE issues SET flagged_at = {at} WHERE id = {}",
            row_id(&b, &id)
        );
        seed(&b, "seed", &sql);
    };
    flag("1");
    assert_eq!(flags(&b, &id), [Flag::Flagged]);
    flag("NULL");
    assert_eq!(flags(&b, &id), none);
}

/// Its program runs, but the agent says nothing and changes nothing.
#[test]
fn a_program_that_only_runs_is_flagged_after_two_hours() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("An issue");
    claim(&b, &a, &id);
    let run_on = |time: i64| {
        for _ in 0..time / MINUTE {
            b.clock.advance(MINUTE);
            b.store.heard(&a.session, Sign::Running).unwrap();
        }
    };
    run_on(QUIET_UNSEEN);
    assert_eq!(flags(&b, &id), []);
    run_on(MINUTE);
    assert_eq!(flags(&b, &id), [Flag::RunningQuiet]);
    b.store.heard(&a.session, Sign::Command).unwrap();
    assert_eq!(flags(&b, &id), []);
}

#[test]
fn an_issue_with_three_problems_has_three_flags() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let (id, other) = (b.issue("An issue"), b.issue("Blocks it"));
    let flag = format!(
        "UPDATE issues SET flagged_at = 1 WHERE id = {}",
        row_id(&b, &id)
    );
    seed(&b, "seed", &flag);
    b.store.relate(&owner_ctx(), &other, "blocks", &id).unwrap();
    b.store.ask(&a.ctx(), question(&id)).unwrap();
    let by = vec![other];
    assert_eq!(
        flags(&b, &id),
        [Flag::WaitingOnYou, Flag::Blocked { by }, Flag::Flagged]
    );
    // One that is finished needs no look any more. The owner's own flag is still theirs.
    set_status(&b, &id, "canceled");
    assert_eq!(flags(&b, &id), [Flag::Flagged]);
}

// ---- Which rows ----

#[test]
fn time_in_a_status_survives_comments_and_undo() {
    let b = Bench::quick();
    let id = b.issue("One");
    let since = || row(&b, &id).status_since;
    let first = row(&b, &id).status;
    let began = b.clock.now();
    b.clock.advance(10);
    set_status(&b, &id, "review");
    let event = newest_event(&b);
    b.clock.advance(20);
    b.store
        .comment(&owner_ctx(), &id, "Still looking.")
        .unwrap();
    assert_eq!(since(), began + 10);
    b.store.undo(&owner_ctx(), event, None).unwrap();
    assert_eq!(since(), began);
    assert_eq!(b.store.in_statuses(&id).unwrap(), [(first, 30)]);
    set_status(&b, &id, "done");
    let done = row(&b, &id).status;
    b.clock.advance(5);
    set_status(&b, &id, "todo");
    b.clock.advance(5);
    let totals = b.store.in_statuses(&id).unwrap();
    assert!(
        totals.contains(&(first, 35)) && totals.contains(&(done, 5)),
        "{totals:?}"
    );
}

#[test]
fn time_in_a_status_after_an_undo_over_another_change() {
    let b = Bench::quick();
    let id = b.issue("One");
    let first = row(&b, &id).status;
    b.clock.advance(100);
    set_status(&b, &id, "review");
    let review = row(&b, &id).status;
    b.clock.advance(100);
    let back = common::asked::undo(&b, newest_event(&b)).unwrap().events[0];
    b.clock.advance(100);
    set_status(&b, &id, "progress");
    let progress = row(&b, &id).status;
    b.clock.advance(100);
    common::asked::undo_anyway(&b, back).unwrap();
    b.clock.advance(600);
    let totals: HashMap<_, _> = b.store.in_statuses(&id).unwrap().into_iter().collect();
    assert_eq!(
        totals,
        HashMap::from([(first, 300), (progress, 100), (review, 600)])
    );
}

#[test]
fn finished_issues_leave_after_14_days() {
    let b = Bench::quick();
    let (id, open) = (b.issue("Finished"), b.issue("Open"));
    b.clock.advance(DAY);
    set_status(&b, &id, "done");
    b.clock.advance(14 * DAY);
    assert_eq!(ids(&rows(&b, CURRENT)), [&id, &open]);
    b.clock.advance(1);
    assert_eq!(ids(&rows(&b, CURRENT)), [&open]);
    // It is still there for whoever asks for it.
    assert_eq!(row(&b, &id).id, id);
}

#[test]
fn a_new_issue_goes_to_the_top_of_its_column() {
    let b = Bench::quick();
    let (first, second) = (b.issue("One"), b.issue("Two"));
    let order = |id: &str| row(&b, id).order;
    assert!(order(&second) < order(&first));
    // Somebody has put one between them since, and moved another far up.
    seed(
        &b,
        "seed",
        &format!(
            "UPDATE issues SET board_order = -17.5 WHERE id = {}",
            row_id(&b, &first)
        ),
    );
    let third = b.issue("Three");
    assert!(order(&third) < order(&first));
    // Other columns have their own top.
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let mut other = new_issue("In another team");
    other.team = Some("OTH".into());
    assert_eq!(order(&create(&b, other)), 0.0);
}

#[test]
fn a_team_has_its_own_rows() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    // As many as it takes to tell the order of numbers from that of letters.
    for n in 0..11 {
        b.issue(&format!("Number {n}"));
    }
    let mut other = new_issue("In another team");
    other.team = Some("OTH".into());
    create(&b, other);
    let of = |team: &str| {
        rows(
            &b,
            Rows::Current {
                team: Some(team.into()),
            },
        )
    };
    assert_eq!(ids(&of("oth")), ["OTH-1"]);
    let all = rows(&b, CURRENT);
    assert_eq!(all.rows.len(), 12);
    assert_eq!(ids(&all)[..3], ["OTH-1", "TST-1", "TST-2"]);
    assert_eq!(ids(&of("TST"))[8..], ["TST-9", "TST-10", "TST-11"]);
    let unknown = b.store.rows(Rows::Current {
        team: Some("NOPE".into()),
    });
    assert!(
        matches!(unknown, Err(CoreError::NotFound(_))),
        "{unknown:?}"
    );
    // A team in the trash takes its issues along.
    seed(
        &b,
        "seed",
        "UPDATE teams SET trashed_at = 1 WHERE prefix = 'OTH'",
    );
    assert_eq!(rows(&b, CURRENT).rows.len(), 11);
    assert_eq!(rows(&b, these(&["OTH-1"])).gone, ["OTH-1"]);
}

#[test]
fn what_has_no_row_is_named_as_it_was_asked_for() {
    let b = Bench::quick();
    let (one, two, three) = (b.issue("One"), b.issue("Two"), b.issue("Three"));
    let trash = format!(
        "UPDATE issues SET trashed_at = 1 WHERE id = {}",
        row_id(&b, &two)
    );
    seed(&b, "seed", &trash);
    let page = rows(
        &b,
        these(&[
            "TST-3", "tst-2", "TST-99", "TST-1", "TST-3", "what?", "TST-99", "tst-1",
        ]),
    );
    assert_eq!(ids(&page), [&one, &three]);
    assert_eq!(page.gone, ["tst-2", "TST-99", "what?"]);
    let page = rows(&b, these(&[]));
    assert_eq!((page.rows, page.gone), (Vec::new(), Vec::new()));

    let many = |count: usize| Rows::These((0..count).map(|n| format!("TST-{n}")).collect());
    assert_eq!(rows(&b, many(1000)).rows.len(), 2);
    assert_eq!(
        invalid(b.store.rows(many(1001))),
        "At most 1,000 issues can be read at once. Ask for fewer."
    );
}

#[test]
fn finished_issues_come_in_pieces_from_the_last_one_on() {
    let b = Bench::quick();
    let finish = |id: &str| {
        b.clock.advance(1);
        set_status(&b, id, "done");
    };
    for n in 0..7 {
        b.issue(&format!("Number {n}"));
    }
    for id in ["TST-3", "TST-1", "TST-6"] {
        finish(id);
    }
    // These two in one moment.
    set_status(&b, "TST-2", "canceled");
    finish("TST-5");
    let trash = format!(
        "UPDATE issues SET trashed_at = 1 WHERE id = {}",
        row_id(&b, "TST-5")
    );
    seed(&b, "seed", &trash);

    let finished = |before, limit| rows(&b, Rows::Finished { before, limit });
    let page = finished(None, 1);
    assert_eq!(
        ids(&page),
        ["TST-2", "TST-6"],
        "never one without the other"
    );
    let earliest = page.rows.iter().filter_map(|row| row.finished_at).min();
    let page = finished(earliest, 1);
    assert_eq!(ids(&page), ["TST-1"]);
    let page = finished(page.rows[0].finished_at, 5);
    assert_eq!(ids(&page), ["TST-3"]);
    assert_eq!(ids(&finished(page.rows[0].finished_at, 5)), [""; 0]);
    assert_eq!(ids(&finished(None, 0)), [""; 0]);
    assert_eq!(ids(&finished(None, 1000)).len(), 4);
    let too_many = b.store.rows(Rows::Finished {
        before: None,
        limit: 1001,
    });
    assert_eq!(
        invalid(too_many),
        "At most 1,000 issues can be read at once. Ask for fewer."
    );
}

// ---- One moment ----

/// Somebody saves two things after each one that is looked up, each with an event
/// of its own. So the number of events says how many of them an answer may have.
#[test]
fn a_change_in_the_middle_never_gives_half_of_each() {
    let dir = TempDir::new().unwrap();
    let home = Home::open(dir.path()).unwrap();
    let store = Arc::new(Store::open(home, Arc::new(TestClock::new())).unwrap());
    store.start_worked().unwrap();
    store.add_team(&owner_ctx(), "TST", "Test").unwrap();
    let new = new_issue("An issue");
    store.create_issue(&owner_ctx(), new, true).unwrap();
    let before = store.rows(CURRENT).unwrap().at;

    let (writes, times) = (Arc::downgrade(&store), AtomicI64::new(0));
    let meddle = move |event: TraceEvent<'_>| {
        if let TraceEvent::Stmt(..) = event {
            let store = writes.upgrade().unwrap();
            let times = times.fetch_add(1, Ordering::SeqCst) + 1;
            store.comment(&owner_ctx(), "TST-1", "More.").unwrap();
            store.set_pref(&owner_ctx(), "times", json!(times)).unwrap();
        }
    };
    store
        .with_reader(|c| Ok(c.trace_v2(TraceEventCodes::SQLITE_TRACE_STMT, Some(meddle))?))
        .unwrap();
    for _ in 0..3 {
        let page = store.rows(CURRENT).unwrap();
        let comments = i64::from(page.rows[0].comments);
        assert_eq!(page.at - before, 2 * comments);
        let basics = store.basics(CopyKind::Test).unwrap();
        let times = basics.prefs["times"].as_i64().unwrap();
        assert!(times > comments, "it was at work all along");
        assert_eq!(basics.at - before, 2 * times);
    }
}

// ---- What the rows go by ----

#[test]
fn the_basics_have_everything_that_rows_name_and_no_trash() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    b.store.add_team(&owner_ctx(), "BIN", "Binned").unwrap();
    let new = |name: &str, teams: &[&str]| NewCrew {
        name: name.into(),
        family: "one".into(),
        portrait: Some("cat".into()),
        strengths: "Tests".into(),
        account_label: Some("Claude".into()),
        teams: teams.iter().map(|team| (*team).into()).collect(),
    };
    let crew = [
        new("agent-b", &["TST", "OTH", "BIN"]),
        new("agent-a", &[]),
        new("gone", &[]),
    ];
    let crew = crew.map(|new| b.store.add_crew(&owner_ctx(), new).unwrap().0);
    let mut labelled = new_issue("Labelled");
    labelled.labels = vec!["Size › Big".into(), "Red".into(), "Old".into()];
    create(&b, labelled);
    seed(
        &b,
        "seed",
        &format!(
            "INSERT INTO labels(team_id, name, color) VALUES(NULL, 'Everywhere', '#fff');
             UPDATE labels SET trashed_at = 1 WHERE name = 'Old';
             INSERT INTO projects(id, team_id, name, goal, color, lead_crew_id, starts_on, due_on,
                 health, agreement, state, priority)
             VALUES(5, 1, 'Whole', 'All of it', '#abc', {a}, '2026-01-01', '2026-12-24', 'good',
                 'Ask first.', 'paused', 2);
             INSERT INTO project_labels(project_id, label_id)
             SELECT 5, id FROM labels WHERE name IN ('Old', 'Red', 'Big') ORDER BY id DESC;
             INSERT INTO projects(id, team_id, name) VALUES(6, 2, 'Bare');
             INSERT INTO projects(id, team_id, name, trashed_at) VALUES(7, 1, 'Old', 1);
             INSERT INTO projects(id, team_id, name) VALUES(8, 3, 'In a team that is gone');
             INSERT INTO labels(team_id, name) VALUES(3, 'In a team that is gone');
             INSERT INTO project_roles(project_id, role, crew_id, shown_name)
             VALUES(5, 'orchestrator', {b}, 'The boss');
             UPDATE crew SET trashed_at = 1 WHERE id = {gone};
             UPDATE teams SET trashed_at = 1 WHERE prefix = 'BIN';
             UPDATE teams SET repos = '[\"somebody/something\"]' WHERE prefix = 'OTH';
             INSERT INTO who_checks(team_id, project_id, type, issues)
             SELECT id, 0, '*', 'owner' FROM teams WHERE prefix = 'OTH';
             UPDATE statuses SET position = 99, name = 'Later' WHERE team_id = 1 AND kind = 'backlog'",
            a = crew[1],
            b = crew[0],
            gone = crew[2]
        ),
    );
    b.store
        .set_pref(&owner_ctx(), "view.TST", json!({ "layout": "board" }))
        .unwrap();
    let copy = CopyKind::Backup { of: 5 };
    let basics = b.store.basics(copy).unwrap();
    assert_eq!((basics.copy, basics.at), (copy, newest_event(&b)));
    assert_eq!(basics.prefs.len(), 1);
    assert_eq!(basics.prefs["view.TST"], json!({ "layout": "board" }));

    let [other, test] = basics.teams.as_slice() else {
        panic!("two teams: {:?}", basics.teams)
    };
    assert_eq!(
        (other.prefix.as_str(), test.prefix.as_str()),
        ("OTH", "TST")
    );
    assert_eq!(test.name.as_str(), "Test");
    assert_eq!(
        serde_json::to_value(&test.who_checks).unwrap(),
        json!([who("other_kind")])
    );
    assert_eq!(test.proof_rules["*"], "agent");
    assert_eq!(test.repos, [""; 0]);
    assert_eq!(
        serde_json::to_value(&other.who_checks).unwrap(),
        json!([who("owner")])
    );
    assert_eq!(other.repos, ["somebody/something"]);
    let statuses: Vec<(&str, &str, bool)> = test
        .statuses
        .iter()
        .map(|status| (status.name.as_str(), status.kind.as_str(), status.hidden))
        .collect();
    assert_eq!(statuses.len(), 9);
    assert_eq!(statuses[0], ("Triage", "triage", true));
    assert_eq!(statuses[1], ("To do", "todo", false));
    assert_eq!(statuses[8], ("Later", "backlog", false));

    let [bare, whole] = basics.projects.as_slice() else {
        panic!("two projects: {:?}", basics.projects)
    };
    assert_eq!((bare.team.as_str(), bare.name.as_str()), ("OTH", "Bare"));
    assert_eq!((&bare.lead, &bare.orchestrator), (&None, &None));
    let whole = serde_json::to_value(whole).unwrap();
    assert_eq!(
        whole,
        json!({
            "id": 5, "team": "TST", "name": "Whole", "goal": "All of it", "color": "#abc",
            "lead": "agent-a", "starts_on": "2026-01-01", "due_on": "2026-12-24",
            "health": "good", "agreement": "Ask first.", "orchestrator": "agent-b",
            "shown_name": "The boss", "state": "paused", "priority": 2, "labels": [1, 2],
        })
    );
    assert_eq!(
        (bare.state.as_str(), bare.priority, bare.labels.len()),
        ("planned", 0, 0)
    );

    let labels: Vec<(Option<&str>, Option<&str>, bool, &str)> = basics
        .labels
        .iter()
        .map(|label| {
            let (team, group) = (label.team.as_deref(), label.group.as_deref());
            (team, group, label.pick_one, label.name.as_str())
        })
        .collect();
    assert_eq!(
        labels,
        [
            (None, None, false, "Everywhere"),
            (Some("TST"), None, false, "Red"),
            (Some("TST"), Some("Size"), true, "Big"),
        ]
    );
    assert_eq!(basics.labels[0].color.as_deref(), Some("#fff"));

    let names: Vec<&str> = basics.crew.iter().map(|one| one.name.as_str()).collect();
    assert_eq!(names, ["agent-a", "agent-b"]);
    assert_eq!(basics.crew[0].teams, [""; 0]);
    let member = serde_json::to_value(&basics.crew[1]).unwrap();
    assert_eq!(
        member,
        json!({
            "id": crew[0], "name": "agent-b", "family": "one", "portrait": "cat",
            "strengths": "Tests", "account": "Claude", "teams": ["OTH", "TST"],
            "teams_in_trash": ["BIN"],
            "on_shift": false,
        })
    );
}

// ---- What the owner chose ----

/// The events about what the owner chose: before and after.
fn chosen(b: &Bench) -> Vec<(String, String)> {
    b.store
        .read(|c| {
            let mut statement =
                c.prepare("SELECT before, after FROM events WHERE kind = 'pref.set' ORDER BY id")?;
            let events = statement
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<Result<_, _>>()?;
            Ok(events)
        })
        .unwrap()
}

#[test]
fn what_the_owner_chose_is_kept_and_said_once() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let set = |value| b.store.set_pref(&owner_ctx(), "a plan", value).unwrap();
    let kept = || basics(&b).prefs;
    assert!(kept().is_empty());
    set(json!({ "title": "A secret plan", "done": 1 }));
    assert_eq!(kept()["a plan"]["title"], "A secret plan");
    // The same again, in another order, is no change.
    let events = newest_event(&b);
    set(json!({ "done": 1, "title": "A secret plan" }));
    assert_eq!(newest_event(&b), events);
    set(json!("Something else"));
    assert_eq!(kept()["a plan"], "Something else");
    assert_eq!(kept().len(), 1);
    // The history would never forget what somebody only began to write.
    let event = || ("null".to_owned(), json!({ "pref": "a plan" }).to_string());
    assert_eq!(chosen(&b), [event(), event()]);

    for ctx in [
        a.ctx(),
        Ctx {
            actor: Actor::ReadOnly,
            ..owner_ctx()
        },
    ] {
        let refused = b.store.set_pref(&ctx, "a plan", json!(null));
        assert!(
            matches!(refused, Err(CoreError::Forbidden(_))),
            "{refused:?}"
        );
    }
    assert_eq!(kept()["a plan"], "Something else");

    assert_eq!(
        b.store.pref("a plan").unwrap(),
        Some(json!("Something else"))
    );
    assert_eq!(b.store.pref("a pla").unwrap(), None);

    // Nothing is no choice any more, and saying so twice is no change.
    set(json!(null));
    assert!(kept().is_empty());
    let events = newest_event(&b);
    set(json!(null));
    assert_eq!(newest_event(&b), events);
}

/// Each pause while somebody types saves a draft, and a draft can be as long as a whole
/// description. So they don't go along with what every window loads again and again.
#[test]
fn drafts_have_a_list_of_their_own() {
    let b = Bench::quick();
    let set = |key: &str, value| keep(&b, key, value).unwrap();
    let text = |text: &str| json!({ "from": "", "text": text });
    set("view.TST", json!("board"));
    // What only looks like one.
    for key in ["draft", "drafts", "draft-1", "Draft.x", "a draft.x"] {
        set(key, json!(1));
    }
    set("draft.TST-2.comment", text("The first one"));
    b.clock.advance(1_000);
    set("draft.new.7", text("A new issue"));
    b.clock.advance(1_000);
    set("draft.TST-2.comment", text("The first one, longer"));
    let drafts = b.store.drafts().unwrap();
    let now = b.store.now();
    let said: Vec<_> = drafts
        .iter()
        .map(|one| {
            (
                one.key.as_str(),
                one.value["text"].as_str().unwrap(),
                now - one.at,
            )
        })
        .collect();
    assert_eq!(
        said,
        [
            ("draft.TST-2.comment", "The first one, longer", 0),
            ("draft.new.7", "A new issue", 1_000),
        ]
    );
    let prefs = basics(&b).prefs;
    let kept: Vec<_> = prefs.keys().map(String::as_str).collect();
    assert_eq!(
        kept,
        [
            "Draft.x",
            "a draft.x",
            "draft",
            "draft-1",
            "drafts",
            "view.TST"
        ]
    );

    // One that is put away leaves nothing behind.
    set("draft.TST-2.comment", json!(null));
    assert_eq!(b.store.drafts().unwrap().len(), 1);
    let count = "SELECT count(*) FROM prefs WHERE key GLOB 'draft.*'";
    let rows = b
        .store
        .read(|c| Ok(c.query_row(count, [], |r| r.get::<_, i64>(0))?));
    assert_eq!(rows.unwrap(), 1);
}

/// Two windows can show the same draft. Each says what it believes is kept, and one that is
/// wrong writes over nothing: it is told what is there.
#[test]
fn a_draft_is_saved_only_over_the_text_that_its_window_believes_is_there() {
    let b = Bench::quick();
    let key = "draft.TST-1.comment";
    let text = |text: &str| json!({ "from": "", "text": text });
    let set = |there: Option<&str>, value| b.store.set_draft(&owner_ctx(), key, there, value, None);
    let other = |result: Result<(), CoreError>| match result {
        Err(CoreError::OtherDraft { key: named, now }) => {
            assert_eq!(named, key);
            now
        }
        other => panic!("expected OtherDraft, got {other:?}"),
    };
    let kept = || b.store.pref(key).unwrap();
    // Nothing is there, and both windows believe so. The first one's text is kept.
    set(None, text("Begun in the first window")).unwrap();
    let events = newest_event(&b);
    let refused = set(None, text("Begun in the second window"));
    assert_eq!(
        refused.as_ref().unwrap_err().to_string(),
        "The draft changed. Nothing was saved. Review the current value before deciding."
    );
    assert_eq!(other(refused), text("Begun in the first window"));
    assert_eq!(kept(), Some(text("Begun in the first window")));
    // A no changes nothing, so nobody is told of anything.
    assert_eq!(newest_event(&b), events);
    // Whoever knows what is there writes over it.
    let both = "Begun in the first window\n\nBegun in the second window";
    set(Some("Begun in the first window"), text(both)).unwrap();
    assert_eq!(kept(), Some(text(both)));

    // Putting a draft away says which text is meant. A no means that it stays.
    let refused = set(Some("Begun in the first window"), json!(null));
    assert_eq!(other(refused), text(both));
    assert_eq!(kept(), Some(text(both)));
    set(Some(both), json!(null)).unwrap();
    assert_eq!(kept(), None);
    // Somebody writes on in a draft that another window has put away meanwhile.
    let refused = set(Some(both), text("And more"));
    assert_eq!(other(refused), json!(null));
    assert_eq!(kept(), None);

    // What is there already is no change, whatever anybody believes: nothing can be lost.
    set(None, text("Once")).unwrap();
    let events = newest_event(&b);
    set(Some("Something else"), text("Once")).unwrap();
    set(None, text("Once")).unwrap();
    set(Some("Once"), json!(null)).unwrap();
    set(Some("Something else"), json!(null)).unwrap();
    assert_eq!(newest_event(&b), events + 1);

    // What stood in the field before isn't part of it: only the text that somebody wrote.
    set(None, json!({ "from": "As it was", "text": "Mine" })).unwrap();
    set(
        Some("Mine"),
        json!({ "from": "Other", "text": "Mine, longer" }),
    )
    .unwrap();

    // A draft is never kept without saying so, and nothing else is kept that way.
    assert_eq!(
        invalid(b.store.set_pref(&owner_ctx(), key, text("Unasked"))),
        "A draft is kept with `set_draft`, which says what its window believes is there."
    );
    assert_eq!(
        invalid(
            b.store
                .set_draft(&owner_ctx(), "list.height", None, json!("tall"), None)
        ),
        "The name of a draft begins with `draft.`. Anything else is kept with `set_pref`."
    );
    let agent = b.agent("agent-a", "one");
    let refused = b
        .store
        .set_draft(&agent.ctx(), key, None, text("Not mine"), None);
    assert!(
        matches!(refused, Err(CoreError::Forbidden(_))),
        "{refused:?}"
    );
}

/// A draft that can't be read as one is shown as its text. That text is what a window
/// believes is there.
#[test]
fn a_draft_that_is_no_json_is_written_over_by_who_has_seen_its_text() {
    let b = Bench::quick();
    let by_hand = rusqlite::Connection::open(b.dir.path().join("nonlinear.db")).unwrap();
    let odd =
        "INSERT INTO prefs(key, value, updated_at) VALUES('draft.TST-1.comment', 'only words', 0)";
    by_hand.execute(odd, []).unwrap();
    let set = |there: Option<&str>| {
        let value = json!({ "from": "", "text": "only words, and more" });
        b.store
            .set_draft(&owner_ctx(), "draft.TST-1.comment", there, value, None)
    };
    let refused = set(None);
    let Err(CoreError::OtherDraft { now, .. }) = refused else {
        panic!("{refused:?}")
    };
    assert_eq!(now, json!({ "from": "", "text": "only words" }));
    set(Some("only words")).unwrap();
}

/// Somebody who edits a long description goes on writing in a draft of it, with what stood
/// there before beside it.
#[test]
fn a_draft_can_be_as_long_as_what_it_is_a_draft_of() {
    let b = Bench::quick();
    let set = |key: &str, value| keep(&b, key, value);
    // Two bytes each, and as many as a description can have: characters count, not bytes.
    let long = "é".repeat(2_000_000);
    let draft = json!({ "from": long, "text": long });
    set("draft.TST-1.description", draft.clone()).unwrap();
    // One more is too many, in what is written and in what stood there.
    let longer = "x".repeat(2_000_001);
    for other in [
        json!({ "from": "", "text": longer }),
        json!({ "from": longer, "text": "x" }),
    ] {
        assert_eq!(
            invalid(set("draft.TST-1.description", other)),
            "What you began to write can be 2,000,000 characters at most. Put the rest in a \
             file and attach it."
        );
    }
    // The one that fits is still there.
    let kept = b.store.pref("draft.TST-1.description").unwrap();
    assert_eq!(kept, Some(draft));
    // A choice is no text of anybody's, and stays small.
    assert_eq!(
        invalid(set("list.height", json!("x".repeat(200 * 1024)))),
        "What is kept under one name can be 204.8 KB at most. Make it shorter."
    );
}

/// Nonlinear always writes JSON there. If one of them is broken all the same, the window
/// still opens, and is told which.
#[test]
fn what_cant_be_read_of_what_is_kept_is_left_out_and_named() {
    let b = Bench::quick();
    let set = |key: &str, value| keep(&b, key, value).unwrap();
    set("list", json!({ "by": "priority" }));
    set("theme", json!("dark"));
    set(
        "draft.TST-1.comment",
        json!({ "from": "", "text": "Begun" }),
    );
    set(
        "draft.TST-2.comment",
        json!({ "from": "", "text": "Begun too" }),
    );
    assert_eq!(basics(&b).unread, [""; 0]);
    let by_hand = rusqlite::Connection::open(b.dir.path().join("nonlinear.db")).unwrap();
    let broken = "UPDATE prefs SET value = 'no JSON' WHERE key IN ('list', 'draft.TST-2.comment')";
    assert_eq!(by_hand.execute(broken, []).unwrap(), 2);

    let all = basics(&b);
    assert_eq!(all.prefs.keys().collect::<Vec<_>>(), ["theme"]);
    assert_eq!(all.unread, ["list"]);
    assert_eq!(b.store.pref("list").unwrap(), None);
    // A draft may be somebody's words. So it is shown as it is, as the text of the draft.
    let said = |drafts: Vec<nonlinear_core::DraftView>| {
        let mut all: Vec<_> = drafts.into_iter().map(|one| (one.key, one.value)).collect();
        all.sort_by(|one, other| one.0.cmp(&other.0));
        all
    };
    let there = [
        (
            "draft.TST-1.comment".to_string(),
            json!({ "from": "", "text": "Begun" }),
        ),
        (
            "draft.TST-2.comment".to_string(),
            json!({ "from": "", "text": "no JSON" }),
        ),
    ];
    assert_eq!(said(b.store.drafts().unwrap()), there);
    let both = ["draft.TST-1.comment".into(), "draft.TST-2.comment".into()];
    assert_eq!(said(b.store.drafts_named(&both).unwrap()), there);

    // It can be chosen anew, and then nothing is wrong with it.
    set("list", json!({ "by": "status" }));
    assert_eq!(basics(&b).unread, [""; 0]);
    assert_eq!(basics(&b).prefs["list"], json!({ "by": "status" }));
    set("draft.TST-2.comment", json!(null));
    assert_eq!(b.store.drafts().unwrap().len(), 1);
}

#[test]
fn the_name_that_something_is_kept_under_shows_all_that_it_is() {
    let b = Bench::quick();
    let set = |key: &str, value| keep(&b, key, value);
    for key in [
        "list\nheight",
        "list\u{0}",
        "tab\there",
        "the\u{200f}me",
        "draft.TST-1.\u{202e}tnemmoc",
        "draft.TST-1.\u{2066}comment",
    ] {
        assert_eq!(
            invalid(set(key, json!({ "from": "", "text": "x" }))),
            "The name that something is kept under can’t have a line end in it, or a sign \
             that doesn’t show.",
            "{key:?}"
        );
    }
    // What is there under such a name from before can still be taken away.
    let by_hand = rusqlite::Connection::open(b.dir.path().join("nonlinear.db")).unwrap();
    let odd = "INSERT INTO prefs(key, value, updated_at) VALUES('odd' || char(10), '1', 0)";
    by_hand.execute(odd, []).unwrap();
    assert_eq!(basics(&b).prefs.len(), 1);
    set("odd\n", json!(null)).unwrap();
    assert_eq!(basics(&b).prefs.len(), 0);
}

#[test]
fn a_draft_is_a_text_with_what_stood_there_before_and_nothing_else() {
    let b = Bench::quick();
    let set = |key: &str, value| keep(&b, key, value);
    for other in [
        json!("Only a text"),
        json!(1),
        json!(["a", "b"]),
        json!({ "text": "Without what stood there" }),
        json!({ "from": "" }),
        json!({ "from": null, "text": "x" }),
        json!({ "from": "", "text": 1 }),
        json!({ "from": "", "text": "x", "more": true }),
        json!({ "from": "", "text": "x", "chosen": "yes" }),
        json!({ "from": "", "text": "x", "chosen": null }),
        json!({ "from": "", "text": "x", "chosen": 1, "more": true }),
    ] {
        assert_eq!(
            invalid(set("draft.TST-1.comment", other.clone())),
            "A draft is the text that somebody began to write, with the text that stood there \
             before.",
            "{other}"
        );
    }
    assert_eq!(b.store.drafts().unwrap().len(), 0);
    set("draft.TST-1.comment", json!({ "from": "", "text": "x" })).unwrap();
    set("draft.TST-1.comment", json!(null)).unwrap();
    // What was picked and not written also says when.
    let picked = json!({ "from": "", "text": "Codex", "chosen": 1_798_000_000_000_i64 });
    set("draft.crew.new account", picked.clone()).unwrap();
    assert_eq!(b.store.drafts().unwrap()[0].value, picked);
    // What the owner chose can have any form.
    set("list", json!(["a", 1, { "more": true }])).unwrap();
}

#[test]
fn there_can_be_two_thousand_drafts_and_no_more() {
    let b = Bench::quick();
    let set = |key: &str, value| keep(&b, key, value);
    let text = || json!({ "from": "", "text": "Begun" });
    let by_hand = rusqlite::Connection::open(b.dir.path().join("nonlinear.db")).unwrap();
    let many = "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1999)
                INSERT INTO prefs(key, value, updated_at)
                SELECT 'draft.TST-' || i || '.comment', '{\"from\":\"\",\"text\":\"Begun\"}', 0 FROM n";
    assert_eq!(by_hand.execute(many, []).unwrap(), 1999);
    set("draft.new.1", text()).unwrap();
    assert_eq!(
        invalid(set("draft.new.2", text())),
        "You’ve reached the limit of 2,000 drafts. Send or discard some drafts, then start this \
         one again."
    );
    // One that is there can still be gone on with, and a choice is no draft.
    set(
        "draft.new.1",
        json!({ "from": "", "text": "Begun, and more" }),
    )
    .unwrap();
    set("list", json!(1)).unwrap();
    // One less, and there is room for one.
    set("draft.TST-7.comment", json!(null)).unwrap();
    set("draft.new.2", text()).unwrap();
}

#[test]
fn what_the_owner_chose_has_a_limit() {
    let b = Bench::quick();
    let set = |key: &str, value| keep(&b, key, value);
    // Two bytes each.
    let (key, long) = ("é".repeat(100), "é".repeat(101));
    // With the two quotes around it.
    let text = |bytes: usize| json!("x".repeat(bytes - 2));
    set(&key, text(200 * 1024)).unwrap();
    assert_eq!(
        invalid(set(&long, json!(1))),
        "The name that something is kept under can be 200 bytes at most."
    );
    assert_eq!(
        invalid(set("a", text(200 * 1024 + 1))),
        "What is kept under one name can be 204.8 KB at most. Make it shorter."
    );
    assert_eq!(
        invalid(set(" ", json!(1))),
        "What is chosen needs a name to be kept under."
    );
    let prefs = basics(&b).prefs;
    assert_eq!(prefs.keys().collect::<Vec<_>>(), [&key]);
}
