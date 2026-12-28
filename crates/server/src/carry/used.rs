//! How much of a day or a month is used, for a carrier that can't say it.

use nonlinear_wire::Ms;
use nonlinear_wire::carry::{Allowance, CarrierLimits, Down, Of};

type Period = (Of, u64, usize, Ms);

/// Our own count. One for each carrier.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Used {
    counts: Vec<(Period, u64)>,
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

    /// Count the work in the day or month of the latest exchange.
    pub fn count(&mut self, of: Of, how_many: u64, limits: &CarrierLimits, reply: &Down) {
        let now = reply.now;
        self.counts.retain(|&((_, _, _, end), _)| end > now);
        for (at, allowance) in limits.allowance.iter().enumerate() {
            if allowance.of != of || allowance.ends_at <= now {
                continue;
            }
            let key = self.period(limits, at);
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
