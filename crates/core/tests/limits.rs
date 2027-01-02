//! How full the AI plans are: what is kept of it, and when one is used up.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::{DAY, MINUTE, newest_event};
use jiff::civil::DateTime;
use jiff::tz::TimeZone;
use nonlinear_core::testing::Bench;
use nonlinear_core::{
    AiProgram, Allowance, AllowanceLeft, Clock, CoreError, Limit, NotKnownWhy, Reading, runs_out,
};

const HOUR: i64 = 60 * MINUTE;
const NOW: i64 = 1_700_000_000_000;

/// One reading every ten minutes, the last one now.
fn every_ten_minutes(used: &[f64], full_again: Option<i64>) -> Vec<Reading> {
    let last = i64::try_from(used.len()).unwrap() - 1;
    let at = |i: usize| NOW - (last - i64::try_from(i).unwrap()) * 10 * MINUTE;
    let reading = |(i, used): (usize, &f64)| Reading {
        used: *used,
        full_again,
        at: at(i),
    };
    used.iter().enumerate().map(reading).collect()
}

/// Whether two moments are less than a minute apart.
fn about(found: Option<i64>, expected: i64) {
    let found = found.expect("it runs out");
    assert!((found - expected).abs() < MINUTE, "{}", found - expected);
}

#[test]
fn at_a_steady_pace_it_says_when_it_runs_out() {
    // 6 percent an hour, and 40 are left.
    let readings = every_ten_minutes(&[54.0, 55.0, 56.0, 57.0, 58.0, 59.0, 60.0], None);
    about(runs_out(&readings, NOW), NOW + 400 * MINUTE);
    // In any order.
    let mut mixed = readings.clone();
    mixed.reverse();
    assert_eq!(runs_out(&mixed, NOW), runs_out(&readings, NOW));
}

#[test]
fn it_says_nothing_if_the_limit_begins_again_before() {
    let used = [54.0, 55.0, 56.0, 57.0, 58.0, 59.0, 60.0];
    let ends = |again| runs_out(&every_ten_minutes(&used, Some(again)), NOW);
    assert_eq!(ends(NOW + 399 * MINUTE), None);
    about(ends(NOW + 401 * MINUTE), NOW + 400 * MINUTE);
    // It has begun again since, and nobody has asked.
    assert_eq!(ends(NOW - 1), None);
}

#[test]
fn a_pause_makes_it_later_and_then_nothing_is_said() {
    let mut used = vec![48.0, 50.0, 52.0, 54.0, 56.0, 58.0, 60.0];
    let steady = runs_out(&every_ten_minutes(&used, None), NOW).unwrap();
    used.extend([60.0; 6]);
    let after_an_hour = runs_out(&every_ten_minutes(&used, None), NOW).unwrap();
    assert!(after_an_hour > steady);
    used.extend([60.0; 12]);
    assert_eq!(runs_out(&every_ten_minutes(&used, None), NOW), None);
}

#[test]
fn what_was_used_before_it_began_again_doesnt_count() {
    // 12 percent an hour before, 6 since.
    let used = [80.0, 82.0, 84.0, 86.0, 0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0];
    let readings = every_ten_minutes(&used, None);
    about(runs_out(&readings, NOW), NOW + 940 * MINUTE);
    // Also if just as much is used by the next reading: the time says it.
    let mut readings = every_ten_minutes(&[8.0, 9.0, 9.0, 10.0, 11.0, 12.0], None);
    for old in &mut readings[..2] {
        old.full_again = Some(NOW - 35 * MINUTE);
    }
    about(runs_out(&readings, NOW), NOW + 880 * MINUTE);
}

#[test]
fn with_too_little_to_tell_it_says_nothing() {
    let none = |used: &[f64]| assert_eq!(runs_out(&every_ten_minutes(used, None), NOW), None);
    none(&[]);
    none(&[50.0]);
    none(&[50.0, 60.0]);
    // Only twenty minutes.
    none(&[50.0, 55.0, 60.0]);
    // One percent more can be next to nothing: they are rounded.
    none(&[50.0, 50.0, 50.0, 50.0, 51.0]);
    // Used up, or more than that.
    none(&[70.0, 80.0, 90.0, 95.0, 100.0]);
    none(&[70.0, 80.0, 90.0, 95.0, 104.4]);
    none(&[50.0, 55.0, 60.0, 65.0, f64::NAN, f64::INFINITY][4..]);
    // The last one is too old.
    let old = every_ten_minutes(&[50.0, 52.0, 54.0, 56.0, 58.0], None);
    assert!(runs_out(&old, NOW + HOUR).is_some());
    assert_eq!(runs_out(&old, NOW + HOUR + 1), None);
    // One from a clock that ran ahead.
    let mut ahead = old.clone();
    ahead.push(Reading {
        used: 99.0,
        full_again: None,
        at: NOW + DAY,
    });
    assert_eq!(runs_out(&ahead, NOW), runs_out(&old, NOW));
}

