//! The boxes, in memory: what lies in them, who may come in, and what goes when. It knows
//! nothing of the network, and is told what time it is.

use std::collections::{BTreeMap, HashMap, VecDeque};
use std::ops::Bound::Unbounded;
use std::sync::Arc;
use std::sync::atomic::{AtomicI64, Ordering};

use nonlinear_wire::Ms;
use nonlinear_wire::carry::{
    CLOSED_FOR, CarrierLimits, Down, Frame, Frames, Head, KeyHash, LOOKED_AT, Mark, May, NotTaken,
    PlaceId, PlaceKind, PlaceNow, Taken, Up, Way, WhyNot,
};
use tokio::sync::watch;

use crate::logs;
#[path = "lines.rs"]
pub(crate) mod lines;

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
    frames: BTreeMap<Mark, (Head, Arc<Frame>)>,
    bytes: u64,
    /// Everything with a lower mark is gone, and doesn't come back.
    from: Mark,
}

impl Lane {
    fn keep(&mut self, head: Head, frame: Frame, stored: &mut u64) {
        self.bytes += frame.len();
        *stored += frame.len();
        self.frames
            .insert(Mark::from(&head), (head, Arc::new(frame)));
    }

    fn has_had(&self, mark: Mark) -> bool {
        mark < self.from || self.frames.contains_key(&mark)
    }

