//! Each reader asks for their own part of the same log.
use crate::marks::{room, steps_after};
use crate::{Kit, Seen, as_it_is, frame, misfit, not_looked_at, refused, same};
use nonlinear_server::carry::{Asking, CarryError};
use nonlinear_wire::carry::{
    CarrierPart, DoorKey, Mark, May, NotTaken, PlaceKind, Up, Way, WhyNot,
};

pub(crate) fn a_log_begins_at_each_door_and_only_the_home_writes(kit: &Kit) -> Seen {
    if !kit.has(CarrierPart::Log)? {
        return not_looked_at("the carrier doesn't support logs");
    }
    room(kit, 0, 5)?;
    let one = kit.open_kind(PlaceKind::Log, May::Both)?;
    let to_all = |n| frame(&one.head(Way::ToAll, 1, n), 300);
    let steps = [to_all(1)?, to_all(2)?, to_all(3)?];
    kit.send(steps.to_vec())?;
    kit.send(vec![to_all(2)?])?;
    steps_after(&one, Mark::default(), &steps, "the log")?;
    for bad in [one.step(1, 4)?, one.mail(4)?] {
        let down = kit.exchange(Up {
            frames: vec![bad],
            ..Up::default()
        })?;
        same(
            "a log takes only to_all",
            &down.not_taken,
            &vec![NotTaken {
                frame: 0,
                why: WhyNot::Misfit,
            }],
        )?;
    }
    for bad in [one.mail(4)?, to_all(4)?] {
        refused(
            "a reader writing the log",
            kit.carrier.put(&one.key, &one.name, &bad),
            &CarryError::NotOurs,
        )?;
    }
    let mut now = as_it_is(&[(&one.key, May::Both)]);
    misfit(
        "turning a log into a box",
        kit.carrier.place(&kit.home, &one.name, &now),
    )?;
    now.kind = PlaceKind::Log;
    for n in [2, 5, 25, 100] {
        let mut keys = vec![one.key.clone()];
        while keys.len() < n {
            keys.push(DoorKey::random()?);
        }
        let mut doors = as_it_is(&keys.iter().map(|k| (k, May::Take)).collect::<Vec<_>>()).doors;
        for d in &mut doors[1..] {
            d.first = Some(Mark { series: 1, n: 2 });
        }
        now.doors = doors;
        kit.carrier.place(&kit.home, &one.name, &now)?;
        for key in &keys[1..] {
            let got = kit
                .carrier
                .after(key, &one.name, Mark::default(), &Asking::default())?;
            same(
                "where the door begins",
                &got.frames.as_slice(),
                &&steps[1..],
            )?;
        }
        steps_after(
            &one,
            Mark { series: 1, n: 1 },
            &steps[1..],
            "what was missed",
        )?;
    }
    let piece = |n| {
        let mut head = one.head(Way::ToAll, 2, n);
        head.fresh = true;
        head.piece = (n as u16, 2);
        frame(&head, 300)
    };
    let a = piece(1)?;
    let b = piece(2)?;
    kit.send(vec![a.clone()])?;
    let mut before = steps.to_vec();
    before.push(a.clone());
    steps_after(&one, Mark::default(), &before, "before the whole arrived")?;
    kit.send(vec![b.clone()])?;
    steps_after(&one, Mark::default(), &[a, b], "the new whole")
}
