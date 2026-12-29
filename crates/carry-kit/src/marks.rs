//! What a mark means, and which frames a carrier may let go of.

use std::io::Write;
use std::net::TcpStream;
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_server::carry::{Asking, CarryError};
use nonlinear_wire::carry::{
    CarrierLimits, CarrierPart, DoorKey, Down, Frame, MailMark, Mark, May, NotTaken, Taken, Up,
    Way, WhyNot,
};

use crate::boxes::Waited;
use crate::limits::{FILL_MOST, of_size};
use crate::{Kit, Opened, Seen, Stop, as_it_is, frame, not_looked_at, same, wrong};

// The ordinary test frames have 300 sealed bytes and a head of less than 212.
// These checks need to see several marks together, before taking any of them.
pub(crate) fn room(kit: &Kit, mail: u64, steps: u64) -> Result<CarrierLimits, Stop> {
    let limits = kit.carrier.about(&kit.home)?.limits;
    if limits.piece.is_some_and(|n| n < 512)
        || limits.waiting.is_some_and(|n| n < mail * 512)
        || limits.stored.is_some_and(|n| n < (mail + steps) * 512)
        || (limits.frame_limit() as u64) < mail.max(steps)
    {
        return not_looked_at("the test frames don't fit together within its limits");
    }
    Ok(limits)
}

// A phone may get as little as one frame at a time. Even a broken carrier
// that always says there is more mustn't keep the kit going forever.
pub(crate) fn steps_after(one: &Opened, mut from: Mark, want: &[Frame], what: &str) -> Seen {
    let mut at = 0;
    loop {
        let next = one.after(from.series, from.n)?;
        let end = at + next.frames.len();
        if end > want.len() || (at == end && at < want.len()) {
            return wrong(format!(
                "{what}: got {} frames instead of {}",
                end,
                want.len()
            ));
        }
        same(what, &next.frames.as_slice(), &&want[at..end])?;
        same(
            &format!("{what}, more steps"),
            &next.more,
            &(end < want.len()),
        )?;
        if !next.more {
            return Ok(());
        }
        let head = want[end - 1]
            .head()
            .ok_or_else(|| Stop::Wrong("The kit made a bad frame.".into()))?;
        from = Mark::from(&head);
        at = end;
    }
}

fn mark(one: &Opened, series: i64, n: u64) -> Vec<MailMark> {
    vec![MailMark {
        place: one.name.clone(),
        mark: Mark { series, n },
    }]
}

fn mail(one: &Opened, series: i64, n: u64) -> Result<Frame, Stop> {
    frame(&one.head(Way::ToMac, series, n), 300)
}

fn take(kit: &Kit, taken: Vec<MailMark>) -> Result<Down, Stop> {
    let up = Up {
        taken,
        ..Up::default()
    };
    kit.exchange(up)
}

fn release(kit: &Kit, send_again: Vec<MailMark>) -> Seen {
    let up = Up {
        send_again,
        ..Up::default()
    };
    kit.exchange(up).map(drop)
}

pub(crate) fn a_mark_is_its_series_and_its_number(kit: &Kit) -> Seen {
    // As large as real ones, and so far apart that half a number can't tell them apart.
    const SERIES: i64 = 1_798_000_000_000;
    const FAR: u64 = 1 << 32;
    room(kit, 3, 3)?;
    let one = kit.open(May::Both)?;
    let put = |frame: &Frame| kit.carrier.put(&one.key, &one.name, frame);
    let steps = vec![
        one.step(SERIES, 9)?,
        one.step(SERIES, FAR + 9)?,
        one.step(SERIES + FAR as i64, 9)?,
    ];
    kit.send(steps.clone())?;
    steps_after(&one, Mark::default(), &steps, "steps with large marks")?;
    steps_after(
        &one,
        Mark {
            series: SERIES,
            n: FAR + 9,
        },
        &steps[2..],
        "a lower number in a later series",
    )?;
    let up = [
        mail(&one, 0, 9)?,
        mail(&one, 0, FAR + 9)?,
        mail(&one, 7, 1)?,
    ];
    for mail in &up {
        same("mail with large marks", &put(mail)?, &Taken::New)?;
    }
    same("that mail", &kit.mail(&one.name)?, &up.to_vec())?;
    let down = take(kit, mark(&one, 0, FAR + 9))?;
    let left = vec![up[2].clone()];
    same("mail of a later series", &down.mail, &left)?;
    same("mail of a later series", &kit.mail(&one.name)?, &left)?;
    // Higher than any that came.
    take(kit, mark(&one, 7, 20))?;
    let late = put(&mail(&one, 7, 15)?)?;
    same("mail below a mark taken ahead", &late, &Taken::Before)?;
    steps_after(&one, Mark::default(), &steps, "steps after mail was taken")
}

