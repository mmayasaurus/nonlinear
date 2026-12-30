//! What was done: each number with the issues behind it.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::asked::{lines_after, undo, undo_anyway};
use common::bin::{put_back, trash};
use common::edits::{change, new_project, set};
use common::{DAY, MINUTE, create, new_issue, newest_event, question};
use jiff::civil::DateTime;
use jiff::tz::TimeZone;
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    Behind, Change, Clock, CoreError, Edit, Field, Ms, TrashKind, What, WorkStats,
};
use serde_json::json;

const HOUR: Ms = 60 * MINUTE;
const NEW_YORK: &str = "America/New_York";

fn zone(name: &str) -> TimeZone {
    TimeZone::get(name).unwrap()
}

/// A moment by the clock on the wall in New York, such as `2024-03-10T09:00`.
fn wall(at: &str) -> Ms {
    let at: DateTime = at.parse().unwrap();
    let at = at.to_zoned_datetime(zone(NEW_YORK)).unwrap();
    at.timestamp().as_millisecond()
}

/// The clock goes on to this moment, and that isn't time in which anybody was at work.
fn go_to(b: &Bench, at: &str) {
    let by = wall(at) - b.clock.now();
    assert!(by >= 0, "{at} is over");
    b.clock.advance(by);
    b.store.tick().unwrap();
}

fn stats_from(b: &Bench, from: Ms) -> WorkStats {
    let to = b.clock.now();
    b.store
        .work_stats_in(&zone(NEW_YORK), from, to, None)
        .unwrap()
}

/// From the beginning until now.
fn stats(b: &Bench) -> WorkStats {
    stats_from(b, 0)
}

#[test]
fn more_days_than_any_calendar_has_are_all_of_them() {
    let b = Bench::new();
    for days in [10_000_000, u32::MAX] {
        assert_eq!(b.store.last_days_in(&zone(NEW_YORK), days), 0, "{days}");
    }
}

fn ids(behind: &Behind) -> Vec<&str> {
    behind.issues.iter().map(String::as_str).collect()
}

/// A number whose issues are these, each counted once.
#[track_caller]
fn just(behind: &Behind, issues: &[&str]) {
    assert_eq!(ids(behind), issues);
    assert_eq!(behind.count, i64::try_from(issues.len()).unwrap());
}

fn status(b: &Bench, id: &str, kind: &str) -> i64 {
    let at = newest_event(b);
    b.store.set_status(&owner_ctx(), id, kind).unwrap();
    let lines = lines_after(b, at);
    let line = lines.iter().find(|line| line.what == "issue.status");
    line.unwrap().event
}

fn claim(b: &Bench, agent: &Agent, id: &str) {
    b.store.claim(&agent.ctx(), id, false, &[]).unwrap();
}

/// Says that it is done. Work of a feature then waits for a check.
fn done(b: &Bench, agent: &Agent, id: &str) {
    b.store.done(&agent.ctx(), id, "All of it.").unwrap();
}

fn check(b: &Bench, agent: &Agent, id: &str, pass: bool) {
    b.store.check(&agent.ctx(), id, pass, "I looked.").unwrap();
}

/// Two agents that may check each other's work.
fn two(b: &Bench) -> (Agent, Agent) {
    (b.agent("agent-a", "one"), b.agent("agent-b", "two"))
}

fn of<'a>(stats: &'a WorkStats, name: &str) -> &'a nonlinear_core::AgentStats {
    let mut agents = stats.agents.iter();
    agents.find(|one| one.agent.name == name).unwrap()
}

// ---- Days ----

#[test]
fn a_day_begins_at_midnight_where_the_owner_is() {
    let b = Bench::quick();
    go_to(&b, "2024-01-15T23:59:59.999");
    let late = b.issue("late");
    status(&b, &late, "done");
    b.clock.advance(1);
    let early = b.issue("early");
    status(&b, &early, "done");

    let all = stats(&b);
    let days: Vec<&str> = all.days.iter().map(|day| &*day.day).collect();
    assert_eq!(days, ["2024-01-15", "2024-01-16"]);
    just(&all.days[0].finished, &[&late]);
    just(&all.days[1].finished, &[&early]);
    just(&all.days[1].opened, &[&early]);
    // The same moments are one day somewhere else.
    let to = b.clock.now();
    let london = b.store.work_stats_in(&zone("Europe/London"), 0, to, None);
    let london = london.unwrap().days;
    assert_eq!(london.len(), 1);
    just(&london[0].finished, &[&late, &early]);
}

#[test]
fn when_the_clocks_are_changed_no_day_is_lost_or_counted_twice() {
    for (before, day, after, hours) in [
        ("2024-03-09", "2024-03-10", "2024-03-11", 23),
        ("2024-11-02", "2024-11-03", "2024-11-04", 25),
    ] {
        let b = Bench::quick();
        let made = |at: String| {
            go_to(&b, &at);
            let id = b.issue("one");
            status(&b, &id, "done");
            id
        };
        let first = made(format!("{before}T23:30"));
        let second = made(format!("{day}T00:30"));
        let third = made(format!("{day}T23:30"));
        let fourth = made(format!("{after}T00:30"));
        let long = wall(&format!("{after}T00:00")) - wall(&format!("{day}T00:00"));
        assert_eq!(long, hours * HOUR);

        let days = stats(&b).days;
        let got: Vec<(&str, Vec<&str>)> = days
            .iter()
            .map(|one| (&*one.day, ids(&one.finished)))
            .collect();
        assert_eq!(
            got,
            [
                (before, vec![&*first]),
                (day, vec![&second, &third]),
                (after, vec![&fourth])
            ]
        );
    }
}

#[test]
fn the_last_days_begin_at_midnight_also_over_a_change_of_the_clocks() {
    let b = Bench::quick();
    go_to(&b, "2024-03-12T15:00");
    let begins = |days| b.store.last_days_in(&zone(NEW_YORK), days);
    assert_eq!(begins(1), wall("2024-03-12T00:00"));
    assert_eq!(begins(7), wall("2024-03-06T00:00"));
    let days = stats_from(&b, begins(7)).days;
    assert_eq!(days.len(), 7);
    assert_eq!((&*days[0].day, &*days[6].day), ("2024-03-06", "2024-03-12"));
    // Nothing happened, and every day says so.
    assert!(
        days.iter()
            .all(|day| day.finished.count == 0 && day.opened.count == 0)
    );
}

