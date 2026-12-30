#![allow(clippy::unwrap_used)]

use std::time::Duration;

use super::*;

const HERE: RunsWhere = RunsWhere::ThisMac;

fn computer(id: i64) -> RunsWhere {
    RunsWhere::Computer {
        id,
        name: "a-box".into(),
    }
}

#[test]
fn the_owner_goes_first_and_the_others_in_the_order_they_came() {
    let line = Arc::new(Line::default());
    let works = ask(&line, Asks::Crew { run: 1 }, &HERE, 1, 1);
    assert_eq!(works.before(), None);
    let helper = ask(&line, Asks::Helper { crew: 1 }, &HERE, 1, 1);
    let crew = ask(&line, Asks::Crew { run: 2 }, &HERE, 1, 1);
    let owner = ask(&line, Asks::Owner, &HERE, 1, 1);
    // Nobody is cut off, not even for the owner.
    assert_eq!(works.before(), None);
    assert_eq!(
        [&owner, &helper, &crew].map(Place::before),
        [Some(0), Some(1), Some(2)]
    );
    drop(works);
    assert_eq!(
        [&helper, &crew, &owner].map(Place::before),
        [Some(1), Some(2), None]
    );
    // Whoever leaves while waiting lets the others move up.
    drop(helper);
    assert_eq!(crew.before(), Some(0));
    drop(owner);
    assert_eq!(crew.before(), None);
}

#[test]
fn two_at_once_and_the_third_sees_how_many_are_before_it() {
    let line = Arc::new(Line::default());
    let all: Vec<Place> = (0..4)
        .map(|_| ask(&line, Asks::Owner, &HERE, 1, 2))
        .collect();
    let now = || all.iter().map(Place::before).collect::<Vec<_>>();
    assert_eq!(now(), [None, None, Some(0), Some(1)]);
}

#[test]
fn each_model_here_and_each_computer_has_a_line_of_its_own() {
    let line = Arc::new(Line::default());
    let a = ask(&line, Asks::Owner, &HERE, 1, 1);
    let b = ask(&line, Asks::Owner, &HERE, 2, 1);
    let far = ask(&line, Asks::Owner, &computer(1), 3, 1);
    let further = ask(&line, Asks::Owner, &computer(2), 4, 1);
    // Another model of the same computer stands in the same line.
    let same = ask(&line, Asks::Owner, &computer(1), 5, 1);
    assert_eq!(
        [&a, &b, &far, &further, &same].map(Place::before),
        [None, None, None, None, Some(0)]
    );
}

#[test]
fn a_very_high_number_works_and_none_is_one() {
    let line = Arc::new(Line::default());
    let many: Vec<Place> = (0..500)
        .map(|_| ask(&line, Asks::Owner, &HERE, 1, u32::MAX))
        .collect();
    assert!(many.iter().all(|place| place.before().is_none()));
    let one = ask(&line, Asks::Owner, &HERE, 2, 0);
    assert_eq!(one.before(), None);
}

#[tokio::test]
async fn whoever_waits_is_told_each_time_and_then_goes() {
    let line = Arc::new(Line::default());
    let first = ask(&line, Asks::Owner, &HERE, 1, 1);
    let second = ask(&line, Asks::Owner, &HERE, 1, 1);
    let third = ask(&line, Asks::Owner, &HERE, 1, 1);
    assert_eq!((first.before(), second.before()), (None, Some(0)));
    let (tell, mut told) = tokio::sync::mpsc::unbounded_channel();
    let waits = tokio::spawn(async move {
        third.turn(|before| tell.send(before).unwrap()).await;
        third
    });
    // Whoever is never told would wait for ever here.
    let long = Duration::from_secs(10);
    let next = tokio::time::timeout(long, told.recv()).await;
    assert_eq!(next, Ok(Some(1)));
    drop(second);
    let next = tokio::time::timeout(long, told.recv()).await;
    assert_eq!(next, Ok(Some(0)));
    assert!(!waits.is_finished());
    drop(first);
    let third = tokio::time::timeout(long, waits).await.unwrap().unwrap();
    assert_eq!(third.before(), None);
}

#[tokio::test]
async fn whoever_waits_behind_somebody_hears_when_they_have_their_turn() {
    let line = Arc::new(Line::default());
    let first = ask(&line, Asks::Owner, &HERE, 1, 1);
    let second = ask(&line, Asks::Owner, &HERE, 1, 1);
    let third = ask(&line, Asks::Owner, &HERE, 1, 1);
    assert_eq!(first.before(), None);
    let (tell, mut told) = tokio::sync::mpsc::unbounded_channel();
    tokio::spawn(async move {
        third.turn(|before| tell.send(before).unwrap()).await;
    });
    let long = Duration::from_secs(10);
    let next = tokio::time::timeout(long, told.recv()).await;
    assert_eq!(next, Ok(Some(1)));
    drop(first);
    // It looks, and one is still before it.
    for _ in 0..10 {
        tokio::task::yield_now().await;
    }
    assert!(told.try_recv().is_err());
    // Nobody has left since then. The second one only isn't waiting any more.
    assert_eq!(second.before(), None);
    let next = tokio::time::timeout(long, told.recv()).await;
    assert_eq!(next, Ok(Some(0)));
}
