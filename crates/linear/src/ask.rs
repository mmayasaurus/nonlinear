//! One page at a time. Only variables, never the query, come from outside.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{Value, json};
use ureq::Agent;
use ureq::http::HeaderMap;
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};

use crate::queries::Query;
use crate::{Error, Key};

const TICK: Duration = Duration::from_millis(100);

#[derive(Default)]
pub struct Stop(AtomicBool);

impl Stop {
    pub fn stop(&self) {
        self.0.store(true, Ordering::Relaxed);
    }

    pub(crate) fn check(&self) -> Result<(), Error> {
        if self.0.load(Ordering::Relaxed) {
            Err(Error::Stopped)
        } else {
            Ok(())
        }
    }
}

pub struct Linear {
    pub(crate) agent: Agent,
    pub(crate) key: Key,
    #[cfg(feature = "testing")]
    pub(crate) port: Option<u16>,
    #[cfg(feature = "testing")]
    pub(crate) clock: Option<(u64, std::sync::Arc<std::sync::Mutex<Vec<u64>>>)>,
}

impl Linear {
    pub fn new(key: Key) -> Self {
        let agent = Agent::config_builder()
            .proxy(None)
            .max_redirects(0)
            .http_status_as_error(false)
            .timeout_global(Some(Duration::from_secs(60)))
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
        "https://api.linear.app/graphql".into()
    }

    fn now_ms(&self) -> u64 {
        #[cfg(feature = "testing")]
        if let Some((now, _)) = &self.clock {
            return *now;
        }
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64
    }

    pub(crate) fn wait_for_limit(&self, headers: &HeaderMap, stop: &Stop) -> Result<(), Error> {
        self.wait(delay(headers, self.now_ms()), stop)
    }

    fn wait(&self, seconds: u64, stop: &Stop) -> Result<(), Error> {
        #[cfg(feature = "testing")]
        if let Some((_, waits)) = &self.clock {
            waits.lock().map_err(|_| Error::Connection)?.push(seconds);
            return stop.check();
        }
        let start = Instant::now();
        let length = Duration::from_secs(seconds);
        while let Some(left) = length.checked_sub(start.elapsed()) {
            stop.check()?;
            thread::sleep(left.min(TICK));
        }
        Ok(())
    }

    pub(crate) fn ask(
        &self,
        query: Query,
        mut variables: Value,
        first: &mut usize,
        stop: &Stop,
    ) -> Result<Value, Error> {
        let mut retries = 0;
        loop {
            stop.check()?;
            if *first > 0 {
                variables["first"] = json!(*first);
            }
            // A lost connection costs at most one more request. If it stays down,
            // leave the last saved marker for the next run.
            let (status, headers, mut body) = match self.send(query, &variables, stop) {
                Err(Error::Connection) if retries == 0 => {
                    retries += 1;
                    thread::sleep(TICK);
                    continue;
                }
                result => result?,
            };
            let errors = &body["errors"];
            let code = |name: &str| {
                errors
                    .as_array()
                    .is_some_and(|list| list.iter().any(|e| e["extensions"]["code"] == name))
            };
            if status == 401 || code("UNAUTHENTICATED") || code("AUTHENTICATION_ERROR") {
                return Err(Error::Key);
            }
            if status == 429 || code("RATELIMITED") {
                self.wait_for_limit(&headers, stop)?;
                continue;
            }
            if status == 403 || code("FORBIDDEN") || code("PERMISSION_DENIED") {
                return Err(Error::Hidden);
            }
            if (500..600).contains(&status) && retries < 2 {
                retries += 1;
                self.wait(retries, stop)?;
                continue;
            }
            let refused = body
                .get("errors")
                .is_some_and(|e| !e.as_array().is_some_and(Vec::is_empty));
            if status == 200 && !refused && body["data"].is_object() {
                return Ok(body["data"].take());
            }
            // There is no documented code for a query that costs too much.
            // A partial answer is never a page, even if some nodes look whole.
            if body["data"].is_null() && (status == 400 || status == 413 || refused) && *first > 5 {
                *first = (*first / 2).max(5);
                continue;
            }
            return Err(Error::Answer);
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
        // DNS or a slow page can take longer than the time allowed to stop.
        // This worker can finish just this request. It has no store and can't retry.
        let (tx, rx) = mpsc::channel();
        thread::Builder::new()
            .spawn(move || {
                let answer = request
                    .send(bytes.as_bytes())
                    .map_err(|_| Error::Connection)
                    .and_then(|mut r| {
                        let bytes = r
                            .body_mut()
                            .with_config()
                            .limit(64 * 1024 * 1024)
                            .read_to_vec()
                            .map_err(|_| Error::Connection)?;
                        let body = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
                        Ok((r.status().as_u16(), r.into_parts().0.headers, body))
                    });
                // The caller may already have stopped.
                let _ = tx.send(answer);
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
}

fn delay(headers: &HeaderMap, now_ms: u64) -> u64 {
    let seconds = |v: &ureq::http::HeaderValue| v.to_str().ok()?.parse::<u64>().ok();
    if let Some(wait) = headers.get("retry-after").and_then(seconds) {
        return wait.max(1);
    }
    headers
        .iter()
        .filter(|(key, _)| {
            let name = key.as_str();
            name.starts_with("x-ratelimit-") && name.ends_with("-reset")
        })
        .filter_map(|(_, value)| seconds(value))
        .map(|reset| reset.saturating_sub(now_ms).div_ceil(1000))
        .max()
        .unwrap_or(60)
        .max(1)
}
