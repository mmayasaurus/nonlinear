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
fn what_a_closed_place_still_gives_is_gone_after_30_days() {
    let mut t = new();
    let last = t.frame(Way::ToPhone, 1);
    t.boxes.empty(&t.home, &t.place, Some(last), 1000).unwrap();
    assert_eq!(t.gives(1000 + CLOSED_FOR - 1), Ok(1));
    assert_eq!(t.gives(1000 + CLOSED_FOR), Err(No::Nobody));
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
    t.boxes.homes.insert(other.clone(), None);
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
    let closed = t.boxes.empty(&other, &t.place, None, 5);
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
