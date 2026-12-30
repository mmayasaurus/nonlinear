//! The part `box`, and with it `wait`.

use std::thread;
use std::time::{Duration, Instant};

use nonlinear_server::carry::{Asking, CarryError};
use nonlinear_wire::carry::{
    CARRY, CARRY_HEADER, CarrierLimits, CarrierPart, DoorKey, Frame, Frames, Mark, May, NotTaken,
    PlaceId, Taken, Up, Way, WhyNot, unbundle,
};
use serde_json::Value;

use crate::marks::{mail_in_order, room, steps_after};
use crate::{
    Kit, LONG, Opened, Seen, Stop, as_it_is, frame, misfit, not_looked_at, refused, same, until,
    wrong,
};

const NOT_OURS: CarryError = CarryError::NotOurs;

fn places(limits: &CarrierLimits, count: u64) -> Seen {
    if limits.places.is_some_and(|most| most < count) {
        return not_looked_at(format!("this check needs room for {count} places"));
    }
    Ok(())
}

pub(crate) fn without_a_key_with_a_wrong_one_and_with_anothers_the_answer_is_the_same(
    kit: &Kit,
) -> Seen {
    places(&kit.carrier.about(&kit.home)?.limits, 2)?;
    let (one, other) = (kit.open(May::Both)?, kit.open(May::Both)?);
    let (nowhere, stranger) = (PlaceId::random()?, DoorKey::random()?);
    let (from, how) = (Mark::default(), Asking::default());
    let before = kit.exchange(Up::default())?.strangers;
    for key in [&stranger, &other.key] {
        let got = kit.carrier.after(key, &one.name, from, &how);
        refused("reading with an incorrect key", got, &NOT_OURS)?;
        let got = kit.carrier.put(key, &one.name, &one.mail(1)?);
        refused("writing with an incorrect key", got, &NOT_OURS)?;
    }
    let got = kit.carrier.after(&one.key, &nowhere, from, &how);
    refused("reading from a missing place", got, &NOT_OURS)?;
    refused(
        "about, for a stranger",
        kit.carrier.about(&stranger),
        &NOT_OURS,
    )?;
    kit.carrier.about(&one.key)?;
    if kit
        .exchange(Up::default())?
        .strangers
        .saturating_sub(before)
        < 6
    {
        return wrong("some of the six refusals were missing from strangers");
    }

    // The same once more, byte for byte.
    let web = kit.web()?;
    let mail = one.mail(1)?.0;
    let bearer = |key: &str| format!("Bearer {key}");
    let keys = [
        None,
        Some(bearer(stranger.as_str())),
        Some(bearer(other.key.as_str())),
        Some(bearer("short")),
        Some(format!("Basic {}", one.key.as_str())),
    ];
    let place = |name: &str| format!("/v1/place/{name}");
    let key = bearer(one.key.as_str());
    let yes = web.send("GET", "/v1/about", &[("authorization", &key)], b"")?;
    same("about with a door key", &yes.status, &200)?;
    same(
        "cache-control on a yes",
        &yes.header("cache-control"),
        &Some("no-store"),
    )?;

    let timed = |name: &PlaceId| {
        let path = place(name.as_str()) + "/after/0/0";
        let start = Instant::now();
        let got = web.send(
            "GET",
            &path,
            &[("authorization", &bearer(stranger.as_str()))],
            b"",
        )?;
        same("a stranger", &got.status, &404)?;
        Ok::<_, Stop>(start.elapsed())
    };
    same_time(&one.name, &nowhere, timed)?;
    let mut asked = Vec::new();
    for name in [one.name.as_str(), nowhere.as_str(), "a", ""] {
        asked.push(("GET", place(name) + "/after/0/0"));
        asked.push(("GET", place(name) + "/after/x/-1"));
        asked.push(("POST", place(name)));
        asked.push(("PUT", place(name)));
        asked.push(("DELETE", place(name)));
        asked.push(("PATCH", place(name)));
        asked.push(("OPTIONS", place(name)));
    }
    asked.push(("POST", "/v1/exchange".into()));
    asked.push(("GET", "/v1/nothing".into()));
    let mut first = None;
    for (method, path) in &asked {
        for key in &keys {
            let mut headers = vec![("origin", "https://app.example")];
            for with_origin in [true, false] {
                if !with_origin {
                    headers.clear();
                }
                headers.extend(key.as_ref().map(|key| ("authorization", key.as_str())));
                let got = web.send(method, path, &headers, &mail)?;
                let first = first.get_or_insert_with(|| got.clone());
                same(&format!("the answer to {method} {path}"), &got, first)?;
            }
        }
    }
    let first = first.ok_or(Stop::Wrong("nothing was asked".into()))?;
    same("its status", &first.status, &404)?;
    same("its body", &first.body, &vec![])?;
    let nonlinear = first
        .headers
        .iter()
        .filter(|(name, _)| name == CARRY_HEADER)
        .map(|(_, value)| value.as_str());
    if !crate::raw::speaks_carry(nonlinear) {
        return wrong(format!(
            "the header {CARRY_HEADER}: got {:?}, and it doesn't include {CARRY}",
            first.header(CARRY_HEADER)
        ));
    }
    let kept = first.header("cache-control");
    same("the header cache-control", &kept, &Some("no-store"))
}

