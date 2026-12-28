//! The boxes, in memory: what lies in them, who may come in, and what goes when. It knows
//! nothing of the network, and is told what time it is.

use std::collections::{BTreeMap, HashMap};
use std::ops::Bound::{Excluded, Unbounded};

use nonlinear_wire::Ms;
use nonlinear_wire::carry::{
    CLOSED_FOR, CarrierLimits, Down, Frame, Frames, Head, KeyHash, LOOKED_AT, Mark, May, NotTaken,
    PlaceId, PlaceKind, PlaceNow, Taken, Up, Way, WhyNot,
};
use tokio::sync::watch;

#[cfg(test)]
#[path = "boxes_tests.rs"]
mod boxes_tests;

/// Why something isn't done.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum No {
    /// The 404 that everybody gets.
    Nobody,
    Misfit(&'static str),
    TooBig(u64),
    UsedUp(Ms),
    Full,
}

/// What goes one way in a place.
#[derive(Default)]
struct Lane {
    frames: BTreeMap<Mark, (Head, Frame)>,
    /// Everything with a lower mark is gone, and doesn't come back.
    from: Mark,
}

impl Lane {
    fn bytes(&self) -> u64 {
        self.frames.values().map(|(_, frame)| frame.len()).sum()
    }

    fn has_had(&self, mark: Mark) -> bool {
        mark < self.from || self.frames.contains_key(&mark)
    }

    fn let_go_before(&mut self, mark: Mark) {
        if mark > self.from {
            self.frames = self.frames.split_off(&mark);
            self.from = mark;
        }
    }

    /// The first mark of the whole that this frame is a piece of, once all of it is there.
    fn whole(&self, head: &Head) -> Option<Mark> {
        let (piece, of) = head.piece;
        let first = head.n - u64::from(piece) + 1;
        let at = |n| Mark {
            series: head.series,
            n,
        };
        (1..=of)
            .all(|piece| {
                let there = self.frames.get(&at(first + u64::from(piece) - 1));
                there.is_some_and(|(other, _)| other.fresh && other.piece == (piece, of))
            })
            .then(|| at(first))
    }
}

struct Place {
    home: KeyHash,
    now: PlaceNow,
    /// To the home.
    mail: Lane,
    /// From the home.
    down: Lane,
    /// When it was closed, and the one frame that it still gives.
    closed: Option<(Ms, Frame)>,
    looked_at_until: Ms,
    /// Wakes whoever waits. It ends together with the place.
    changed: watch::Sender<()>,
}

impl Place {
    fn may(&self, key: &KeyHash, what: fn(May) -> bool) -> bool {
        let mut doors = self.now.doors.iter();
        doors.any(|door| door.hash == *key && what(door.may))
    }

    fn is_over(&self, now: Ms) -> bool {
        let closed = self.closed.as_ref();
        self.now.until.is_some_and(|until| until <= now)
            || closed.is_some_and(|(at, _)| at + CLOSED_FOR <= now)
    }
}

pub(crate) struct Boxes {
    /// Whose places these are, and when each of them was last here.
    homes: HashMap<KeyHash, Option<Ms>>,
    places: BTreeMap<PlaceId, Place>,
    pub limits: CarrierLimits,
}

impl Boxes {
    pub(crate) fn new(homes: Vec<KeyHash>, limits: CarrierLimits) -> Boxes {
        Boxes {
            homes: homes.into_iter().map(|home| (home, None)).collect(),
            places: BTreeMap::new(),
            limits,
        }
    }

    /// Lets go of the places whose time is over.
    pub(crate) fn sweep(&mut self, now: Ms) {
        self.places.retain(|_, place| !place.is_over(now));
    }

    /// Notes that the home was here, if this is a home.
    pub(crate) fn home(&mut self, key: &KeyHash, now: Ms) -> Result<(), No> {
        let at = self.homes.get_mut(key).ok_or(No::Nobody)?;
        *at = Some(now);
        Ok(())
    }

    /// Whether this is anybody's key at all.
    pub(crate) fn knows(&self, key: &KeyHash) -> bool {
        self.homes.contains_key(key) || self.places.values().any(|place| place.may(key, |_| true))
    }

    /// The address whose page may speak to this place.
    pub(crate) fn app_at(&self, place: &PlaceId) -> Option<&str> {
        self.places.get(place)?.now.app_at.as_deref()
    }

    /// The place, for somebody who may do this there.
    fn door(&self, key: &KeyHash, place: &PlaceId, what: fn(May) -> bool) -> Result<&Place, No> {
        let place = self.places.get(place).ok_or(No::Nobody)?;
        if place.may(key, what) {
            Ok(place)
        } else {
            Err(No::Nobody)
        }
    }