#[test]
fn a_number_says_from_when_to_when_it_counts() {
    let b = Bench::quick();
    go_to(&b, "2024-01-10T10:00");
    let old = b.issue("old");
    status(&b, &old, "done");
    go_to(&b, "2024-01-12T10:00");
    let new = b.issue("new");
    status(&b, &new, "done");
    go_to(&b, "2024-01-13T10:00");

    let from = wall("2024-01-12T10:00");
    let some = stats_from(&b, from);
    assert_eq!((some.from, some.to), (from, b.clock.now()));
    just(&some.finished, &[&new]);
    just(&some.opened, &[&new]);
    just(&stats_from(&b, from + 1).finished, &[]);
    // Up to a moment, and not with it, so that two spans beside each other count it once.
    let zone = zone(NEW_YORK);
    let until = b.store.work_stats_in(&zone, 0, from, None).unwrap();
    just(&until.finished, &[&old]);
    // What is still to come isn't there yet.
    let ahead = b
        .store
        .work_stats_in(&zone, 0, b.clock.now() + 9 * DAY, None);
    let ahead = ahead.unwrap();
    assert_eq!(ahead.to, b.clock.now());
    assert_eq!(ahead.days.last().unwrap().day, "2024-01-13");
    assert_eq!(ahead.from, wall("2024-01-10T00:00"), "the first day of all");
    just(&ahead.finished, &[&old, &new]);

    let nothing = b.store.work_stats_in(&zone, from, from, None);
    assert!(matches!(nothing, Err(CoreError::Invalid(_))), "{nothing:?}");
}

#[test]
fn with_nothing_there_every_number_is_nothing() {
    let b = Bench::quick();
    let none = stats(&b);
    assert_eq!(none.days.len(), 1);
    assert_eq!((none.finished.count, none.opened.count), (0, 0));
    assert_eq!((none.waited, none.took), (None, None));
    assert_eq!(none.stuck.longest, None);
    assert!(none.agents.is_empty() && none.projects.is_empty());
    // By the Mac's own zone it is no different.
    let own = b.store.work_stats(0, b.clock.now(), Some("TST")).unwrap();
    assert_eq!(own.days.len(), 1);
}

// ---- Finished and new ----

#[test]
fn a_done_that_was_taken_back_doesnt_count_until_it_is_there_again() {
    let b = Bench::quick();
    go_to(&b, "2024-01-10T10:00");
    let id = b.issue("one");
    go_to(&b, "2024-01-11T10:00");
    let event = status(&b, &id, "done");
    just(&stats(&b).finished, &[&id]);

    go_to(&b, "2024-01-12T10:00");
    let back = undo(&b, event).unwrap();
    let after = stats(&b);
    just(&after.finished, &[]);
    assert!(after.days.iter().all(|day| day.finished.count == 0));
    assert_eq!((after.open_before, after.open_after), (0, 1));

    // That is taken back in turn: it was finished on the day that it was.
    undo(&b, back.events[0]).unwrap();
    let again = stats(&b);
    just(&again.finished, &[&id]);
    just(&again.days[1].finished, &[&id]);
    assert_eq!(again.open_after, 0);
}

#[test]
fn one_that_was_opened_again_counts_once_and_on_the_day_it_stayed_done() {
    let b = Bench::quick();
    go_to(&b, "2024-01-10T10:00");
    let id = b.issue("one");
    status(&b, &id, "done");
    go_to(&b, "2024-01-11T10:00");
    status(&b, &id, "todo");
    just(&stats(&b).finished, &[]);
    go_to(&b, "2024-01-12T10:00");
    status(&b, &id, "done");
    let all = stats(&b);
    just(&all.finished, &[&id]);
    let counts: Vec<i64> = all.days.iter().map(|day| day.finished.count).collect();
    assert_eq!(counts, [0, 0, 1]);
}

#[test]
fn one_that_goes_on_to_another_done_was_finished_when_it_first_got_there() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let released = (b.store)
        .add_status(&owner_ctx(), "TST", "Released", "done")
        .unwrap();
    go_to(&b, "2024-01-15T10:00");
    let id = b.issue("one");
    claim(&b, &a, &id);
    b.pass(HOUR);
    status(&b, &id, "done");
    let done: i64 = {
        let sql = "SELECT status_id FROM issues";
        let id = b.store.read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?));
        id.unwrap()
    };
    go_to(&b, "2024-01-20T10:00");
    let events = set(&b, &id, Field::Status, json!(done), json!(released)).unwrap();
    let finished_on = |all: &WorkStats| -> Vec<String> {
        let days = all.days.iter().filter(|day| day.finished.count > 0);
        days.map(|day| day.day.clone()).collect()
    };
    let is_as_before = || {
        let all = stats(&b);
        assert_eq!(finished_on(&all), ["2024-01-15"]);
        let took = all.took.unwrap().half;
        assert!((took - HOUR).abs() < 1000, "{took}");
    };
    is_as_before();
    // Taken back, and that taken back too.
    let back = undo(&b, events[0]).unwrap();
    is_as_before();
    undo(&b, back.events[0]).unwrap();
    is_as_before();

    // Whatever is canceled after that is over since then, and isn't finished.
    go_to(&b, "2024-01-22T10:00");
    let canceled = status(&b, &id, "canceled");
    let closed = || {
        let sql = "SELECT finished_at FROM issues";
        let at = b.store.read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?));
        at.unwrap()
    };
    assert_eq!((stats(&b).finished.count, closed()), (0, b.clock.now()));
    go_to(&b, "2024-01-23T10:00");
    undo(&b, canceled).unwrap();
    is_as_before();
}

#[test]
fn canceled_ones_leave_the_pile_and_arent_finished() {
    let b = Bench::quick();
    go_to(&b, "2024-01-10T10:00");
    let [one, two, three] = ["1", "2", "3"].map(|title| b.issue(title));
    go_to(&b, "2024-01-12T10:00");
    status(&b, &one, "done");
    status(&b, &two, "canceled");
    status(&b, &three, "duplicate");
    let four = b.issue("4");
    let some = stats_from(&b, wall("2024-01-11T00:00"));
    just(&some.finished, &[&one]);
    just(&some.opened, &[&four]);
    assert_eq!((some.open_before, some.open_after), (3, 1));
}

#[test]
fn the_pile_is_what_was_open_then_and_not_what_is_open_now() {
    let b = Bench::quick();
    go_to(&b, "2024-01-10T10:00");
    let [again, for_good, later] = ["1", "2", "3"].map(|title| b.issue(title));
    status(&b, &again, "done");
    status(&b, &for_good, "done");
    go_to(&b, "2024-01-12T10:00");
    // An old one is opened again. That makes the pile bigger, and it isn't new.
    status(&b, &again, "todo");
    status(&b, &again, "progress");
    let some = stats_from(&b, wall("2024-01-11T00:00"));
    assert_eq!((some.open_before, some.open_after), (1, 2));
    just(&some.opened, &[]);
    // Up to a moment that is over: it was open then, although it is done by now.
    go_to(&b, "2024-01-14T10:00");
    status(&b, &later, "done");
    let (from, to) = (wall("2024-01-11T00:00"), wall("2024-01-13T00:00"));
    let then = b.store.work_stats_in(&zone(NEW_YORK), from, to, None);
    let then = then.unwrap();
    assert_eq!((then.open_before, then.open_after), (1, 2));
}

