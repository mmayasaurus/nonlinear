//! The same checks go through any carrier that offers a line.
use crate::marks::room;
use crate::{Kit, Opened, Seen, Stop, as_it_is, frame, not_looked_at, same, wrong};
use nonlinear_server::carry::{CarryError, Line};
use nonlinear_wire::carry::{
    AtDoor, CarrierPart, DoorKey, Frame, Mark, May, News, PlaceId, PlaceKind, Say, Taken, Up, Way,
};
use std::time::{Duration, Instant};

fn at(one: &Opened) -> AtDoor {
    AtDoor {
        place: one.name.clone(),
        key: one.key.clone(),
        after: Mark::default(),
        looking: false,
    }
}

fn need(kit: &Kit, parts: &[CarrierPart], places: u64, lines: u64) -> Seen {
    let about = kit.carrier.about(&kit.home)?;
    if !parts.iter().all(|p| about.parts.contains(p)) {
        return not_looked_at("it doesn't offer all the parts this needs");
    }
    if parts.contains(&CarrierPart::Room) && about.limits.piece.is_some_and(|n| n < 256) {
        return not_looked_at("the live frames need a piece of at least 256 bytes");
    }
    if about.limits.lines.is_some_and(|n| n < lines)
        || about.limits.places.is_some_and(|n| n <= places)
    {
        return not_looked_at("this needs more lines or places than it offers");
    }
    Ok(())
}

fn next(line: &mut dyn Line) -> Result<(News, Vec<Frame>), Stop> {
    line.receive(Duration::from_secs(3))?
        .ok_or_else(|| Stop::Wrong("Nothing came on the line.".into()))
}

fn shut(line: &mut dyn Line) -> Seen {
    let since = Instant::now();
    if !matches!(
        line.receive(Duration::from_secs(1)),
        Err(CarryError::NotThere)
    ) || since.elapsed() > Duration::from_secs(1)
    {
        return wrong("the line didn't end within a second");
    }
    Ok(())
}

pub(crate) fn one_line_carries_the_log_mail_and_what_is_open(kit: &Kit) -> Seen {
    need(kit, &[CarrierPart::Log, CarrierPart::Line], 2, 1)?;
    room(kit, 1, 2)?;
    let log = kit.open_kind(PlaceKind::Log, May::Take)?;
    let mailbox = kit.open(May::Both)?;
    let mut line = kit.carrier.line(&[at(&log), at(&mailbox)], None)?;
    let line = &mut *line;
    line.send(
        &Say::Looking {
            place: log.name.clone(),
            yes: true,
        },
        None,
    )?;
    same("looking", &next(line)?, &(News::Looking, vec![]))?;
    let mail = mailbox.mail(1)?;
    for taken in [Taken::New, Taken::Before] {
        line.send(&Say::Mail, Some(&mail))?;
        same("the receipt", &next(line)?, &(News::Posted(taken), vec![]))?;
    }
    let step = frame(&log.head(Way::ToAll, 1, 1), 300)?;
    let phone = mailbox.step(1, 1)?;
    let down = kit.exchange(Up {
        frames: vec![step.clone(), phone.clone()],
        ..Up::default()
    })?;
    same("the mail", &down.mail, &vec![mail])?;
    same("what was open", &down.looking, &vec![log.name.clone()])?;
    let mut want = vec![step, phone];
    for _ in 0..2 {
        let (kind, got) = next(line)?;
        if kind != News::Step || got.len() != 1 || !want.contains(&got[0]) {
            return wrong("a step was lost or delivered twice");
        }
        want.retain(|f| f != &got[0]);
    }
    line.send(
        &Say::Looking {
            place: log.name.clone(),
            yes: false,
        },
        None,
    )?;
    same("no longer looking", &next(line)?, &(News::Looking, vec![]))?;
    same(
        "nothing open",
        &kit.exchange(Up::default())?.looking,
        &vec![],
    )?;
    let mut now = as_it_is(&[]);
    now.kind = PlaceKind::Log;
    kit.carrier.place(&kit.home, &log.name, &now)?;
    shut(line)
}