pub(crate) fn only_the_named_marks_are_let_go(kit: &Kit) -> Seen {
    room(kit, 4, 2)?;
    let one = kit.open(May::Both)?;
    let put = |frame: &Frame| kit.carrier.put(&one.key, &one.name, frame);
    let all: Vec<_> = (2..=5).map(|n| one.mail(n)).collect::<Result<_, _>>()?;
    for mail in &all {
        put(mail)?;
    }
    let steps = vec![one.step(0, 1)?, one.step(0, 4)?];
    kit.send(steps.clone())?;
    release(kit, one.taken(4))?;
    let mut left = vec![all[0].clone(), all[1].clone(), all[3].clone()];
    same("mail around a released mark", &kit.mail(&one.name)?, &left)?;
    // It comes again as another frame, and that is the one the home gets.
    let again = one.mail(4)?;
    same("a released mark", &put(&again)?, &Taken::New)?;
    left.insert(2, again);
    same("mail after it came again", &kit.mail(&one.name)?, &left)?;
    // A repeated request can release a piece that has already come back.
    release(kit, one.taken(4))?;
    left.remove(2);
    same(
        "mail after a repeated release",
        &kit.mail(&one.name)?,
        &left,
    )?;
    take(kit, one.taken(5))?;
    for n in [5, 4] {
        release(kit, one.taken(n))?;
        same(
            "mail released through taken",
            &put(&one.mail(n)?)?,
            &Taken::Before,
        )?;
    }
    same("mail through taken", &kit.mail(&one.name)?, &vec![])?;
    steps_after(&one, Mark::default(), &steps, "steps with the same marks")
}

pub(crate) fn a_place_keeps_its_marks_until_it_is_closed(kit: &Kit) -> Seen {
    let limits = room(kit, 1, 4)?;
    let one = kit.open(May::Both)?;
    let put = |frame: &Frame| kit.carrier.put(&one.key, &one.name, frame);
    let piece = |n: u64, fresh: bool, sealed| {
        let mut head = one.head(Way::ToPhone, 2, n);
        (head.piece, head.fresh) = ((n as u16, 2), fresh);
        frame(&head, sealed)
    };
    let old = one.step(1, 1)?;
    let odd = vec![old.clone(), piece(1, false, 300)?, piece(2, true, 300)?];
    kit.send(odd.clone())?;
    steps_after(
        &one,
        Mark::default(),
        &odd,
        "a whole with a piece not marked fresh",
    )?;

    let mut head = one.head(Way::ToPhone, 3, 1);
    head.fresh = true;
    let whole = frame(&head, 300)?;
    kit.send(vec![whole.clone()])?;
    steps_after(
        &one,
        Mark::default(),
        std::slice::from_ref(&whole),
        "a fresh whole",
    )?;
    let mut kept = vec![whole];
    if let Some(most) = limits.piece.filter(|&n| n < FILL_MOST / 4) {
        (head.series, head.piece) = (4, (1, 2));
        let big = of_size(&head, most + 1)?;
        (head.piece, head.n) = ((2, 2), 2);
        let last = frame(&head, 300)?;
        let up = Up {
            frames: vec![big, last.clone()],
            ..Up::default()
        };
        let refused = kit.exchange(up)?.not_taken;
        same(
            "a refused piece",
            &refused,
            &vec![NotTaken {
                frame: 0,
                why: WhyNot::TooBig,
            }],
        )?;
        kept.push(last);
        steps_after(&one, Mark::default(), &kept, "a whole with a refused piece")?;
    }

    let first = one.mail(1)?;
    put(&first)?;
    take(kit, one.taken(1))?;
    let next = DoorKey::random()?;
    let doors = as_it_is(&[(&one.key, May::Both), (&next, May::Take)]);
    kit.carrier.place(&kit.home, &one.name, &doors)?;
    same("taken mail after a change", &put(&first)?, &Taken::Before)?;
    kit.send(vec![old])?;
    steps_after(&one, Mark::default(), &kept, "an old step after a change")?;

    // Closed without a last frame, it is another place, although it has the same name.
    put(&one.mail(2)?)?;
    kit.carrier.empty(&kit.home, &one.name, None)?;
    kit.carrier.place(&kit.home, &one.name, &doors)?;
    steps_after(&one, Mark::default(), &[], "steps in a place opened again")?;
    same("mail in it", &kit.mail(&one.name)?, &vec![])?;
    same("its first mail", &put(&first)?, &Taken::New)
}