    pub(crate) fn may(&self, key: &KeyHash, place: &PlaceId, may: May) -> Result<(), No> {
        self.door(
            key,
            place,
            if may == May::Put { May::put } else { May::take },
        )
        .map(drop)
    }

    fn stored(&self, home: &KeyHash) -> u64 {
        let of = self.places.values().filter(|place| place.home == *home);
        of.map(|place| {
            let last = place.closed.as_ref().map_or(0, |(_, frame)| frame.len());
            place.mail.bytes() + place.down.bytes() + last
        })
        .sum()
    }

    fn has_room(&self, home: &KeyHash, frame: &Frame) -> bool {
        let stored = self.limits.stored;
        stored.is_none_or(|most| self.stored(home) + frame.len() <= most)
    }

    fn is_too_big(&self, frame: &Frame) -> Option<u64> {
        self.limits.piece.filter(|&most| frame.len() > most)
    }

    pub(crate) fn place(
        &mut self,
        home: &KeyHash,
        name: PlaceId,
        as_it_is: PlaceNow,
    ) -> Result<(), No> {
        if as_it_is.kind != PlaceKind::Box {
            return Err(No::Misfit("This carrier has only boxes."));
        }
        if as_it_is.app_at.as_deref().is_some_and(|at| !is_origin(at)) {
            return Err(No::Misfit(
                "app_at isn't an address such as https://app.example.",
            ));
        }
        if let Some(place) = self.places.get_mut(&name) {
            if place.home != *home {
                return Err(No::Nobody);
            }
            if place.closed.is_some() {
                return Err(No::Misfit("This place was closed. Open another one."));
            }
            place.now = as_it_is;
            place.changed.send_replace(());
            return Ok(());
        }
        let theirs = self.places.values().filter(|place| place.home == *home);
        let open = theirs.count() as u64;
        if self.limits.places.is_some_and(|most| open >= most) {
            return Err(No::Full);
        }
        let place = Place {
            home: home.clone(),
            now: as_it_is,
            mail: Lane::default(),
            down: Lane::default(),
            closed: None,
            looked_at_until: 0,
            changed: watch::Sender::new(()),
        };
        self.places.insert(name, place);
        Ok(())
    }

    pub(crate) fn empty(
        &mut self,
        home: &KeyHash,
        name: &PlaceId,
        last: Option<Frame>,
        now: Ms,
    ) -> Result<(), No> {
        if let Some(last) = &last {
            if let Some(most) = self.is_too_big(last) {
                return Err(No::TooBig(most));
            }
            if !fits(last, name, Way::ToPhone) {
                return Err(No::Misfit("The last frame doesn't belong to this place."));
            }
        }
        let Some(place) = self.places.get_mut(name) else {
            return Ok(());
        };
        if place.home != *home {
            return Err(No::Nobody);
        }
        match last {
            None if place.closed.is_none() => drop(self.places.remove(name)),
            Some(last) if place.closed.is_none() => {
                (place.mail, place.down) = (Lane::default(), Lane::default());
                place.closed = Some((now, last));
                place.changed.send_replace(());
            }
            _ => (),
        }
        Ok(())
    }

    /// Everything is looked at first, and the frame is kept after that or not at all.
    pub(crate) fn put(&mut self, key: &KeyHash, name: &PlaceId, frame: Frame) -> Result<Taken, No> {
        let place = self.door(key, name, May::put)?;
        if place.closed.is_some() {
            return Err(No::Nobody);
        }
        let head = frame.head().filter(|_| fits(&frame, name, Way::ToMac));
        let head = head.ok_or(No::Misfit("That isn't a frame to the home for this place."))?;
        if place.mail.has_had(Mark::from(&head)) {
            return Ok(Taken::Before);
        }
        let (home, waits) = (place.home.clone(), place.mail.bytes());
        if let Some(most) = self.is_too_big(&frame) {
            return Err(No::TooBig(most));
        }
        let waiting = self.limits.waiting;
        if waiting.is_some_and(|most| waits + frame.len() > most) || !self.has_room(&home, &frame) {
            return Err(No::Full);
        }
        let place = self.places.get_mut(name).ok_or(No::Nobody)?;
        place.mail.frames.insert(Mark::from(&head), (head, frame));
        Ok(Taken::New)
    }