#[test]
fn nothing_in_the_trash_counts_and_a_team_has_its_own_numbers() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "ABC", "Other").unwrap();
    let (gone, stays) = (b.issue("gone"), b.issue("stays"));
    let mut other = new_issue("other");
    other.team = Some("ABC".into());
    let other = create(&b, other);
    for id in [&gone, &stays, &other] {
        status(&b, id, "done");
    }
    trash(&b, TrashKind::Issue, &gone);
    just(&stats(&b).finished, &[&other, &stays]);
    let only = |team| {
        let now = b.clock.now();
        b.store.work_stats_in(&zone(NEW_YORK), 0, now, Some(team))
    };
    just(&only("TST").unwrap().finished, &[&stays]);
    just(&only("abc").unwrap().opened, &[&other]);
    assert!(matches!(only("NOT"), Err(CoreError::NotFound(_))));
    put_back(&b, TrashKind::Issue, &gone);
    just(&only("TST").unwrap().finished, &[&gone, &stays]);
    trash(&b, TrashKind::Team, "ABC");
    just(&stats(&b).finished, &[&gone, &stays]);
}

#[test]
fn issues_stand_by_number_and_not_by_letters() {
    let b = Bench::quick();
    let all: Vec<String> = (0..11).map(|_| b.issue("one")).collect();
    let all: Vec<&str> = all.iter().map(String::as_str).collect();
    just(&stats(&b).opened, &all);
    assert_eq!((all[1], all[9]), ("TST-2", "TST-10"));
}

// ---- Who did it, and how long it took ----

#[test]
fn from_the_first_claim_to_done_over_several_claims_by_several_agents() {
    let b = Bench::quick();
    let (one, two) = two(&b);
    let three = b.agent("agent-c", "three");
    let id = b.issue("one");
    b.pass(HOUR);
    claim(&b, &one, &id);
    b.pass(20 * MINUTE);
    b.store.unclaim(&one.ctx(), &id, Some("Too hard")).unwrap();
    b.pass(HOUR);
    claim(&b, &two, &id);
    b.pass(10 * MINUTE);
    done(&b, &two, &id);
    b.pass(5 * MINUTE);
    claim(&b, &three, &id);
    b.pass(5 * MINUTE);
    check(&b, &three, &id, true);

    let all = stats(&b);
    let took = all.took.as_ref().unwrap();
    assert_eq!(took.half, 100 * MINUTE);
    just(&took.of, &[&id]);
    assert_eq!(
        (&*took.longest[0].id, &*took.longest[0].title),
        (&*id, "one")
    );
    // It is finished by the one whose work was accepted.
    just(&of(&all, "agent-b").finished, &[&id]);
    just(&of(&all, "agent-a").finished, &[]);
    assert_eq!(of(&all, "agent-b").at_work, 10 * MINUTE);
}

#[test]
fn half_of_them_took_no_longer_and_the_longest_come_first() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let mut all = Vec::new();
    for minutes in [30, 10, 50, 20, 60, 40, 70] {
        let id = b.issue("one");
        claim(&b, &a, &id);
        b.pass(minutes * MINUTE);
        b.store.mark_done_by_owner(&id);
        all.push(id);
    }
    // One that nobody had claimed took nobody any time.
    let by_hand = b.issue("by hand");
    status(&b, &by_hand, "done");
    let took = stats(&b).took.unwrap();
    assert_eq!(took.half, 40 * MINUTE);
    assert_eq!(took.of.count, 7);
    let longest: Vec<Ms> = took.longest.iter().map(|one| one.took / MINUTE).collect();
    assert_eq!(longest, [70, 60, 50, 40, 30]);
    assert_eq!(took.longest[0].id, all[6]);
}

/// The owner says that it is done, whoever has it.
trait ByOwner {
    fn mark_done_by_owner(&self, id: &str);
}

impl ByOwner for nonlinear_core::Store {
    fn mark_done_by_owner(&self, id: &str) {
        self.done(&owner_ctx(), id, "").unwrap();
    }
}

#[test]
fn nobody_gets_what_the_owner_finished_after_opening_it_again() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let mut fix = new_issue("one");
    fix.kind = Some("chore".into());
    let id = create(&b, fix);
    go_to(&b, "2024-01-15T10:00");
    claim(&b, &a, &id);
    done(&b, &a, &id);
    let its = |issues: &[&str]| just(&of(&stats(&b), "agent-a").finished, issues);
    its(&[&id]);
    go_to(&b, "2024-01-17T10:00");
    status(&b, &id, "todo");
    status(&b, &id, "done");
    just(&stats(&b).finished, &[&id]);
    its(&[]);
    // The agent takes it on again.
    status(&b, &id, "todo");
    claim(&b, &a, &id);
    done(&b, &a, &id);
    its(&[&id]);

    // Opened by mistake, and that was taken back: it is as it was.
    let again = status(&b, &id, "todo");
    let back = undo(&b, again).unwrap();
    its(&[&id]);
    // No mistake after all, and the owner finishes it.
    undo(&b, back.events[0]).unwrap();
    let by_hand = status(&b, &id, "done");
    its(&[]);
    // Both are taken back: neither the one nor the other ever was.
    undo(&b, by_hand).unwrap();
    undo(&b, again).unwrap();
    its(&[&id]);
}

