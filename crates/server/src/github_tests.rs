use std::time::Duration;

use nonlinear_core::Ms;

use super::{DAY, HOUR, Limits, MINUTE, is_stale};
use crate::gh::Answer;

const NOW: Ms = 100 * DAY;

/// A refusal because too much was asked, with this header.
fn refusal(header: &str) -> Answer {
    let printed = format!("HTTP/2.0 429 Too Many Requests\r\n{header}\r\n\r\n");
    Answer::read(printed.as_bytes()).unwrap()
}

#[test]
fn a_wait_never_outlives_a_clock_that_was_set_back() {
    let mut limits = Limits::default();
    limits.refused(&refusal("Retry-After: 3600"), NOW);
    let until = NOW + 60 * MINUTE;
    assert_eq!(limits.until(NOW), Some(until));
    // A little back makes it a little longer, and it holds.
    assert_eq!(limits.until(NOW - MINUTE), Some(until));
    // The clock was wrong by days. Nobody would ask GitHub for as long as that.
    assert_eq!(limits.until(NOW - 3 * DAY), None);
    assert_eq!(limits.until(NOW), None, "it is forgotten");
    // The same for a counter that is used up.
    let used_up = "Date: Sun, 27 Dec 2026 01:00:00 GMT\r\nX-RateLimit-Remaining: 0\r\n\
                   X-RateLimit-Resource: core\r\nX-RateLimit-Reset: 1798333800";
    limits.note(&refusal(used_up), NOW);
    assert_eq!(limits.until(NOW), Some(NOW + 10 * MINUTE + 1000));
    assert_eq!(limits.until(NOW - 3 * DAY), None);
}

/// Its times go by when it was asked for. If the Mac slept since then, that is hours too early.
#[test]
fn an_answer_is_worth_something_only_right_after_it_was_asked_for() {
    let second = 1000;
    let is_stale = |passed, awake| is_stale(passed, awake, Duration::from_secs(30));
    assert!(!is_stale(1_000, second));
    assert!(!is_stale(29_000, 28 * second));
    // The Mac slept, also if that was short.
    assert!(is_stale(8 * HOUR, second));
    assert!(is_stale(6_000, second));
    // Nobody waits longer, whatever took so long.
    assert!(is_stale(31_000, 31 * second));
}

/// However odd what GitHub says is, and whatever the clocks say.
#[test]
fn no_time_goes_over_the_end() {
    let used_up = |date: &str| {
        let largest = i64::MAX;
        refusal(&format!(
            "Date: {date}\r\nX-RateLimit-Remaining: 0\r\nX-RateLimit-Resource: core\r\n\
             X-RateLimit-Reset: {largest}"
        ))
    };
    let mut limits = Limits::default();
    limits.note(&used_up("Thu, 01 Jan 1970 00:00:00 GMT"), NOW);
    assert_eq!(limits.until(NOW), Some(NOW + DAY));
    // Nobody waits for a time that can't be told, but nothing breaks either.
    let end = Ms::MAX - 5;
    let mut limits = Limits::default();
    limits.note(&used_up("Sun, 27 Dec 2026 01:00:00 GMT"), end);
    limits.refused(&refusal("Retry-After: 3600"), end);
    assert_eq!(limits.until(end), Some(Ms::MAX));
    let mut limits = Limits::default();
    limits.refused(&refusal("X-Nothing: 1"), end);
    assert_eq!(limits.until(end), Some(Ms::MAX));
}

#[test]
fn no_answer_can_ask_for_more_than_a_day() {
    for seconds in ["86401", "10000000", "9223372036854775807"] {
        let mut limits = Limits::default();
        limits.refused(&refusal(&format!("Retry-After: {seconds}")), NOW);
        assert_eq!(limits.until(NOW), Some(NOW + DAY), "{seconds}");
        assert_eq!(limits.until(NOW + DAY), None);
    }
}

fn unchanged(dir: &std::path::Path) -> super::GitHub {
    use std::fs;
    use std::os::unix::fs::PermissionsExt;

    let program = dir.join("answer");
    fs::write(&program, "#!/bin/sh\nprintf 'HTTP/2.0 304 Not Modified\\r\\nDate: Sun, 27 Dec 2026 01:00:00 GMT\\r\\n\\r\\n'\nexit 1\n").unwrap();
    fs::set_permissions(&program, fs::Permissions::from_mode(0o700)).unwrap();
    super::GitHub::new(
        super::Asking {
            gh: vec![program],
            ..Default::default()
        },
        None,
    )
}