#[test]
fn only_the_last_three_hours_say_how_fast_it_goes() {
    // One percent every four hours is no speed of the last hours, however long it goes on.
    let slow: Vec<Reading> = (0..=20)
        .map(|hour| Reading {
            used: f64::from(90 + hour / 4),
            full_again: None,
            at: NOW - i64::from(20 - hour) * HOUR,
        })
        .collect();
    assert_eq!(runs_out(&slow, NOW), None);

    // 60 percent in two hours last night, and ten hours of nothing after that.
    let mut night = every_ten_minutes(&[20.0, 30.0, 40.0, 50.0, 60.0, 70.0, 80.0], None);
    for one in &mut night {
        one.at -= 10 * HOUR;
    }
    let this_morning = |used: &[f64]| {
        let mut readings = night.clone();
        readings.extend(every_ten_minutes(used, None));
        runs_out(&readings, NOW)
    };
    assert_eq!(this_morning(&[80.0]), None);
    assert_eq!(this_morning(&[80.0, 80.0, 80.0]), None);
    assert_eq!(this_morning(&[80.0, 84.0, 88.0]), None);
    assert_eq!(this_morning(&[80.0, 80.0, 80.0, 80.0, 81.0]), None);
    assert_eq!(this_morning(&[99.9; 9]), None);
    // Half an hour of this morning is enough.
    about(this_morning(&[80.0, 82.0, 84.0, 86.0]), NOW + 70 * MINUTE);
    // Three hours to the minute count, and nothing before that.
    let ends = |back: i64| {
        let at = |used, before| Reading {
            used,
            full_again: None,
            at: NOW - before,
        };
        let readings = [
            at(50.0, back),
            at(58.0, 2 * HOUR),
            at(59.0, HOUR),
            at(60.0, 0),
        ];
        runs_out(&readings, NOW)
    };
    about(ends(3 * HOUR), NOW + 12 * HOUR);
    about(ends(3 * HOUR + 1), NOW + 40 * HOUR);
}

#[test]
fn it_never_runs_out_in_the_past() {
    // 5 percent in ten minutes, and one is left. That was 40 minutes ago.
    let fast = every_ten_minutes(&[84.0, 89.0, 94.0, 99.0], None);
    let later = NOW + 40 * MINUTE;
    assert_eq!(runs_out(&fast, later), Some(later + MINUTE));
}

fn limit(name: &str, used: f64) -> Allowance {
    Limit {
        name: name.into(),
        used,
        window: Some(300),
        full_again: None,
    }
    .into()
}

#[test]
fn readings_are_kept_without_an_event_and_each_account_has_its_own() {
    let b = Bench::quick();
    let events = newest_event(&b);
    let claude = AiProgram::Claude;
    assert_eq!(b.store.known_allowances(claude, None).unwrap(), None);
    for used in [50.0, 52.0, 54.0, 56.0] {
        let limits = [
            Allowance {
                starts_anew: Some(NOW + DAY),
                ..limit("This week", used)
            },
            limit("5 hours", 4.0),
        ];
        b.store.save_allowances(claude, None, &limits).unwrap();
        b.pass(10 * MINUTE);
    }
    let other = [limit("5 hours", 104.4)];
    b.store.save_allowances(claude, Some(7), &other).unwrap();
    assert_eq!(newest_event(&b), events);

    let known = b.store.known_allowances(claude, None).unwrap().unwrap();
    assert_eq!(known.at, b.clock.now() - 10 * MINUTE);
    let [week, hours] = known.allowances.as_slice() else {
        panic!("{known:?}")
    };
    assert_eq!(
        (&*hours.name, &hours.left, hours.runs_out),
        ("5 hours", &AllowanceLeft::Percent(96.0), None)
    );
    assert_eq!(
        (&*week.name, &week.left),
        ("This week", &AllowanceLeft::Percent(44.0))
    );
    about(week.runs_out, known.at + 220 * MINUTE);
    let second = b.store.known_allowances(claude, Some(7)).unwrap().unwrap();
    assert_eq!(second.allowances[0].left, AllowanceLeft::Percent(0.0));
    b.pass(2 * HOUR);
    let old = b.store.known_allowances(claude, Some(7)).unwrap().unwrap();
    assert_eq!(
        old.allowances[0].left,
        AllowanceLeft::NotKnown(nonlinear_core::NotKnownWhy::Stale)
    );
    assert_eq!(
        b.store.known_allowances(AiProgram::Codex, None).unwrap(),
        None
    );
}