pub(crate) fn a_door_that_may_take_cant_put_and_the_other_way_round(kit: &Kit) -> Seen {
    places(&room(kit, 1, 0)?, 2)?;
    let (takes, puts) = (kit.open(May::Take)?, kit.open(May::Put)?);
    let got = kit.carrier.put(&takes.key, &takes.name, &takes.mail(1)?);
    refused("putting at a door that may take", got, &NOT_OURS)?;
    refused("taking at a door that may put", puts.after(0, 0), &NOT_OURS)?;
    takes.after(0, 0)?;
    kit.carrier.put(&puts.key, &puts.name, &puts.mail(1)?)?;
    same(
        "mail at the door that may take",
        &kit.mail(&takes.name)?.len(),
        &0,
    )?;
    same(
        "mail at the door that may put",
        &kit.mail(&puts.name)?.len(),
        &1,
    )
}

pub(crate) fn only_the_home_opens_closes_and_exchanges(kit: &Kit) -> Seen {
    room(kit, 0, 1)?;
    let one = kit.open(May::Both)?;
    let step = one.step(1, 1)?;
    kit.send(vec![step.clone()])?;
    let doors = as_it_is(&[(&one.key, May::Both)]);
    for key in [&one.key, &DoorKey::random()?] {
        let got = kit.carrier.place(key, &PlaceId::random()?, &doors);
        refused("opening a place with another key", got, &NOT_OURS)?;
        let got = kit.carrier.place(key, &one.name, &as_it_is(&[]));
        refused("changing a place with another key", got, &NOT_OURS)?;
        let got = kit.carrier.empty(key, &one.name, None);
        refused("closing a place with another key", got, &NOT_OURS)?;
        let got = kit.carrier.exchange(key, &Up::default());
        refused("an exchange with another key", got, &NOT_OURS)?;
    }
    // And the home's key is none for a door.
    let how = Asking::default();
    let got = kit
        .carrier
        .after(&kit.home, &one.name, Mark::default(), &how);
    refused("taking at a door with the home's key", got, &NOT_OURS)?;
    same(
        "what is there after all that",
        &one.after(0, 0)?.frames,
        &vec![step],
    )
}

pub(crate) fn two_puts_of_the_same_number_leave_one(kit: &Kit) -> Seen {
    room(kit, 2, 2)?;
    let one = kit.open(May::Both)?;
    let put = |frame: &Frame| kit.carrier.put(&one.key, &one.name, frame);
    let (first, again, second) = (one.mail(1)?, one.mail(1)?, one.mail(2)?);
    same("the first", &put(&first)?, &Taken::New)?;
    same("the same number again", &put(&again)?, &Taken::Before)?;
    same("the next number", &put(&second)?, &Taken::New)?;
    for _ in 0..2 {
        let both = vec![first.clone(), second.clone()];
        same(
            "the mail, until the home has it",
            &kit.mail(&one.name)?,
            &both,
        )?;
    }
    let taken = one.taken(1);
    kit.exchange(Up {
        taken,
        ..Up::default()
    })?;
    let left = vec![second];
    same(
        "the mail after the first was taken",
        &kit.mail(&one.name)?,
        &left,
    )?;
    same(
        "a number that the home has had",
        &put(&again)?,
        &Taken::Before,
    )?;
    same("the mail after that", &kit.mail(&one.name)?, &left)?;
    // Everybody tries the same mark with different bytes. The one who heard
    // "new" has to be the one whose bytes the home gets.
    let tries: Vec<_> = (0..20).map(|_| one.mail(3)).collect::<Result<_, _>>()?;
    let start = std::sync::Barrier::new(tries.len());
    let mut new = Vec::new();
    thread::scope(|scope| {
        let all: Vec<_> = tries
            .iter()
            .map(|mail| {
                scope.spawn(|| {
                    start.wait();
                    put(mail)
                })
            })
            .collect();
        for (call, mail) in all.into_iter().zip(&tries) {
            if call
                .join()
                .map_err(|_| Stop::Wrong("The test kit stopped unexpectedly.".into()))??
                == Taken::New
            {
                new.push(mail.clone());
            }
        }
        Ok::<_, Stop>(())
    })?;
    same("new answers for one mark", &new.len(), &1)?;
    let mut want = left;
    want.extend(new);
    same("whose mail was kept", &kit.mail(&one.name)?, &want)?;
    for n in [3, 1] {
        kit.exchange(Up {
            taken: one.taken(n),
            ..Up::default()
        })?;
    }
    same(
        "an old acknowledgement after a new one",
        &put(&want[0])?,
        &Taken::Before,
    )?;
    same(
        "mail after an old acknowledgement",
        &kit.mail(&one.name)?.len(),
        &0,
    )?;
    // The same downwards.
    let (step, other) = (one.step(5, 1)?, one.step(5, 1)?);
    kit.send(vec![step.clone(), other.clone()])?;
    kit.send(vec![other])?;
    let later = one.step(6, 1)?;
    kit.send(vec![later.clone()])?;
    steps_after(
        &one,
        Mark::default(),
        &[step, later],
        "two series with the same number",
    )
}

