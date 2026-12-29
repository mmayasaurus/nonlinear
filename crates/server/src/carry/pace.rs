//! How often a step may go out, so that a day or a month at a carrier lasts.

use std::time::Duration;

use nonlinear_wire::Ms;
use nonlinear_wire::carry::{Allowance, CarrierLimits, Down, Of};

// The home's usual interval while a phone is looking. A bad date must not
// make it ask about the limits in a tight loop.
pub(super) const CHECK: Duration = Duration::from_secs(5);

const HOUR: Ms = 60 * 60 * 1000;
/// Of each day, somebody is taken to look for so long.
const LOOKED_AT: Ms = 8 * HOUR;
/// What goes along with each step beside its text: the head, what the sealing adds, and the
/// headers of the answer.
const BESIDE: u64 = 350;

/// The shortest time between two steps with which everything that `limits` names lasts until
/// it ends, while so many look. Zero if nothing there has an end. It is the time while
/// somebody looks: 8 hours of each day.
///
/// `step`: how many bytes a step has. `share`: how much of it all may be used, such as 0.5.
/// `None` is no end: then nothing is slowed down, and it may stop until the next day.
/// Where the carrier doesn't say how much is used, put our own count in first
/// (`Used::fill_in`). Use the latest exchange. The carrier's clock may differ
/// from ours. Call `Used::refresh` at the end of any allowance. While waiting
/// for new limits, check at most once every five seconds.
pub fn step_every(
    looking: u32,
    step: u64,
    share: Option<f32>,
    limits: &CarrierLimits,
    reply: &Down,
) -> Duration {
    let minimum = if limits.allowance.iter().any(|a| a.ends_at <= reply.now) {
        CHECK
    } else {
        Duration::ZERO
    };
    let Some(share) = share else {
        return minimum;
    };
    let share = f64::from(share).clamp(0.0, 1.0);
    let times = limits.allowance.iter().map(|allowance| {
        let costs = costs(allowance.of, u64::from(looking), step);
        for_one(allowance, costs, share, reply.now)
    });
    times
        .max()
        .unwrap_or(Duration::ZERO)
        .max(minimum)
        .min(Duration::from_millis(HOUR as u64))
}

/// What one step takes of this.
fn costs(of: Of, looking: u64, step: u64) -> u64 {
    match of {
        // The home sends it, and each one asks for it.
        Of::Requests | Of::Messages => 1 + looking,
        // In and out again, in the box of each.
        Of::Rows => 2 * looking,
        Of::Out => looking * (step + BESIDE),
        Of::Unknown => 0,
    }
}

fn for_one(allowance: &Allowance, costs: u64, share: f64, now: Ms) -> Duration {
    let rest = allowance.ends_at.saturating_sub(now);
    if rest <= 0 || costs == 0 {
        return Duration::ZERO;
    }
    let left = allowance.most as f64 * share - allowance.used.unwrap_or(0) as f64;
    let steps = left / costs as f64;
    let until_it_ends = Duration::from_millis(rest.unsigned_abs());
    if steps < 1.0 {
        return until_it_ends;
    }
    let day = 24 * HOUR;
    let looked_at = rest / day * LOOKED_AT + (rest % day).min(LOOKED_AT);
    Duration::from_secs_f64(looked_at as f64 / 1000.0 / steps).min(until_it_ends)
}
