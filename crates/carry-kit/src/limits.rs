//! What a carrier promises with numbers, and what it keeps when it is stopped.

use nonlinear_server::carry::CarryError;
use nonlinear_wire::carry::{Head, May, Of, Taken, Up, Way, WhyNot};

use crate::{Kit, Opened, Seen, Stop, frame, misfit, not_looked_at, refused, same, until, wrong};

/// More than this isn't sent only to see whether a limit holds.
pub(crate) const FILL_MOST: u64 = 64 * 1024 * 1024;
const PLACES_MOST: u64 = 2000;
const REQUESTS_MOST: u64 = 5000;

/// A frame that has exactly so many bytes.
pub(crate) fn of_size(head: &Head, bytes: u64) -> Result<nonlinear_wire::carry::Frame, Stop> {
    let beside = frame(head, 0)?.len();
    let sealed = usize::try_from(bytes.saturating_sub(beside));
    frame(
        head,
        sealed.map_err(|_| Stop::Wrong("too big to try".into()))?,
    )
}

pub(crate) fn a_removed_closed_box_gives_back_its_bytes(kit: &Kit) -> Seen {
    let limits = kit.carrier.about(&kit.home)?.limits;
    let Some(stored) = limits.stored.filter(|n| (500..=FILL_MOST).contains(n)) else {
        return not_looked_at("choose stored between 500 bytes and 64 MiB");
    };
    let piece = limits.piece.unwrap_or(stored).min(stored);
    if piece < 400 || stored.div_ceil(piece) > REQUESTS_MOST {
        return not_looked_at("the pieces are too small to fill the store");
    }
    let one = kit.open(May::Both)?;
    let last = of_size(&one.head(Way::ToPhone, 1, 1), piece.min(stored * 4 / 5))?;
    kit.carrier.empty(&kit.home, &one.name, Some(&last))?;
    kit.carrier.empty(&kit.home, &one.name, None)?;

    let next = kit.open(May::Both)?;
    let count = stored.div_ceil(piece);
    // Spread the bytes evenly so even the last piece has room for its head.
    for n in 1..=count {
        let size = stored / count + u64::from(n <= stored % count);
        let frame = of_size(&next.head(Way::ToPhone, 1, n), size)?;
        let down = kit.exchange(Up {
            frames: vec![frame],
            ..Default::default()
        })?;
        same("space after removal", &down.not_taken, &vec![])?;
    }
    Ok(())
}