pub(crate) fn a_line_wakes_after_twenty_breaks(kit: &Kit) -> Seen {
    need(kit, &[CarrierPart::Log, CarrierPart::Line], 1, 1)?;
    let limits = crate::limits::available(kit)?;
    if limits.stored.is_some_and(|n| n < 42 * 512) || limits.piece.is_some_and(|n| n < 512) {
        return not_looked_at("the log needs room for 42 pieces");
    }
    let log = kit.open_kind(PlaceKind::Log, May::Take)?;
    let mut door = at(&log);
    let step = |n| frame(&log.head(Way::ToAll, 1, n), 300);
    for i in 0..=20 {
        let n = i * 2 + 1;
        let missed = step(n)?;
        kit.send(vec![missed.clone()])?;
        let mut line = kit.carrier.line(&[door.clone()], None)?;
        same(
            "while away",
            &next(&mut *line)?,
            &(News::Step, vec![missed]),
        )?;
        let live = step(n + 1)?;
        kit.send(vec![live.clone()])?;
        same(
            "after waking",
            &next(&mut *line)?,
            &(News::Step, vec![live]),
        )?;
        door.after = Mark {
            series: 1,
            n: n + 1,
        };
    }
    Ok(())
}

pub(crate) fn the_first_message_must_fit_every_door_and_origin(kit: &Kit) -> Seen {
    need(kit, &[CarrierPart::Line], 2, 1)?;
    let one = kit.open(May::Both)?;
    let two = kit.open(May::Take)?;
    let page = "https://app.example";
    let mut now = as_it_is(&[(&one.key, May::Both)]);
    now.app_at = Some(page.into());
    kit.carrier.place(&kit.home, &one.name, &now)?;
    let mut wrong_key = at(&two);
    wrong_key.key = DoorKey::random()?;
    let mut missing = at(&two);
    missing.place = PlaceId::random()?;
    crate::boxes::same_time(&wrong_key, &missing, |bad| {
        let start = Instant::now();
        let got = kit.carrier.line(&[at(&one), bad.clone()], None).map(drop);
        same("an unknown door", &got, &Err(CarryError::NotOurs))?;
        Ok(start.elapsed())
    })?;
    for (bad, origin) in [
        (at(&two), Some(page)),
        (at(&two), Some("null")),
        (at(&one), None),
    ] {
        let got = kit.carrier.line(&[at(&one), bad], origin).map(drop);
        same("an unknown door or page", &got, &Err(CarryError::NotOurs))?;
    }
    let mut line = kit.carrier.line(&[at(&one)], Some(page))?;
    now.app_at = None;
    kit.carrier.place(&kit.home, &one.name, &now)?;
    shut(&mut *line)
}

// Without a common order, a sender reserves a turn for a choice that needs one.
fn first(line: &mut dyn Line, place: &PlaceId) -> Seen {
    let id = PlaceId::random()?;
    let mut ask = |id| {
        line.send(
            &Say::First {
                place: place.clone(),
                id,
            },
            None,
        )?;
        match next(line)? {
            (News::First(n), frames) if frames.is_empty() && n > 0 => Ok(n),
            _ => wrong("the room gave no turn"),
        }
    };
    let number = ask(id.clone())?;
    same("the same turn after a retry", &ask(id)?, &number)?;
    if ask(PlaceId::random()?)? <= number {
        return wrong("the next turn did not advance");
    }
    Ok(())
}

pub(crate) fn a_room_remembers_no_messages_and_gives_everybody_one_order(kit: &Kit) -> Seen {
    need(kit, &[CarrierPart::Line, CarrierPart::Room], 1, 100)?;
    let about = kit.carrier.about(&kit.home)?;
    let one = kit.open_kind(PlaceKind::Room, May::Both)?;
    let mut now = as_it_is(&[]);
    now.kind = PlaceKind::Room;
    let mut doors = Vec::new();
    for _ in 0..100 {
        let mut door = at(&one);
        door.key = DoorKey::random()?;
        now.doors.extend(as_it_is(&[(&door.key, May::Both)]).doors);
        doors.push(door);
    }
    kit.carrier.place(&kit.home, &one.name, &now)?;
    let open = |door: &AtDoor| kit.carrier.line(std::slice::from_ref(door), None);
    same(
        "a door off the list",
        &open(&at(&one)).map(drop),
        &Err(CarryError::NotOurs),
    )?;
    let mut lines = doors.iter().map(open).collect::<Result<Vec<_>, _>>()?;
    if !about.numbered {
        first(&mut *lines[0], &one.name)?;
    }
    let mut sent = Vec::new();
    for (i, line) in lines.iter_mut().take(5).enumerate() {
        let piece = frame(&one.head(Way::ToAll, 1, i as u64 + 1), 100)?;
        line.send(&Say::Live, Some(&piece))?;
        sent.push(piece);
    }
    let mut order = None;
    for (i, line) in lines.iter_mut().enumerate() {
        let mut got = Vec::new();
        let mut paced = false;
        for _ in 0..5 + usize::from(i < 5 && about.measured) {
            let (news, frames) = next(&mut **line)?;
            match news {
                News::Live {
                    number,
                    look: false,
                } if frames.len() == 1 => {
                    if about.numbered && number != Some(got.len() as u64 + 1) {
                        return wrong("the room missed a number");
                    }
                    got.push(frames[0].clone());
                }
                News::Pace { ms, accepted: true }
                    if i < 5 && !paced && frames.is_empty() && [100, 200, 300].contains(&ms) =>
                {
                    paced = true
                }
                _ => return wrong("a line heard something besides its own pace and the messages"),
            }
        }
        if got.len() != 5 || !sent.iter().all(|f| got.contains(f)) {
            return wrong("a room lost a message");
        }
        if about.numbered {
            same("the order", &got, order.get_or_insert_with(|| got.clone()))?;
        }
    }
    drop(lines);
    let mut again = open(&doors[0])?;
    same(
        "a room keeps nothing",
        &again.receive(Duration::from_millis(150))?,
        &None,
    )?;
    kit.carrier.empty(&kit.home, &one.name, None)?;
    shut(&mut *again)
}

