//! One wait budget for all attempts, including a date supplied instead of seconds.
use std::time::{Duration, SystemTime};
use ureq::http::HeaderMap;

pub(crate) fn after(
    head: &HeaderMap,
    attempt: u32,
    waited: Duration,
    limit: Option<u32>,
) -> Option<Duration> {
    let date = |name: &str| httpdate::parse_http_date(head.get(name)?.to_str().ok()?).ok();
    let delay = head
        .get("retry-after")
        .and_then(|value| value.to_str().ok()?.parse::<u64>().ok())
        .or_else(|| {
            Some(
                date("retry-after")?
                    .duration_since(date("date").unwrap_or_else(SystemTime::now))
                    .unwrap_or_default()
                    .as_secs(),
            )
        })
        .unwrap_or_else(|| 5u64 << attempt.min(20))
        .max(1);
    let delay = Duration::from_secs(delay);
    limit
        .is_none_or(|seconds| waited.saturating_add(delay) <= Duration::from_secs(seconds.into()))
        .then_some(delay)
}
