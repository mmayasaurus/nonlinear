//! What takes too long to wait for, or can't be seen from outside. The rest is in the kit.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use nonlinear_wire::carry::{CarrierLimits, DoorHash, DoorKey, MailMark};

use super::*;

struct Try {
    boxes: Boxes,
    home: KeyHash,
    phone: KeyHash,
    place: PlaceId,
}

fn new() -> Try {
    let key = || DoorKey::random().unwrap().hash();
    let (home, phone, place) = (key(), key(), PlaceId::random().unwrap());
    let mut boxes = Boxes::new(vec![home.clone()], CarrierLimits::default());
    boxes.place(&home, place.clone(), now_is(&phone)).unwrap();
    Try {
        boxes,
        home,
        phone,
        place,
    }
}

fn now_is(phone: &KeyHash) -> PlaceNow {
    PlaceNow {
        kind: PlaceKind::Box,
        doors: vec![DoorHash {
            hash: phone.clone(),
            may: May::Both,
            most: None,
            first: None,
            person: None,
        }],
        until: None,
        app_at: None,
    }
}

impl Try {
    fn frame(&self, way: Way, n: u64) -> Frame {
        let head = Head {
            v: 1,
            mailbox: self.place.as_str().into(),
            way,
            series: 0,
            n,
            piece: (1, 1),
            fresh: false,
        };
        Frame::new(&head, b"x").unwrap()
    }

    fn gives(&mut self, now: Ms) -> Result<usize, No> {
        self.boxes.sweep(now);
        let (frames, _) = self
            .boxes
            .after(&self.phone, &self.place, Mark::default(), now)?;
        Ok(frames.frames.len())
    }
}

#[test]
fn a_lost_phone_can_ask_for_the_last_frame_years_later() {
    let mut t = new();
    let last = t.frame(Way::ToPhone, 1);
    t.boxes.empty(&t.home, &t.place, Some(last)).unwrap();
    assert_eq!(t.gives(5 * 366 * 24 * 60 * 60 * 1000), Ok(1));
}

#[test]
fn closing_twice_after_a_lost_answer_keeps_one_last_frame_until_expiry() {
    let mut t = new();
    let mut place = now_is(&t.phone);
    let end = 366 * 24 * 60 * 60 * 1000;
    place.until = Some(end);
    t.boxes.place(&t.home, t.place.clone(), place).unwrap();
    let last = t.frame(Way::ToPhone, 1);
    for frame in [last.clone(), last.clone(), t.frame(Way::ToPhone, 2)] {
        t.boxes.empty(&t.home, &t.place, Some(frame)).unwrap();
        assert_eq!(t.boxes.homes[&t.home].stored, last.len());
        let (answer, _) = t
            .boxes
            .after(&t.phone, &t.place, Mark::default(), 1000)
            .unwrap();
        assert_eq!(answer.frames.as_slice(), std::slice::from_ref(&last));
    }
    assert_eq!(t.gives(end - 1), Ok(1));
    assert_eq!(t.gives(end), Err(No::Nobody));
    assert_eq!(t.boxes.homes[&t.home].stored, 0);
}

#[test]
fn mail_that_nobody_took_is_there_after_a_year() {
    let mut t = new();
    let mail = t.frame(Way::ToMac, 1);
    t.boxes.put(&t.phone, &t.place, mail.clone()).unwrap();
    let year = 366 * 24 * 60 * 60 * 1000;
    t.boxes.sweep(year);
    let down = t.boxes.exchange(&t.home, Up::default(), year).unwrap();
    assert_eq!(down.mail, [mail]);
}

#[test]
fn a_home_neither_sees_nor_changes_the_places_of_another() {
    let mut t = new();
    let other = DoorKey::random().unwrap().hash();
    t.boxes.homes.insert(other.clone(), Home::default());
    let mail = t.frame(Way::ToMac, 1);
    t.boxes.put(&t.phone, &t.place, mail.clone()).unwrap();
    let taken = vec![MailMark {
        place: t.place.clone(),
        mark: Mark { series: 0, n: 1 },
    }];
    let frames = vec![t.frame(Way::ToPhone, 1)];
    let down = t
        .boxes
        .exchange(
            &other,
            Up {
                taken,
                frames,
                ..Up::default()
            },
            5,
        )
        .unwrap();
    assert!(down.mail.is_empty());
    assert_eq!(down.not_taken[0].why, WhyNot::NoPlace);
    let as_it_is = now_is(&other);
    let opened = t.boxes.place(&other, t.place.clone(), as_it_is);
    assert_eq!(opened, Err(No::Nobody));
    let closed = t.boxes.empty(&other, &t.place, None);
    assert_eq!(closed, Err(No::Nobody));
    let down = t.boxes.exchange(&t.home, Up::default(), 5).unwrap();
    assert_eq!(down.mail, [mail]);
}