pub(crate) fn it_keeps_to_the_limits_that_it_names(kit: &Kit) -> Seen {
    let limits = kit.carrier.about(&kit.home)?.limits;
    if limits.allowance.len() > nonlinear_wire::carry::ALLOWANCES_MOST {
        return wrong("give at most 100 allowances in about");
    }
    let room = limits.stored.unwrap_or(u64::MAX);
    let batch = limits.frame_limit().min(4);
    let put = |one: &Opened, n, bytes| {
        let mail = of_size(&one.head(Way::ToMac, 0, n), bytes)?;
        Ok::<_, Stop>(kit.carrier.put(&one.key, &one.name, &mail))
    };
    let mut not_tried = Vec::new();
    let excess = Up {
        frames: vec![nonlinear_wire::carry::Frame(Vec::new()); limits.frame_limit() + 1],
        ..Up::default()
    };
    misfit("too many parts", kit.carrier.exchange(&kit.home, &excess))?;
    if limits.piece == Some(0) || limits.waiting == Some(0) || limits.frames == Some(0) {
        return wrong("a limit of zero leaves no room for a frame");
    }
    match limits.piece.filter(|&piece| {
        (200..=FILL_MOST).contains(&piece)
            && piece <= room
            && limits.waiting.is_none_or(|w| w >= piece)
    }) {
        Some(most) => {
            let one = kit.open(May::Both)?;
            same(
                "a piece of the full size",
                &put(&one, 1, most)??,
                &Taken::New,
            )?;
            let got = put(&one, 2, most + 1)?;
            refused("one byte more", got, &CarryError::TooBig { most })?;
            let step = |n, bytes| of_size(&one.head(Way::ToPhone, 1, n), bytes);
            let mut frames = vec![step(1, most + 1)?];
            if batch >= 2 {
                frames.push(step(2, most)?);
            }
            let up = Up {
                taken: one.taken(1),
                frames,
                ..Up::default()
            };
            let not_taken = kit.exchange(up)?.not_taken;
            let whys: Vec<_> = not_taken.iter().map(|it| (it.frame, it.why)).collect();
            same("in an exchange", &whys, &vec![(0, WhyNot::TooBig)])?;
            if batch == 1 {
                kit.send(vec![step(2, most)?])?;
            }
            if most <= FILL_MOST / 8 && room >= 8 * most {
                let steps: Vec<_> = (3..=9).map(|n| step(n, most)).collect::<Result<_, _>>()?;
                let mut too_many = steps[..4].to_vec();
                too_many[3].0.push(0);
                let waiting = of_size(&one.head(Way::ToMac, 0, 2), most)?;
                kit.carrier.put(&one.key, &one.name, &waiting)?;
                let got = kit.carrier.exchange(
                    &kit.home,
                    &Up {
                        frames: too_many,
                        taken: one.taken(2),
                        ..Up::default()
                    },
                );
                // When both limits are exceeded the carrier may notice either first.
                if batch == 4 || !matches!(got, Err(CarryError::Refused(_))) {
                    refused(
                        "four pieces and one byte",
                        got,
                        &CarryError::TooBig { most: 4 * most },
                    )?;
                }
                same(
                    "mail after a refused exchange",
                    &kit.mail(&one.name)?,
                    &vec![waiting],
                )?;
                kit.exchange(Up {
                    taken: one.taken(2),
                    ..Up::default()
                })?;
                for some in steps.chunks(batch) {
                    kit.send(some.to_vec())?;
                }
                let mut at = 0;
                while at < steps.len() {
                    let got = one.after(1, 2 + at as u64)?;
                    let end = at + got.frames.len();
                    if end <= at || end > steps.len() || end - at > batch {
                        return wrong("the next part of seven pieces has the wrong size");
                    }
                    same("the next pieces", &got.frames.as_slice(), &&steps[at..end])?;
                    same("more steps", &got.more, &(end < steps.len()))?;
                    at = end;
                }
            } else {
                not_tried.push("seven steps");
            }
        }
        None => not_tried.push("piece"),
    }
    match limits.waiting.filter(|&waiting| {
        (200..=FILL_MOST).contains(&waiting)
            && waiting <= room
            && limits.piece.is_none_or(|p| p >= 200)
    }) {
        Some(most) => {
            let piece = limits.piece.unwrap_or(most).min(most);
            let one = kit.open(May::Both)?;
            let mut waiting = Vec::new();
            let mut n = 2;
            while n - 1 <= most / piece {
                let mail = of_size(&one.head(Way::ToMac, 0, n), piece)?;
                same(
                    "mail that has room",
                    &kit.carrier.put(&one.key, &one.name, &mail)?,
                    &Taken::New,
                )?;
                waiting.push(mail);
                n += 1;
            }
            refused(
                "mail that has none",
                put(&one, 1, piece)?,
                &CarryError::Full,
            )?;
            let mut up = Up::default();
            let mut at = 0;
            while at < waiting.len() {
                let down = kit.exchange(up)?;
                let mail: Vec<_> = down
                    .mail
                    .into_iter()
                    .filter(|it| it.head().is_some_and(|h| h.mailbox == one.name.as_str()))
                    .collect();
                let end = at + mail.len();
                if end <= at || end > waiting.len() || end - at > batch {
                    return wrong("the pending mail didn't arrive in parts");
                }
                same("the mail after a 507", &mail.as_slice(), &&waiting[at..end])?;
                same("more mail", &down.more, &(end < waiting.len()))?;
                up = Up::default();
                for n in at..end {
                    up.send_again.extend(one.taken(n as u64 + 2));
                }
                at = end;
            }
            same(
                "room after releasing mail behind a gap",
                &kit.exchange(up)?.mail.len(),
                &0,
            )?;
            // The phone still has every piece. Only a sealed answer lets it forget one.
            let first = of_size(&one.head(Way::ToMac, 0, 1), piece)?;
            for (i, mail) in std::iter::once(&first).chain(&waiting).enumerate() {
                same(
                    "sending again after a gap",
                    &kit.carrier.put(&one.key, &one.name, mail)?,
                    &Taken::New,
                )?;
                same(
                    "the piece that came again",
                    &kit.mail(&one.name)?,
                    &vec![mail.clone()],
                )?;
                kit.exchange(Up {
                    taken: one.taken(i as u64 + 1),
                    ..Up::default()
                })?;
            }
        }
        None => not_tried.push("waiting"),
    }
    for (count, what) in [(2, "turns with two places"), (3, "turns with three places")] {
        let bytes = room.min(FILL_MOST) / (4 * count);
        if let Some(piece) = limits.piece.filter(|&p| {
            (200..=bytes).contains(&p)
                && limits.waiting.is_none_or(|w| w >= 4 * p)
                && limits.places.is_none_or(|n| n >= count)
        }) {
            turns(kit, count as usize, piece, batch)?;
        } else {
            not_tried.push(what);
        }
    }
    match limits.places.filter(|&places| places <= PLACES_MOST) {
        Some(most) => {
            // The kit's own, and there may be others already.
            let mut open = Vec::new();
            let full = loop {
                if open.len() as u64 > most {
                    return wrong(format!("it opened more than its {most} places"));
                }
                match kit.open(May::Both) {
                    Ok(place) => open.push(place),
                    Err(stop) => break stop,
                }
            };
            same("one place too many", &full, &Stop::from(CarryError::Full))?;
        }
        None => not_tried.push("places"),
    }
    if !not_tried.is_empty() {
        return not_looked_at(format!(
            "carrier limits prevent these checks: {}",
            not_tried.join(", ")
        ));
    }
    Ok(())
}

