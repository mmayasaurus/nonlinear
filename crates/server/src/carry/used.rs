//! How much of a day or a month is used, for a carrier that can't say it.

use super::{Carrier, CarryError, pace::CHECK};
use nonlinear_core::{Clock, SystemClock};
use nonlinear_wire::Ms;
use nonlinear_wire::carry::{Allowance, CarrierLimits, DoorKey, Down, Of};
use tokio::time::{Duration, Instant};

type Period = (Of, u64, usize, Ms);

/// Our own count. One for each carrier.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Used {
    counts: Vec<(Period, u64)>,
    most: usize,
    full_until: Option<Ms>,
    last_about: Instant,
    last_try: Option<Instant>,
}

impl Default for Used {
    fn default() -> Self {
        Self::with_limit(4096)
    }
}

impl Used {
    /// How many different allowances and end dates to remember separately.
    pub fn with_limit(most: usize) -> Self {
        Self {
            counts: Vec::new(),
            most,
            full_until: None,
            last_about: Instant::now(),
            last_try: None,
        }
    }

    fn period(&self, limits: &CarrierLimits, at: usize) -> Period {
        let it = &limits.allowance[at];
        let amount = |other: &&Allowance| other.of == it.of && other.most == it.most;
        // A different deadline still identifies the count if another allowance went away.
        let mut same_end = limits
            .allowance
            .iter()
            .filter(amount)
            .filter(|other| other.ends_at == it.ends_at);
        if same_end.nth(1).is_none()
            && let Some(&(key, _)) = self
                .counts
                .iter()
                .find(|((of, most, _, end), _)| (*of, *most, *end) == (it.of, it.most, it.ends_at))
        {
            return key;
        }
        // Keep the order too, in case a day and a month later end together.
        let before = limits.allowance[..at].iter().filter(amount).count();
        (it.of, it.most, before, it.ends_at)
    }

    /// Ask once for all the allowances that ended, and at least hourly.
    /// Even on a failed call keep counting and wait before asking again.
    pub fn refresh(
        &mut self,
        carrier: &dyn Carrier,
        home: &DoorKey,
        limits: &mut CarrierLimits,
        reply: &Down,
    ) -> Result<(), CarryError> {
        let ended = limits.allowance.iter().any(|a| a.ends_at <= reply.now);
        if (ended || self.last_about.elapsed() >= Duration::from_secs(3600))
            && self.last_try.is_none_or(|at| at.elapsed() >= CHECK)
        {
            self.last_try = Some(Instant::now());
            self.count(Of::Requests, 1, limits, reply);
            *limits = carrier.about(home)?.limits;
            self.last_about = Instant::now();
        }
        Ok(())
    }

    /// An answer to about can be a day off too. Keep even the counts it
    /// leaves out until both clocks are a day past their end.
    pub fn count(&mut self, of: Of, how_many: u64, limits: &CarrierLimits, reply: &Down) {
        let earlier = reply.now.min(SystemClock.now());
        const DAY: Ms = 86_400_000;
        let recent = |end| earlier.saturating_sub(end) < DAY;
        let latest = earlier.saturating_add(2 * DAY);
        self.counts.retain(|((_, _, _, end), _)| recent(*end));
        self.full_until = self
            .full_until
            .filter(|end| *end > earlier)
            .map(|end| end.min(latest));
        for (at, allowance) in limits.allowance.iter().enumerate() {
            if allowance.of != of || !recent(allowance.ends_at) {
                continue;
            }
            let key = self.period(limits, at);
            if let Some((_, count)) = self.counts.iter_mut().find(|it| it.0 == key) {
                *count = count.saturating_add(how_many);
            } else if self.counts.len() >= self.most || self.full_until >= Some(key.3) {
                // A carrier can invent endless dates. Treat any we can't
                // count separately as spent, without losing an older count.
                self.full_until = self.full_until.max(Some(key.3.min(latest)));
            } else {
                self.counts.push((key, how_many));
            }
        }
    }

    /// The limits with our own count wherever the carrier gives none.
    pub fn fill_in(&self, limits: &CarrierLimits) -> CarrierLimits {
        let mut filled = limits.clone();
        for (at, allowance) in filled.allowance.iter_mut().enumerate() {
            let key = self.period(limits, at);
            let ours = self.counts.iter().find(|it| it.0 == key);
            let missing = if self
                .full_until
                .is_some_and(|end| key.3 <= end || self.counts.len() >= self.most)
            {
                allowance.most
            } else {
                0
            };
            allowance
                .used
                .get_or_insert(ours.map_or(missing, |it| it.1));
        }
        filled
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_extra_allowance_cannot_mark_years_as_spent() {
        let mut used = Used::with_limit(0);
        let mut limits = CarrierLimits::default();
        limits.allowance.push(Allowance {
            of: Of::Messages,
            most: 100,
            used: None,
            ends_at: Ms::MAX,
        });
        let now = 1_000_000;
        used.count(
            Of::Messages,
            1,
            &limits,
            &Down {
                now,
                ..Down::default()
            },
        );
        let later = now + 2 * 86_400_000;
        assert_eq!(used.full_until, Some(later));
        used.count(
            Of::Messages,
            1,
            &CarrierLimits::default(),
            &Down {
                now: later,
                ..Down::default()
            },
        );
        assert_eq!(used.full_until, None);
    }

    #[test]
    fn changing_the_end_forever_cannot_grow_the_counts_forever() {
        let mut used = Used::with_limit(3);
        let mut limits = CarrierLimits::default();
        limits.allowance.push(Allowance {
            of: Of::Messages,
            most: 100,
            used: None,
            ends_at: Ms::MAX,
        });
        let reply = Down::default();
        used.count(Of::Messages, 7, &limits, &reply);
        let first = limits.clone();
        for i in 1..=10 {
            limits.allowance[0].ends_at = Ms::MAX - i;
            used.count(Of::Messages, 1, &limits, &reply);
        }
        assert_eq!(used.counts.len(), 3);
        assert_eq!(used.fill_in(&first).allowance[0].used, Some(7));
        assert_eq!(used.fill_in(&limits).allowance[0].used, Some(100));
    }
}
