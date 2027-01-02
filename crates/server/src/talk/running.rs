//! A program already running here. Discovery sends no conversation and runs
//! no command of the program. Every connection is pinned to the process the
//! owner saw, including when the model list is read again before a message.
use std::net::{Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::Arc;
use std::sync::atomic::AtomicBool;
use std::time::Duration;

use nonlinear_core::{MacEngine, MacModel, ModelAt};
use nonlinear_wire::{ChatSetting, EngineKind, Process, RunsWhere};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::engine::{
    Begun, Door, Engine, EngineCan, EngineError, EngineLook, EngineModel, Reach, Started,
};
use super::{reach, splash, who};

#[derive(Debug)]
pub(crate) struct Running(pub EngineKind, pub Arc<dyn crate::Safe>);

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub(crate) struct Listener {
    pub process: Process,
    pub program: String,
    pub local: bool,
    pub exposed: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub manual: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    item: Option<uuid::Uuid>,
}

pub(crate) struct Catalog {
    pub engine: MacEngine,
    pub models: Vec<EngineModel>,
    pub hidden: usize,
}

pub(crate) fn address(input: &str, ours: u16) -> Result<SocketAddr, &'static str> {
    let input = input.strip_prefix("http://").unwrap_or(input);
    let input = input.strip_suffix('/').unwrap_or(input);
    let (host, number) = input
        .rsplit_once(':')
        .ok_or("Include the port after the address.")?;
    let port: u16 = number
        .parse()
        .map_err(|_| "Enter a port from 1 to 65535.")?;
    if port == 0 || port.to_string() != number || port == ours {
        return Err("Use the model program’s port, separate from Nonlinear’s.");
    }
    match host {
        "localhost" | "127.0.0.1" => Ok((Ipv4Addr::LOCALHOST, port).into()),
        "[::1]" => Ok((Ipv6Addr::LOCALHOST, port).into()),
        _ => Err("Use 127.0.0.1 or [::1] for a program on this Mac."),
    }
}

pub(crate) fn identify(
    kind: EngineKind,
    at: SocketAddr,
    local: bool,
    model: Option<String>,
) -> Result<(MacEngine, String), String> {
    let name = match kind {
        EngineKind::Ollama => "Ollama",
        EngineKind::LmStudio => "LM Studio",
        EngineKind::Address => "Another program",
        _ => return Err("Choose a program that’s already running.".into()),
    };
    let (process, program, exposed) = who::listener(at).ok_or_else(|| {
        format!("Couldn’t verify {name} at {at}. Open it, check its port and try again.")
    })?;
    if matches!(program.as_str(), "ssh" | "sshd") {
        return Err("This leads to another computer. Choose a program running on this Mac.".into());
    }
    if kind != EngineKind::Ollama && program.eq_ignore_ascii_case("ollama") {
        return Err("Choose Ollama so Nonlinear can check which models run on this Mac.".into());
    }
    let manual = model.map(|text| text.trim().to_owned());
    if let Some(model) = &manual
        && (kind != EngineKind::Address || !plain_model(model))
    {
        return Err("Enter the name of a model that’s already in the program.".into());
    }
    let local = kind == EngineKind::Ollama || local;
    let listener = Listener {
        process,
        program: program.clone(),
        local,
        exposed,
        manual,
        item: None,
    };
    let listens = serde_json::to_string(&listener).map_err(|_| "Check the program again.")?;
    let exposure = if exposed {
        "Other computers may also be able to reach it. Check its network settings.\n"
    } else {
        ""
    };
    let shown = super::own_calls::whole(&program);
    let about = match &listener.manual {
        Some(model) => format!(
            "Use {} with {shown} at {at}?",
            super::own_calls::whole(model)
        ),
        None => format!("Ask {shown} at {at} for its list of models?"),
    };
    let question = format!(
        "{about}\n{exposure}Nonlinear will check whether web pages can reach it. This program can pass on what you send it."
    );
    if question.chars().count() > super::own_calls::SIGNS {
        return Err("The name won’t fit in the confirmation. Choose a shorter name.".into());
    }
    Ok((
        MacEngine {
            id: 0,
            kind,
            name: if kind == EngineKind::Address {
                program
            } else {
                name.into()
            },
            address: Some(at.to_string()),
            listens: Some(listens),
        },
        question,
    ))
}

pub(super) fn can_unload(row: &MacEngine) -> bool {
    matches!(row.kind, EngineKind::Ollama | EngineKind::LmStudio)
        && binding(row).is_some_and(|pin| pin.local)
}