pub(crate) fn fifty_puts_and_exchanges_at_once_lose_none(kit: &Kit) -> Seen {
    // All at once at one place, in whatever order they arrive.
    let limits = kit.carrier.about(&kit.home)?.limits;
    let one = kit.open(May::Both)?;
    let mail: Vec<Frame> = (1..=50).map(|n| one.mail(n)).collect::<Result<_, _>>()?;
    let steps: Vec<Frame> = (1..=50).map(|n| one.step(1, n)).collect::<Result<_, _>>()?;
    let waiting = mail.iter().map(Frame::len).sum::<u64>();
    let stored = waiting + steps.iter().map(Frame::len).sum::<u64>();
    if limits
        .piece
        .is_some_and(|n| mail.iter().chain(&steps).any(|it| it.len() > n))
        || limits.waiting.is_some_and(|n| n < waiting)
        || limits.stored.is_some_and(|n| n < stored)
    {
        return not_looked_at("insufficient space for 50 frames in each direction");
    }
    thread::scope(|scope| {
        let mut all = Vec::new();
        for (mail, step) in mail.iter().zip(&steps) {
            all.push(scope.spawn(|| {
                let taken = kit.carrier.put(&one.key, &one.name, mail)?;
                same("a new number", &taken, &Taken::New)
            }));
            all.push(scope.spawn(|| kit.send(vec![step.clone()])));
        }
        all.into_iter().try_for_each(joined)
    })?;
    mail_in_order(kit, &one, &mail)?;
    steps_after(&one, Mark::default(), &steps, "the steps")?;
    drop(one);

    // Five phones send one after the other, while the home takes what it gets.
    places(&limits, 5)?;
    let phones: Vec<_> = (0..5)
        .map(|_| kit.open(May::Both))
        .collect::<Result<_, _>>()?;
    let mut got = vec![Vec::new(); phones.len()];
    thread::scope(|scope| {
        let sending = phones.iter().map(|phone| {
            scope.spawn(|| {
                (1..=10).try_for_each(|n| {
                    let taken = kit.carrier.put(&phone.key, &phone.name, &phone.mail(n)?)?;
                    same("a new number", &taken, &Taken::New)
                })
            })
        });
        let sending: Vec<_> = sending.collect();
        let mut taken = Vec::new();
        until("all the mail", || {
            let up = Up {
                taken: std::mem::take(&mut taken),
                ..Up::default()
            };
            for frame in kit.exchange(up)?.mail {
                let head = frame
                    .head()
                    .ok_or(Stop::Wrong("mail without a head".into()))?;
                let which = phones
                    .iter()
                    .position(|it| it.name.as_str() == head.mailbox);
                // Another place may have mail too, if this carrier is in use.
                let Some(which) = which else { continue };
                same("the next number", &head.n, &(got[which].len() as u64 + 1))?;
                got[which].push(frame);
                taken.retain(|it: &nonlinear_wire::carry::MailMark| it.place != phones[which].name);
                taken.extend(phones[which].taken(head.n));
            }
            Ok(got.iter().all(|got| got.len() == 10))
        })?;
        sending.into_iter().try_for_each(joined)
    })
}

fn joined(thread: thread::ScopedJoinHandle<'_, Seen>) -> Seen {
    thread
        .join()
        .unwrap_or_else(|_| wrong("The test kit stopped unexpectedly."))
}

pub(crate) fn fresh_takes_the_older_ones_away_only_once_its_last_piece_is_there(kit: &Kit) -> Seen {
    let limits = room(kit, 2, 3)?;
    if limits.stored.is_some_and(|n| n < 7 * 512) {
        return not_looked_at("there isn't room for two wholes and a later step");
    }
    let one = kit.open(May::Both)?;
    let whole = |series: i64, first: u64| -> Result<Vec<Frame>, Stop> {
        let pieces = 1..=3u16;
        pieces
            .map(|piece| {
                let mut head = one.head(Way::ToPhone, series, first + u64::from(piece) - 1);
                (head.piece, head.fresh) = ((piece, 3), true);
                frame(&head, 300)
            })
            .collect()
    };
    let old = vec![one.step(1, 1)?, one.step(1, 2)?];
    kit.send(old.clone())?;
    // In order, and then with the last piece first.
    let (second, third) = (whole(2, 1)?, whole(2, 5)?);
    let mut before = old.clone();
    for (whole, order) in [(second, [0, 1, 2]), (third, [2, 0, 1])] {
        let mut now = before.clone();
        for (sent, piece) in order.into_iter().enumerate() {
            kit.send(vec![whole[piece].clone()])?;
            now.push(whole[piece].clone());
            now.sort_by_key(|frame| frame.head().map(|head| Mark::from(&head)));
            let want = if sent < 2 { &now } else { &whole };
            steps_after(&one, Mark::default(), want, "the frames after a piece")?;
        }
        before = whole;
    }
    kit.send(vec![old[1].clone()])?;
    steps_after(&one, Mark::default(), &before, "an old one, sent once more")?;
    let future = one.step(4, 1)?;
    let mut fresh = whole(3, 1)?;
    kit.send(vec![future.clone()])?;
    kit.send(fresh.clone())?;
    fresh.push(future);
    steps_after(
        &one,
        Mark::default(),
        &fresh,
        "a later series already there when a whole arrived",
    )?;
    // Mail stays until the home has it, whatever it says.
    let first = one.mail(1)?;
    let mut head = one.head(Way::ToMac, 0, 2);
    head.fresh = true;
    let second = frame(&head, 300)?;
    for mail in [&first, &second] {
        kit.carrier.put(&one.key, &one.name, mail)?;
    }
    let mail = kit.mail(&one.name)?;
    same("mail that says it is fresh", &mail, &vec![first, second])
}

