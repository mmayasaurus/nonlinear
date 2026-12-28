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
    next: Ms,
    wait: Ms,
    out_until: Ms,
}

#[derive(Default)]
pub(super) struct Live {
    pub limits: LiveLimits,
    day: Ms,
    used: u64,
    people: HashMap<PlaceId, Person>,
    sending: HashMap<PlaceId, Ms>,
    second: VecDeque<Ms>,
}

impl Live {
    fn roll(&mut self, now: Ms) {
        if now / DAY > self.day {
            self.day = now / DAY;
            self.used = 0;
            // Midnight gives a new allowance, not a second burst.
            self.people.retain(|_, p| {
                p.used = 0;
                p.next > now || p.out_until > now
            });
        }
    }

    pub fn today(&mut self, now: Ms) -> BTreeMap<PlaceId, u64> {
        self.roll(now);
        self.people
            .iter()
            .filter(|(_, p)| p.used > 0)
            .map(|(k, p)| (k.clone(), p.used))
            .collect()
    }

    pub fn admits(&mut self, id: &PlaceId, now: Ms) -> bool {
        self.roll(now);
        let p = self.people.get(id);
        !p.is_some_and(|p| p.out_until > now)
            && !self
                .limits
                .person_day
                .is_some_and(|n| p.map_or(0, |p| p.used) >= n)
            && !self.limits.per_day.is_some_and(|n| self.used >= n)
    }

    pub fn send(&mut self, id: &PlaceId, most: Option<f32>, now: Ms) -> News {
        self.roll(now);
        let p = self.people.entry(id.clone()).or_default();
        if now < p.out_until {
            return News::Wait {
                ms: (p.out_until - now) as u64,
            };
        }
        if self.limits.person_day.is_some_and(|n| p.used >= n)
            || self.limits.per_day.is_some_and(|n| self.used >= n)
        {
            return News::Wait {
                ms: (DAY - now % DAY) as u64,
            };
        }
        if now < p.next {
            p.wait = p.wait.saturating_mul(2).clamp(1000, NUMBER_MOST as Ms);
            p.out_until = now.saturating_add(p.wait);
            return News::Wait { ms: p.wait as u64 };
        }
        self.sending.retain(|_, until| *until > now);
        self.sending.insert(id.clone(), now + 1000);
        while self.second.front().is_some_and(|at| *at <= now - 1000) {
            self.second.pop_front();
        }
        let mut ms = most.map_or(0, |rate| (1000.0 / f64::from(rate)).ceil() as u64);
        let mut accepted = true;
        if let Some(limit) = self.limits.per_second {
            accepted = (self.second.len() as u64) < limit;
            if accepted {
                self.second.push_back(now);
            }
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
        p.next = now.saturating_add(ms as Ms);
        self.sending.insert(id.clone(), p.next.max(now + 999) + 1);
        News::Pace { ms, accepted }
    }
}