fn restart(kit: &Kit, again: &dyn Fn() -> Result<(), String>) -> Seen {
    again()?;
    until("it to come back", || match kit.carrier.about(&kit.home) {
        Err(CarryError::NotThere) => Ok(false),
        got => Ok(got.map(|_| true)?),
    })
}

pub(crate) fn a_closed_box_stays_closed_after_a_hard_stop(kit: &Kit) -> Seen {
    let Some(again) = kit.again else {
        return not_looked_at("no instructions for stopping and restarting the carrier");
    };
    crate::marks::room(kit, 1, 1)?;
    let one = kit.open(May::Both)?;
    kit.send(vec![one.step(1, 1)?])?;
    let mail = one.mail(1)?;
    kit.carrier.put(&one.key, &one.name, &mail)?;
    let last = one.step(1, 2)?;
    kit.carrier.empty(&kit.home, &one.name, Some(&last))?;
    restart(kit, again)?;
    same(
        "the last frame after a stop",
        &one.after(9, 9).map(|r| r.frames),
        &Ok(vec![last.clone()]),
    )?;
    same("old mail after a stop", &kit.mail(&one.name)?.len(), &0)?;
    refused(
        "new mail after a stop",
        kit.carrier.put(&one.key, &one.name, &mail),
        &CarryError::NotOurs,
    )?;
    kit.carrier.empty(&kit.home, &one.name, Some(&last))?;
    same(
        "a repeated close after a stop",
        &one.after(0, 0)?.frames,
        &vec![last],
    )?;
    kit.carrier.empty(&kit.home, &one.name, None)?;
    refused(
        "a closed box taken away after a stop",
        one.after(0, 0),
        &CarryError::NotOurs,
    )
}