pub(crate) fn two_doors_of_one_person_share_the_pace_and_the_wait(kit: &Kit) -> Seen {
    need(kit, &[CarrierPart::Line, CarrierPart::Room], 2, 2)?;
    let one = kit.open_kind(PlaceKind::Room, May::Both)?;
    let two = kit.open_kind(PlaceKind::Room, May::Both)?;
    let person = PlaceId::random()?;
    for room in [&one, &two] {
        let mut now = as_it_is(&[(&room.key, May::Both)]);
        now.kind = PlaceKind::Room;
        now.doors[0].person = Some(person.clone());
        now.doors[0].most = Some(1.0);
        kit.carrier.place(&kit.home, &room.name, &now)?;
    }
    let open = |one| kit.carrier.line(&[at(one)], None);
    let send = |line: &mut dyn Line, one: &Opened, n| -> Seen {
        Ok(line.send(&Say::Live, Some(&frame(&one.head(Way::ToAll, 1, n), 100)?))?)
    };
    if !kit.carrier.about(&kit.home)?.measured {
        // Without a carrier meter the sender must keep time itself, across doors.
        let mut line = open(&one)?;
        send(&mut *line, &one, 1)?;
        let (kind, _) = next(&mut *line)?;
        if !matches!(kind, News::Live { .. }) {
            return wrong("the room didn't pass on the first bundle");
        }
        std::thread::sleep(Duration::from_secs(1));
        let mut other = open(&two)?;
        send(&mut *other, &two, 2)?;
        return match next(&mut *other)? {
            (News::Live { .. }, frames) if frames.len() == 1 => Ok(()),
            _ => wrong("the room didn't pass on the next bundle"),
        };
    }
    let mut a = open(&one)?;
    let mut b = open(&two)?;
    send(&mut *a, &one, 1)?;
    same(
        "the pace",
        &next(&mut *a)?,
        &(
            News::Pace {
                ms: 1000,
                accepted: true,
            },
            vec![],
        ),
    )?;
    send(&mut *b, &two, 1)?;
    for wait in [1000, 2000] {
        same(
            "the wait",
            &next(&mut *b)?,
            &(News::Wait { ms: wait }, vec![]),
        )?;
        shut(&mut *b)?;
        same(
            "a new start during the wait",
            &open(&one).map(drop),
            &Err(CarryError::NotOurs),
        )?;
        if wait == 1000 {
            std::thread::sleep(Duration::from_millis(1050));
            b = open(&two)?;
            send(&mut *b, &two, 2)?;
            same(
                "after the wait",
                &next(&mut *b)?,
                &(
                    News::Pace {
                        ms: 1000,
                        accepted: true,
                    },
                    vec![],
                ),
            )?;
            next(&mut *b)?;
            send(&mut *b, &two, 3)?;
        }
    }
    let home = kit.carrier.about(&kit.home)?;
    same("the person's day", &home.live_today.get(&person), &Some(&2))?;
    same(
        "no counts at a door",
        &kit.carrier.about(&one.key)?.live_today.len(),
        &0,
    )
}