fn binding(row: &MacEngine) -> Option<Listener> {
    serde_json::from_str(row.listens.as_ref()?).ok()
}

pub(super) fn name_key(row: &mut MacEngine, known: &[MacEngine]) -> Option<String> {
    let mut pin = binding(row)?;
    // Only a fresh, explicit request to use a key can reach this point.
    let id = known
        .iter()
        .find_map(|old| {
            if old.kind != row.kind || old.address != row.address {
                return None;
            }
            let mut previous = binding(old)?;
            let item = previous.item.take()?;
            (pin == previous).then_some(item)
        })
        .unwrap_or_else(uuid::Uuid::new_v4);
    pin.item = Some(id);
    row.listens = Some(serde_json::to_string(&pin).ok()?);
    Some(item_name(id))
}

pub(super) fn item(row: &MacEngine) -> Option<String> {
    binding(row)?.item.map(item_name)
}

fn item_name(id: uuid::Uuid) -> String {
    format!("local.{}", id.simple())
}

fn door(row: &MacEngine) -> Result<Reach, EngineError> {
    let pinned = binding(row).ok_or(EngineError::NotRunning)?;
    let at = address(row.address.as_deref().unwrap_or_default(), 0)
        .map_err(|_| EngineError::NotRunning)?;
    Ok(Reach {
        door: Door::Here(at),
        key: None,
        only: Some(Arc::new(Begun::pinned(pinned.process))),
    })
}

fn get(reach: &Reach, path: &str) -> Result<Value, EngineError> {
    let (status, body) = reach::look(reach, path, Duration::from_secs(6)).ok_or_else(|| {
        EngineError::Says(
            "Couldn’t verify the program. If it restarted, choose it again in Settings > Local models."
                .into(),
        )
    })?;
    if status != 200 {
        return Err(EngineError::Says(
            match status {
                401 | 403 => "The program requires access. Check its server settings.",
                300..=399 => "The program gave another address. Check the address and try again.",
                _ => "The model list couldn’t be read. Check the program and port.",
            }
            .into(),
        ));
    }
    serde_json::from_slice(&body).map_err(|_| EngineError::Silent)
}

pub(super) fn access(row: &MacEngine) -> (bool, bool) {
    let exposed = binding(row).is_some_and(|one| one.exposed);
    let web = door(row).is_ok_and(|reach| reach::web_access(&reach));
    (exposed, web)
}

fn plain_model(name: &str) -> bool {
    name.chars().count() <= nonlinear_core::MODEL_NAME_LENGTH
        && !name.trim().is_empty()
        && name.chars().all(super::splash_options::shows_itself)
        && nonlinear_core::look_through::keys_only(name).is_empty()
}

pub(super) fn discover(
    row: &MacEngine,
    key: Option<Arc<crate::Secret>>,
) -> Result<Catalog, EngineError> {
    let mut reach = door(row)?;
    reach.key = key;
    catalog(row, &reach)
}

pub(super) const RECONNECT: &str =
    "The program stopped or changed. Reconnect the model in Settings > Local models.";

fn catalog(row: &MacEngine, reach: &Reach) -> Result<Catalog, EngineError> {
    if row.kind == EngineKind::Address
        && let Some(name) = binding(row).and_then(|one| one.manual)
    {
        let Door::Here(at) = reach.door else {
            return Err(EngineError::NotRunning);
        };
        let pin = binding(row).ok_or(EngineError::NotRunning)?;
        if who::listener(at) != Some((pin.process, pin.program, pin.exposed)) {
            return Err(EngineError::Says(RECONNECT.into()));
        }
        return Ok(Catalog {
            engine: row.clone(),
            models: vec![EngineModel {
                name,
                ..EngineModel::default()
            }],
            hidden: 0,
        });
    }
    let (path, loaded) = match row.kind {
        EngineKind::Ollama => ("/api/tags", get(reach, "/api/ps")?),
        EngineKind::LmStudio => ("/api/v1/models", Value::Null),
        EngineKind::Address => ("/v1/models", Value::Null),
        _ => return Err(EngineError::NotRunning),
    };
    let mut list = parse(row, &get(reach, path)?, &loaded)?;
    if let Some(key) = &reach.key {
        list.models.retain(|one| {
            !one.name
                .as_bytes()
                .windows(key.open().len())
                .any(|part| part == key.open())
        });
    }
    Ok(list)
}

fn remote(item: &Value) -> bool {
    ["remote_host", "remote_model"]
        .iter()
        .any(|field| !item[field].is_null())
}

