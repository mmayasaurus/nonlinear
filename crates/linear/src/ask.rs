//! One page at a time. Only variables, never the query, come from outside.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde_json::{Value, json};
use ureq::Agent;
use ureq::http::HeaderMap;
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};

use crate::queries::Query;
use crate::{Error, Secret};

#[path = "files.rs"]
mod files;
#[path = "key.rs"]
pub(super) mod key;

// Unit tests exercise both a long download and a silent one at this shorter limit.
const TIMEOUT: Duration = if cfg!(test) {
    Duration::from_millis(350)
} else {
    Duration::from_secs(60)
};
const TICK: Duration = Duration::from_millis(100);
// In the finished program one text stands right behind another. The line ends keep them apart, so
// that `scripts/check-addresses.sh` can read this address.
const LINEAR_API: &str = "\nhttps://api.linear.app/graphql\n".trim_ascii();

#[derive(Default, Clone)]
pub struct Stop {
    interactive: bool,
    stopped: Arc<AtomicBool>,
    until: Arc<AtomicU64>,
}

impl Stop {
    /// Only background copies can wait for the next allowance.
    pub fn interactive() -> Self {
        Self {
            interactive: true,
            ..Self::default()
        }
    }

    pub fn stop(&self) {
        self.stopped.store(true, Ordering::Relaxed);
    }

    /// End of a rate limit wait in milliseconds since 1970, also for who and file.
    pub fn waits_until(&self) -> Option<u64> {
        let until = self.until.load(Ordering::Relaxed);
        (until != 0).then_some(until)
    }

    pub fn check(&self) -> Result<(), Error> {
        if self.stopped.load(Ordering::Relaxed) {
            Err(Error::Stopped)
        } else {
            Ok(())
        }
    }
}

pub struct Linear {
    agent: Agent,
    key: Secret,
    #[cfg(feature = "testing")]
    pub(crate) port: Option<u16>,
    #[cfg(feature = "testing")]
    pub(crate) clock: Option<(u64, std::sync::Arc<std::sync::Mutex<Vec<u64>>>)>,
}

impl Linear {
    /// A build with the stand-in can only use its loopback port. In the app
    /// only the everyday board with the owner's Keychain can ask Linear.
    pub fn for_board(key: Secret, everyday: bool, port: Option<u16>) -> Option<Self> {
        #[cfg(feature = "testing")]
        {
            if everyday {
                return None;
            }
            Some(Self::testing(port?, key))
        }
        #[cfg(not(feature = "testing"))]
        {
            (everyday && port.is_none()).then(|| Self::new(key))
        }
    }

    pub fn new(key: Secret) -> Self {
        let agent = Agent::config_builder()
            .proxy(None)
            .max_redirects(0)
            .http_status_as_error(false)
            .timeout_global(Some(TIMEOUT))
            .tls_config(
                TlsConfig::builder()
                    .provider(TlsProvider::NativeTls)
                    .root_certs(RootCerts::PlatformVerifier)
                    .build(),
            )
            .build()
            .into();
        Self {
            agent,
            key,
            #[cfg(feature = "testing")]
            port: None,
            #[cfg(feature = "testing")]
            clock: None,
        }
    }

    fn address(&self) -> String {
        #[cfg(feature = "testing")]
        if let Some(port) = self.port {
            return format!("http://127.0.0.1:{port}/graphql");
        }
        LINEAR_API.into()
    }

    pub(crate) fn now_ms(&self) -> u64 {
        #[cfg(feature = "testing")]
        if let Some((now, waits)) = &self.clock {
            return now.saturating_add(
                waits
                    .lock()
                    .ok()
                    .map_or(0, |ws| ws.iter().sum::<u64>().saturating_mul(1000)),
            );
        }
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64
    }

    fn wait_for_limit(
        &self,
        headers: &HeaderMap,
        repeated: bool,
        stop: &Stop,
        waiting: &dyn Fn(u64),
    ) -> Result<(), Error> {
        let now = self.now_ms();
        let seconds = delay(headers, now).clamp(if repeated { 60 } else { 1 }, 65 * 60);
        let until = now.saturating_add(seconds * 1000);
        stop.until.store(until, Ordering::Relaxed);
        waiting(until);
        let result = self.wait(seconds, stop);
        stop.until.store(0, Ordering::Relaxed);
        result
    }