#[test]
fn a_reading_from_ahead_of_the_clock_cant_hide_the_latest_limits() {
    let b = Bench::quick();
    let save = |limits: &[Allowance]| {
        b.store
            .save_allowances(AiProgram::Codex, None, limits)
            .unwrap()
    };
    let known = || b.store.known_allowances(AiProgram::Codex, None).unwrap();
    save(&[limit("5 hours", 50.0), limit("This week", 12.0)]);
    b.clock.advance(-HOUR);
    let only_future = known();
    let again = b.clock.now() + 2 * HOUR;
    save(&[Allowance {
        starts_anew: Some(again),
        ..limit("5 hours", 60.0)
    }]);
    let now = known().unwrap();
    assert_eq!(now.at, b.clock.now());
    assert_eq!(now.allowances.len(), 1);
    let one = &now.allowances[0];
    assert_eq!(
        (&*one.name, &one.left, one.starts_anew),
        ("5 hours", &AllowanceLeft::Percent(40.0), Some(again))
    );
    assert_eq!(only_future, None);
}

#[test]
fn a_limit_that_the_program_no_longer_names_is_gone() {
    let b = Bench::quick();
    let save = |limits: &[Allowance]| {
        b.store
            .save_allowances(AiProgram::Codex, None, limits)
            .unwrap()
    };
    save(&[limit("30 days", 4.0), limit("A new one", 1.0)]);
    b.pass(10 * MINUTE);
    save(&[limit("30 days", 5.0)]);
    let known = b
        .store
        .known_allowances(AiProgram::Codex, None)
        .unwrap()
        .unwrap();
    assert_eq!(known.allowances.len(), 1);
    // An answer without any limit says nothing, and what was known stays.
    save(&[]);
    assert_eq!(
        b.store.known_allowances(AiProgram::Codex, None).unwrap(),
        Some(known)
    );
}

#[test]
fn what_is_no_limit_is_refused_and_not_repeated() {
    let b = Bench::quick();
    for odd in [
        limit("", 4.0),
        limit("for somebody@example.com", 4.0),
        limit("two\nlines", 4.0),
        limit("5\u{e0067}\u{e006f} hours", 4.0),
        limit("5 hours\u{200d}\u{fe0f}", 4.0),
        limit(&"long".repeat(50), 4.0),
        limit("5 hours", f64::NAN),
        limit("5 hours", -3.0),
    ] {
        let good = limit("This week", 5.0);
        let refused = b
            .store
            .save_allowances(AiProgram::Claude, None, &[good, odd.clone()]);
        let Err(CoreError::Invalid(why)) = refused else {
            panic!("{odd:?}: {refused:?}")
        };
        assert!(!why.contains("somebody") && !why.contains("two"), "{why}");
    }
    assert_eq!(
        b.store.known_allowances(AiProgram::Claude, None).unwrap(),
        None
    );
}