pub(crate) fn a_full_place_still_knows_what_it_has(kit: &Kit) -> Seen {
    let limits = kit.carrier.about(&kit.home)?.limits;
    let Some(waiting) = limits.waiting else {
        return not_looked_at("it names no limit for waiting mail");
    };
    let piece = limits.piece.unwrap_or(waiting).min(waiting);
    if piece < 200
        || waiting > FILL_MOST
        || waiting / piece > 128
        || limits.stored.is_some_and(|n| n < waiting)
    {
        return not_looked_at("its limits don't allow a short test of a full place");
    }
    let one = kit.open(May::Both)?;
    let count = waiting / piece;
    // One full step leaves less than a piece of spare room if it is
    // wrongly counted against waiting. It does count against stored.
    if limits.stored.is_none_or(|n| n >= waiting + piece) {
        kit.send(vec![of_size(&one.head(Way::ToPhone, 1, 1), piece)?])?;
    }
    let first = of_size(&one.head(Way::ToMac, 1, 1), piece)?;
    let put = |mail: &Frame| kit.carrier.put(&one.key, &one.name, mail);
    same("the first mail", &put(&first)?, &Taken::New)?;
    for n in 2..=count {
        let mail = of_size(&one.head(Way::ToMac, 1, n), piece)?;
        same("mail that has room", &put(&mail)?, &Taken::New)?;
    }
    match put(&first) {
        Err(error @ CarryError::UsedUp { .. }) => Err(error.into()),
        got => same("mail that is there already", &got, &Ok(Taken::Before)),
    }
}

pub(crate) fn many_small_frames_all_come(kit: &Kit) -> Seen {
    // Cross a page of 100 even when a carrier keeps its boxes in a file.
    const COUNT: u64 = 101;
    const SIZE: u64 = 200;
    let limits = kit.carrier.about(&kit.home)?.limits;
    if limits.piece.is_some_and(|n| n < SIZE)
        || limits.waiting.is_some_and(|n| n < COUNT * SIZE)
        || limits.stored.is_some_and(|n| n < 2 * COUNT * SIZE)
    {
        return not_looked_at("there isn't room for a hundred and one small frames");
    }
    let one = kit.open(May::Both)?;
    let small = |way, series| {
        (1..=COUNT)
            .map(|n| of_size(&one.head(way, series, n), SIZE))
            .collect::<Result<Vec<_>, _>>()
    };
    let steps = small(Way::ToPhone, 1)?;
    let bytes = limits.together().unwrap_or(u64::MAX);
    let most = (limits.frame_limit() as u64).min(bytes / SIZE);
    for some in steps.chunks(most as usize) {
        kit.send(some.to_vec())?;
    }
    steps_after(&one, Mark::default(), &steps, "the small steps")?;
    let mail = small(Way::ToMac, 0)?;
    for frame in &mail {
        kit.carrier.put(&one.key, &one.name, frame)?;
    }
    mail_in_order(kit, &one, &mail)
}