#[test]
fn a_move_to_another_team_that_is_taken_back_opens_an_issue_again() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let mut fix = new_issue("one");
    fix.kind = Some("chore".into());
    let id = create(&b, fix);
    go_to(&b, "2024-01-15T10:00");
    let moved = b.store.move_to_team(
        &owner_ctx(),
        std::slice::from_ref(&id),
        "OTH",
        &std::collections::BTreeMap::new(),
    );
    let moved = moved.unwrap();
    let there = &moved.issues[0].to;
    claim(&b, &a, there);
    done(&b, &a, there);
    just(&of(&stats(&b), "agent-a").finished, &[there]);

    // Taken back, so it is as open as it was before.
    go_to(&b, "2024-01-17T10:00");
    let back = undo_anyway(&b, moved.events[0]).unwrap();
    just(&stats(&b).finished, &[]);
    let open = |from: &str, to: &str| {
        let (from, to) = (wall(from), wall(to));
        let span = b.store.work_stats_in(&zone(NEW_YORK), from, to, None);
        let span = span.unwrap();
        (span.open_before, span.open_after)
    };
    // Between the two it was finished, whatever it is now.
    assert_eq!(open("2024-01-15T00:00", "2024-01-16T00:00"), (1, 0));
    assert_eq!(open("2024-01-16T00:00", "2024-01-18T00:00"), (0, 1));
    // The owner finishes it, so nobody else did.
    let done_by_hand = status(&b, &id, "done");
    just(&stats(&b).finished, &[&id]);
    just(&of(&stats(&b), "agent-a").finished, &[]);

    // All of that is taken back too. It was never opened.
    undo(&b, done_by_hand).unwrap();
    undo(&b, back.events[0]).unwrap();
    just(&of(&stats(&b), "agent-a").finished, &[there]);
    assert_eq!(open("2024-01-16T00:00", "2024-01-18T00:00").0, 0);
}

#[test]
fn one_that_was_claimed_only_after_it_was_done_took_no_time() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("one");
    status(&b, &id, "done");
    b.pass(HOUR);
    let opened = status(&b, &id, "todo");
    b.pass(MINUTE);
    claim(&b, &a, &id);
    b.pass(MINUTE);
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    // It was a mistake to open it: it has been done since then. The claim moved it and its end
    // moved it back, so the owner is asked first.
    undo_anyway(&b, opened).unwrap();
    let all = stats(&b);
    just(&all.finished, &[&id]);
    assert_eq!(all.took, None);
}

#[test]
fn nobody_gets_what_the_owner_finished_after_they_had_let_go() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("one");
    claim(&b, &a, &id);
    b.pass(MINUTE);
    b.store.unclaim(&a.ctx(), &id, None).unwrap();
    status(&b, &id, "done");
    let all = stats(&b);
    just(&all.finished, &[&id]);
    just(&of(&all, "agent-a").finished, &[]);
}

#[test]
fn time_at_work_leaves_out_sleep_and_counts_two_issues_at_once_only_once() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let project = b.store.add_project(&owner_ctx(), new_project("P")).unwrap();
    let mut inside = new_issue("inside");
    inside.project = Some(project);
    let (inside, outside) = (create(&b, inside), b.issue("outside"));
    claim(&b, &a, &inside);
    b.pass(20 * MINUTE);
    claim(&b, &a, &outside);
    b.pass(10 * MINUTE);
    b.sleep(8 * HOUR);
    b.pass(10 * MINUTE);
    b.store.unclaim(&a.ctx(), &inside, None).unwrap();
    b.pass(5 * MINUTE);

    let all = stats(&b);
    // Up to half a minute of a sleep is a late tick.
    let near = |time: Ms, minutes: Ms| (time - minutes * MINUTE).abs() <= MINUTE;
    let at_work = of(&all, "agent-a").at_work;
    assert!(near(at_work, 45), "{}", at_work / MINUTE);
    let [project] = all.projects.as_slice() else {
        panic!("{:?}", all.projects)
    };
    assert!(near(project.at_work, 40), "{}", project.at_work / MINUTE);
    let spent = b.store.time_spent(&inside).unwrap();
    assert!(
        (project.at_work - spent).abs() < 1000,
        "the same as on the issue"
    );
    // Only what is in the span.
    let some = stats_from(&b, b.clock.now() - 7 * MINUTE);
    assert_eq!(of(&some, "agent-a").at_work, 7 * MINUTE);
}

#[test]
fn a_clock_that_was_wrong_for_a_while_takes_no_time_from_anybody() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let set = |ms: Ms| {
        b.clock.advance(ms);
        b.store.tick().unwrap();
    };
    let id = b.issue("one");
    let same = |minutes: Ms| {
        let at_work = of(&stats(&b), "agent-a").at_work;
        assert_eq!(at_work, minutes * MINUTE);
        assert_eq!(b.store.time_spent(&id).unwrap(), at_work);
    };
    claim(&b, &a, &id);
    b.pass(10 * MINUTE);
    // A day ahead, for a minute.
    set(DAY);
    b.pass(MINUTE);
    set(-DAY);
    b.pass(19 * MINUTE);
    same(30);
    // Back by twenty minutes, so the same ones are on the clock twice.
    set(-20 * MINUTE);
    b.pass(20 * MINUTE);
    same(50);
    // With another issue in the same time it is still the same time.
    let other = b.issue("other");
    claim(&b, &a, &other);
    b.pass(5 * MINUTE);
    assert_eq!(of(&stats(&b), "agent-a").at_work, 55 * MINUTE);

    // What the clock did before somebody came doesn't count for them, nor between two times.
    let z = b.agent("agent-z", "two");
    let third = b.issue("third");
    let its = |minutes: Ms| {
        let at_work = of(&stats(&b), "agent-z").at_work;
        assert_eq!(at_work, minutes * MINUTE);
        assert_eq!(b.store.time_spent(&third).unwrap(), at_work);
    };
    claim(&b, &z, &third);
    b.pass(5 * MINUTE);
    its(5);
    b.store.unclaim(&z.ctx(), &third, None).unwrap();
    set(3 * HOUR);
    b.pass(10 * MINUTE);
    claim(&b, &z, &third);
    b.pass(5 * MINUTE);
    its(10);
}

#[test]
fn time_at_work_is_cut_where_a_span_ends() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("one");
    claim(&b, &a, &id);
    b.pass(10 * MINUTE);
    let from = b.clock.now();
    b.pass(10 * MINUTE);
    b.sleep(HOUR);
    b.store.tick().unwrap();
    b.pass(10 * MINUTE);
    let to = b.clock.now();
    b.pass(15 * MINUTE);
    let between = |from, to| {
        let some = b.store.work_stats_in(&zone(NEW_YORK), from, to, None);
        of(&some.unwrap(), "agent-a").at_work
    };
    assert_eq!(between(from, to), 20 * MINUTE);
    assert_eq!(between(0, from), 10 * MINUTE);
    assert_eq!(between(to, b.clock.now()), 15 * MINUTE);
    // One that begins or ends in the middle of the sleep.
    let asleep = from + 40 * MINUTE;
    assert_eq!(between(from, asleep), 10 * MINUTE);
    assert_eq!(between(asleep, to), 10 * MINUTE);
}

