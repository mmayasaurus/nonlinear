//! How much of a day or a month is used, for a carrier that can't say it.

use nonlinear_wire::Ms;
use nonlinear_wire::carry::{CarrierLimits, Of};

/// Our own count. One for each carrier.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Used {
    /// What, until when that day or month goes, and how much.
    counts: Vec<(Of, Ms, u64)>,
}

impl Used {
    /// Counts something that was done now.
    pub fn count(&mut self, of: Of, how_many: u64, limits: &CarrierLimits, now: Ms) {
        self.counts.retain(|&(_, ends_at, _)| ends_at > now);
        for allowance in &limits.allowance {
            if allowance.of != of || allowance.ends_at <= now {
                continue;
            }
            let ends_at = allowance.ends_at;
            let known = self.counts.iter_mut();
            match known.into_iter().find(|it| (it.0, it.1) == (of, ends_at)) {
                Some(count) => count.2 = count.2.saturating_add(how_many),
                None => self.counts.push((of, ends_at, how_many)),
            }
        }
    }

    /// The limits with our own count wherever the carrier gives none.
    pub fn fill_in(&self, limits: &CarrierLimits) -> CarrierLimits {
        let mut limits = limits.clone();
        for allowance in &mut limits.allowance {
            let mut counts = self.counts.iter();
            let ours = counts.find(|it| (it.0, it.1) == (allowance.of, allowance.ends_at));
            let ours = ours.map_or(0, |it| it.2);
            allowance.used = Some(allowance.used.unwrap_or(ours));
        }
        limits
    }
}
