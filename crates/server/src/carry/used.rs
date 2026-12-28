//! How much of a day or a month is used, for a carrier that can't say it.

use nonlinear_wire::Ms;
use nonlinear_wire::carry::{CarrierLimits, Of};

// A day and a month may end together. For equal amounts the only other
// distinction the carrier gives us is their order.
type Period = (Of, u64, usize, Ms);

fn period(limits: &CarrierLimits, at: usize) -> Period {
    let it = &limits.allowance[at];
    let before = limits.allowance[..at]
        .iter()
        .filter(|other| other.of == it.of && other.most == it.most)
        .count();
    (it.of, it.most, before, it.ends_at)
}

/// Our own count. One for each carrier.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Used {
    counts: Vec<(Period, u64)>,
}

impl Used {
    /// Counts something that was done now.
    pub fn count(&mut self, of: Of, how_many: u64, limits: &CarrierLimits, now: Ms) {
        self.counts.retain(|&((_, _, _, end), _)| end > now);
        for (at, allowance) in limits.allowance.iter().enumerate() {
            if allowance.of != of || allowance.ends_at <= now {
                continue;
            }
            let key = period(limits, at);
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
            let key = period(limits, at);
            let ours = self.counts.iter().find(|it| it.0 == key);
            allowance.used.get_or_insert(ours.map_or(0, |it| it.1));
        }
        filled
    }
}