#[test]
fn a_waiting_pass_counts_for_the_checker_until_taken_back_and_waits_for_the_owner() {
    let b = Bench::quick();
    let (one, two) = two(&b);
    common::seed(&b, "seed", "UPDATE sessions SET external_id = 'shared'");
    let id = b.issue("One");
    claim(&b, &one, &id);
    done(&b, &one, &id);
    claim(&b, &two, &id);
    check(&b, &two, &id, true);
    let all = stats(&b);
    just(&of(&all, "agent-b").checked, &[&id]);
    just(&all.checks.open, &[&id]);
    just(&all.checks.passed, &[]);
    let back = undo(&b, newest_event(&b)).unwrap();
    just(&of(&stats(&b), "agent-b").checked, &[]);
    undo(&b, back.events[0]).unwrap();
    b.store.check(&owner_ctx(), &id, true, "Accepted.").unwrap();
    let all = stats(&b);
    just(&of(&all, "agent-b").checked, &[&id]);
    just(&of(&all, "agent-a").checked, &[]);
    just(&all.checks.passed, &[&id]);
    just(&all.checks.open, &[]);
}

#[test]
fn checks_that_passed_the_first_time_or_were_sent_back() {
    let b = Bench::quick();
    let (one, two) = two(&b);
    let [good, bad, waits] = ["good", "bad", "waits"].map(|title| {
        let id = b.issue(title);
        claim(&b, &one, &id);
        done(&b, &one, &id);
        id
    });
    claim(&b, &two, &good);
    check(&b, &two, &good, true);
    // The owner's no counts as well, and is nobody's in the crew.
    b.store
        .check(&owner_ctx(), &bad, false, "Not yet.")
        .unwrap();
    let all = stats(&b);
    just(&all.checks.passed, &[&good]);
    just(&all.checks.sent_back, &[&bad]);
    just(&all.checks.open, &[&waits]);
    just(&of(&all, "agent-a").sent_back, &[&bad]);
    just(&of(&all, "agent-a").checked, &[]);
    just(&of(&all, "agent-b").checked, &[&good]);
    just(&of(&all, "agent-b").sent_back, &[]);

    // It passes later. That wasn't the first time.
    b.pass(DAY);
    let one = b.unseen(&one);
    claim(&b, &one, &bad);
    done(&b, &one, &bad);
    let second = b.clock.now();
    b.store
        .check(&owner_ctx(), &bad, true, "Now it is.")
        .unwrap();
    let all = stats(&b);
    just(&all.checks.passed, &[&good]);
    just(&all.checks.sent_back, &[&bad]);
    just(&all.finished, &[&good, &bad]);
    // And not in a span in which it was the only one either.
    let some = stats_from(&b, second);
    just(&some.checks.passed, &[]);
    just(&some.checks.sent_back, &[]);
    just(&some.checks.open, &[&waits]);
}

#[test]
fn one_that_passed_and_was_sent_back_later_stands_in_one_place_only() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("one");
    claim(&b, &a, &id);
    done(&b, &a, &id);
    b.store.check(&owner_ctx(), &id, true, "Yes.").unwrap();
    just(&stats(&b).checks.passed, &[&id]);
    status(&b, &id, "todo");
    claim(&b, &a, &id);
    done(&b, &a, &id);
    b.store
        .check(&owner_ctx(), &id, false, "After all, no.")
        .unwrap();
    let checks = stats(&b).checks;
    just(&checks.passed, &[]);
    just(&checks.sent_back, &[&id]);
}

#[test]
fn whoever_took_it_after_it_was_sent_back_finished_it() {
    let b = Bench::quick();
    let (one, two) = two(&b);
    let id = b.issue("one");
    claim(&b, &one, &id);
    done(&b, &one, &id);
    b.store.check(&owner_ctx(), &id, false, "No.").unwrap();
    claim(&b, &two, &id);
    done(&b, &two, &id);
    b.store.check(&owner_ctx(), &id, false, "No.").unwrap();
    claim(&b, &two, &id);
    done(&b, &two, &id);
    b.store.check(&owner_ctx(), &id, true, "Yes.").unwrap();
    let all = stats(&b);
    just(&of(&all, "agent-a").sent_back, &[&id]);
    just(&of(&all, "agent-b").sent_back, &[&id]);
    just(&of(&all, "agent-a").finished, &[]);
    just(&of(&all, "agent-b").finished, &[&id]);
}

#[test]
fn agents_stand_in_the_crews_order_whatever_they_did() {
    let b = Bench::quick();
    let [c, a, idle] = ["agent-c", "agent-a", "agent-b"].map(|name| b.agent(name, "one"));
    for agent in [&c, &c, &a] {
        let id = b.issue("one");
        claim(&b, agent, &id);
        b.store.mark_done_by_owner(&id);
    }
    let names = |stats: &WorkStats| -> Vec<String> {
        let agents = stats.agents.iter();
        agents.map(|one| one.agent.name.clone()).collect()
    };
    assert_eq!(names(&stats(&b)), ["agent-a", "agent-b", "agent-c"]);
    // Whoever is retired stands behind them if there is something of theirs.
    trash(&b, TrashKind::Crew, a.id);
    trash(&b, TrashKind::Crew, idle.id);
    assert_eq!(names(&stats(&b)), ["agent-c", "agent-a"]);
}

// ---- Waiting and stuck ----

#[test]
fn a_question_waits_across_a_move_and_work_keeps_its_time() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let a = b.agent("agent-a", "one");
    let id = b.issue("One");
    claim(&b, &a, &id);
    b.pass(3 * MINUTE);
    let ask = b.store.ask(&a.ctx(), question(&id)).unwrap();
    b.pass(5 * MINUTE);
    let ids = std::slice::from_ref(&id);
    let spent = b.store.spent(&id).unwrap();
    let moved = b
        .store
        .move_to_team(&owner_ctx(), ids, "OTH", &b.shown_all(ids))
        .unwrap();
    let there = &moved.issues[0].to;
    b.pass(7 * MINUTE);
    b.store.answer(&owner_ctx(), ask, "Yes").unwrap();
    let waited = stats(&b).waited.unwrap();
    assert_eq!(waited.half, 12 * MINUTE);
    just(&waited.of, &[there]);
    // The agent can work in both teams, so its claim ran through the move.
    assert_eq!(spent.ms, 8 * MINUTE);
    let now = b.store.spent(there).unwrap();
    assert!(now.counting);
    assert_eq!(now.ms, spent.ms + 7 * MINUTE);
    assert_eq!(b.store.time_spent(there).unwrap(), now.ms);
}

