//! What the screens of the window read beside the rows: what each call answers, what is
//! never in it, and that whoever holds an answer hears when it is another.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::time::{Duration, Instant};

use common::asked::lines_after;
use common::{DAY, MINUTE, create, new_issue, newest_event};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    Change, ClaimView, CopyKind, CoreError, CrewView, Ctx, Edit, Field, HistoryBy, Part, QUIET,
    QUIET_UNSEEN, Rows, Sign, SignOn, Spent, TrashKind, What,
};
use serde_json::json;

fn claim_of(b: &Bench, id: &str) -> ClaimView {
    let page = b.store.rows(Rows::These(vec![id.into()])).unwrap();
    let row = page.rows.into_iter().next().unwrap();
    let claim = row.claim.unwrap();
    assert_eq!(Some(&claim), b.store.view_issue(id).unwrap().claim.as_ref());
    claim
}

fn crew(b: &Bench, name: &str) -> CrewView {
    let basics = b.store.basics(CopyKind::Test).unwrap();
    let found = basics.crew.into_iter().find(|one| one.name == name);
    found.unwrap()
}

/// A crew member that asks from no session.
fn no_session(agent: &Agent) -> Ctx {
    Ctx {
        session: None,
        ..agent.ctx()
    }
}

/// Signing on in its own folder, with hooks.
fn hooked(b: &Bench, agent: &Agent) -> SignOn {
    SignOn {
        program: "test".into(),
        folder: b.dir.path().join(format!("crew-{}", agent.id)),
        worktree: None,
        external_id: None,
        hooked: true,
        wrapped: false,
        take_over: false,
    }
}

/// A crew member whose program has no hooks and no wrapper, so that only its commands show
/// that it is there.
fn only_by_commands(b: &Bench, agent: &Agent) -> Agent {
    b.store.sign_off(&agent.ctx()).unwrap();
    let on = SignOn {
        hooked: false,
        ..hooked(b, agent)
    };
    let session = b.store.sign_on(&no_session(agent), on).unwrap();
    Agent {
        session,
        ..agent.clone()
    }
}

// ---- A claim ----

/// The page says for how long an agent may be quiet, and that isn't the same for all.
#[test]
fn a_claim_says_when_it_ends_by_itself() {
    let b = Bench::quick();
    let (a, c) = (b.agent("agent-a", "one"), b.agent("agent-c", "one"));
    let c = only_by_commands(&b, &c);
    let (seen, unseen) = (b.issue("One"), b.issue("Two"));
    b.store.claim(&a.ctx(), &seen, false, &[]).unwrap();
    b.store.claim(&c.ctx(), &unseen, false, &[]).unwrap();
    let lasts = |id: &str| {
        let claim = claim_of(&b, id);
        claim.ends_at - claim.last_heard
    };
    assert_eq!(lasts(&seen), QUIET);
    assert_eq!(lasts(&unseen), QUIET_UNSEEN);

    // Each sign moves it on.
    let first = claim_of(&b, &seen).ends_at;
    b.pass(10 * MINUTE);
    assert_eq!(claim_of(&b, &seen).ends_at, first);
    b.store.heard(&a.session, Sign::Command).unwrap();
    assert_eq!(claim_of(&b, &seen).ends_at, first + 10 * MINUTE);

    // And at that time it is over.
    let ends = claim_of(&b, &seen).ends_at;
    b.pass(ends - b.store.now());
    assert_eq!(claim_of(&b, &seen).ends_at, ends);
    b.pass(MINUTE);
    let page = b.store.rows(Rows::These(vec![seen])).unwrap();
    assert_eq!(page.rows[0].claim, None);
}

// ---- The crew ----

