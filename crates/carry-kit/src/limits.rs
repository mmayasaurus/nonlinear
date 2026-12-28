//! What a carrier promises with numbers, and what it keeps when it is stopped.

use nonlinear_server::carry::CarryError;
use nonlinear_wire::carry::{Head, May, Of, Taken, Up, Way, WhyNot};

use crate::{Kit, Opened, Seen, Stop, frame, not_looked_at, refused, same, until, wrong};

/// More than this isn't sent only to see whether a limit holds.
const FILL_MOST: u64 = 64 * 1024 * 1024;
const PLACES_MOST: u64 = 2000;
const REQUESTS_MOST: u64 = 5000;

/// A frame that has exactly so many bytes.
fn of_size(head: &Head, bytes: u64) -> Result<nonlinear_wire::carry::Frame, Stop> {
    let beside = frame(head, 0)?.len();
    let sealed = usize::try_from(bytes.saturating_sub(beside));
    frame(
        head,
        sealed.map_err(|_| Stop::Wrong("too big to try".into()))?,
    )
}

pub(crate) fn it_keeps_to_the_limits_that_it_names(kit: &Kit) -> Seen {
    let limits = kit.carrier.about(&kit.home)?.limits;
    let one = kit.open(May::Both)?;
    let put = |one: &Opened, n, bytes| {
        let mail = of_size(&one.head(Way::ToMac, 0, n), bytes)?;
        Ok::<_, Stop>(kit.carrier.put(&one.key, &one.name, &mail))
    };
    let mut not_tried = Vec::new();
    match limits.piece.filter(|&piece| piece <= FILL_MOST) {
        Some(most) => {
            same(
                "a piece of the full size",
                &put(&one, 1, most)??,
                &Taken::New,
            )?;
            let got = put(&one, 2, most + 1)?;
            refused("one byte more", got, &CarryError::TooBig { most })?;
            let step = |n, bytes| of_size(&one.head(Way::ToPhone, 1, n), bytes);
            let frames = vec![step(1, most + 1)?, step(2, most)?];
            let up = Up {
                taken: one.taken(1),
                frames,
            };
            let not_taken = kit.exchange(up)?.not_taken;
            let whys: Vec<_> = not_taken.iter().map(|it| (it.frame, it.why)).collect();
            same("in an exchange", &whys, &vec![(0, WhyNot::TooBig)])?;
        }
        None => not_tried.push("piece"),
    }
    match limits.waiting.filter(|&waiting| waiting <= FILL_MOST) {
        Some(most) => {
            let piece = limits.piece.unwrap_or(most).min(most);
            let (mut waits, mut n) = (0, 10);
            while waits + piece <= most {
                same("mail that has room", &put(&one, n, piece)??, &Taken::New)?;
                (waits, n) = (waits + piece, n + 1);
            }
            refused(
                "mail that has none",
                put(&one, n, piece)?,
                &CarryError::Full,
            )?;
            // Nothing that was there made way for it, and there is room again afterwards.
            let up = Up {
                taken: one.taken(n),
                ..Up::default()
            };
            kit.exchange(up)?;
            same("mail after that", &put(&one, n + 1, piece)??, &Taken::New)?;
        }
        None => not_tried.push("waiting"),
    }
    match limits.places.filter(|&places| places <= PLACES_MOST) {
        Some(most) => {
            // The kit's own, and there may be others already.
            let mut open = vec![one];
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
    if not_tried.len() == 3 {
        return not_looked_at("it names no limit that is small enough to try");
    }
    Ok(())
}

pub(crate) fn what_was_taken_in_is_there_after_a_hard_stop(kit: &Kit) -> Seen {
    let Some(again) = kit.again else {
        return not_looked_at("the kit wasn't told how to stop it and start it again");
    };
    let one = kit.open(May::Both)?;
    let (mail, step) = (one.mail(2)?, one.step(1, 1)?);
    kit.carrier.put(&one.key, &one.name, &one.mail(1)?)?;
    kit.exchange(Up {
        taken: one.taken(1),
        frames: vec![step.clone()],
    })?;
    // Right after this answer.
    kit.carrier.put(&one.key, &one.name, &mail)?;
    again()?;
    until("it to come back", || match kit.carrier.about(&kit.home) {
        Err(CarryError::NotThere) => Ok(false),
        got => Ok(got.map(|_| true)?),
    })?;
    same("the mail", &kit.mail(&one.name)?, &vec![mail])?;
    same("the frames", &one.after(0, 0)?.frames, &vec![step])?;
    let got = kit.carrier.put(&one.key, &one.name, &one.mail(1)?)?;
    same("mail that the home had before", &got, &Taken::Before)
}

pub(crate) fn a_day_that_is_used_up_is_said_with_its_end(kit: &Kit) -> Seen {
    let allowance = kit.carrier.about(&kit.home)?.limits.allowance;
    let requests = allowance.iter().find(|it| it.of == Of::Requests);
    let Some(day) = requests else {
        return not_looked_at("it names no end of a day for requests");
    };
    if !kit.use_up_the_day {
        return not_looked_at("that would use up the day. Say --use-up-the-day if it may");
    }
    let left = day.most.saturating_sub(day.used.unwrap_or(0));
    if left > REQUESTS_MOST {
        return not_looked_at(format!(
            "there are {left} requests left, too many to use up"
        ));
    }
    for _ in 0..=left {
        match kit.exchange(Up::default()) {
            Ok(_) => (),
            Err(stop) => {
                let used_up = CarryError::UsedUp {
                    until: Some(day.ends_at),
                };
                same("why it stopped", &stop, &Stop::from(used_up.clone()))?;
                let got = kit.carrier.exchange(&kit.home, &Up::default());
                return refused("what it said, with the end", got, &used_up);
            }
        }
    }
    wrong(format!("it took more than its {} requests", day.most))
}