pub(crate) fn a_closed_place_gives_only_its_last_frame(kit: &Kit) -> Seen {
    room(kit, 1, 2)?;
    let one = kit.open(May::Both)?;
    let empty = |last| kit.carrier.empty(&kit.home, &one.name, last);
    kit.send(vec![one.step(1, 1)?, one.step(1, 2)?])?;
    let waiting = one.mail(1)?;
    kit.carrier.put(&one.key, &one.name, &waiting)?;
    let (last, another, mail) = (one.step(1, 3)?, one.step(1, 4)?, one.mail(4)?);
    misfit("a last frame the wrong way", empty(Some(&mail)))?;
    same(
        "mail after a refused last frame",
        &kit.mail(&one.name)?,
        &vec![waiting],
    )?;
    let waits = kit.has(CarrierPart::Wait)?;
    let from = Mark { series: 1, n: 2 };
    let (got, waited) = while_waiting(&one, from, if waits { 15 } else { 0 }, || {
        Ok(empty(Some(&last))?)
    })?;
    let got = got?;
    if waits {
        same(
            "what came when the place closed",
            &got.frames,
            &vec![last.clone()],
        )?;
        waited.check(6, "the request kept waiting after the place closed")?;
    }
    // The home asks again if an answer got lost.
    empty(Some(&last))?;
    empty(Some(&another))?;
    for (series, n) in [(0, 0), (1, 3), (9, 9)] {
        let got = one.after(series, n)?.frames;
        same("what a closed place gives", &got, &vec![last.clone()])?;
    }
    let got = kit.carrier.put(&one.key, &one.name, &one.mail(2)?);
    refused("mail for a closed place", got, &NOT_OURS)?;
    if let Some(most) = kit
        .carrier
        .about(&kit.home)?
        .limits
        .piece
        .filter(|&n| n <= 64 * 1024 * 1024)
    {
        let big = frame(&one.head(Way::ToMac, 0, 3), most as usize)?;
        refused(
            "a large piece at a closed place",
            kit.carrier.put(&one.key, &one.name, &big),
            &NOT_OURS,
        )?;
    }
    same("mail from a closed place", &kit.mail(&one.name)?.len(), &0)?;
    let frames = vec![one.step(1, 5)?];
    let down = kit.exchange(Up {
        frames,
        ..Up::default()
    })?;
    let why = WhyNot::NoPlace;
    same(
        "a step for it",
        &down.not_taken,
        &vec![NotTaken { frame: 0, why }],
    )?;
    let doors = as_it_is(&[(&one.key, May::Both)]);
    let got = kit.carrier.place(&kit.home, &one.name, &doors);
    misfit("opening it again", got)?;

    // Catch a carrier that gives up the last frame after only a few seconds.
    thread::sleep(Duration::from_millis(5100));
    same(
        "the last frame after five seconds",
        &one.after(0, 0)?.frames,
        &vec![last.clone()],
    )?;
    empty(None)?;
    refused("a place taken away", one.after(0, 0), &NOT_OURS)?;
    empty(None)?;
    kit.carrier.place(&kit.home, &one.name, &doors)?;
    steps_after(&one, Mark::default(), &[], "the box opened again")?;
    empty(None)?;
    refused("a place without a last frame", one.after(0, 0), &NOT_OURS)
}