/// "Give it to…" offers those who can take it, by the rule that the core refuses by.
#[test]
fn the_crew_says_who_is_on_shift() {
    let b = Bench::quick();
    let (a, c) = (b.agent("agent-a", "one"), b.agent("agent-c", "one"));
    let id = b.issue("An issue");
    let gives = |to: &Agent| b.store.end_claim(&owner_ctx(), &id, Some(to.id));
    let told = |change: &dyn Fn()| {
        let at = newest_event(&b);
        change();
        b.store.changes_since(at).unwrap().parts
    };
    assert!(crew(&b, "agent-a").on_shift && crew(&b, "agent-c").on_shift);

    // Signed off.
    let parts = told(&|| b.store.sign_off(&c.ctx()).unwrap());
    assert!(parts.contains(&Part::Crew), "{parts:?}");
    assert!(!crew(&b, "agent-c").on_shift);
    assert_eq!(
        gives(&c).unwrap_err().to_string(),
        format!("\"agent-c\" isn't on shift, so {id} can't go there now.")
    );

    // A session that started by itself counts only while it has something.
    let c = b.unseen(&c);
    assert!(!crew(&b, "agent-c").on_shift);
    gives(&c).unwrap_err();
    let other = b.issue("Another");
    let parts = told(&|| drop(b.store.claim(&c.ctx(), &other, false, &[]).unwrap()));
    assert!(parts.contains(&Part::Crew), "{parts:?}");
    assert!(crew(&b, "agent-c").on_shift);
    let parts = told(&|| gives(&c).unwrap());
    assert!(parts.contains(&Part::Crew), "{parts:?}");

    // Not heard from for too long. That goes by the clock alone, and no event tells it.
    assert!(crew(&b, "agent-a").on_shift);
    b.pass(QUIET + MINUTE);
    assert!(!crew(&b, "agent-a").on_shift);
    gives(&a).unwrap_err();
    // While the Mac slept, nobody could be heard from. So that time doesn't count.
    let c = Agent {
        session: b.store.sign_on(&no_session(&c), hooked(&b, &c)).unwrap(),
        ..c
    };
    assert!(crew(&b, "agent-c").on_shift);
    b.sleep(QUIET + MINUTE);
    assert!(crew(&b, "agent-c").on_shift);
    drop(c);
}

// ---- The history ----

/// The filter of the history has to hold for the lines that aren't loaded yet too.
#[test]
fn the_history_gives_the_lines_of_whoever_is_wanted() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let at = newest_event(&b);
    let id = b.issue("An issue");
    for round in 0..3 {
        b.store.comment(&owner_ctx(), &id, "Mine.").unwrap();
        b.store.comment(&a.ctx(), &id, "Theirs.").unwrap();
        // Nonlinear's own.
        b.store.system_notice(&format!("Notice {round}.")).unwrap();
    }
    let all = lines_after(&b, at);
    let by = |whose, issue: Option<&str>, before, limit| {
        let lines = b.store.history_by(issue, before, limit, whose).unwrap();
        let after = lines.into_iter().filter(|line| line.event > at);
        after.map(|line| line.event).collect::<Vec<i64>>()
    };
    let events = |who: &dyn Fn(&str) -> bool| {
        let theirs = all.iter().rev().filter(|line| who(&line.by));
        theirs.map(|line| line.event).collect::<Vec<i64>>()
    };
    let (owners, agents) = (events(&|by| by == "owner"), events(&|by| by == "agent-a"));
    assert_eq!((owners.len(), agents.len()), (4, 3));
    assert_eq!(by(HistoryBy::Everyone, None, None, 1000), events(&|_| true));
    assert_eq!(by(HistoryBy::Owner, None, None, 1000), owners);
    assert_eq!(by(HistoryBy::Agents, None, None, 1000), agents);
    // As many as were asked for, of those that are wanted, and on from where it stopped.
    assert_eq!(by(HistoryBy::Agents, None, None, 2), agents[..2]);
    assert_eq!(by(HistoryBy::Agents, None, Some(agents[1]), 2), agents[2..]);
    // Of one issue too.
    assert_eq!(by(HistoryBy::Agents, Some(&id), None, 1000), agents);
    assert_eq!(by(HistoryBy::Owner, Some(&id), None, 1000), owners);
    // Somebody who is retired was an agent all the same.
    let retired = a.id.to_string();
    b.store
        .trash(&owner_ctx(), TrashKind::Crew, &retired)
        .unwrap();
    assert_eq!(by(HistoryBy::Agents, Some(&id), None, 1000), agents);
    // What everybody gets without saying whose is the same as before.
    let plain = b.store.history(None, None, 1000).unwrap();
    assert_eq!(
        plain,
        b.store
            .history_by(None, None, 1000, HistoryBy::Everyone)
            .unwrap()
    );
}

// ---- Likely duplicates ----