#[test]
fn how_long_the_owner_took_to_answer() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let [one, two, three] = ["1", "2", "3"].map(|title| b.issue(title));
    let ask = |id: &str| b.store.ask(&a.ctx(), question(id)).unwrap();
    let answer = |ask, text| b.store.answer(&owner_ctx(), ask, text).unwrap();
    let (first, second, _open) = (ask(&one), ask(&two), ask(&three));
    let trouble = nonlinear_core::Trouble::Housekeeping;
    b.store.tell_trouble(trouble, true).unwrap();
    // Leave the housekeeping notice for Nonlinear to close.
    let manual = "Something of Nonlinear's own.";
    b.store.system_notice(manual).unwrap();
    let notices = b.store.open_asks().unwrap();
    let notice = notices.iter().find(|ask| ask.question == manual).unwrap();
    b.pass(35 * MINUTE);
    answer(first, "This one.");
    answer(notice.id, "I have seen it.");
    b.pass(25 * MINUTE);
    answer(second, "That one.");
    b.store.tell_trouble(trouble, false).unwrap();
    let waiting = b.store.waiting().unwrap();
    assert!(waiting.asks.iter().any(|ask| ask.closed_itself));
    // A better answer later doesn't make the first one late.
    b.pass(5 * HOUR);
    answer(first, "No, that one.");

    let all = stats(&b);
    let waited = all.waited.as_ref().unwrap();
    assert_eq!(waited.half, 35 * MINUTE);
    just(&waited.of, &[&one, &two]);
    let longest: Vec<(&str, Ms)> = waited
        .longest
        .iter()
        .map(|one| (&*one.id, one.took))
        .collect();
    assert_eq!(longest, [(&*two, 60 * MINUTE), (&one, 35 * MINUTE)]);
    // By when it was answered.
    assert_eq!(stats_from(&b, b.clock.now() - HOUR).waited, None);
}

#[test]
fn an_answer_that_the_owner_never_gave_isnt_one() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("one");
    let ask = b.store.ask(&a.ctx(), question(&id)).unwrap();
    b.pass(10 * MINUTE);
    b.store.report_answer(&a.ctx(), &id, Some("Yes")).unwrap();
    assert_eq!(stats(&b).waited.unwrap().half, 10 * MINUTE);
    b.pass(HOUR);
    b.store.reject_report(&owner_ctx(), ask).unwrap();
    assert_eq!(stats(&b).waited, None);
    b.pass(20 * MINUTE);
    b.store.answer(&owner_ctx(), ask, "No").unwrap();
    let half = stats(&b).waited.unwrap().half;
    assert!((half - 20 * MINUTE).abs() < 1000, "{half}");
}

#[test]
fn of_several_questions_on_an_issue_each_has_its_own_time() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("one");
    let ask = |text: &str| {
        let mut question = question(&id);
        question.question = text.into();
        b.store.ask(&a.ctx(), question).unwrap()
    };
    let answer = |ask, text| b.store.answer(&owner_ctx(), ask, text).unwrap();
    // The agent says that the owner said yes. They didn't, so it waits again.
    let not_true = |ask: i64| {
        let said = (b.store).report_answer(&a.ctx(), &ask.to_string(), Some("Yes"));
        said.unwrap();
        b.store.reject_report(&owner_ctx(), ask).unwrap();
    };
    let (first, second, third) = (ask("This?"), ask("Or that?"), ask("Or both?"));
    b.pass(10 * MINUTE);
    answer(second, "That.");
    b.pass(20 * MINUTE);
    not_true(first);
    assert_eq!(stats(&b).waited.unwrap().of.count, 1);
    b.pass(5 * MINUTE);
    answer(first, "No.");
    b.pass(5 * MINUTE);
    not_true(third);
    b.pass(20 * MINUTE);
    // A better answer to the first one, while the third still waits.
    answer(first, "Not that one either.");
    b.pass(10 * MINUTE);
    answer(third, "Both.");
    let waited = stats(&b).waited.unwrap();
    let times: Vec<Ms> = waited.longest.iter().map(|one| one.took).collect();
    // Each of these calls takes a moment by itself.
    let near = |(time, minutes): (&Ms, Ms)| (time - minutes * MINUTE).abs() < 1000;
    assert_eq!(times.len(), 3);
    assert!(times.iter().zip([30, 10, 5]).all(near), "{times:?}");
}

#[test]
fn a_question_answered_while_the_clock_was_behind_waited_for_nothing() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("one");
    b.pass(2 * HOUR);
    let ask = b.store.ask(&a.ctx(), question(&id)).unwrap();
    b.clock.advance(-HOUR);
    b.store.tick().unwrap();
    b.store.answer(&owner_ctx(), ask, "Yes").unwrap();
    b.clock.advance(HOUR);
    b.store.tick().unwrap();
    assert_eq!(stats(&b).waited.unwrap().half, 0);
}

#[test]
fn how_often_somebody_was_stuck_and_the_longest_time() {
    let b = Bench::quick();
    let (one, two, three) = (b.issue("one"), b.issue("two"), b.issue("three"));
    let say = |id: &str, why: Option<&str>| {
        let at = newest_event(&b);
        b.store.stuck(&owner_ctx(), id, why).unwrap();
        at + 1
    };
    say(&one, Some("No idea."));
    b.pass(10 * MINUTE);
    // Another reason is the same time.
    say(&one, Some("Still none."));
    b.pass(20 * MINUTE);
    say(&one, None);
    say(&one, Some("Again."));
    b.pass(5 * MINUTE);
    // Whoever finishes it isn't stuck on it any more.
    status(&b, &one, "done");
    say(&two, Some("Me too."));
    b.pass(15 * MINUTE);
    // This one was a mistake.
    undo(&b, say(&three, Some("Not this one."))).unwrap();

    let all = stats(&b).stuck;
    assert_eq!(all.times.count, 3);
    assert_eq!(ids(&all.times), [&*one, &two]);
    let longest = all.longest.unwrap();
    assert_eq!((&*longest.id, longest.lasted), (&*one, 30 * MINUTE));
    // One that still is goes on until now.
    b.pass(HOUR);
    let longest = stats(&b).stuck.longest.unwrap();
    assert_eq!((&*longest.id, longest.lasted), (&*two, 75 * MINUTE));
    // By when it began.
    let since = stats_from(&b, b.clock.now() - 70 * MINUTE).stuck;
    assert_eq!((since.times.count, since.longest), (0, None));
}