pub(crate) fn an_unpaired_place_goes_by_itself(kit: &Kit) -> Seen {
    let limits = kit.carrier.about(&kit.home)?.limits;
    places(&limits, 2)?;
    // On a busy computer the time can be over before all is said. Then once more, with longer.
    for soon in [1500, 6000, 24_000] {
        let (goes, stays) = (kit.open(May::Both)?, kit.open(May::Both)?);
        // By the carrier's own clock.
        let end = kit.exchange(Up::default())?.now + soon;
        for one in [&goes, &stays] {
            let mut now = as_it_is(&[(&one.key, May::Both)]);
            now.until = Some(end);
            kit.carrier.place(&kit.home, &one.name, &now)?;
        }
        let there = goes.after(0, 0);
        // This one is paired in time.
        let now = as_it_is(&[(&stays.key, May::Both)]);
        kit.carrier.place(&kit.home, &stays.name, &now)?;
        if kit.exchange(Up::default())?.now >= end {
            continue;
        }
        there?;
        if kit.has(CarrierPart::Wait)? {
            let how = Asking {
                wait: soon as u64 / 1000 + 10,
                looking: false,
            };
            let since = Instant::now();
            let got = kit
                .carrier
                .after(&goes.key, &goes.name, Mark::default(), &how);
            refused("waiting past until", got, &NOT_OURS)?;
            if since.elapsed() > Duration::from_millis(soon as u64 + 4000) {
                return wrong("the request kept waiting after the place expired");
            }
        }
        until("a place to go by itself", || match goes.after(0, 0) {
            Err(CarryError::NotOurs) => Ok(true),
            got => Ok(got.map(|_| false)?),
        })?;
        stays.after(0, 0)?;

        // Closing a box does not cancel the deadline it already had.
        let last = frame(&stays.head(Way::ToPhone, 1, 1), 1)?;
        if limits.piece.is_some_and(|n| n < last.len())
            || limits.stored.is_some_and(|n| n < last.len())
        {
            return not_looked_at("insufficient space for a final frame");
        }
        let end = kit.exchange(Up::default())?.now + soon;
        let mut closes = now;
        closes.until = Some(end);
        kit.carrier.place(&kit.home, &stays.name, &closes)?;
        kit.carrier.empty(&kit.home, &stays.name, Some(&last))?;
        let before = stays.after(0, 0);
        let at = kit.exchange(Up::default())?.now;
        if at >= end {
            continue;
        }
        same("the last frame before expiry", &before?.frames, &vec![last])?;
        thread::sleep(Duration::from_millis(
            end.saturating_sub(at).min(soon) as u64
        ));
        until("the carrier's clock to reach the end", || {
            Ok(kit.exchange(Up::default())?.now >= end)
        })?;
        return refused("a closed box at its end", stays.after(0, 0), &NOT_OURS);
    }
    not_looked_at("the response took too long")
}

pub(crate) fn the_doors_as_they_are_now_shut_out_whoever_isnt_among_them(kit: &Kit) -> Seen {
    places(&room(kit, 1, 2)?, 2)?;
    let one = &kit.open(May::Both)?;
    let next = DoorKey::random()?;
    let step = one.step(1, 1)?;
    kit.send(vec![step.clone()])?;
    let mail = one.mail(1)?;
    kit.carrier.put(&one.key, &one.name, &mail)?;
    let take = as_it_is(&[(&one.key, May::Take)]);
    kit.carrier.place(&kit.home, &one.name, &take)?;
    same(
        "waiting mail after changing a door",
        &kit.mail(&one.name)?,
        &vec![mail],
    )?;
    refused(
        "a door cut down to taking",
        kit.carrier.put(&one.key, &one.name, &one.mail(2)?),
        &NOT_OURS,
    )?;
    let now = as_it_is(&[(&next, May::Both)]);
    let waits = kit.has(CarrierPart::Wait)?;
    let from = Mark { series: 1, n: 1 };
    let (got, waited) = while_waiting(one, from, if waits { 25 } else { 0 }, || {
        Ok(kit.carrier.place(&kit.home, &one.name, &now)?)
    })?;
    if waits {
        refused(
            "whoever waited as their door was taken away",
            got,
            &NOT_OURS,
        )?;
        waited.check(15, "whoever waited heard of it only at the end")?;
    }
    refused("the old door", one.after(0, 0), &NOT_OURS)?;
    refused(
        "about after the last door for this key closed",
        kit.carrier.about(&one.key),
        &NOT_OURS,
    )?;
    let got = kit.carrier.put(&one.key, &one.name, &one.mail(1)?);
    refused("putting at the old door", got, &NOT_OURS)?;
    let how = Asking::default();
    let got = kit.carrier.after(&next, &one.name, Mark::default(), &how)?;
    same("what the new door gives", &got.frames, &vec![step.clone()])?;
    let other = kit.open(May::Both)?;
    kit.carrier.place(&kit.home, &other.name, &now)?;
    let another = other.step(1, 1)?;
    kit.send(vec![another.clone()])?;
    for (name, want) in [(&one.name, step), (&other.name, another)] {
        let got = kit.carrier.after(&next, name, Mark::default(), &how)?;
        same(
            "two places with the same door key",
            &got.frames,
            &vec![want],
        )?;
    }
    Ok(())
}

fn is_looked_at(kit: &Kit, place: &PlaceId) -> Seen {
    until("the place to be looked at", || {
        Ok(kit.exchange(Up::default())?.looking.contains(place))
    })
}

#[derive(Default)]
pub(crate) struct Waited {
    pub after_change: Duration,
    pub full: bool,
}