#[tokio::test]
async fn an_unchanged_answer_still_gives_the_time_on_github() {
    use crate::door::{App, Settings};
    use nonlinear_core::testing::Bench;
    use std::sync::Arc;

    let b = Bench::quick();
    let github = unchanged(b.dir.path());
    let app = App::new(Arc::new(b.store), 0, Settings::default()).unwrap();
    let question = super::Question::look("somebody/something", None, None).unwrap();
    let (answer, _) = github.ask(&app, &question).await.unwrap();
    assert_eq!(answer.status, 304);
    assert_eq!(super::date_of(&answer), Some(1_798_333_200_000));
}

#[tokio::test]
async fn setting_the_clock_during_or_after_a_question_keeps_the_time_of_the_exchange() {
    use crate::door::{App, Settings};
    use nonlinear_core::testing::TestClock;
    use nonlinear_core::{Clock, Home, RepoSeen, Store, go_back};
    use std::sync::Arc;
    use tempfile::TempDir;

    let date = 1_798_333_200_000;
    let mut marks = Vec::new();
    let program = TempDir::new().unwrap();
    let github = unchanged(program.path());
    for (during, jump) in [(true, -HOUR), (true, HOUR), (false, -HOUR), (false, HOUR)] {
        let dir = TempDir::new().unwrap();
        let data = dir.path().join("data");
        let clock = Arc::new(TestClock::new());
        clock.set(date - jump);
        let open = || Store::open(Home::open(&data).unwrap(), clock.clone()).unwrap();
        let store = Arc::new(open());
        store.start_worked().unwrap();
        let backup = store.back_up().unwrap();
        let app = App::new(store, 0, Settings::default()).unwrap();
        let question = super::Question::look("somebody/something", None, None).unwrap();
        let read = github.ask(&app, &question);
        // Poll the question first. While it waits for the program, change the clock.
        let change = async {
            clock.advance(1000);
            if during {
                clock.set(clock.now() + jump);
            }
        };
        let (answer, ()) = tokio::join!(biased; read, change);
        if !during {
            clock.set(clock.now() + jump);
        }
        clock.advance(2000);
        let (page, at) = answer.unwrap();
        assert_eq!(page.status, 304, "during {during}, jump {jump}");
        let repo = RepoSeen {
            linked_as: "somebody/something".into(),
            answered_at: super::date_of(&page).unwrap(),
            ahead: Some(at - date - 1000),
            last_look: None,
            whole: false,
            facts: None,
        };
        app.store.saw_pulls(&repo, &[]).unwrap();
        clock.advance(5 * MINUTE);
        let ready = app.store.get_ready_to_go_back(&backup.dir).unwrap();
        drop(app);
        go_back(ready, Home::open(&data).unwrap()).unwrap();
        let store = open();
        store.start_worked().unwrap();
        store.after_going_back().unwrap();
        let sql = "SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'pulls.github'";
        marks.push(
            store
                .read(|c| Ok(c.query_row(sql, [], |r| r.get::<_, Ms>(0))?))
                .unwrap(),
        );
    }
    // GitHub gives whole seconds. Include the time the question and the save took.
    assert_eq!(marks, [date + 1000 + 3000 + 5 * MINUTE; 4]);
}

#[test]
fn the_smallest_live_allowance_counts_and_our_share_can_run_out_first() {
    let github = super::GitHub::new(super::Asking::default(), None);
    let known = super::Known::default();
    let look = |left: u32, seconds: i64, cost: u32| {
        let header = format!(
            "Date: Sun, 27 Dec 2026 01:00:00 GMT\r\nX-RateLimit-Reset: {}",
            1_798_333_200 + seconds
        );
        let body =
            serde_json::json!({"data":{"rateLimit":{"remaining":left,"cost":cost,"limit":5000}}});
        let mut limits = super::lock(&github.limits);
        limits.spent(&refusal(&header), &body, NOW);
        limits.until(NOW)
    };
    assert_eq!(look(2_000, 100, 1), None);
    assert_eq!(github.pause_of(&known), Duration::from_secs(60));
    assert_eq!(look(1_999, 100, 1), None);
    assert_eq!(look(3_000, 200, 1), None);
    assert_eq!(github.pause_of(&known), Duration::from_secs(300));
    assert_eq!(look(499, 100, 1), Some(NOW + 101_000));
    assert_eq!(super::lock(&github.limits).until(NOW + 101_000), None);
    assert_eq!(github.pause_of(&known), Duration::from_secs(60));
    assert!(look(2_500, 200, 1_500).is_some());
}