fn alike(b: &Bench, title: &str, parent: Option<&str>) -> Vec<String> {
    let rows = b.store.alike("TST", title, parent).unwrap();
    rows.into_iter().map(|row| row.id).collect()
}

/// The issues that filing this title is refused for.
fn refused_for(b: &Bench, title: &str) -> Vec<String> {
    match b.store.create_issue(&owner_ctx(), new_issue(title), false) {
        Err(CoreError::StandDown { detail, .. }) => {
            let issues = detail["issues"].as_array().unwrap().iter();
            issues
                .map(|one| one["id"].as_str().unwrap().into())
                .collect()
        }
        other => panic!("it was not refused: {other:?}"),
    }
}

/// While a title is typed, the window shows what `create` would refuse it for.
#[test]
fn what_is_alike_is_what_a_new_issue_would_be_refused_for() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Others").unwrap();
    let close = b.issue("Fix the login page");
    let closest = b.issue("Fix the login page on phones");
    let far = b.issue("Paint the fence");
    let mut theirs = new_issue("Fix the login page on phones");
    theirs.team = Some("OTH".into());
    let theirs = create(&b, theirs);

    let found = alike(&b, "Fix the login page on phones", None);
    assert_eq!(found, [closest.clone(), close.clone()]);
    assert_eq!(found, refused_for(&b, "Fix the login page on phones"));
    assert!(!found.contains(&far) && !found.contains(&theirs));
    // Nothing is refused here, and nothing is saved.
    let at = newest_event(&b);
    assert_eq!(alike(&b, "Fix the login page", None).len(), 2);
    assert_eq!(newest_event(&b), at);
    // The rows are whole ones.
    let rows = b.store.alike("TST", "Fix the login page", None).unwrap();
    let these = Rows::These(rows.iter().map(|row| row.id.clone()).collect());
    let mut same = b.store.rows(these).unwrap().rows;
    same.sort_by_key(|row| rows.iter().position(|one| one.id == row.id));
    assert_eq!(rows, same);

    // A part of the work is often named after the whole.
    assert_eq!(
        alike(&b, "Fix the login page", Some(&close)),
        [closest.clone()]
    );
    // Nothing to go by yet, and nothing that is like anything.
    for title in ["", "  ", "\u{200b}", "Water the plants"] {
        assert_eq!(alike(&b, title, None), [""; 0], "{title:?}");
    }
    // In another team it is other work.
    let rows = b
        .store
        .alike("OTH", "Fix the login page on phones", None)
        .unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].id, theirs);

    // What can't be looked up says so.
    let no_team = b.store.alike("NOPE", "Fix it", None).unwrap_err();
    assert!(matches!(no_team, CoreError::NotFound(_)), "{no_team:?}");
    let no_parent = b.store.alike("TST", "Fix it", Some("TST-99")).unwrap_err();
    assert!(matches!(no_parent, CoreError::NotFound(_)), "{no_parent:?}");
    let long = "word ".repeat(1000);
    let too_long = b.store.alike("TST", &long, None).unwrap_err();
    assert!(matches!(too_long, CoreError::Invalid(_)), "{too_long:?}");
}

/// Nothing of the trash is in it, and whoever holds the list hears when it is another.
#[test]
fn what_is_alike_leaves_out_the_trash_and_is_told_when_it_changes() {
    let b = Bench::quick();
    let title = "Fix the login page";
    let first = b.issue(title);
    let now = || alike(&b, title, None);
    // Each change that makes it another list names the issue that came or went.
    let told = |change: &dyn Fn()| {
        let (before, at) = (now(), newest_event(&b));
        change();
        let (after, changes) = (now(), b.store.changes_since(at).unwrap());
        assert_ne!(before, after);
        for id in before.iter().chain(&after) {
            let stayed = before.contains(id) && after.contains(id);
            assert!(stayed || changes.issues.contains(id), "{id}: {changes:?}");
        }
        after
    };
    let second = std::cell::RefCell::new(String::new());
    assert_eq!(
        told(&|| *second.borrow_mut() = b.issue(title)).len(),
        2,
        "a new one"
    );
    let second = second.into_inner();
    let trash = |id: &str| b.store.trash(&owner_ctx(), TrashKind::Issue, id).unwrap();
    assert_eq!(told(&|| trash(&second)), [first.clone()], "the trash");
    let put_back = || b.store.put_back(&owner_ctx(), TrashKind::Issue, &second);
    told(&|| put_back().unwrap());
    let retitle = |id: &str, from: &str, to: &str| {
        let what = What::Issue(id.into());
        let change = Change {
            field: Field::Title,
            from: json!(from),
            to: json!(to),
        };
        let edit = Edit {
            what,
            changes: vec![change],
        };
        b.store.edit(&owner_ctx(), &[edit]).unwrap();
    };
    let after = told(&|| retitle(&second, title, "Paint the fence"));
    assert_eq!(after, [first.clone()], "another title");
    // Finished long ago, it may well be wanted again.
    b.store.set_status(&owner_ctx(), &first, "done").unwrap();
    assert_eq!(now(), [first.clone()]);
    b.pass(31 * DAY);
    assert_eq!(now(), [""; 0]);
    // A whole team in the trash.
    let third = b.issue(title);
    assert_eq!(now(), [third]);
    b.store.trash(&owner_ctx(), TrashKind::Team, "TST").unwrap();
    let gone = b.store.alike("TST", title, None).unwrap_err();
    assert!(matches!(gone, CoreError::NotFound(_)), "{gone:?}");
}