    fn let_go_before(&mut self, mark: Mark, stored: &mut u64) {
        if mark > self.from {
            let keep = self.frames.split_off(&mark);
            let gone: u64 = self.frames.values().map(|(_, frame)| frame.len()).sum();
            self.bytes -= gone;
            *stored -= gone;
            self.frames = keep;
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
    /// Last room number. The message itself is never kept here.
    number: u64,
    /// To the home.
    mail: Lane,
    /// From the home.
    down: Lane,
    // One shared order of arrival lets a box deliver late steps without a set per reader.
    arrivals: BTreeMap<u64, Mark>,
    arrival: u64,
    /// When it was closed, and the one frame that it still gives.
    closed: Option<(Ms, Frame)>,
    /// Each waiting request holds another copy until it ends, even if cut off.
    looking: HashMap<KeyHash, Arc<AtomicI64>>,
    /// The end of the day and the number of calls through its doors.
    requests: (Ms, u64),
    /// Wakes whoever waits. It ends together with the place.
    changed: watch::Sender<()>,
}

impl Place {
    fn bytes(&self) -> u64 {
        self.mail.bytes + self.down.bytes + self.closed.as_ref().map_or(0, |(_, last)| last.len())
    }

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

#[derive(Default)]
struct Home {
    at: Option<Ms>,
    // Counting every frame again for each new one holds up all the other homes.
    stored: u64,
    live: crate::rooms::Live,
}

pub(crate) struct Boxes {
    /// Whose places these are, and when each of them was last here.
    homes: HashMap<KeyHash, Home>,
    places: BTreeMap<PlaceId, Place>,
    /// Where the last answer for each home left off.
    last: HashMap<KeyHash, PlaceId>,
    pub limits: CarrierLimits,
    lines: BTreeMap<u64, lines::Listener>,
    next_line: u64,
}

impl Boxes {
    pub(crate) fn new(homes: Vec<KeyHash>, limits: CarrierLimits) -> Boxes {
        Boxes {
            homes: homes
                .into_iter()
                .map(|home| (home, Home::default()))
                .collect(),
            places: BTreeMap::new(),
            last: HashMap::new(),
            lines: BTreeMap::new(),
            next_line: 0,
            limits,
        }
    }

    /// Lets go of the places whose time is over.
    pub(crate) fn sweep(&mut self, now: Ms) {
        self.places.retain(|name, place| {
            if !place.is_over(now) {
                return true;
            }
            self.lines.retain(|_, l| !l.doors.contains_key(name));
            if let Some(home) = self.homes.get_mut(&place.home) {
                home.stored -= place.bytes();
            }
            false
        });
    }

    /// Notes that the home was here, if this is a home.
    pub(crate) fn home(&mut self, key: &KeyHash, now: Ms) -> Result<(), No> {
        self.homes.get_mut(key).ok_or(No::Nobody)?.at = Some(now);
        Ok(())
    }

    /// Whether this is anybody's key at all.
    pub(crate) fn knows(&mut self, key: &KeyHash, now: Ms) -> bool {
        self.home(key, now).is_ok() || self.places.values().any(|place| place.may(key, |_| true))
    }

    pub(crate) fn count(&mut self, key: &KeyHash, name: Option<&PlaceId>, end: Ms) {
        let count = |place: &mut Place| {
            if place.requests.0 != end {
                place.requests = (end, 0);
            }
            place.requests.1 += 1;
        };
        if let Some(name) = name {
            if let Some(place) = self.places.get_mut(name) {
                count(place);
            }
        } else if !self.homes.contains_key(key) {
            // A door's call to about names no place. Count it wherever that key fits.
            for place in self.places.values_mut().filter(|p| p.may(key, |_| true)) {
                count(place);
            }
        }
    }

    pub(crate) fn requests_today(&self, home: &KeyHash, end: Ms) -> BTreeMap<PlaceId, u64> {
        self.places
            .iter()
            .filter(|(_, p)| p.home == *home && p.requests.0 == end)
            .map(|(id, p)| (id.clone(), p.requests.1))
            .collect()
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
        let there = self.door(
            key,
            place,
            if may == May::Put { May::put } else { May::take },
        )?;
        if there.now.kind == PlaceKind::Room
            || (may == May::Put && (there.closed.is_some() || there.now.kind != PlaceKind::Box))
        {
            return Err(No::Nobody);
        }
        Ok(())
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
        if as_it_is.kind == PlaceKind::Room
            && as_it_is
                .doors
                .iter()
                .any(|d| d.most.is_some_and(|n| !n.is_finite() || n <= 0.0))
        {
            return Err(No::Misfit("Give a positive pace or leave it open."));
        }
        if as_it_is.kind == PlaceKind::Room {
            let mut seen = HashMap::new();
            for door in &as_it_is.doors {
                let rule = (&door.person, door.most);
                if seen.insert(&door.hash, rule).is_some_and(|old| old != rule) {
                    return Err(No::Misfit("Use one person and one pace for each door."));
                }
            }
        }
        if as_it_is.doors.iter().any(|d| {
            d.first.is_some_and(|m| {
                m.series < 0
                    || m.series as u64 > nonlinear_wire::carry::NUMBER_MOST
                    || m.n > nonlinear_wire::carry::NUMBER_MOST
            })
        }) {
            return Err(No::Misfit("Give the door a valid starting mark."));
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
            if place.now.kind != as_it_is.kind {
                return Err(No::Misfit("Open another place for a different kind."));
            }
            self.lines
                .retain(|_, line| line.still_fits(&name, &place.now, &as_it_is));
            place.now = as_it_is;
            place.looking.retain(|key, _| {
                place
                    .now
                    .doors
                    .iter()
                    .any(|door| door.hash == *key && door.may.take())
            });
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
            number: 0,
            mail: Lane::default(),
            down: Lane::default(),
            arrivals: BTreeMap::new(),
            arrival: 0,
            closed: None,
            looking: HashMap::new(),
            requests: (0, 0),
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
            if !last.head().is_some_and(|h| {
                h.mailbox == name.as_str() && matches!(h.way, Way::ToPhone | Way::ToAll)
            }) {
                return Err(No::Misfit("The last frame doesn't belong to this place."));
            }
        }
        let Some(place) = self.places.get_mut(name) else {
            return Ok(());
        };
        if place.home != *home {
            return Err(No::Nobody);
        }
        if place.closed.is_some() {
            return Ok(());
        }
        if let Some(last) = &last
            && last.head().map(|h| h.way) != logs::direction(place.now.kind)
        {
            return Err(No::Misfit("The last frame goes the wrong way."));
        }
        let home = self.homes.get_mut(home).ok_or(No::Nobody)?;
        let stored = home.stored - place.bytes() + last.as_ref().map_or(0, Frame::len);
        if self.limits.stored.is_some_and(|most| stored > most) {
            return Err(No::Full);
        }
        home.stored = stored;
        self.lines.retain(|_, line| !line.doors.contains_key(name));
        match last {
            None => drop(self.places.remove(name)),
            Some(last) => {
                place.arrivals.clear();
                (place.mail, place.down) = (Lane::default(), Lane::default());
                place.closed = Some((now, last));
                place.changed.send_replace(());
            }
        }
        Ok(())
    }

    /// Everything is looked at first, and the frame is kept after that or not at all.
    pub(crate) fn put(&mut self, key: &KeyHash, name: &PlaceId, frame: Frame) -> Result<Taken, No> {
        let place = self.door(key, name, May::put)?;
        if place.closed.is_some() || place.now.kind != PlaceKind::Box {
            return Err(No::Nobody);
        }
        let head = frame.head().filter(|_| fits(&frame, name, Way::ToMac));
        let head = head.ok_or(No::Misfit("That isn't a frame to the home for this place."))?;
        if place.mail.has_had(Mark::from(&head)) {
            return Ok(Taken::Before);
        }
        let (home, waits) = (place.home.clone(), place.mail.bytes);
        if let Some(most) = self.is_too_big(&frame) {
            return Err(No::TooBig(most));
        }
        let home = self.homes.get_mut(&home).ok_or(No::Nobody)?;
        if self
            .limits
            .waiting
            .is_some_and(|most| waits + frame.len() > most)
            || self
                .limits
                .stored
                .is_some_and(|most| home.stored + frame.len() > most)
        {
            return Err(No::Full);
        }
        let place = self.places.get_mut(name).ok_or(No::Nobody)?;
        place.mail.keep(head, frame, &mut home.stored);
        Ok(Taken::New)
    }

    fn put_down(&mut self, home: &KeyHash, frame: Frame) -> Result<(), WhyNot> {
        let head = frame.head().ok_or(WhyNot::Misfit)?;
        let name = PlaceId::try_from(head.mailbox.clone()).map_err(|_| WhyNot::Misfit)?;
        let there = self.places.get(&name);
        let place = there
            .filter(|place| place.home == *home && place.closed.is_none())
            .ok_or(WhyNot::NoPlace)?;
        if Some(head.way) != logs::direction(place.now.kind) {
            return Err(WhyNot::Misfit);
        }
        if place.down.has_had(Mark::from(&head)) {
            return Ok(());
        }
        if self.is_too_big(&frame).is_some() {
            return Err(WhyNot::TooBig);
        }
        let home = self.homes.get_mut(home).ok_or(WhyNot::NoPlace)?;
        if self
            .limits
            .stored
            .is_some_and(|most| home.stored + frame.len() > most)
        {
            return Err(WhyNot::Full);
        }
        let place = self.places.get_mut(&name).ok_or(WhyNot::NoPlace)?;
        let lane = &mut place.down;
        if place.now.kind == PlaceKind::Box
            && lane
                .frames
                .last_key_value()
                .is_some_and(|(last, _)| *last > Mark::from(&head))
        {
            place.arrival += 1;
            place.arrivals.insert(place.arrival, Mark::from(&head));
        }
        lane.keep(head.clone(), frame, &mut home.stored);
        if let Some(first) = lane.whole(&head) {
            lane.let_go_before(first, &mut home.stored);
            place.arrivals.retain(|_, m| *m >= lane.from);
        }
        place.changed.send_replace(());
        for line in self.lines.values() {
            if line.doors.get(&name).is_some_and(|d| d.may.take()) {
                line.changed.notify_one();
            }
        }
        Ok(())
    }

    pub(crate) fn exchange(&mut self, home: &KeyHash, up: Up, now: Ms) -> Result<Down, No> {
        if up.frames.len() > self.limits.frame_limit() {
            return Err(No::Misfit("Too many frames. Send fewer at a time."));
        }
        let sent = up.frames.iter().map(Frame::len).sum::<u64>();
        if let Some(most) = self.limits.together().filter(|&most| sent > most) {
            return Err(No::TooBig(most));
        }
        let owner = self.homes.get_mut(home).ok_or(No::Nobody)?;
        if let Some(limits) = up.live {
            if [
                limits.per_second,
                limits.per_day,
                limits.person_day,
                limits.look_ms,
                limits.early_wait,
                limits.most_bytes,
            ]
            .into_iter()
            .flatten()
            .any(|n| n == 0 || n > nonlinear_wire::carry::NUMBER_MOST)
            {
                return Err(No::Misfit("Give positive limits or leave them open."));
            }
            owner.live.limits = limits;
        }
        let stored = &mut owner.stored;
        for taken in up.taken {
            let place = self.places.get_mut(&taken.place);
            if let Some(place) = place.filter(|place| place.home == *home) {
                place.mail.let_go_before(
                    Mark {
                        n: taken.mark.n.saturating_add(1),
                        ..taken.mark
                    },
                    stored,
                );
            }
        }
        // A gap says nothing about an earlier mark. In particular the missing
        // piece may already have arrived since the home asked.
        for again in up.send_again {
            if let Some(place) = self
                .places
                .get_mut(&again.place)
                .filter(|place| place.home == *home)
                && let Some((_, frame)) = place.mail.frames.remove(&again.mark)
            {
                place.mail.bytes -= frame.len();
                *stored -= frame.len();
            }
        }
        let mut not_taken = Vec::new();
        for (frame, it) in up.frames.into_iter().enumerate() {
            if let Err(why) = self.put_down(home, it) {
                not_taken.push(NotTaken { frame, why });
            }
        }
        let theirs = || self.places.iter().filter(|(_, place)| place.home == *home);
        // Give each place one turn before any gets a second. Start just after
        // the last place served, even if it has since gone away.
        let mut turns: VecDeque<_> = theirs()
            .filter(|(_, p)| !p.mail.frames.is_empty())
            .map(|(id, p)| (id, p.mail.frames.values()))
            .collect();
        if let Some(last) = self.last.get(home) {
            let skip = turns.iter().take_while(|(id, _)| *id <= last).count();
            turns.rotate_left(skip);
        }
        let mut order = Vec::new();
        let mail = std::iter::from_fn(|| {
            let (id, mut frames) = turns.pop_front()?;
            let frame = frames.next()?;
            order.push(id);
            if frames.len() > 0 {
                turns.push_back((id, frames));
            }
            Some(frame)
        });
        let (mail, more) = self.as_many_as_fit(mail);
        // The last turn we tried may have been the one that didn't fit.
        if more {
            order.pop();
        }
        if let Some(id) = order.pop() {
            self.last.insert(home.clone(), id.clone());
        }
        Ok(Down {
            now,
            looking: theirs()
                .filter(|(name, place)| {
                    self.lines
                        .values()
                        .any(|line| line.doors.get(*name).is_some_and(|d| d.looking))
                        || place.looking.values().any(|at| {
                            Arc::strong_count(at) > 1
                                || at.load(Ordering::Relaxed) + LOOKED_AT > now
                        })
                })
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
        all: impl Iterator<Item = &'a (Head, Arc<Frame>)>,
    ) -> (Vec<Frame>, bool) {
        let most = self.limits.together().unwrap_or(u64::MAX);
        let (mut some, mut bytes) = (Vec::new(), 0);
        for (_, frame) in all {
            bytes += frame.len();
            if some.len() == self.limits.frame_limit() || (bytes > most && !some.is_empty()) {
                return (some, true);
            }
            some.push((**frame).clone());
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
        if place.now.kind == PlaceKind::Room {
            return Err(No::Nobody);
        }
        let home_at = self
            .homes
            .get(&place.home)
            .filter(|_| place.now.kind == PlaceKind::Box)
            .and_then(|home| home.at);
        let changed = place.changed.subscribe();
        let (frames, more) = match &place.closed {
            Some((_, last)) => {
                let floor = logs::start(&place.now, key, Mark::default());
                let visible = last.head().is_some_and(|h| {
                    std::ops::RangeBounds::contains(&(floor, Unbounded), &Mark::from(&h))
                });
                (visible.then(|| last.clone()).into_iter().collect(), false)
            }
            None => {
                let after = place
                    .down
                    .frames
                    .range((logs::start(&place.now, key, from), Unbounded));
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

    pub(crate) fn looks(
        &mut self,
        name: &PlaceId,
        key: &KeyHash,
        looking: bool,
    ) -> Option<Arc<AtomicI64>> {
        let place = self.places.get_mut(name)?;
        // The home may have taken the door away since the first check.
        if !place.may(key, May::take) {
            return None;
        }
        if !looking {
            place.looking.remove(key);
            return None;
        }
        Some(place.looking.entry(key.clone()).or_default().clone())
    }

    pub(crate) fn until(&self, name: &PlaceId) -> Option<Ms> {
        self.places.get(name)?.now.until
    }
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