impl Waited {
    pub fn check(&self, seconds: u64, why: &str) -> Seen {
        if self.after_change > Duration::from_secs(seconds) {
            return wrong(why);
        }
        // A reader that slept to the end could have found the change on its last look.
        if self.full {
            return not_looked_at("the response arrived only after the full wait. Try again");
        }
        Ok(())
    }
}

fn while_waiting(
    one: &Opened,
    from: Mark,
    wait: u64,
    change: impl FnOnce() -> Seen,
) -> Result<(Result<Frames, CarryError>, Waited), Stop> {
    thread::scope(|scope| {
        let waiting = scope.spawn(|| {
            let how = Asking {
                looking: true,
                wait,
            };
            let started = Instant::now();
            let got = one.kit.carrier.after(&one.key, &one.name, from, &how);
            (got, started, Instant::now())
        });
        if wait > 0 {
            is_looked_at(one.kit, &one.name)?;
        }
        let changing = Instant::now();
        change()?;
        let changed = Instant::now();
        let (got, started, ended) = waiting
            .join()
            .map_err(|_| Stop::Wrong("The test kit stopped unexpectedly.".into()))?;
        let nothing = matches!(&got, Ok(reply) if reply.frames.is_empty());
        let times = [started, changing, changed, ended];
        let waited = waited(times, Duration::from_secs(wait), nothing)?;
        Ok((got, waited))
    })
}

/// What the times say: when the reader began to wait, when the home began its change and had
/// made it, and when the reader had its answer. `nothing` if that was no frame.
fn waited(times: [Instant; 4], wait: Duration, nothing: bool) -> Result<Waited, Stop> {
    let [started, changing, changed, ended] = times;
    // Whatever the reader was given. A carrier called directly may have no timeout of its own.
    if changing.duration_since(started) > LONG || changed.duration_since(changing) > LONG {
        return wrong("the home couldn't connect while a request was pending");
    }
    let full = !wait.is_zero() && ended.duration_since(started) >= wait;
    if full && nothing && changed.duration_since(started) >= wait {
        return not_looked_at("the wait may have ended before the change occurred. Try again");
    }
    Ok(Waited {
        after_change: ended.duration_since(changed),
        full,
    })
}

pub(crate) fn a_request_that_waits_ends_with_the_first_frame(kit: &Kit) -> Seen {
    room(kit, 0, 1)?;
    let one = &kit.open(May::Both)?;
    // Who is looking is a part of every box, also without `wait`.
    let from = Mark::default();
    let ask = |looking, wait| {
        let how = Asking { looking, wait };
        kit.carrier.after(&one.key, &one.name, from, &how)
    };
    let next = DoorKey::random()?;
    let both = as_it_is(&[(&one.key, May::Both), (&next, May::Take)]);
    kit.carrier.place(&kit.home, &one.name, &both)?;
    let seen = kit.carrier.about(&kit.home)?.requests_today;
    let at = ask(true, 0)?.home_at.ok_or(Stop::Wrong(
        "home_at is missing after opening a place".into(),
    ))?;
    until("the carrier's clock to move", || Ok(ask(true, 0)?.now > at))?;
    let today = kit.carrier.about(&kit.home)?.requests_today;
    if today.get(&one.name) <= seen.get(&one.name) {
        return wrong("about didn't count this place's calls");
    }
    if !kit.carrier.about(&next)?.requests_today.is_empty() {
        return wrong("a door could see the home's counts");
    }
    if ask(true, 0)?.home_at <= Some(at) {
        return wrong("home_at didn't move after about");
    }
    kit.carrier
        .after(&next, &one.name, from, &Asking::default())?;
    if !kit.exchange(Up::default())?.looking.contains(&one.name) {
        return wrong("another door ended the looking");
    }
    is_looked_at(kit, &one.name)?;
    ask(false, 0)?;
    let looking = kit.exchange(Up::default())?.looking;
    same(
        "looking after it ended",
        &looking.contains(&one.name),
        &false,
    )?;
    if !kit.has(CarrierPart::Wait)? {
        return not_looked_at("the carrier doesn't list `wait`");
    }
    let since = Instant::now();
    same(
        "one that waits for nothing",
        &ask(false, 1)?.frames,
        &vec![],
    )?;
    if !(Duration::from_millis(900)..LONG).contains(&since.elapsed()) {
        return wrong(format!("a wait of 1 second took {:?}", since.elapsed()));
    }
    let step = one.step(1, 1)?;
    // The home must get through even if the reader waits longer than a call can take.
    let (got, waited) = while_waiting(one, from, LONG.as_secs() + 5, || {
        kit.send(vec![step.clone()])
    })?;
    same("what it was given", &got?.frames, &vec![step])?;
    waited.check(15, "the request kept waiting after the frame arrived")
}