#[test]
fn after_eight_days_the_last_reading_of_each_day_stays() {
    let b = Bench::quick();
    let zone = TimeZone::get("America/New_York").unwrap();
    // Ten in the evening there, which is already the next day by UTC.
    let start: DateTime = "2024-01-10T22:00".parse().unwrap();
    let start = start.to_zoned_datetime(zone.clone()).unwrap();
    let start = start.timestamp().as_millisecond();
    b.clock.advance(start - b.clock.now());
    // At seven in the evening of the second day this one begins anew, and is empty by ten.
    let anew = start + 21 * HOUR;
    // Three that began anew by the reading at ten in the evening, of which the last full one is
    // that at four in the afternoon: its clock was a moment behind ours, or ahead of it, or nobody
    // could read what came after it. The fourth never says when it does.
    let four = start + 18 * HOUR;
    let odd = |name: &str, now: i64| {
        let mut one = limit(name, 95.0);
        one.starts_anew = Some(match name {
            "Behind" => four - 15_000,
            "Ahead" => start + 30 * HOUR,
            _ => start + 19 * HOUR,
        });
        if now > four {
            one = limit(name, 1.0);
            one.starts_anew = Some(four + 7 * DAY);
        }
        if name == "Without a time" {
            one.starts_anew = None;
        }
        if ["Unreadable", "Without a time"].contains(&name) && now == four + 6 * HOUR {
            one.left = AllowanceLeft::NotKnown(NotKnownWhy::NoAnswer("Nothing".into()));
            one.starts_anew = None;
        }
        one
    };
    for _ in 0..40 {
        let mut ends = limit("Until seven", 95.0);
        ends.starts_anew = Some(anew);
        if b.clock.now() > anew {
            ends = limit("Until seven", 0.0);
            ends.starts_anew = Some(anew + 7 * DAY);
        }
        // Nobody uses this one, and it always begins anew seven hours from now.
        let mut unused = limit("Unused", 0.0);
        unused.starts_anew = Some(b.clock.now() + 7 * HOUR);
        let mut limits = vec![limit("This week", 5.0), limit("5 hours", 4.0), ends, unused];
        limits.extend(
            ["Behind", "Ahead", "Unreadable", "Without a time"]
                .map(|name| odd(name, b.clock.now())),
        );
        (b.store)
            .save_allowances_in(&zone, AiProgram::Claude, None, &limits)
            .unwrap();
        b.clock.advance(6 * HOUR);
    }
    let last = b.clock.now() - 6 * HOUR;
    let of = |name: &str| -> Vec<i64> {
        let sql = "SELECT at FROM limit_readings WHERE name = ?1 ORDER BY at";
        let read = b.store.read(|c| {
            let mut statement = c.prepare(sql)?;
            let rows = statement.query_map([name], |r| r.get(0))?;
            Ok(rows.collect::<Result<_, _>>()?)
        });
        read.unwrap()
    };
    let kept = of("This week");
    let new = kept.iter().filter(|at| **at >= last - 8 * DAY);
    assert_eq!(new.count(), 33);
    // They were made at 4, 10, 16 and 22 o'clock. The first day has only its last one.
    let old = kept.iter().filter(|at| **at < last - 8 * DAY);
    let old: Vec<i64> = old.map(|at| (at - start) / HOUR).collect();
    assert_eq!(old, [0, 24], "the last one of each day");
    assert_eq!(of("5 hours"), kept);
    // How full it was in the end stood only in the one at four.
    let old = of("Until seven").into_iter().map(|at| (at - start) / HOUR);
    let old: Vec<i64> = old.take(3).collect();
    assert_eq!(old, [0, 18, 24], "and the last one before it began anew");
    for name in ["Behind", "Ahead", "Unreadable", "Without a time"] {
        let kept = of(name);
        assert!(kept.contains(&four), "{name}: {kept:?}");
    }
    assert_eq!(of("Unused"), of("This week"), "no window ended in between");
}

#[test]
fn a_fast_reset_cannot_hide_a_full_window_and_credits_only_come_after() {
    use nonlinear_wire::{AllowanceHolds, ForModels, MayBegin, may_begin, room_for_time_left};
    let mut hours = limit("5 hours", 90.0);
    hours.models = ForModels::Families(vec!["Gemini".into()]);
    hours.starts_anew = Some(NOW + MINUTE);
    let mut week = limit("This week", 10.0);
    week.window = Some(10_080);
    week.starts_anew = Some(NOW + 5 * DAY);
    let mut paid = limit("Credits", 0.0);
    paid.holds = AllowanceHolds::After;
    paid.costs_money = true;
    paid.left = AllowanceLeft::Money { left: 0, of: None };
    let begin =
        |all: &[Allowance], family, on| may_begin(all, "model-a", family, false, 80, on, NOW);
    assert_eq!(room_for_time_left(&hours, NOW), Some(30.0));
    let mut all = [week, hours, paid];
    assert!(
        matches!(begin(&all, "Gemini", false), MayBegin::NoRoom { allowance, .. } if allowance == "5 hours")
    );
    assert!(matches!(
        begin(&all, "Other", false),
        MayBegin::Yes {
            costs_money: false,
            ..
        }
    ));
    all[1].left = AllowanceLeft::Percent(100.0);
    assert!(
        matches!(begin(&all, "Gemini", false), MayBegin::Yes { tightest, score: Some(_), .. } if tightest == all[0])
    );
    all[0].left = AllowanceLeft::Percent(0.0);
    all[1].starts_anew = Some(NOW);
    assert!(matches!(
        begin(&all, "Gemini", true),
        MayBegin::NoRoom { .. }
    ));
    let mut unknown = limit("Model only", 100.0);
    unknown.models = ForModels::Named(vec!["model-a".into()]);
    for windows in [[all[0].clone(), unknown.clone()], [unknown, all[0].clone()]] {
        assert!(matches!(
            nonlinear_core::plan_left(&windows, Some("model-a"), "", false, Some(90), NOW),
            nonlinear_wire::PlanLeft::Out { starts_anew: None, allowance: Some(name) } if name == "Model only"
        ));
    }
    all[2].left = AllowanceLeft::Money { left: 1, of: None };
    assert!(
        matches!(begin(&all, "Gemini", false), MayBegin::WouldCost { allowance, .. } if allowance == "This week")
    );
    assert!(matches!(
        begin(&all, "Gemini", true),
        MayBegin::Yes {
            costs_money: true,
            ..
        }
    ));
}