    fn wait(&self, seconds: u64, stop: &Stop) -> Result<(), Error> {
        #[cfg(feature = "testing")]
        if let Some((_, waits)) = &self.clock {
            waits.lock().map_err(|_| Error::Connection)?.push(seconds);
            return stop.check();
        }
        // The wall clock counts time asleep. A clock set back mustn't extend a wait.
        let until = self.now_ms().saturating_add(seconds * 1000);
        let mut budget = Duration::from_secs(seconds);
        while !budget.is_zero() {
            stop.check()?;
            let left = Duration::from_millis(until.saturating_sub(self.now_ms()));
            if left.is_zero() {
                break;
            }
            let tick = left.min(TICK).min(budget);
            thread::sleep(tick);
            budget -= tick;
        }
        stop.check()
    }

    /// One question before saving a key. No paging, retries or waits for the next hour.
    /// Only the window gets the company's words, separately from our errors.
    pub fn check_key(&self) -> Result<(String, String), (Error, Option<String>)> {
        self.check_key_until(&Stop::default())
    }

    pub(crate) fn check_key_until(
        &self,
        stop: &Stop,
    ) -> Result<(String, String), (Error, Option<String>)> {
        let (status, _, body) = self
            .send(Query::KeyOwner, &json!({}), stop)
            .map_err(|error| (error, None))?;
        let outside = |text: &str| text.replace(self.key.open(), "…");
        let errors = &body["errors"];
        let list = errors.as_array().map_or(&[][..], Vec::as_slice);
        if status == 200 && (errors.is_null() || errors.as_array().is_some_and(Vec::is_empty)) {
            let name = |field: &str| {
                body["data"][field]["name"]
                    .as_str()
                    .filter(|name| !name.trim().is_empty())
                    .map(outside)
                    .ok_or((Error::Answer, None))
            };
            return Ok((name("viewer")?, name("organization")?));
        }
        let messages = list
            .iter()
            .filter_map(|error| error["message"].as_str())
            .map(outside)
            .collect::<Vec<_>>()
            .join("\n");
        let error = if status == 429
            || status >= 500
            || list
                .iter()
                .any(|error| error["extensions"]["code"] == "RATELIMITED")
        {
            Error::Server
        } else if status == 401 || !list.is_empty() {
            Error::Key
        } else {
            Error::Answer
        };
        Err((error, (!messages.is_empty()).then_some(messages)))
    }

    pub(crate) fn ask(
        &self,
        query: Query,
        mut variables: Value,
        first: &mut usize,
        saved: bool,
        stop: &Stop,
        waiting: &dyn Fn(u64),
    ) -> Result<(Value, Option<u64>), Error> {
        let mut limited = false;
        let mut reconnected = false;
        let mut server_retries = 0;
        loop {
            stop.check()?;
            if *first > 0 {
                variables["first"] = json!(*first);
            }
            // A lost connection costs at most one more request. If it stays down,
            // leave the last saved marker for the next run.
            let (status, headers, mut body) = match self.send(query, &variables, stop) {
                Err(Error::Connection) if !reconnected => {
                    reconnected = true;
                    thread::sleep(TICK);
                    continue;
                }
                Err(Error::TooLarge) if *first > 5 => {
                    *first = (*first / 2).max(5);
                    continue;
                }
                result => result?,
            };
            let errors = &body["errors"];
            // Linear's SDK identifies errors by extensions.type. Some answers
            // give a code instead, including the examples for rate limits.
            let has = |code: &str, kind: &str| {
                errors.as_array().is_some_and(|list| {
                    list.iter().any(|e| {
                        let ext = &e["extensions"];
                        ext["code"] == code || ext["type"] == kind
                    })
                })
            };
            if status == 401
                || has("UNAUTHENTICATED", "authentication error")
                || has("AUTHENTICATION_ERROR", "authentication error")
            {
                return Err(Error::Key);
            }
            if status == 429 || has("RATELIMITED", "ratelimited") {
                if stop.interactive {
                    return Err(Error::Limited);
                }
                self.wait_for_limit(&headers, limited, stop, waiting)?;
                limited = true;
                continue;
            }
            if (500..600).contains(&status) {
                if server_retries >= 2 {
                    return Err(Error::Server);
                }
                server_retries += 1;
                self.wait(server_retries, stop)?;
                continue;
            }
            if has("FORBIDDEN", "forbidden")
                || has("FEATURE_NOT_ACCESSIBLE", "feature not accessible")
            {
                return Err(Error::Hidden);
            }
            if status == 403 {
                return if errors.as_array().is_some_and(|items| {
                    items.iter().any(|e| {
                        e["extensions"]["code"]
                            .as_str()
                            .is_some_and(|s| !s.is_empty())
                    })
                }) {
                    Err(Error::Hidden)
                } else {
                    // A firewall can also send a 403.
                    Err(Error::Answer)
                };
            }
            let refused = body
                .get("errors")
                .is_some_and(|e| !e.is_null() && !e.as_array().is_some_and(Vec::is_empty));
            if status == 200 && !refused && body["data"].is_object() {
                return Ok((body["data"].take(), headers.get("date").and_then(date_ms)));
            }
            // There is no documented code for a query that costs too much.
            // A partial answer is never a page, even if some nodes look whole.
            if saved || variables["id"].is_string() {
                return Err(Error::Refused);
            }
            if status == 400 || status == 413 || refused {
                if *first <= 5 {
                    return Err(Error::Refused);
                }
                *first = (*first / 2).max(5);
                continue;
            }
            return Err(if (400..500).contains(&status) {
                Error::Refused
            } else {
                Error::Answer
            });
        }
    }