pub(crate) fn a_slow_reader_cannot_hold_up_a_room(kit: &Kit) -> Seen {
    need(kit, &[CarrierPart::Line, CarrierPart::Room], 1, 3)?;
    let room = kit.open_kind(PlaceKind::Room, May::Both)?;
    let limit = kit
        .carrier
        .about(&kit.home)?
        .limits
        .piece
        .unwrap_or(512 * 1024);
    if limit < 32768 {
        return not_looked_at("the pieces are too small to fill a connection quickly");
    }
    let open = || kit.carrier.line(&[at(&room)], None);
    let measured = kit.carrier.about(&kit.home)?.measured;
    let _slow = open()?;
    let mut fast = open()?;
    let mut writer = open()?;
    for n in 1..=16 {
        let f = crate::limits::of_size(&room.head(Way::ToAll, 1, n), limit.min(512 * 1024))?;
        writer.send(&Say::Live, Some(&f))?;
        let ms = if measured {
            let (News::Pace { ms, accepted: true }, _) = next(&mut *writer)? else {
                return wrong("a slow reader stopped the writer");
            };
            ms
        } else {
            100
        };
        let sent = next(&mut *writer)?;
        let got = next(&mut *fast)?;
        if sent != got || got.1 != [f] {
            return wrong("one reader held another up");
        }
        std::thread::sleep(Duration::from_millis(ms.min(2000) + 5));
    }
    Ok(())
}

pub(crate) fn a_room_only_lets_a_reader_send_a_look(kit: &Kit) -> Seen {
    need(kit, &[CarrierPart::Line, CarrierPart::Room], 1, 1)?;
    let room = kit.open_kind(PlaceKind::Room, May::Take)?;
    let mut line = kit.carrier.line(&[at(&room)], None)?;
    let f = frame(&room.head(Way::ToAll, 1, 1), 20)?;
    line.send(&Say::Look, Some(&f))?;
    if kit.carrier.about(&kit.home)?.measured {
        same(
            "a reader's pace",
            &next(&mut *line)?,
            &(
                News::Pace {
                    ms: 1000,
                    accepted: true,
                },
                vec![],
            ),
        )?;
    }
    let (kind, frames) = next(&mut *line)?;
    if !matches!(kind, News::Live { look: true, .. }) || frames != [f.clone()] {
        return wrong("a look came as a change");
    }
    line.send(&Say::Live, Some(&f))?;
    shut(&mut *line)
}

pub(crate) fn an_expiring_door_ends_a_sleeping_line(kit: &Kit) -> Seen {
    need(kit, &[CarrierPart::Line], 1, 1)?;
    let one = kit.open(May::Take)?;
    let mut now = as_it_is(&[(&one.key, May::Take)]);
    now.until = Some(kit.exchange(Up::default())?.now + 500);
    kit.carrier.place(&kit.home, &one.name, &now)?;
    let mut line = kit.carrier.line(&[at(&one)], None)?;
    shut(&mut *line)
}

pub(crate) fn an_open_log_waits_for_a_gap_and_starts_at_its_door(kit: &Kit) -> Seen {
    need(kit, &[CarrierPart::Log, CarrierPart::Line], 1, 1)?;
    room(kit, 0, 4)?;
    let log = kit.open_kind(PlaceKind::Log, May::Take)?;
    let mut now = as_it_is(&[(&log.key, May::Take)]);
    now.kind = PlaceKind::Log;
    now.doors[0].first = Some(Mark { series: 1, n: 2 });
    kit.carrier.place(&kit.home, &log.name, &now)?;
    let step = |n| frame(&log.head(Way::ToAll, 1, n), 100);
    let first = step(2)?;
    let late = step(3)?;
    let last = step(4)?;
    kit.send(vec![step(1)?, first.clone()])?;
    let mut line = kit.carrier.line(&[at(&log)], None)?;
    same(
        "the first visible step",
        &next(&mut *line)?,
        &(News::Step, vec![first]),
    )?;
    kit.send(vec![last.clone()])?;
    same("a gap", &line.receive(Duration::from_millis(100))?, &None)?;
    kit.send(vec![late.clone()])?;
    for want in [late, last] {
        same("after a gap", &next(&mut *line)?, &(News::Step, vec![want]))?;
    }
    Ok(())
}