pub(crate) fn nothing_it_answers_says_what_kind_of_piece_it_was(kit: &Kit) -> Seen {
    let limits = room(kit, 2, 3)?;
    places(&limits, 2)?;
    let large = 5000 + 212; // The sealed bytes and room for the head.
    let sealed = if limits.piece.is_some_and(|n| n < large)
        || limits.waiting.is_some_and(|n| n < large + 512)
        || limits.stored.is_some_and(|n| n < 4 * large + 512)
    {
        300
    } else {
        5000
    };
    // Every frame comes out as it went in, with whatever else its head says.
    let (one, other) = (kit.open(May::Both)?, kit.open(May::Both)?);
    let head = serde_json::to_string(&one.head(Way::ToMac, 0, 1)).unwrap_or_default();
    let more = head.replacen('{', "{ \"from\": \"somebody\",  ", 1);
    let length = u16::try_from(more.len()).unwrap_or(0).to_be_bytes();
    let odd = Frame([&length, more.as_bytes(), b"\0\xff\r\n"].concat());
    kit.carrier.put(&one.key, &one.name, &odd)?;
    same("a head with more in it", &kit.mail(&one.name)?, &vec![odd])?;

    // Two frames of one size get the same answers, whatever is in them.
    let web = kit.web()?;
    let mut answers = Vec::new();
    for (one, byte) in [(&one, 0u8), (&other, 0xff)] {
        let key = format!("Bearer {}", one.key.as_str());
        let headers = [("authorization", key.as_str())];
        let place = format!("/v1/place/{}", one.name.as_str());
        let of = |way, n| {
            let frame = Frame::new(&one.head(way, 0, n), &vec![byte; sealed]);
            frame.ok_or(Stop::Wrong("The kit made a head that is too long.".into()))
        };
        let put = web.send("POST", &place, &headers, &of(Way::ToMac, 9)?.0)?;
        kit.send(vec![of(Way::ToPhone, 9)?])?;
        let took = web.send("GET", &format!("{place}/after/0/0"), &headers, b"")?;
        let (mut said, frames) = unbundle::<Value>(&took.body)
            .ok_or(Stop::Wrong("the response to `after` isn't a bundle".into()))?;
        same("how many frames came", &frames.len(), &1)?;
        for time in ["now", "home_at"] {
            said[time] = Value::Null;
        }
        answers.push((put, took.status, took.headers, said));
    }
    same("the answers to two pieces", &answers[0], &answers[1])
}

