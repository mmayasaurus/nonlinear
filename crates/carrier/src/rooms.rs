//! One account of live work per home. A new connection changes none of it.
use nonlinear_wire::{
    Ms,
    carry::{LiveLimits, NUMBER_MOST, News, PlaceId},
};
use std::collections::{BTreeMap, HashMap, VecDeque};

const DAY: Ms = 86_400_000;

#[derive(Default)]
struct Person {
    used: u64,
    next_write: Ms,
    next_look: Ms,
    wait: Ms,
    early: Option<Ms>,
    out_until: Ms,
}

#[derive(Default)]
pub(super) struct Live {
    pub limits: LiveLimits,
    day: Ms,
    used: u64,
    people: HashMap<PlaceId, Person>,
    sending: HashMap<PlaceId, Ms>,
    // Bundles in the same millisecond expire together, even with no limit.
    second: VecDeque<(Ms, u64)>,
    in_second: u64,
}

pub fn elapsed() -> Ms {
    static START: std::sync::LazyLock<std::time::Instant> =
        std::sync::LazyLock::new(std::time::Instant::now);
    START.elapsed().as_millis() as Ms
}

impl Live {
    fn roll(&mut self, now: Ms, tick: Ms) {
        if now / DAY > self.day {
            self.day = now / DAY;
            self.used = 0;
            // Midnight gives a new allowance, not a second burst.
            self.people.retain(|_, p| {
                p.used = 0;
                p.next_write.max(p.next_look) > tick
                    || p.out_until > tick
                    || p.early.is_some_and(|t| tick - t < 300_000)
            });
        }
    }

    pub fn today(&mut self, now: Ms) -> BTreeMap<PlaceId, u64> {
        self.roll(now, elapsed());
        self.people
            .iter()
            .filter(|(_, p)| p.used > 0)
            .map(|(k, p)| (k.clone(), p.used))
            .collect()
    }

    pub fn send(
        &mut self,
        id: &PlaceId,
        room: &PlaceId,
        turn: &mut Ms,
        (look, minimum): (bool, u64),
        now: Ms,
        date: Ms,
    ) -> News {
        self.roll(date, now);
        let p = self.people.entry(id.clone()).or_default();
        let wait = |ms| News::Wait {
            place: Some(room.clone()),
            ms,
        };
        if now < p.out_until {
            return wait((p.out_until - now) as u64);
        }
        if self.limits.person_day.is_some_and(|n| p.used >= n)
            || self.limits.per_day.is_some_and(|n| self.used >= n)
        {
            return wait((DAY - date % DAY) as u64);
        }
        if now < *turn
            && let Some(first) = self.limits.early_wait
        {
            p.wait = if p.early.is_some_and(|t| now - t < 300_000) {
                p.wait * 2
            } else {
                first as Ms
            }
            .min(60_000);
            p.early = Some(now);
            p.out_until = now + p.wait;
            return News::Wait {
                place: None,
                ms: p.wait as u64,
            };
        }
        // Another device may have used the person's turn in the meantime.
        let next = if look {
            &mut p.next_look
        } else {
            &mut p.next_write
        };
        if now < (*next).max(*turn) {
            *turn = (*next).max(*turn);
            return News::Pace {
                accepted: false,
                ms: (*turn - now) as u64,
            };
        }
        self.sending.retain(|_, until| *until > now);
        self.sending.insert(id.clone(), now + 1000);
        while let Some(&(at, count)) = self.second.front()
            && at <= now - 1000
        {
            self.in_second -= count;
            self.second.pop_front();
        }
        let mut ms = minimum;
        let mut accepted = true;
        if let Some(limit) = self.limits.per_second {
            accepted = self.in_second < limit;
            // The steps reveal neither the room nor an exact count. Round larger
            // groups up to the next doubling of the last step.
            let step = match self.sending.len() {
                0..=2 => 100,
                3..=4 => 200,
                5..=6 => 300,
                7..=10 => 500,
                n => 1250 * (n as u64).div_ceil(25).next_power_of_two(),
            };
            ms = ms.max((step * 20).div_ceil(limit.max(1)));
        }
        if accepted {
            if let Some((at, count)) = self.second.back_mut()
                && *at == now
            {
                *count += 1;
            } else {
                self.second.push_back((now, 1));
            }
            self.in_second += 1;
            p.used += 1;
            self.used += 1;
        }
        if self
            .limits
            .per_day
            .is_some_and(|n| self.used >= n.div_ceil(2))
        {
            ms = ms.saturating_mul(2);
        }
        ms = ms.min(NUMBER_MOST);
        *next = now.saturating_add(ms as Ms);
        *turn = *next;
        let active = p.next_write.max(p.next_look).max(now + 999);
        self.sending.insert(id.clone(), active + 1);
        News::Pace { ms, accepted }
    }
}

#[test]
#[allow(clippy::unwrap_used)]
fn a_burst_needs_only_one_count_per_millisecond() {
    let mut live = Live::default();
    live.limits.per_second = None;
    let person = PlaceId::random().unwrap();
    for now in 0..=1000 {
        for _ in 0..2 {
            live.send(&person, &person, &mut 0, (false, 0), now, now);
        }
    }
    assert_eq!(live.second.len(), 1000);
    live.limits.per_second = Some(2000);
    assert!(matches!(
        live.send(&person, &person, &mut 0, (false, 0), 1000, 1000),
        News::Pace {
            accepted: false,
            ..
        }
    ));
}