#[test]
fn a_mark_that_comes_back_goes_on_from_where_it_was() {
    let b = Bench::quick();
    let id = b.issue("one");
    b.store.stuck(&owner_ctx(), &id, Some("No idea.")).unwrap();
    b.pass(10 * MINUTE);
    let at = newest_event(&b);
    b.store.stuck(&owner_ctx(), &id, None).unwrap();
    b.pass(10 * MINUTE);
    let back = undo(&b, at + 1).unwrap();
    b.pass(10 * MINUTE);
    let stuck = stats(&b).stuck;
    assert_eq!(stuck.times.count, 1);
    assert_eq!(stuck.longest.unwrap().lasted, 30 * MINUTE);
    undo(&b, back.events[0]).unwrap();
    assert_eq!(stats(&b).stuck.times.count, 1);
}

#[track_caller]
fn check_stuck(b: &Bench, id: &str, reason: Option<&str>, count: i64, minutes: Ms) {
    assert_eq!(b.store.view_issue(id).unwrap().stuck.as_deref(), reason);
    let stuck = stats(b).stuck;
    assert_eq!(stuck.times.count, count);
    assert_eq!(stuck.longest.unwrap().lasted, minutes * MINUTE);
}

/// Marked at 0, cleared at 10, marked again at 20. At 30 either of the first two
/// steps can be taken back over the new mark.
fn marked_twice(b: &Bench, id: &str, clear: impl FnOnce() -> i64) -> (i64, i64) {
    let first = b.store.stuck(&owner_ctx(), id, Some("First.")).unwrap()[0];
    b.clock.advance(10 * MINUTE);
    let end = clear();
    b.clock.advance(10 * MINUTE);
    b.store.stuck(&owner_ctx(), id, Some("Again.")).unwrap();
    b.clock.advance(10 * MINUTE);
    check_stuck(b, id, Some("Again."), 2, 10);
    (first, end)
}

#[test]
fn taking_back_an_old_mark_ends_the_new_one_when_confirmed() {
    let b = Bench::quick();
    let id = b.issue("one");
    let (first, _) = marked_twice(&b, &id, || {
        b.store.stuck(&owner_ctx(), &id, None).unwrap()[0]
    });
    undo_anyway(&b, first).unwrap();
    b.clock.advance(10 * MINUTE);
    check_stuck(&b, &id, None, 1, 10);
}

#[test]
fn taking_back_a_clear_keeps_the_start_even_with_a_new_mark() {
    let b = Bench::quick();
    let id = b.issue("one");
    let (_, end) = marked_twice(&b, &id, || {
        b.store.stuck(&owner_ctx(), &id, None).unwrap()[0]
    });
    undo_anyway(&b, end).unwrap();
    b.clock.advance(10 * MINUTE);
    check_stuck(&b, &id, Some("First."), 1, 40);
}

#[test]
fn taking_back_a_reason_again_keeps_the_mark_that_came_back() {
    let b = Bench::quick();
    let id = b.issue("one");
    b.store.stuck(&owner_ctx(), &id, Some("First.")).unwrap();
    b.clock.advance(MINUTE);
    let change = b.store.stuck(&owner_ctx(), &id, Some("Second.")).unwrap()[0];
    let back = undo(&b, change).unwrap().events[0];
    b.clock.advance(MINUTE);
    b.store.stuck(&owner_ctx(), &id, None).unwrap();
    b.clock.advance(MINUTE);
    undo_anyway(&b, back).unwrap();
    b.clock.advance(MINUTE);
    check_stuck(&b, &id, Some("Second."), 2, 2);
    undo(&b, change).unwrap();
    b.clock.advance(5 * MINUTE);
    check_stuck(&b, &id, Some("First."), 2, 5);
}

#[test]
fn taking_back_the_same_mark_again_keeps_both_original_times() {
    let b = Bench::quick();
    let id = b.issue("one");
    let (first, _) = marked_twice(&b, &id, || {
        b.store.stuck(&owner_ctx(), &id, None).unwrap()[0]
    });
    let back = undo_anyway(&b, first).unwrap();
    b.clock.advance(20 * MINUTE);
    let again = undo(&b, back.events[0]).unwrap();
    check_stuck(&b, &id, Some("Again."), 2, 30);
    b.clock.advance(10 * MINUTE);
    undo(&b, again.events[0]).unwrap();
    check_stuck(&b, &id, None, 1, 10);
}

#[test]
fn taking_back_a_mark_cleared_by_finishing_ends_the_new_mark() {
    let b = Bench::quick();
    let id = b.issue("one");
    let (first, _) = marked_twice(&b, &id, || {
        let end = status(&b, &id, "done");
        status(&b, &id, "todo");
        end
    });
    undo_anyway(&b, first).unwrap();
    b.clock.advance(10 * MINUTE);
    check_stuck(&b, &id, None, 1, 10);
}

#[test]
fn taking_back_a_mark_cleared_by_moving_back_ends_the_new_mark() {
    let b = Bench::quick();
    b.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let id = b.issue("one");
    status(&b, &id, "done");
    let moved = b
        .store
        .move_to_team(
            &owner_ctx(),
            std::slice::from_ref(&id),
            "OTH",
            &Default::default(),
        )
        .unwrap();
    let there = &moved.issues[0].to;
    status(&b, there, "todo");
    let first = b.store.stuck(&owner_ctx(), there, Some("First.")).unwrap()[0];
    b.clock.advance(10 * MINUTE);
    undo_anyway(&b, moved.events[0]).unwrap();
    assert_eq!(b.store.view_issue(&id).unwrap().stuck, None);
    status(&b, &id, "todo");
    b.clock.advance(10 * MINUTE);
    b.store.stuck(&owner_ctx(), &id, Some("Again.")).unwrap();
    b.clock.advance(10 * MINUTE);
    check_stuck(&b, &id, Some("Again."), 2, 10);
    undo_anyway(&b, first).unwrap();
    b.clock.advance(10 * MINUTE);
    check_stuck(&b, &id, None, 1, 10);
}

fn clear_and_rename(b: &Bench, id: &str) -> i64 {
    let edit = Edit {
        what: What::Issue(id.into()),
        changes: vec![
            change(Field::Title, json!("one"), json!("two")),
            change(Field::NotStuck, json!("First."), json!(null)),
        ],
    };
    let events = b.store.edit(&owner_ctx(), &[edit]).unwrap();
    assert_eq!(events.len(), 2);
    events[0]
}

#[test]
fn taking_back_a_clear_and_a_title_together_keeps_the_start() {
    let b = Bench::quick();
    let id = b.issue("one");
    let (_, end) = marked_twice(&b, &id, || clear_and_rename(&b, &id));
    undo_anyway(&b, end).unwrap();
    b.clock.advance(10 * MINUTE);
    assert_eq!(b.store.view_issue(&id).unwrap().title, "one");
    check_stuck(&b, &id, Some("First."), 1, 40);
}

