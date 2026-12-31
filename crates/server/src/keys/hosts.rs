//! A plain chat has no public project. Keep the private rule for it.
use super::http::Service;
use nonlinear_wire::{HostChoice, WhichHosts};
use serde_json::{Value, json};
use std::sync::Mutex;
use std::time::{Duration, Instant};
const NONE: &str =
    "No verified host matches this privacy choice. Change the host settings or try again later.";

#[derive(Default)]
pub(crate) struct Hosts(Mutex<Option<(Instant, Value)>>);

impl Hosts {
    pub fn provider(
        &self,
        service: &Service,
        agent: &ureq::Agent,
        choice: Option<&HostChoice>,
        model: &str,
    ) -> Result<Value, &'static str> {
        let which = choice.map(|c| c.which).unwrap_or_default();
        let mut provider =
            json!({"data_collection":if which==WhichHosts::Any {"allow"}else{"deny"}});
        let mut only = Vec::new();
        if let Some(c) = choice {
            provider["allow_fallbacks"] = json!(c.allow_fallbacks);
            if !c.order.is_empty() {
                provider["order"] = json!(c.order);
            }
            only.clone_from(&c.only);
        }
        if which == WhichHosts::KeepNothing {
            if model.contains(':') {
                return Err(NONE);
            }
            let lock = || {
                self.0
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner)
            };
            let mut list = lock();
            if list
                .as_ref()
                .is_none_or(|(at, _)| at.elapsed() >= Duration::from_secs(300))
            {
                drop(list);
                let since = Instant::now();
                let fresh = service
                    .get(agent, service.row.strict_hosts.ok_or(NONE)?, true)
                    .map_err(|_| NONE)?;
                list = lock();
                // Another chat may have fetched a newer list while we waited.
                if list.as_ref().is_none_or(|(at, _)| *at < since) {
                    *list = Some((since, fresh));
                }
            }
            let (at, data) = list.as_ref().ok_or(NONE)?;
            if at.elapsed() >= Duration::from_secs(300) {
                return Err(NONE);
            }
            let rows = data["data"].as_array().ok_or(NONE)?;
            let mut allowed = Vec::new();
            for row in rows
                .iter()
                .filter(|r| r["model_id"] == model && r["safety_retention"] == false)
            {
                if let Some(tag) = row["tag"].as_str().filter(|s| !s.is_empty())
                    && (only.is_empty() || only.iter().any(|one| one == tag))
                    && !rows.iter().any(|r| {
                        r["model_id"] == model && r["tag"] == tag && r["safety_retention"] != false
                    })
                {
                    allowed.push(tag.to_owned());
                }
            }
            if allowed.is_empty() {
                return Err(NONE);
            }
            only = allowed;
            provider["zdr"] = json!(true);
        }
        if !only.is_empty() {
            provider["only"] = json!(only);
        }
        Ok(provider)
    }
}