fn parse(row: &MacEngine, listed: &Value, loaded: &Value) -> Result<Catalog, EngineError> {
    let mut models = Vec::new();
    let mut hidden = 0;
    let key = if row.kind == EngineKind::Address {
        "data"
    } else {
        "models"
    };
    let items = listed[key].as_array().ok_or(EngineError::Silent)?;
    for item in items {
        let mut model = EngineModel::default();
        let name = match row.kind {
            EngineKind::Ollama => {
                let Some(name) = item["name"].as_str().or_else(|| item["model"].as_str()) else {
                    continue;
                };
                let running = loaded["models"]
                    .as_array()
                    .ok_or(EngineError::Silent)?
                    .iter()
                    .find(|one| one["name"] == name || one["model"] == name);
                let lower = name.to_ascii_lowercase();
                if remote(item)
                    || running.is_some_and(remote)
                    || lower.ends_with(":cloud")
                    || lower.ends_with("-cloud")
                {
                    hidden += 1;
                    continue;
                }
                model.size = item["size"].as_u64();
                if let Some(one) = running {
                    model.is_loaded = true;
                    model.keeps_in_mind = one["context_length"].as_u64();
                    model.memory = one["size"].as_u64();
                }
                name
            }
            EngineKind::LmStudio => {
                if item["type"] != "llm" {
                    continue;
                }
                let Some(name) = item["key"].as_str() else {
                    continue;
                };
                model.size = item["size_bytes"].as_u64();
                model.pictures = item["capabilities"]["vision"].as_bool();
                model.tools = item["capabilities"]["trained_for_tool_use"].as_bool();
                if let Some(instances) = item["loaded_instances"].as_array()
                    && let Some(instance) = instances.first()
                {
                    model.is_loaded = true;
                    if instances.len() == 1 {
                        model.instance = instance["id"]
                            .as_str()
                            .filter(|id| plain_model(id))
                            .map(str::to_owned);
                    }
                    model.keeps_in_mind = instance["config"]["context_length"].as_u64();
                }
                name
            }
            EngineKind::Address => {
                let Some(name) = item["id"].as_str() else {
                    continue;
                };
                model.size = item["size"].as_u64();
                name
            }
            _ => return Err(EngineError::NotRunning),
        };
        if !plain_model(name) {
            continue;
        }
        model.name = name.to_owned();
        models.push(model);
    }
    Ok(Catalog {
        engine: row.clone(),
        models,
        hidden,
    })
}

impl Running {
    fn connection(&self, row: &MacEngine) -> Result<Reach, EngineError> {
        let mut reach = door(row)?;
        let pin = binding(row).ok_or(EngineError::NotRunning)?;
        if Process::find(pin.process.pid) != Some(pin.process) {
            return Err(EngineError::Says(RECONNECT.into()));
        }
        if let Some(id) = pin.item {
            let key = self
                .1
                .get(&item_name(id))
                .map_err(|why| EngineError::Says(why.to_string()))?
                .filter(|key| !key.open().is_empty())
                .ok_or_else(|| {
                    EngineError::Says(
                        "The key is missing. Reconnect the model in Settings > Local models."
                            .into(),
                    )
                })?;
            reach.key = Some(Arc::new(key));
        }
        Ok(reach)
    }

    fn current(&self, model: &MacModel) -> Result<(EngineModel, Reach), EngineError> {
        let ModelAt::Named(name) = &model.model else {
            return Err(EngineError::NotRunning);
        };
        let reach = self.connection(&model.engine)?;
        let one = catalog(&model.engine, &reach)?
            .models
            .into_iter()
            .find(|one| one.name == *name)
            .ok_or_else(|| {
                EngineError::Says(
                    "This model is no longer on the local list. Choose another model.".into(),
                )
            })?;
        Ok((one, reach))
    }
}

