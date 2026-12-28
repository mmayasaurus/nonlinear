//! How much of a day or a month is used, for a carrier that can't say it.

use super::{Carrier, CarryError, pace::CHECK};
use nonlinear_core::{Clock, SystemClock};
use nonlinear_wire::Ms;
use nonlinear_wire::carry::{Allowance, CarrierLimits, DoorKey, Down, Of};
use std::time::Instant;

type Period = (Of, u64, usize, Ms);

/// Our own count. One for each carrier.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Used {
    counts: Vec<(Period, u64)>,
    last_about: Option<Instant>,
}

impl Used {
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

    /// After an exchange, ask once for all the allowances that ended. Even
    /// on a failed call keep counting and wait before asking again.
    pub fn refresh(
        &mut self,
        carrier: &dyn Carrier,
        home: &DoorKey,
        limits: &mut CarrierLimits,
        reply: &Down,
    ) -> Result<(), CarryError> {
        if limits.allowance.iter().any(|a| a.ends_at <= reply.now)
            && self.last_about.is_none_or(|at| at.elapsed() >= CHECK)
        {
            self.last_about = Some(Instant::now());
            self.count(Of::Requests, 1, limits, reply);
            *limits = carrier.about(home)?.limits;
            self.keep(limits, reply.now);
        }
        Ok(())
    }

    // One wrong clock cannot erase the count for a day that is still in use.
    fn keep(&mut self, limits: &CarrierLimits, now: Ms) -> Vec<Period> {
        let earlier = now.min(SystemClock.now());
        let periods: Vec<_> = (0..limits.allowance.len())
            .map(|at| self.period(limits, at))
            .filter(|&(_, _, _, end)| earlier.saturating_sub(end) < 86_400_000)
            .collect();
        self.counts.retain(|(key, _)| periods.contains(key));
        periods
    }

    /// Count even while waiting for the carrier to name the next day or month.
    pub fn count(&mut self, of: Of, how_many: u64, limits: &CarrierLimits, reply: &Down) {
        for key in self.keep(limits, reply.now) {
            if key.0 != of {
                continue;
            }
            match self.counts.iter_mut().find(|it| it.0 == key) {
                Some((_, count)) => *count = count.saturating_add(how_many),
                None => self.counts.push((key, how_many)),
            }
        }
    }

    /// The limits with our own count wherever the carrier gives none.
    pub fn fill_in(&self, limits: &CarrierLimits) -> CarrierLimits {
        let mut filled = limits.clone();
        for (at, allowance) in filled.allowance.iter_mut().enumerate() {
            let key = self.period(limits, at);
            let ours = self.counts.iter().find(|it| it.0 == key);
            allowance.used.get_or_insert(ours.map_or(0, |it| it.1));
        }
        filled
    }
}