    fn send(
        &self,
        query: Query,
        variables: &Value,
        stop: &Stop,
    ) -> Result<(u16, HeaderMap, Value), Error> {
        let request = self
            .agent
            .post(self.address())
            .header("Authorization", self.key.header()?)
            .header("Content-Type", "application/json");
        let bytes = json!({"query":query.text(), "variables":variables}).to_string();
        worker(stop, move || {
            let mut answer = request
                .send(bytes.as_bytes())
                .map_err(|_| Error::Connection)?;
            let bytes = answer
                .body_mut()
                .with_config()
                .limit(64 * 1024 * 1024)
                .read_to_vec()
                .map_err(|e| match e {
                    ureq::Error::BodyExceedsLimit(_) => Error::TooLarge,
                    _ => Error::Connection,
                })?;
            let body = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
            Ok((
                answer.status().as_u16(),
                answer.into_parts().0.headers,
                body,
            ))
        })
    }
}

// A slow connection can outlast the time allowed to stop. The worker can
// finish just one request. It has neither the destination nor the store.
fn worker<T: Send + 'static>(
    stop: &Stop,
    job: impl FnOnce() -> Result<T, Error> + Send + 'static,
) -> Result<T, Error> {
    stop.check()?;
    let (tx, rx) = mpsc::channel();
    thread::Builder::new()
        .spawn(move || {
            let _ = tx.send(job());
        })
        .map_err(|_| Error::Connection)?;
    loop {
        stop.check()?;
        match rx.recv_timeout(TICK) {
            Ok(answer) => {
                stop.check()?;
                return answer;
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return Err(Error::Connection),
        }
    }
}

fn date_ms(v: &ureq::http::HeaderValue) -> Option<u64> {
    let date = httpdate::parse_http_date(v.to_str().ok()?).ok()?;
    Some(date.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64)
}

fn delay(headers: &HeaderMap, now_ms: u64) -> u64 {
    let number = |v: &ureq::http::HeaderValue| v.to_str().ok()?.parse::<u64>().ok();
    let now_ms = headers.get("date").and_then(date_ms).unwrap_or(now_ms);
    let until = |reset: u64| reset.saturating_sub(now_ms).div_ceil(1000);
    if let Some(wait) = headers
        .get("retry-after")
        .and_then(|v| number(v).or_else(|| date_ms(v).map(until)))
    {
        return wait.max(1);
    }
    headers
        .iter()
        .filter_map(|(key, value)| {
            let limit = key.as_str().strip_suffix("-reset")?;
            if !limit.starts_with("x-ratelimit-") {
                return None;
            }
            let left = headers.get(format!("{limit}-remaining")).and_then(number);
            if left.is_some_and(|n| n > 0) {
                return None;
            }
            number(value).map(until)
        })
        .max()
        .filter(|s| *s > 0)
        .unwrap_or(60)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_release_build_takes_no_other_address() {
        let client = Linear::new(Secret::new("invented".into()).unwrap());
        assert_eq!(client.address(), "https://api.linear.app/graphql");
        let config = client.agent.config();
        assert_eq!(config.tls_config().provider(), TlsProvider::NativeTls);
        assert!(matches!(
            config.tls_config().root_certs(),
            RootCerts::PlatformVerifier
        ));
        assert!(!config.tls_config().disable_verification());
        assert!(config.timeouts().global.is_some());
        assert!(config.proxy().is_none());
        assert_eq!(config.max_redirects(), 0);
    }
}