impl Engine for Running {
    fn kind(&self) -> EngineKind {
        self.0
    }
    fn look(&self, row: &MacEngine, _: &AtomicBool) -> EngineLook {
        EngineLook {
            is_there: binding(row)
                .is_some_and(|pin| Process::find(pin.process.pid) == Some(pin.process)),
            version: None,
        }
    }
    fn models(&self, row: &MacEngine) -> Result<Vec<EngineModel>, EngineError> {
        Ok(catalog(row, &self.connection(row)?)?.models)
    }
    fn reach(&self, model: &MacModel) -> Result<(Reach, Option<u64>), EngineError> {
        self.current(model)
            .map(|(one, reach)| (reach, one.keeps_in_mind))
    }
    fn unload(&self, model: &MacModel) -> Result<(), EngineError> {
        if !can_unload(&model.engine) {
            return Err(EngineError::NotRunning);
        }
        // A model may have moved to the cloud or already left memory during confirmation.
        let (one, reach) = self.current(model)?;
        if !one.is_loaded {
            return Ok(());
        }
        let (path, body) = match self.0 {
            EngineKind::Ollama => ("/api/generate", json!({"model":one.name, "keep_alive":0})),
            EngineKind::LmStudio => {
                let id = one.instance.ok_or_else(|| EngineError::Says(
                    "Nonlinear couldn’t identify a single copy. Choose which one to unload in LM Studio.".into()
                ))?;
                ("/api/v1/models/unload", json!({"instance_id":id}))
            }
            _ => return Err(EngineError::NotRunning),
        };
        if let Some((200, reply)) = reach::request(
            &reach,
            axum::http::Method::POST,
            path,
            Some(&body),
            Duration::from_secs(10),
        ) && let Ok(reply) = serde_json::from_slice::<Value>(&reply)
            && match self.0 {
                EngineKind::LmStudio => reply["instance_id"] == body["instance_id"],
                EngineKind::Ollama => reply["done"] == true && reply["done_reason"] == "unload",
                _ => false,
            }
        {
            return Ok(());
        }
        Err(EngineError::Silent)
    }
    fn is_loaded(&self, model: &MacModel) -> Option<bool> {
        if self.0 == EngineKind::Address {
            return None;
        }
        self.current(model).ok().map(|(one, _)| one.is_loaded)
    }
    fn runs(&self, model: &MacModel) -> RunsWhere {
        if binding(&model.engine).is_some_and(|one| one.local) {
            RunsWhere::ThisMac
        } else {
            RunsWhere::MaybeElsewhere
        }
    }
    fn can(&self, _: &MacModel) -> EngineCan {
        EngineCan {
            chat: (self.0 != EngineKind::Address).then_some(true),
            messages: None,
            responses: None,
            at_once: 1,
        }
    }
    fn settings(&self, _: &MacModel) -> Vec<ChatSetting> {
        splash::shared_settings()
    }
    fn field(&self, name: &str, value: &Value) -> Option<(String, Value)> {
        splash::shared_field(name, value)
    }
    fn size(&self, _: &MacModel) -> Option<u64> {
        // File sizes for a running program come from its model list.
        None
    }
    fn ours(&self) -> Option<&dyn Started> {
        None
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    #[test]
    fn discovery_never_uses_a_remote_address_or_offers_a_cloud_model() {
        for input in [
            "0.0.0.0:9000",
            "user@localhost:8000",
            "127.1:8000",
            "127.0.0.1:01",
            "127.0.0.1:0",
            "localhost:8888",
            "[::]:1234",
            "127.0.0.1:8000/path",
        ] {
            assert!(address(input, 8888).is_err(), "{input}");
        }
        assert_eq!(
            address("localhost:1234", 0).unwrap(),
            address("127.0.0.1:1234", 0).unwrap()
        );
        assert!(address("[::1]:1234", 0).is_ok());
        let row = MacEngine {
            id: 1,
            kind: EngineKind::Ollama,
            name: "Ollama".into(),
            address: None,
            listens: None,
        };
        let listed = json!({"models":[{"name":"a","size":900},{"name":"b","remote_model":"b"},{"name":"c","remote_host":"elsewhere"},{"name":"d"}]});
        let loaded =
            json!({"models":[{"name":"a","context_length":4096},{"name":"d","remote_model":"d"}]});
        let found = parse(&row, &listed, &loaded).unwrap();
        assert_eq!(found.hidden, 3);
        assert_eq!(found.models.len(), 1);
        assert_eq!(found.models[0].keeps_in_mind, Some(4096));
        let changed = json!({"models":[{"name":"a","remote_host":"elsewhere"}]});
        assert!(parse(&row, &changed, &loaded).unwrap().models.is_empty());

        let row = MacEngine {
            kind: EngineKind::LmStudio,
            ..row
        };
        let listed = json!({"models":[
            {"type":"llm","key":"a","loaded_instances":[{"id":"one"}]},
            {"type":"llm","key":"b","loaded_instances":[{"id":"two"},{"id":"three"}]}
        ]});
        let found = parse(&row, &listed, &Value::Null).unwrap();
        assert_eq!(found.models[0].instance.as_deref(), Some("one"));
        assert!(found.models[1].is_loaded && found.models[1].instance.is_none());
    }
}