#[test]
fn only_a_plain_address_can_be_named_for_a_page() {
    for fine in [
        "https://app.example",
        "http://127.0.0.1:80",
        "http://[::1]:5",
    ] {
        assert!(is_origin(fine), "{fine}");
    }
    for wrong in [
        "*",
        "null",
        "https://",
        "https://app.example/",
        "https://a@b",
        "app.example",
        "https://a\r\nx: y",
    ] {
        assert!(!is_origin(wrong), "{wrong}");
    }
}

#[test]
fn a_small_limit_on_parts_holds_in_both_directions() {
    let mut t = new();
    t.boxes.limits = serde_json::from_str(r#"{"frames":2}"#).unwrap();
    let mut up = Up::default();
    for n in 1..=3 {
        t.boxes
            .put(&t.phone, &t.place, t.frame(Way::ToMac, n))
            .unwrap();
        up.frames.push(t.frame(Way::ToPhone, n));
    }
    assert!(matches!(
        t.boxes.exchange(&t.home, up.clone(), 0),
        Err(No::Misfit(_))
    ));
    up.frames.pop();
    let down = t.boxes.exchange(&t.home, up, 0).unwrap();
    assert_eq!(down.mail.len(), 2);
    assert!(down.more);
}

#[test]
fn another_home_cant_release_mail_with_send_again() {
    let mut t = new();
    let other = DoorKey::random().unwrap().hash();
    t.boxes.homes.insert(other.clone(), Home::default());
    t.boxes
        .put(&t.phone, &t.place, t.frame(Way::ToMac, 3))
        .unwrap();
    let send_again = vec![MailMark {
        place: t.place.clone(),
        mark: Mark { series: 0, n: 3 },
    }];
    let up = Up {
        send_again,
        ..Up::default()
    };
    t.boxes.exchange(&other, up, 5).unwrap();
    let down = t.boxes.exchange(&t.home, Up::default(), 5).unwrap();
    assert_eq!(down.mail.len(), 1);
}

#[test]
fn a_door_that_goes_while_a_frame_arrives_keeps_nothing() {
    let mut t = new();
    t.boxes.may(&t.phone, &t.place, May::Put).unwrap();
    assert!(t.boxes.looks(&t.place, &t.phone, true).is_some());
    t.boxes
        .exchange(&t.home, Up::default(), 0)
        .map(|down| assert_eq!(down.looking, [t.place.clone()]))
        .unwrap();
    let next = DoorKey::random().unwrap().hash();
    t.boxes
        .place(&t.home, t.place.clone(), now_is(&next))
        .unwrap();
    let late = t.boxes.put(&t.phone, &t.place, t.frame(Way::ToMac, 1));
    assert_eq!(late, Err(No::Nobody));
    let down = t.boxes.exchange(&t.home, Up::default(), 0).unwrap();
    assert!(down.mail.is_empty() && down.looking.is_empty());
}

#[test]
#[ignore = "measure with --release --ignored --nocapture"]
fn an_exchange_with_many_small_frames_already_there() {
    let mut t = new();
    let batch = |range: std::ops::RangeInclusive<u64>| Up {
        frames: range.map(|n| t.frame(Way::ToPhone, n)).collect(),
        ..Up::default()
    };
    let rest = batch(45001..=49096);
    let first = batch(1..=45000);
    for frames in first.frames.chunks(4096) {
        let up = Up {
            frames: frames.to_vec(),
            ..Up::default()
        };
        assert!(
            t.boxes
                .exchange(&t.home, up, 0)
                .unwrap()
                .not_taken
                .is_empty()
        );
    }
    t.boxes.limits.stored = Some(256 * 1024 * 1024);
    let start = std::time::Instant::now();
    let answer = t.boxes.exchange(&t.home, rest, 0).unwrap();
    let elapsed = start.elapsed();
    eprintln!("4,096 more frames after 45,000 took {elapsed:?}");
    assert!(answer.not_taken.is_empty());
    assert_eq!(t.gives(0), Ok(4096));
}

#[test]
fn stored_counts_each_frame_once_until_it_goes() {
    let mut t = new();
    let mail = t.frame(Way::ToMac, 1);
    let step = t.frame(Way::ToPhone, 1);
    let both = mail.len() + step.len();
    t.boxes.limits.stored = Some(2 * step.len());
    let mark = |n| {
        vec![MailMark {
            place: t.place.clone(),
            mark: Mark { series: 0, n },
        }]
    };
    for n in [1, 1, 2] {
        t.boxes
            .put(&t.phone, &t.place, t.frame(Way::ToMac, n))
            .unwrap();
    }
    assert_eq!(t.boxes.homes[&t.home].stored, mail.len() * 2);
    assert_eq!(t.boxes.put_down(&t.home, step.clone()), Err(WhyNot::Full));
    let up = Up {
        send_again: mark(2),
        frames: vec![step.clone(), step.clone()],
        ..Up::default()
    };
    assert!(
        t.boxes
            .exchange(&t.home, up.clone(), 0)
            .unwrap()
            .not_taken
            .is_empty()
    );
    t.boxes.exchange(&t.home, up, 0).unwrap();
    assert_eq!(t.boxes.homes[&t.home].stored, both);
    assert_eq!(
        t.boxes.put(&t.phone, &t.place, t.frame(Way::ToMac, 2)),
        Err(No::Full)
    );
    let head = Head {
        n: 2,
        fresh: true,
        ..step.head().unwrap()
    };
    let fresh = Frame::new(&head, b"x").unwrap();
    let up = Up {
        taken: mark(1),
        frames: vec![fresh.clone()],
        ..Up::default()
    };
    assert!(
        t.boxes
            .exchange(&t.home, up, 0)
            .unwrap()
            .not_taken
            .is_empty()
    );
    assert_eq!(t.boxes.homes[&t.home].stored, fresh.len());
    t.boxes
        .put(&t.phone, &t.place, t.frame(Way::ToMac, 2))
        .unwrap();
    t.boxes
        .empty(&t.home, &t.place, Some(step.clone()))
        .unwrap();
    assert_eq!(t.boxes.homes[&t.home].stored, step.len());
    t.boxes.empty(&t.home, &t.place, None).unwrap();
    t.boxes.empty(&t.home, &t.place, None).unwrap();
    assert_eq!(t.gives(0), Err(No::Nobody));
    assert_eq!(t.boxes.homes[&t.home].stored, 0);
    t.boxes
        .place(&t.home, t.place.clone(), now_is(&t.phone))
        .unwrap();
    t.boxes.put_down(&t.home, step).unwrap();
    t.boxes.empty(&t.home, &t.place, None).unwrap();
    assert_eq!(t.boxes.homes[&t.home].stored, 0);
}

#[test]
fn a_last_frame_must_fit_in_place_of_what_goes() {
    let mut t = new();
    let last = t.frame(Way::ToPhone, 1);
    t.boxes.limits.stored = Some(last.len());
    t.boxes.put_down(&t.home, last.clone()).unwrap();
    t.boxes
        .empty(&t.home, &t.place, Some(last.clone()))
        .unwrap();
    let closed = t.place;
    t.place = PlaceId::random().unwrap();
    t.boxes
        .place(&t.home, t.place.clone(), now_is(&t.phone))
        .unwrap();
    for _ in 0..2 {
        let next = t.frame(Way::ToPhone, 2);
        assert_eq!(t.boxes.empty(&t.home, &t.place, Some(next)), Err(No::Full));
        assert_eq!(t.boxes.homes[&t.home].stored, last.len());
        assert_eq!(t.gives(1), Ok(0));
    }
    t.boxes.empty(&t.home, &closed, None).unwrap();
    t.boxes
        .put(&t.phone, &t.place, t.frame(Way::ToMac, 1))
        .unwrap();
}

#[test]
fn a_door_taken_away_between_checks_cant_start_looking() {
    let mut t = new();
    t.boxes.may(&t.phone, &t.place, May::Take).unwrap();
    let mut put_only = now_is(&t.phone);
    put_only.doors[0].may = May::Put;
    t.boxes.place(&t.home, t.place.clone(), put_only).unwrap();
    let _looking = t.boxes.looks(&t.place, &t.phone, true);
    let down = t.boxes.exchange(&t.home, Up::default(), 1).unwrap();
    assert!(down.looking.is_empty());
}

#[test]
fn enabling_the_limit_counts_the_last_second_of_unlimited_work() {
    use crate::rooms::Live;
    use nonlinear_wire::carry::News;
    let mut live = Live::default();
    live.limits.per_second = None;
    let first = PlaceId::random().unwrap();
    let other = PlaceId::random().unwrap();
    for look in [false, true] {
        assert!(matches!(
            live.send(&first, &first, &mut 0, (look, 0), 100, 100),
            News::Pace { accepted: true, .. }
        ));
    }
    live.limits.per_second = Some(1);
    assert!(matches!(
        live.send(&other, &other, &mut 0, (false, 0), 1099, 1099),
        News::Pace {
            accepted: false,
            ..
        }
    ));
    assert!(matches!(
        live.send(&first, &first, &mut 0, (false, 0), 1100, 1100),
        News::Pace { accepted: true, .. }
    ));
}

#[test]
fn twenty_in_any_second_and_the_pace_doubles_at_half_a_day() {
    use crate::rooms::Live;
    use nonlinear_wire::carry::News;
    let mut live = Live::default();
    live.limits.per_day = Some(40);
    let people: Vec<_> = (0..26).map(|_| PlaceId::random().unwrap()).collect();
    for (i, person) in people.iter().enumerate() {
        let ms = match i {
            0..=1 => 100,
            2..=3 => 200,
            4..=5 => 300,
            6..=9 => 500,
            10..=24 => 1250,
            _ => 2500,
        };
        assert_eq!(
            live.send(person, person, &mut 0, (false, 0), 100, 100),
            News::Pace {
                ms: if i >= 19 { ms * 2 } else { ms },
                accepted: i < 20
            }
        );
    }
    assert!(matches!(
        live.send(&people[0], &people[0], &mut 0, (false, 0), 1099, 1099),
        News::Pace {
            accepted: false,
            ..
        }
    ));
    assert!(matches!(
        live.send(&people[1], &people[1], &mut 0, (false, 0), 1100, 1100),
        News::Pace { accepted: true, .. }
    ));
    assert_eq!(live.today(1101).values().sum::<u64>(), 21);
    assert!(live.today(86400000).is_empty());
}

#[test]
fn a_reader_can_only_send_a_look_once_a_second() {
    use crate::rooms::Live;
    use nonlinear_wire::carry::News;
    let person = PlaceId::random().unwrap();
    let mut live = Live::default();
    let mut turn = 0;
    assert_eq!(
        live.send(&person, &person, &mut turn, (true, 1000), 100, 100),
        News::Pace {
            ms: 1000,
            accepted: true
        }
    );
    assert_eq!(
        live.send(&person, &person, &mut turn, (true, 1000), 1099, 1099),
        News::Wait {
            ms: 1000,
            place: None
        }
    );
    assert!(matches!(
        live.send(&person, &person, &mut turn, (true, 1000), 2098, 2098),
        News::Wait {
            ms: 1,
            place: Some(_)
        }
    ));
    assert!(matches!(
        live.send(&person, &person, &mut turn, (true, 1000), 2099, 2099),
        News::Pace { accepted: true, .. }
    ));
}

#[test]
fn a_step_shares_its_bytes_with_the_lane() {
    let mut t = new();
    let f = t.frame(Way::ToPhone, 1);
    t.boxes.put_down(&t.home, f).unwrap();
    let stored = &t.boxes.places[&t.place]
        .down
        .frames
        .values()
        .next()
        .unwrap()
        .1;
    let sent = stored.clone();
    assert_eq!(stored.0.as_ptr(), sent.0.as_ptr());
}

#[test]
fn setting_the_clock_back_does_not_stop_a_room() {
    use crate::rooms::Live;
    let mut live = Live::default();
    let id = PlaceId::random().unwrap();
    live.send(&id, &id, &mut 0, (false, 0), 100, 3_600_100);
    assert!(matches!(
        live.send(&id, &id, &mut 0, (false, 0), 200, 200),
        nonlinear_wire::carry::News::Pace { accepted: true, .. }
    ));
}

#[test]
fn early_wait_has_a_ceiling_and_a_fresh_start() {
    use nonlinear_wire::carry::News;
    let id = PlaceId::random().unwrap();
    let mut live = crate::rooms::Live::default();
    let mut now = 0;
    let mut turn = 0;
    for expected in [1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000, 1000] {
        assert!(matches!(
            live.send(&id, &id, &mut turn, (false, 100), now, now),
            News::Pace { accepted: true, .. }
        ));
        assert_eq!(
            live.send(&id, &id, &mut turn, (false, 100), now, now),
            News::Wait {
                place: None,
                ms: expected
            }
        );
        now += expected as i64;
        if now == 183000 {
            now += 300000;
        }
    }
    live.limits.early_wait = None;
    live.send(&id, &id, &mut turn, (false, 100), now, now);
    assert!(matches!(
        live.send(&id, &id, &mut turn, (false, 100), now, now),
        News::Pace {
            accepted: false,
            ..
        }
    ));
}