    fn put_down(&mut self, home: &KeyHash, frame: Frame) -> Result<(), WhyNot> {
        let head = frame.head().ok_or(WhyNot::Misfit)?;
        let name = PlaceId::try_from(head.mailbox.clone()).map_err(|_| WhyNot::Misfit)?;
        let there = self.places.get(&name);
        let place = there
            .filter(|place| place.home == *home && place.closed.is_none())
            .ok_or(WhyNot::NoPlace)?;
        if head.way != Way::ToPhone {
            return Err(WhyNot::Misfit);
        }
        if place.down.has_had(Mark::from(&head)) {
            return Ok(());
        }
        if self.is_too_big(&frame).is_some() {
            return Err(WhyNot::TooBig);
        }
        if !self.has_room(home, &frame) {
            return Err(WhyNot::Full);
        }
        let place = self.places.get_mut(&name).ok_or(WhyNot::NoPlace)?;
        let lane = &mut place.down;
        lane.frames.insert(Mark::from(&head), (head.clone(), frame));
        if let Some(first) = lane.whole(&head) {
            lane.let_go_before(first);
        }
        place.changed.send_replace(());
        Ok(())
    }

    pub(crate) fn exchange(&mut self, home: &KeyHash, up: Up, now: Ms) -> Result<Down, No> {
        let sent = up.frames.iter().map(Frame::len).sum::<u64>();
        if let Some(most) = self.limits.together().filter(|&most| sent > most) {
            return Err(No::TooBig(most));
        }
        for taken in up.taken {
            let place = self.places.get_mut(&taken.place);
            if let Some(place) = place.filter(|place| place.home == *home) {
                place.mail.let_go_before(Mark {
                    n: taken.mark.n.saturating_add(1),
                    ..taken.mark
                });
            }
        }
        let mut not_taken = Vec::new();
        for (frame, it) in up.frames.into_iter().enumerate() {
            if let Err(why) = self.put_down(home, it) {
                not_taken.push(NotTaken { frame, why });
            }
        }
        let theirs = || self.places.iter().filter(|(_, place)| place.home == *home);
        let mail = theirs().flat_map(|(_, place)| place.mail.frames.values());
        let (mail, more) = self.as_many_as_fit(mail);
        Ok(Down {
            now,
            looking: theirs()
                .filter(|(_, place)| place.looked_at_until > now)
                .map(|(name, _)| name.clone())
                .collect(),
            strangers: 0,
            not_taken,
            more,
            mail,
        })
    }

    /// At least one, and whether there would have been more.
    fn as_many_as_fit<'a>(
        &self,
        all: impl Iterator<Item = &'a (Head, Frame)>,
    ) -> (Vec<Frame>, bool) {
        let most = self.limits.together().unwrap_or(u64::MAX);
        let (mut some, mut bytes) = (Vec::new(), 0);
        for (_, frame) in all {
            bytes += frame.len();
            if bytes > most && !some.is_empty() {
                return (some, true);
            }
            some.push(frame.clone());
        }
        (some, false)
    }

    /// What there is after this mark, and how to hear of more.
    pub(crate) fn after(
        &self,
        key: &KeyHash,
        name: &PlaceId,
        from: Mark,
        now: Ms,
    ) -> Result<(Frames, watch::Receiver<()>), No> {
        let place = self.door(key, name, May::take)?;
        let home_at = self.homes.get(&place.home).copied().flatten();
        let changed = place.changed.subscribe();
        let (frames, more) = match &place.closed {
            Some((_, last)) => (vec![last.clone()], false),
            None => {
                let after = place.down.frames.range((Excluded(from), Unbounded));
                self.as_many_as_fit(after.map(|(_, frame)| frame))
            }
        };
        let frames = Frames {
            now,
            home_at,
            more,
            frames,
        };
        Ok((frames, changed))
    }

    /// Notes until when somebody looks at this place. 0 is that nobody does.
    pub(crate) fn looks(&mut self, name: &PlaceId, until: Ms) {
        if let Some(place) = self.places.get_mut(name) {
            place.looked_at_until = until;
        }
    }
}

/// How long somebody counts as looking who asked now and may wait for so many seconds.
pub(crate) fn looks_until(now: Ms, wait: u64) -> Ms {
    now + LOOKED_AT + i64::try_from(wait).unwrap_or(0) * 1000
}

fn fits(frame: &Frame, place: &PlaceId, way: Way) -> bool {
    let head = frame.head();
    head.is_some_and(|head| head.mailbox == place.as_str() && head.way == way)
}

/// `https://` or `http://`, a name and maybe a port. It goes into a header as it is.
fn is_origin(text: &str) -> bool {
    let name = text
        .strip_prefix("https://")
        .or_else(|| text.strip_prefix("http://"));
    name.is_some_and(|name| {
        !name.is_empty()
            && name.len() < 300
            && name
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b".-:[]".contains(&c))
    })
}