#[test]
fn worktrees_need_every_page_including_open_requests_without_an_issue() {
    use super::{GitHub, Seen, Went, lock, look};
    use nonlinear_core::WorkClone;
    use serde_json::json;

    let github = GitHub::new(Default::default(), None);
    github.went.send_replace(Went::Fine);
    let mut copy = WorkClone {
        repo: "a/b".into(),
        github_id: 17,
        folder: "/work".into(),
        quiet_hours: None,
        busy: vec![],
        drafts: Default::default(),
        extra: vec![],
        pulls: vec![],
    };
    let see = |id: i64, next: bool, missing: bool, into_main: bool| {
        let at = "2026-12-27T01:00:00Z";
        let mut open = json!({
            "number":7,"title":"A change","body":"","state":"OPEN","isDraft":true,
            "createdAt":at,"updatedAt":at,"headRefName":"work","headRefOid":"a".repeat(40),
            "baseRefName":"main","headRepository":{"nameWithOwner":"a/b"},"isCrossRepository":false
        });
        if missing {
            open["headRefName"] = json!(null);
        }
        let mut side = open.clone();
        side["number"] = json!(9);
        side["state"] = json!("MERGED");
        side["headRefName"] = json!("side");
        side["baseRefName"] = json!("experiment");
        side["closedAt"] = json!(at);
        side["mergedAt"] = json!(at);
        side["mergeCommit"] = json!({"oid":"f".repeat(40),"parents":{"totalCount":2}});
        let mut closed = vec![side];
        if into_main {
            let mut final_pull = closed[0].clone();
            final_pull["number"] = json!(10);
            final_pull["headRefName"] = json!("experiment");
            final_pull["headRefOid"] = json!("f".repeat(40));
            final_pull["baseRefName"] = json!("main");
            final_pull["mergeCommit"] = json!({"oid":"d".repeat(40),"parents":{"totalCount":1}});
            closed.push(final_pull);
        }
        let mut fork = open.clone();
        fork["number"] = json!(8);
        fork["isCrossRepository"] = json!(true);
        fork["headRepository"] = json!({"nameWithOwner":"c/b"});
        let mut all = lock(&github.repos);
        let known = all.entry("a/b".into()).or_default();
        let nodes = if next || missing {
            vec![open, fork]
        } else {
            vec![]
        };
        let reply = json!({"data":{"repository":{
            "databaseId":id,"nameWithOwner":"a/b","isPrivate":false,"defaultBranchRef":{"name":"main","target":{"oid":"d".repeat(40)}},
            "open":{"nodes":nodes,"pageInfo":{"hasNextPage":next,"endCursor":"more"}},
            "closed":{"nodes":closed,"pageInfo":{"hasNextPage":false}}
        }}});
        let page = look::read(&reply, None, known.open.as_deref(), None).unwrap();
        known.saw(
            Seen {
                work: page.work,
                name: page.repo.name,
                refreshed: false,
                through: None,
                started_at: None,
                open: page.open,
                closed: page.closed,
                since: None,
                quiet: false,
                left_out: page.odd > 0,
            },
            NOW,
            NOW,
        );
    };
    see(17, true, false, false);
    assert!(github.work_for(&copy, NOW).is_none());
    see(17, false, false, false);
    let (pass, until) = github.work_for(&copy, NOW).unwrap();
    assert_eq!(until, NOW + 5 * MINUTE);
    assert!(
        matches!(&pass.pulls[..], [pull,side] if pull.branch == "work" && pull.open && pull.issue.is_none() && side.squash.is_none())
    );
    // An older number or its name alone is never evidence of a merge.
    let mut old = pass.pulls[0].clone();
    old.open = false;
    let mut answer =
        json!({"merged":true,"number":7,"repo":17,"source":17,"branch":"work","head":old.commit});
    answer["default_branch"] = json!("main");
    answer["base_ref"] = json!("experiment");
    assert!(!super::confirmed_merge(&answer, 17, &old));
    answer["base_ref"] = json!("main");
    assert!(super::confirmed_merge(&answer, 17, &old));
    answer["head"] = json!("b".repeat(40));
    assert!(!super::confirmed_merge(&answer, 17, &old));
    answer["head"] = json!(old.commit);
    answer["source"] = json!(18);
    assert!(!super::confirmed_merge(&answer, 17, &old));
    assert!(github.work_for(&copy, NOW + 5 * MINUTE + 1).is_none());
    copy.github_id = 18;
    assert!(github.work_for(&copy, NOW).is_none());
    see(17, true, false, false);
    see(18, false, false, false);
    assert!(github.work_for(&copy, NOW).is_none());
    see(18, false, true, false);
    assert!(github.work_for(&copy, NOW).is_none());
    see(18, false, false, false);
    assert_eq!(github.work_for(&copy, NOW).unwrap().0.pulls.len(), 1);
    see(18, false, false, true);
    let (pass, _) = github.work_for(&copy, NOW).unwrap();
    let side = &pass.pulls[0];
    assert_eq!(side.branch, "side");
    assert_eq!(side.in_default, Some("d".repeat(40)));
    assert_eq!(side.squash, None);
    assert_eq!(pass.pulls[1].squash, Some("d".repeat(40)));
}