pub(crate) fn a_box_takes_no_frame_to_all_and_a_log_no_other(kit: &Kit) -> Seen {
    let limits = room(kit, 0, 2)?;
    places(&limits, 2)?;
    let (one, other) = (kit.open(May::Both)?, kit.open(May::Both)?);
    let to_all = frame(&one.head(Way::ToAll, 1, 1), 300)?;
    let mut newer = one.head(Way::ToMac, 0, 1);
    newer.v = 2;
    let json = serde_json::to_string(&one.head(Way::ToMac, 0, 7)).unwrap_or_default();
    let changed = |old: &str, new: &str| {
        let text = json.replace(old, new);
        let size = (text.len() as u16).to_be_bytes();
        Frame([&size[..], text.as_bytes(), b"x"].concat())
    };
    let wrong_ones = [
        ("number zero", one.mail(0)?),
        ("a negative series", frame(&one.head(Way::ToMac, -1, 1), 1)?),
        ("piece three of two", changed("[1,1]", "[3,2]")),
        ("too many pieces", changed("[1,1]", "[1,65536]")),
        (
            "a long head",
            changed("{", &format!("{{{}", " ".repeat(1000))),
        ),
        ("two numbers", changed("{", r#"{"n":4,"#)),
        ("no fresh", changed(r#","fresh":false"#, "")),
        ("no piece", changed(r#","piece":[1,1]"#, "")),
        ("a frame to everybody", to_all.clone()),
        ("mail for another place", other.mail(1)?),
        ("a head of another version", frame(&newer, 300)?),
        ("half a head", Frame(vec![0, 200, b'{'])),
        ("nothing at all", Frame(vec![])),
    ];
    let put = |frame: &Frame| kit.carrier.put(&one.key, &one.name, frame);
    let mut skipped = false;
    for (what, frame) in &wrong_ones {
        // A size refusal would tell us nothing about the head.
        if limits.piece.is_some_and(|most| frame.len() > most) {
            skipped = true;
            continue;
        }
        misfit(what, put(frame))?;
    }
    misfit("a step, put at a door", put(&one.step(1, 1)?))?;
    // One that doesn't fit holds up none of the others.
    let fine = one.step(1, 7)?;
    let first = one.step(1, 1)?;
    let frames = vec![
        first.clone(),
        to_all,
        one.mail(1)?,
        Frame(vec![1]),
        Frame(vec![]),
        fine.clone(),
    ];
    if frames.len() > limits.frame_limit() {
        return not_looked_at("the mixed exchange needs room for six frames");
    }
    let down = kit.exchange(Up {
        frames,
        ..Up::default()
    })?;
    let why = WhyNot::Misfit;
    let want: Vec<_> = (1..=4).map(|frame| NotTaken { frame, why }).collect();
    same("what an exchange didn't take", &down.not_taken, &want)?;
    let missing = other.step(1, 9)?;
    kit.carrier.empty(&kit.home, &other.name, None)?;
    let down = kit.exchange(Up {
        frames: vec![missing],
        ..Up::default()
    })?;
    same(
        "a step for a missing place",
        &down.not_taken,
        &vec![NotTaken {
            frame: 0,
            why: WhyNot::NoPlace,
        }],
    )?;
    steps_after(&one, Mark::default(), &[first, fine], "what it took")?;
    same("its mail", &kit.mail(&one.name)?.len(), &0)?;
    if skipped {
        return not_looked_at("the long head is larger than a piece");
    }
    Ok(())
}

/// Asks about both in turns, and compares the fastest answer of each: a busy computer only ever
/// adds time. Four times at least, or one slow answer could hide that the other place is always
/// slower. If they still differ, it goes on, so that a slow moment counts for nothing.
pub(crate) fn same_time<T>(
    here: &T,
    away: &T,
    timed: impl Fn(&T) -> Result<Duration, Stop>,
) -> Seen {
    let mut fastest = [Duration::MAX; 2];
    for i in 0..32 {
        // Who comes first changes, too.
        for which in [i % 2, 1 - i % 2] {
            fastest[which] = fastest[which].min(timed([here, away][which])?);
        }
        if i >= 3 && fastest[0].abs_diff(fastest[1]) < Duration::from_millis(35) {
            return Ok(());
        }
    }
    wrong("a stranger can tell the places apart by the time it takes to answer")
}

/// Longer than the ten seconds after which some services let a program sleep.
const QUIET: Duration = Duration::from_secs(13);

pub(crate) fn a_quiet_time_forgets_no_count_and_no_look(kit: &Kit) -> Seen {
    let one = kit.open(May::Both)?;
    let stranger = DoorKey::random()?;
    let ask = |key: &DoorKey, looking| {
        let how = Asking {
            looking,
            ..Asking::default()
        };
        kit.carrier.after(key, &one.name, Mark::default(), &how)
    };
    let counted = || {
        let down = kit.exchange(Up::default())?;
        let today = kit.carrier.about(&kit.home)?.requests_today;
        let calls = today.get(&one.name).copied().unwrap_or(0);
        Ok::<_, Stop>((down.strangers, calls, down.now.div_euclid(86_400_000)))
    };
    // The first save may come at once, so let some calls follow it.
    for _ in 0..3 {
        refused("a wrong key", ask(&stranger, false), &NOT_OURS)?;
        ask(&one.key, false)?;
    }
    let before = counted()?;
    ask(&one.key, true)?;
    thread::sleep(QUIET);
    if !kit.exchange(Up::default())?.looking.contains(&one.name) {
        return wrong("after 13 quiet seconds it forgot who was looking");
    }
    let now = counted()?;
    if now.0 < before.0 {
        return wrong(format!(
            "after 13 quiet seconds strangers went from {} to {}",
            before.0, now.0
        ));
    }
    // The look counts too. At midnight the count begins anew.
    if now.2 == before.2 && now.1 < before.1 + 1 {
        return wrong(format!(
            "after 13 quiet seconds requests_today was {}, and not {}",
            now.1,
            before.1 + 1
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;

    use super::*;

    fn seconds(n: u64) -> Duration {
        Duration::from_secs(n)
    }

    #[test]
    fn a_home_that_was_held_up_counts_whatever_the_reader_was_given() {
        let start = Instant::now();
        let at = |[a, b, c, d]: [u64; 4]| [a, b, c, d].map(|n| start + seconds(n));
        for nothing in [false, true] {
            let held_up = waited(at([0, 1, 33, 35]), seconds(35), nothing);
            assert!(matches!(held_up, Err(Stop::Wrong(_))), "nothing: {nothing}");
        }
        let fine = waited(at([0, 1, 2, 3]), seconds(35), false).unwrap();
        assert_eq!((fine.after_change, fine.full), (seconds(1), false));
        let late = waited(at([0, 25, 36, 36]), seconds(35), true);
        assert!(matches!(late, Err(Stop::NotLookedAt(_))));
    }

    /// Asks two places that answer after these times, over and over.
    fn told_apart(here: &[u64], away: &[u64]) -> bool {
        let asked = RefCell::new([0, 0]);
        let seen = same_time(&0, &1, |which: &usize| {
            let times = [here, away][*which];
            let n = &mut asked.borrow_mut()[*which];
            *n += 1;
            Ok(Duration::from_millis(times[(*n - 1) % times.len()]))
        });
        seen.is_err()
    }

    #[test]
    fn one_slow_answer_never_hides_that_the_other_place_is_always_slower() {
        assert!(told_apart(&[1], &[71]));
        assert!(told_apart(&[80, 1, 1, 90, 1], &[71]));
        assert!(told_apart(&[71], &[1, 1, 1, 80]));
    }

    #[test]
    fn a_busy_computer_makes_no_difference_between_two_places() {
        assert!(!told_apart(&[1], &[1]));
        assert!(!told_apart(&[200, 90, 5], &[10, 300, 150, 60]));
        assert!(!told_apart(&[1], &[90, 90, 90, 90, 90, 90, 90, 90, 90, 1]));
    }
}