pub(crate) fn what_was_taken_in_is_there_after_a_hard_stop(kit: &Kit) -> Seen {
    let Some(again) = kit.again else {
        return not_looked_at("no instructions for stopping and restarting the carrier");
    };
    crate::marks::room(kit, 1, 1)?;
    let one = kit.open(May::Both)?;
    let (mail, step) = (one.mail(2)?, one.step(1, 1)?);
    kit.carrier.put(&one.key, &one.name, &one.mail(1)?)?;
    kit.exchange(Up {
        taken: one.taken(1),
        frames: vec![step.clone()],
        ..Up::default()
    })?;
    // One that was let go of may come again, also after the stop.
    let released = one.mail(4)?;
    same(
        "the piece before release",
        &kit.carrier.put(&one.key, &one.name, &released)?,
        &Taken::New,
    )?;
    kit.exchange(Up {
        send_again: one.taken(4),
        ..Up::default()
    })?;
    // Right after this answer.
    kit.carrier.put(&one.key, &one.name, &mail)?;
    restart(kit, again)?;
    same("the mail", &kit.mail(&one.name)?, &vec![mail])?;
    same("the frames", &one.after(0, 0)?.frames, &vec![step])?;
    let got = kit.carrier.put(&one.key, &one.name, &one.mail(1)?)?;
    same("mail that the home had before", &got, &Taken::Before)?;
    // Even a place with room for only one mail can take the released one now.
    kit.exchange(Up {
        taken: one.taken(2),
        ..Up::default()
    })?;
    let got = kit.carrier.put(&one.key, &one.name, &released)?;
    same("mail that was released before the stop", &got, &Taken::New)?;
    same(
        "the released piece after the stop",
        &kit.mail(&one.name)?,
        &vec![released],
    )
}

pub(crate) fn a_day_that_is_used_up_is_said_with_its_end(kit: &Kit) -> Seen {
    let limits = kit.carrier.about(&kit.home)?.limits;
    let allowance = limits.allowance;
    let requests = allowance.iter().find(|it| it.of == Of::Requests);
    let Some(day) = requests else {
        return not_looked_at("the carrier doesn't specify when the daily request limit resets");
    };
    if !kit.use_up_the_day {
        return not_looked_at(
            "this would exhaust the daily allowance. Use --use-up-the-day to allow it",
        );
    }
    let left = day.most.saturating_sub(day.used.unwrap_or(0));
    if left > REQUESTS_MOST {
        return not_looked_at(format!(
            "there are {left} requests left, too many to use up"
        ));
    }
    for _ in 0..=left {
        match kit.carrier.exchange(&kit.home, &Up::default()) {
            Ok(_) => (),
            Err(stop) => {
                let used_up = CarryError::UsedUp {
                    until: Some(day.ends_at),
                };
                same("why it stopped", &stop, &used_up)?;
                let one = nonlinear_wire::carry::PlaceId::random()?;
                let mut head = Head {
                    v: 1,
                    mailbox: one.as_str().into(),
                    way: Way::ToPhone,
                    series: 1,
                    n: 1,
                    piece: (1, 1),
                    fresh: false,
                };
                let size = limits.piece.unwrap_or(600 * 1024).min(FILL_MOST / 4);
                let mut up = Up::default();
                for n in 1..=4 {
                    head.n = n;
                    up.frames.push(of_size(&head, size)?);
                }
                let got = kit.carrier.exchange(&kit.home, &up);
                return refused("what it said, with the end", got, &used_up);
            }
        }
    }
    wrong(format!("it took more than its {} requests", day.most))
}

fn turns(kit: &Kit, count: usize, piece: u64, batch: usize) -> Seen {
    let places: Vec<_> = (0..count)
        .map(|_| kit.open(May::Both))
        .collect::<Result<_, _>>()?;
    for one in &places {
        for n in 1..=4 {
            let mail = of_size(&one.head(Way::ToMac, 0, n), piece)?;
            kit.carrier.put(&one.key, &one.name, &mail)?;
        }
    }
    let mut order = Vec::new();
    for _ in 0..count {
        let down = kit.exchange(Up::default())?;
        same("full pieces in a turn", &down.mail.len(), &batch)?;
        same("more waiting mail", &down.more, &true)?;
        let mut next = vec![1; count];
        for frame in down.mail {
            let head = frame
                .head()
                .ok_or(Stop::Wrong("mail without a head".into()))?;
            let Some(i) = places.iter().position(|p| p.name.as_str() == head.mailbox) else {
                return not_looked_at("another place has mail here");
            };
            same("mail in order at each place", &head.n, &next[i])?;
            next[i] += 1;
            if order.len() < count {
                if order.contains(&i) {
                    return wrong("one place had a second turn before the others");
                }
            } else {
                same("whose turn comes next", &i, &order[order.len() - count])?;
            }
            order.push(i);
        }
    }
    Ok(())
}