pub(crate) fn a_line_hears_nothing_from_another_room(kit: &Kit) -> Seen {
    need(kit, &[CarrierPart::Line, CarrierPart::Room], 2, 2)?;
    let one = kit.open_kind(PlaceKind::Room, May::Both)?;
    let two = kit.open_kind(PlaceKind::Room, May::Both)?;
    let mut listener = kit.carrier.line(&[at(&one)], None)?;
    let mut sender = kit.carrier.line(&[at(&two)], None)?;
    let frame = frame(&two.head(Way::ToAll, 1, 1), 100)?;
    sender.send(&Say::Live, Some(&frame))?;
    if kit.carrier.about(&kit.home)?.measured {
        let (news, frames) = next(&mut *sender)?;
        if !matches!(news, News::Pace { accepted: true, .. }) || !frames.is_empty() {
            return wrong("the sender heard more than its pace");
        }
    }
    same("what was sent", &next(&mut *sender)?.1, &vec![frame])?;
    same(
        "another room",
        &listener.receive(Duration::from_millis(150))?,
        &None,
    )?;
    let about = kit.carrier.about(&one.key)?;
    if about.live.is_some()
        || !about.requests_today.is_empty()
        || !about.live_today.is_empty()
        || about.limits.allowance.iter().any(|a| a.used.is_some())
    {
        return wrong("a door learned another room's counts");
    }
    listener.send(
        &Say::Live,
        Some(&crate::frame(&two.head(Way::ToAll, 1, 2), 100)?),
    )?;
    shut(&mut *listener)?;
    same(
        "a send outside the line",
        &sender.receive(Duration::from_millis(150))?,
        &None,
    )
}

pub(crate) fn all_rooms_share_one_second_and_each_person_keeps_their_day(kit: &Kit) -> Seen {
    use nonlinear_wire::carry::LiveLimits;
    need(kit, &[CarrierPart::Line, CarrierPart::Room], 2, 2)?;
    let about = kit.carrier.about(&kit.home)?;
    if !about.measured {
        return not_looked_at("the home measures instead. The two-door check tries that way");
    }
    let previous = about
        .live
        .ok_or_else(|| Stop::Wrong("the home can't see its live limits".into()))?;
    let a = kit.open_kind(PlaceKind::Room, May::Both)?;
    let b = kit.open_kind(PlaceKind::Room, May::Both)?;
    let set = |live| {
        kit.exchange(Up {
            live: Some(live),
            ..Default::default()
        })
        .map(drop)
    };
    // A preceding check may still have bundles in the rolling second.
    std::thread::sleep(Duration::from_millis(1050));
    set(LiveLimits {
        per_second: Some(1),
        person_day: Some(1),
        ..Default::default()
    })?;
    let check = || {
        let open = |room: &Opened| kit.carrier.line(&[at(room)], None);
        let mut first = open(&a)?;
        let mut second = open(&b)?;
        let send = |room: &Opened, line: &mut dyn Line| -> Result<bool, Stop> {
            let piece = frame(&room.head(Way::ToAll, 1, 1), 32)?;
            line.send(&Say::Live, Some(&piece))?;
            let (News::Pace { ms, accepted }, empty) = next(line)? else {
                return wrong("a sender got no pace");
            };
            if ms != 2000 || !empty.is_empty() {
                return wrong("the pace didn't follow the home's limit");
            }
            if accepted {
                same("the accepted piece", &next(line)?.1, &vec![piece])?;
            }
            Ok(accepted)
        };
        same("the first room", &send(&a, &mut *first)?, &true)?;
        same(
            "the second room in that second",
            &send(&b, &mut *second)?,
            &false,
        )?;
        drop(first);
        same(
            "a fresh line with no day left",
            &open(&a).map(drop),
            &Err(CarryError::NotOurs),
        )?;
        std::thread::sleep(Duration::from_millis(2050));
        same(
            "the second room at its next turn",
            &send(&b, &mut *second)?,
            &true,
        )
    };
    let result = check();
    set(previous)?;
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::VecDeque;
    struct Unnumbered(VecDeque<u64>);
    impl Line for Unnumbered {
        fn send(&mut self, _: &Say, _: Option<&Frame>) -> Result<(), CarryError> {
            Ok(())
        }
        fn receive(&mut self, _: Duration) -> Result<Option<(News, Vec<Frame>)>, CarryError> {
            Ok(self.0.pop_front().map(|n| (News::First(n), vec![])))
        }
    }
    #[test]
    fn a_room_without_numbers_must_give_the_same_turn_on_retry() -> Result<(), Stop> {
        let room = PlaceId::random()?;
        for (numbers, ok) in [([8, 8, 9], true), ([8, 9, 10], false), ([8, 8, 8], false)] {
            let mut line = Unnumbered(numbers.into());
            assert_eq!(first(&mut line, &room).is_ok(), ok);
        }
        Ok(())
    }
}