#[test]
fn each_number_rings_once_until_the_allowance_starts_anew() {
    use nonlinear_core::testing::owner_ctx;
    use nonlinear_wire::{InboxFilter, InboxKind, TellAt};
    let b = Bench::quick();
    let agent = b.agent("agent-a", "Claude");
    let save = |used, reset| {
        let one = Allowance {
            starts_anew: Some(reset),
            ..limit("5 hours", used)
        };
        b.store
            .save_allowances(AiProgram::Claude, None, &[one])
            .unwrap();
    };
    let notices = |after| b.store.worth_a_notice(after, 10).unwrap();
    let at = b.clock.now() + HOUR;
    save(96., at);
    assert!(notices(0).is_empty(), "short allowances start off");
    let choices = [80, 90, 95].map(|percent| TellAt::Used {
        percent,
        allowance: Some("5 hours".into()),
    });
    assert!(matches!(
        b.store.tell_at(&agent.ctx(), None, Some(vec![])),
        Err(CoreError::Forbidden(_))
    ));
    b.store
        .tell_at(&owner_ctx(), Some("claude"), Some(choices.to_vec()))
        .unwrap();
    save(92., at);
    save(92., at);
    let first = notices(0);
    assert_eq!(first.len(), 1);
    assert_eq!(first[0].kind, InboxKind::AccountLow);
    assert!(first[0].title.as_deref().unwrap().contains("8% left"));
    save(96., at);
    let second = notices(first[0].line);
    assert_eq!(second.len(), 1);
    let lines = b
        .store
        .inbox(InboxFilter::Happened, None, 10)
        .unwrap()
        .lines;
    assert_eq!(lines.len(), 1);
    assert_eq!(lines[0].count, 2);
    assert_eq!(lines[0].account.as_deref(), Some("claude"));
    b.clock.advance(HOUR);
    save(100., at);
    assert!(notices(second[0].line).is_empty());
    save(96., at + HOUR);
    let third = notices(second[0].line);
    assert_eq!(third.len(), 1);
    // The same reset, said a little later each time, isn't a new one.
    b.clock.advance(HOUR);
    save(96., at + HOUR + 1_000);
    assert!(notices(third[0].line).is_empty());
    // A clock that was wrong for a while, and a reset that came early.
    b.clock.advance(-2 * HOUR);
    save(97., at + HOUR + 1_000);
    assert!(notices(third[0].line).is_empty());
    save(1., at + 6 * HOUR);
    save(92.5, at + 6 * HOUR);
    let last = notices(third[0].line);
    assert_eq!(last.len(), 1);
    assert!(last[0].title.as_deref().unwrap().contains(" 8% left"));
}

#[test]
fn unknown_balances_and_different_units_never_cross_a_money_threshold() {
    use nonlinear_core::testing::owner_ctx;
    use nonlinear_wire::{Money, TellAt};
    let b = Bench::quick();
    let save = |left| {
        let a = Allowance {
            left,
            ..limit("Balance", 0.)
        };
        b.store
            .save_allowances(AiProgram::Claude, None, &[a])
            .unwrap();
    };
    let choose = |currency: &str| {
        let amount = Money {
            currency: currency.into(),
            micros: 5_000_000,
        };
        b.store
            .tell_at(&owner_ctx(), None, Some(vec![TellAt::Left { amount }]))
            .unwrap();
    };
    choose("EUR");
    save(AllowanceLeft::Money {
        left: 4_000_000,
        of: None,
    });
    choose("USD");
    save(AllowanceLeft::Credits(4.));
    save(AllowanceLeft::NotKnown(NotKnownWhy::NotTold));
    assert!(b.store.worth_a_notice(0, 1).unwrap().is_empty());
    save(AllowanceLeft::Money {
        left: 4_000_000,
        of: None,
    });
    let notice = b.store.worth_a_notice(0, 1).unwrap();
    assert!(notice[0].title.as_deref().unwrap().contains("$4.00 left"));
    let balance = |left| save(AllowanceLeft::Money { left, of: None });
    balance(4_500_000);
    assert!(
        b.store
            .worth_a_notice(notice[0].line, 1)
            .unwrap()
            .is_empty()
    );
    balance(7_000_000);
    balance(4_000_000);
    assert_eq!(b.store.worth_a_notice(notice[0].line, 1).unwrap().len(), 1);
}