#[test]
fn taking_back_a_clear_keeps_the_start_even_if_only_the_title_changes() {
    let b = Bench::quick();
    let id = b.issue("one");
    b.store.stuck(&owner_ctx(), &id, Some("First.")).unwrap();
    b.clock.advance(MINUTE);
    let step = clear_and_rename(&b, &id);
    b.clock.advance(MINUTE);
    b.store.stuck(&owner_ctx(), &id, Some("First.")).unwrap();
    b.clock.advance(MINUTE);
    let back = undo_anyway(&b, step).unwrap();
    assert_eq!(back.events.len(), 1);
    check_stuck(&b, &id, Some("First."), 1, 3);
}

#[test]
fn taking_back_a_stuck_mark_repeatedly_keeps_its_original_time() {
    let b = Bench::quick();
    let id = b.issue("one");
    let mut step = b.store.stuck(&owner_ctx(), &id, Some("Blocked.")).unwrap()[0];
    for n in 1..=6 {
        b.pass(MINUTE);
        step = undo(&b, step).unwrap().events[0];
        let stuck = stats(&b).stuck;
        if n % 2 == 1 {
            assert_eq!(stuck.times.count, 0, "undo {n}");
            assert_eq!(stuck.longest, None);
        } else {
            just(&stuck.times, &[&id]);
            assert_eq!(stuck.longest.unwrap().lasted, n * MINUTE);
        }
    }
}

#[test]
fn taking_back_the_end_of_a_stuck_mark_keeps_the_original_end() {
    for close_by_undo in [true, false] {
        let b = Bench::quick();
        let id = b.issue("one");
        status(&b, &id, "done");
        let opened = status(&b, &id, "todo");
        b.store.stuck(&owner_ctx(), &id, Some("Blocked.")).unwrap();
        b.pass(MINUTE);
        // Taking back the opening ends a mark that wasn't there when it was opened.
        let mut step = if close_by_undo {
            undo_anyway(&b, opened).unwrap().events[0]
        } else {
            b.store.stuck(&owner_ctx(), &id, None).unwrap()[0]
        };
        for n in 1..=6 {
            b.pass(MINUTE);
            step = undo(&b, step).unwrap().events[0];
            let stuck = stats(&b).stuck;
            just(&stuck.times, &[&id]);
            let minutes = if n % 2 == 1 { n + 1 } else { 1 };
            assert_eq!(stuck.longest.unwrap().lasted, minutes * MINUTE, "undo {n}");
        }
    }
}

// ---- Projects ----

#[test]
fn a_project_says_what_is_open_finished_and_overdue() {
    let b = Bench::quick();
    go_to(&b, "2024-01-15T23:30");
    let add = |name: &str| {
        b.store
            .add_project(&owner_ctx(), new_project(name))
            .unwrap()
    };
    let (second, first, _empty) = (add("Second"), add("First"), add("Empty"));
    let issue = |project, due: Option<&str>| {
        let mut new = new_issue("one");
        new.project = Some(project);
        let id = create(&b, new);
        if let Some(due) = due {
            let due_on = Change {
                field: Field::DueOn,
                from: json!(null),
                to: json!(due),
            };
            let edit = Edit {
                what: What::Issue(id.clone()),
                changes: vec![due_on],
            };
            b.store.edit(&owner_ctx(), &[edit]).unwrap();
        }
        id
    };
    let late = issue(first, Some("2024-01-14"));
    // By the owner's calendar it is due today, and in London that was yesterday.
    let today = issue(first, Some("2024-01-15"));
    let done = issue(first, Some("2024-01-01"));
    status(&b, &done, "done");
    let other = issue(second, None);

    let all = stats(&b);
    let names: Vec<&str> = all.projects.iter().map(|one| &*one.name).collect();
    assert_eq!(names, ["First", "Second"]);
    just(&all.projects[0].open, &[&late, &today]);
    just(&all.projects[0].finished, &[&done]);
    just(&all.projects[0].overdue, &[&late]);
    just(&all.projects[1].open, &[&other]);
    // What is open now is that in every span, and what was finished isn't.
    let some = stats_from(&b, b.clock.now());
    b.clock.advance(1);
    let later = stats_from(&b, b.clock.now());
    just(&some.projects[0].finished, &[&done]);
    just(&later.projects[0].finished, &[]);
    just(&later.projects[0].open, &[&late, &today]);
    trash(&b, TrashKind::Project, first);
    assert_eq!(stats(&b).projects.len(), 1);
}

#[test]
fn it_doesnt_read_the_whole_history() {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    let id = b.issue("one");
    b.store.stuck(&owner_ctx(), &id, Some("No idea.")).unwrap();
    let ask = b.store.ask(&a.ctx(), question(&id)).unwrap();
    b.store.answer(&owner_ctx(), ask, "This one.").unwrap();
    let asked = common::listen_to_reading(&b);
    stats(&b);
    let asked = asked.lock().unwrap().clone();
    let of_the_history = asked.iter().filter(|sql| sql.contains("FROM events"));
    let mut seen = 0;
    for sql in of_the_history {
        let plan = common::plan(&b, sql, None).join("\n");
        assert!(!plan.contains("SCAN events"), "{sql}\n{plan}");
        seen += 1;
    }
    assert!(seen >= 5, "{asked:?}");
}

#[test]
fn much_work_is_put_together_quickly() {
    let b = Bench::quick();
    b.fill(50);
    let began = std::time::Instant::now();
    let all = stats(&b);
    let took = began.elapsed();
    assert_eq!((all.opened.count, all.agents.len()), (60, 10));
    // It is a few hundredths of a second, and the Mac may be busy.
    assert!(took < std::time::Duration::from_secs(5), "{took:?}");
}

#[test]
fn emptying_a_waiting_verdict_never_turns_it_into_a_pass() {
    for undone in [true, false] {
        let b = Bench::quick();
        let (one, two) = two(&b);
        common::seed(&b, "seed", "UPDATE sessions SET external_id = 'shared'");
        let id = b.issue("One");
        claim(&b, &one, &id);
        done(&b, &one, &id);
        claim(&b, &two, &id);
        check(&b, &two, &id, true);
        let comment = b.store.view_issue(&id).unwrap().comments.last().unwrap().id;
        if undone {
            undo(&b, newest_event(&b)).unwrap();
        } else {
            trash(&b, TrashKind::Comment, comment);
        }
        let before = stats(&b);
        common::bin::empty(&b, &[(TrashKind::Comment, &comment)]);
        let after = stats(&b);
        just(&after.checks.passed, &[]);
        just(&after.checks.open, &[&id]);
        assert_eq!(
            of(&before, "agent-b").checked,
            of(&after, "agent-b").checked
        );
    }
}