/// Asked half a second after each letter, so it has to be quick, and small.
#[test]
fn what_is_alike_is_small_and_quick_among_a_thousand_issues() {
    let b = Bench::quick();
    // Half of them share words with what is typed, and some share all of them.
    for n in 0..1000 {
        let title = match n % 10 {
            0 => format!("Fix the login page for case {n}"),
            1..5 => format!("Fix the page of report {n}"),
            _ => format!("Something else, number {n}"),
        };
        b.issue(&title);
    }
    b.issue("Fix the login page");
    let limit = Duration::from_millis(if cfg!(debug_assertions) { 500 } else { 50 });
    // The best of a few, because whatever else this computer does takes time too.
    let took = (0..5).map(|_| {
        let since = Instant::now();
        let rows = b.store.alike("TST", "Fix the login page", None).unwrap();
        let took = since.elapsed();
        assert_eq!(rows.len(), 10, "ten at most");
        let size = serde_json::to_string(&rows).unwrap().len();
        assert!(size < 10_000, "{size} bytes");
        took
    });
    let took: Vec<Duration> = took.collect();
    assert!(took.iter().min().unwrap() < &limit, "{took:?}");
}

// ---- Time spent ----

#[test]
fn time_spent_is_the_time_of_the_claims_to_work_and_says_whether_it_grows() {
    let b = Bench::quick();
    let (a, c) = (b.agent("agent-a", "one"), b.agent("agent-c", "two"));
    let mut new = new_issue("An issue");
    new.kind = Some("feature".into());
    let id = create(&b, new);
    let spent = || b.store.spent(&id).unwrap();
    let is = |ms, counting| Spent { ms, counting };
    assert_eq!(spent(), is(0, false));
    b.store.claim(&a.ctx(), &id, false, &[]).unwrap();
    b.pass(10 * MINUTE);
    assert_eq!(spent(), is(10 * MINUTE, true));
    assert_eq!(spent().ms, b.store.time_spent(&id).unwrap());
    // Whoever holds it hears when somebody starts or stops, by the issue.
    let at = newest_event(&b);
    b.store.done(&a.ctx(), &id, "It works.").unwrap();
    assert_eq!(b.store.changes_since(at).unwrap().issues, [id.clone()]);
    assert_eq!(spent(), is(10 * MINUTE, false));
    // A check is no work on it.
    let at = newest_event(&b);
    b.store.claim(&c.ctx(), &id, false, &[]).unwrap();
    assert_eq!(b.store.changes_since(at).unwrap().issues, [id.clone()]);
    b.pass(5 * MINUTE);
    assert_eq!(spent(), is(10 * MINUTE, false));

    // Not of one in the trash, and not of one that never was.
    b.store.end_claim(&owner_ctx(), &id, None).unwrap();
    b.store.trash(&owner_ctx(), TrashKind::Issue, &id).unwrap();
    assert_eq!(
        b.store.spent(&id).unwrap_err().to_string(),
        format!("{id} is in the trash.")
    );
    let unknown = b.store.spent("TST-99").unwrap_err();
    assert!(matches!(unknown, CoreError::NotFound(_)), "{unknown:?}");
}
