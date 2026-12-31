//! GitHub and other programs share the same counters. Never spend the last 500
//! points, even when our own share hasn't been used up.

use super::{Answer, DAY, HOUR, Limits, MINUTE, Ms, date_of, look};
use nonlinear_wire::GitHubAllowance;
use serde_json::Value;

const SHARE: u32 = 1_500;
const RESERVE: u32 = 500;

impl Limits {
    pub(super) fn allowance(&mut self, now: Ms) -> Option<GitHubAllowance> {
        self.graph.retain(|_, budget| {
            budget.reset_at > now && budget.reset_at <= now.saturating_add(DAY)
        });
        self.graph
            .values()
            .min_by_key(|limit| limit.remaining)
            .cloned()
    }

    pub(super) fn spent(&mut self, answer: &Answer, body: &Value, now: Ms) {
        let rate = &body["data"]["rateLimit"];
        let value = |field: &str, header: &str| {
            let body = rate[field].as_u64().and_then(|n| u32::try_from(n).ok());
            let head = answer.number(header).and_then(|n| u32::try_from(n).ok());
            body.into_iter().chain(head).min()
        };
        let date = date_of(answer).unwrap_or(now);
        let reset = answer
            .number("x-ratelimit-reset")
            .and_then(|s| s.checked_mul(1000))
            .or_else(|| look::time(&rate["resetAt"]));
        let until = reset.map(|at| {
            now.saturating_add(at.saturating_sub(date).clamp(0, HOUR))
                .saturating_add(1000)
        });
        let cost = rate["cost"]
            .as_u64()
            .and_then(|n| u32::try_from(n).ok())
            .filter(|n| *n > 0)
            .unwrap_or(2);
        let limit = value("limit", "x-ratelimit-limit");
        let remaining = value("remaining", "x-ratelimit-remaining");
        self.allowance(now);
        // A missing reset can't give us another share at every look.
        let end = self
            .share_ends
            .get_or_insert_with(|| until.unwrap_or_else(|| now.saturating_add(HOUR)));
        if *end <= now || *end > now.saturating_add(DAY) {
            *end = until.unwrap_or_else(|| now.saturating_add(HOUR));
            self.spent_here = 0;
        }
        self.spent_here = self.spent_here.saturating_add(cost);
        if self.spent_here >= SHARE - 1 {
            self.used_up.insert(("nonlinear".into(), *end), *end);
        }
        if let (Some(reset), Some(reset_at), Some(remaining), Some(limit)) =
            (reset, until, remaining, limit)
            && remaining <= limit
            && limit > 0
        {
            let budget = self.graph.entry(reset).or_insert(GitHubAllowance {
                limit,
                remaining,
                reset_at,
                share: SHARE,
                used_here: 0,
            });
            budget.remaining = budget.remaining.min(remaining);
            budget.used_here = self.spent_here;
        }
        if remaining.is_some_and(|left| left < RESERVE) {
            self.used_up.insert(
                ("graphql".into(), reset.unwrap_or_default()),
                until.unwrap_or_else(|| now.saturating_add(MINUTE)),
            );
        }
    }
}