// These checks send consecutive numbers starting at one, with no other mail waiting.
pub(crate) fn mail_in_order(kit: &Kit, one: &Opened, mail: &[Frame]) -> Seen {
    let mut at = 0;
    let mut down = kit.exchange(Up::default())?;
    loop {
        let end = at + down.mail.len();
        if end <= at || end > mail.len() {
            return wrong("the mail didn't come in order");
        }
        same("the mail", &down.mail.as_slice(), &&mail[at..end])?;
        same("more mail", &down.more, &(end < mail.len()))?;
        if !down.more {
            return Ok(());
        }
        at = end;
        down = take(kit, one.taken(at as u64))?;
    }
}

pub(crate) fn everybody_who_waits_hears_of_a_frame(kit: &Kit) -> Seen {
    if !kit.has(CarrierPart::Wait)? {
        return not_looked_at("it doesn't name the part `wait`");
    }
    room(kit, 0, 1)?;
    let one = &kit.open(May::Both)?;
    let next = DoorKey::random()?;
    let both = as_it_is(&[(&one.key, May::Both), (&next, May::Take)]);
    kit.carrier.place(&kit.home, &one.name, &both)?;
    let step = one.step(1, 1)?;
    thread::scope(|scope| {
        let wait = 25;
        let waiting = [&one.key, &next, &one.key].map(|key| {
            scope.spawn(move || {
                let how = Asking {
                    looking: false,
                    wait,
                };
                let started = Instant::now();
                let got = kit.carrier.after(key, &one.name, Mark::default(), &how);
                (got, started, Instant::now())
            })
        });
        // Nothing says from outside that they wait. If they are late, they get it at once.
        thread::sleep(Duration::from_millis(700));
        kit.send(vec![step.clone()])?;
        let sent = Instant::now();
        let mut waited = Waited::default();
        let mut missed = false;
        for one in waiting {
            let (got, started, ended) = one
                .join()
                .map_err(|_| Stop::Wrong("The kit itself broke off.".into()))?;
            let frames = got?.frames;
            if frames.is_empty()
                && sent.min(ended).duration_since(started) >= Duration::from_secs(wait)
            {
                missed = true;
                continue;
            }
            same("what each of three got", &frames, &vec![step.clone()])?;
            waited.after_change = waited.after_change.max(ended.duration_since(sent));
            waited.full |= ended.duration_since(started) >= Duration::from_secs(wait);
        }
        waited.check(15, "one of three that waited wasn't told of the frame")?;
        if missed {
            return not_looked_at("the send took so long that the wait may have ended first");
        }
        Ok(())
    })
}

pub(crate) fn half_a_frame_is_never_kept(kit: &Kit) -> Seen {
    let web = kit.web()?;
    let limits = kit.carrier.about(&kit.home)?.limits;
    let size = [limits.piece, limits.waiting, limits.stored]
        .into_iter()
        .flatten()
        .fold(5000, u64::min);
    if size < 200 {
        return not_looked_at("there isn't room to cut a frame off after its head");
    }
    let one = kit.open(May::Both)?;
    let head = one.head(Way::ToMac, 0, 1);
    let mail = of_size(&head, size)?;
    let cut = (size + frame(&head, 0)?.len()) / 2;
    let failed = |error: std::io::Error| Stop::Wrong(format!("half a put failed: {error}"));
    let at = if web.host.contains(':') {
        web.host.to_owned()
    } else {
        format!("{}:80", web.host)
    };
    let mut stream = TcpStream::connect(at).map_err(failed)?;
    let request = format!(
        "POST /v1/place/{} HTTP/1.1\r\nhost: {}\r\nauthorization: Bearer {}\r\ncontent-type: application/octet-stream\r\ncontent-length: {}\r\n\r\n",
        one.name.as_str(),
        web.host,
        one.key.as_str(),
        mail.len()
    );
    stream.write_all(request.as_bytes()).map_err(failed)?;
    stream.write_all(&mail.0[..cut as usize]).map_err(failed)?;
    thread::sleep(Duration::from_millis(200));
    drop(stream);
    thread::sleep(Duration::from_millis(500));
    same("mail after half a frame", &kit.mail(&one.name)?, &vec![])?;
    let put = kit.carrier.put(&one.key, &one.name, &mail)?;
    same("the whole frame after it", &put, &Taken::New)?;
    same("what was kept", &kit.mail(&one.name)?, &vec![mail])
}
