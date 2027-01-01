//! Codex app-server over stdio. The switches and fields are those of
//! rust-v0.172.0, temporary_structured_request.rs and app-server-protocol/v2.
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex, PoisonError, Weak};
use std::thread;
use std::time::Duration;

use nonlinear_core::{Account, ChatToRun};
use nonlinear_wire::{AllowanceLeft, ChatSetting, ChatStep, LimitView, ModelView};
use serde_json::{Value, json};

use super::accounts::{command, ended, model, words};
use super::pipe::{Event, Link, Process};
use super::{Heard, Said, Talk, TalkError};
use crate::Places;
use crate::programs::allowances;

pub(crate) const NO_LENGTH: &str =
    "This model doesn’t support answer length. Try again to use its default length.";
const VERSION: &str =
    "This version of Codex is too old or too new for chats. Update Codex or choose another model.";
const USAGE: &str =
    "Codex couldn’t confirm that your plan covers this message. Check your plan and try again.";
const OFF: &str =
    "features.apps features.code_mode features.code_mode_only features.context_management
    features.current_time_reminder features.deferred_executor features.enable_fanout
    features.goals features.hooks features.image_generation features.memories
    features.multi_agent features.multi_agent_v2 features.plugins
    features.request_permissions_tool features.shell_snapshot features.shell_tool
    features.standalone_web_search features.token_budget features.tool_suggest
    features.unified_exec features.view_image features.multi_env_copy_file features.guardianv3
    features.executor_capability_discovery_v2 agents.enabled cloud.skills.enabled
    skills.include_instructions tools.experimental_request_user_input.enabled
    tools.update_plan.enabled features.sleep_tool";

type Slot = Arc<Mutex<Weak<Process>>>;

#[derive(Default)]
pub(super) struct Servers {
    // Looking at the picker alone mustn't keep a program alive.
    running: Mutex<BTreeMap<Option<i64>, Slot>>,
    no_length: Mutex<BTreeSet<(Option<i64>, String)>>,
}

fn version() -> TalkError {
    TalkError::Says(VERSION.into())
}

fn rejects_length(error: &Value) -> bool {
    error["param"] == "verbosity"
        || error["message"]
            .as_str()
            .is_some_and(|s| s.contains("verbosity"))
}

fn request(
    link: &Link,
    method: &str,
    params: Value,
    stop: &AtomicBool,
) -> Result<Value, TalkError> {
    let mut answer = link.ask(json!({"method":method,"params":params}), stop)?;
    if !answer["error"].is_null() {
        // Only a definite 'not found' before a turn permits sending our copy.
        if method == "thread/resume"
            && answer["error"]["message"].as_str().is_some_and(|m| {
                m.starts_with("no rollout found for thread id") || m.starts_with("thread not found")
            })
        {
            return Err(TalkError::Forgotten);
        }
        if rejects_length(&answer["error"]) {
            return Err(TalkError::NoLength);
        }
        return Err(version());
    }
    if !answer["result"].is_object() {
        return Err(version());
    }
    Ok(answer["result"].take())
}

fn plan(link: &Link, stop: &AtomicBool) -> Result<(), TalkError> {
    let answer = request(link, "account/read", json!({"refreshToken":false}), stop)?;
    let account = &answer["account"];
    if answer["requiresOpenaiAuth"] != true
        || account["type"] != "chatgpt"
        || !matches!(
            account["planType"].as_str(),
            Some(
                "free"
                    | "go"
                    | "plus"
                    | "pro"
                    | "prolite"
                    | "promax"
                    | "team"
                    | "self_serve_business_prolite"
                    | "business"
                    | "edu"
                    | "edu_plus"
                    | "edu_pro"
                    | "sci"
                    | "sci_plus"
            )
        )
    {
        return Err(TalkError::SignIn);
    }
    Ok(())
}

fn instructions(places: &Places, account: &Account) -> [std::path::PathBuf; 2] {
    let home = places
        .folder_of(account)
        .or_else(|| places.usual_folder(account.program).map(Path::to_owned))
        .unwrap_or_else(|| places.home.join(account.program.facts().home));
    ["AGENTS.override.md", "AGENTS.md"].map(|name| home.join(name))
}

impl Servers {
    fn offers_length(&self, account: Option<i64>, model: &str) -> bool {
        !self
            .no_length
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .contains(&(account, model.into()))
    }
    fn refused_length(&self, account: Option<i64>, model: String) {
        self.no_length
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert((account, model));
    }

    fn server(
        &self,
        places: &Places,
        account: &Account,
        stop: &AtomicBool,
    ) -> Result<Arc<Process>, TalkError> {
        let slot = super::while_running(&self.running, stop)?
            .entry(account.id)
            .or_default()
            .clone();
        let mut running = super::while_running(&slot, stop)?;
        if let Some(server) = running.upgrade()
            && !server.ended()
        {
            return Ok(server);
        }
        let server = Arc::new(Process::start(
            command(places, account, &["app-server"])?,
            true,
        )?);
        request(
            &server.link,
            "initialize",
            json!({
                "clientInfo":{"name":"nonlinear","title":"Nonlinear","version":env!("CARGO_PKG_VERSION")},
                "capabilities":{"experimentalApi":true}
            }),
            stop,
        )?;
        server
            .link
            .send(json!({"method":"initialized","params":{}}))?;
        *running = Arc::downgrade(&server);
        Ok(server)
    }

    pub fn models(
        &self,
        places: &Places,
        account: &Account,
        stop: &AtomicBool,
    ) -> Result<Vec<ModelView>, TalkError> {
        let server = self.server(places, account, stop)?;
        plan(&server.link, stop)?;
        let mut note =
            String::from("Text only. Codex can check the time and send progress updates.");
        for path in instructions(places, account) {
            if path.is_file() {
                note.push_str(if path.ends_with("AGENTS.md") {
                    " Codex includes your AGENTS.md."
                } else {
                    " Codex includes your AGENTS.override.md."
                });
                break;
            }
        }
        let mut all = Vec::new();
        let mut params = json!({"limit":100});
        for _ in 0..32 {
            let page = request(&server.link, "model/list", params.clone(), stop)?;
            for item in page["data"].as_array().ok_or_else(version)? {
                if item["hidden"] != false {
                    continue;
                }
                let name = item["model"].as_str().ok_or_else(version)?;
                let efforts = item["supportedReasoningEfforts"]
                    .as_array()
                    .ok_or_else(version)?
                    .iter()
                    .filter_map(|e| e["reasoningEffort"].as_str());
                let Some(mut view) = model(
                    account,
                    name,
                    efforts,
                    item["defaultReasoningEffort"].as_str(),
                ) else {
                    continue;
                };
                if self.offers_length(account.id, name) {
                    view.can.push(ChatSetting::Pick {
                        name: "model_verbosity".into(),
                        label: "Answer length".into(),
                        says: String::new(),
                        choices: [
                            ("default", "Default"),
                            ("low", "Short"),
                            ("medium", "Middle"),
                            ("high", "Long"),
                        ]
                        .map(|(value, label)| ChatStep {
                            value: value.into(),
                            label: label.into(),
                        })
                        .into(),
                        usual: "default".into(),
                    });
                }
                let tiers = item["serviceTiers"].as_array().into_iter().flatten();
                for (id, label, says) in [
                    ("fast", "Fast", "Uses more of your plan."),
                    (
                        "ultrafast",
                        "Ultrafast",
                        "This can cost real money beyond your plan.",
                    ),
                ] {
                    if tiers.clone().any(|t| t["id"] == id) {
                        view.can.push(ChatSetting::Switch {
                            name: id.into(),
                            label: label.into(),
                            says: says.into(),
                            on: false,
                        });
                    }
                }
                view.note = Some(note.clone());
                all.push(view);
            }
            if page["nextCursor"].is_null() {
                return Ok(all);
            }
            params["cursor"] = page["nextCursor"].as_str().ok_or_else(version)?.into();
        }
        Err(version())
    }

    pub fn start(
        self: &Arc<Self>,
        places: &Places,
        account: &Account,
        folder: &Path,
        run: &ChatToRun,
        stop: &AtomicBool,
    ) -> Result<Box<dyn Talk>, TalkError> {
        let server = self.server(places, account, stop)?;
        let link = &server.link;
        plan(link, stop)?;
        let read = request(link, "config/read", json!({"cwd":folder}), stop)?;
        let config = &read["config"];
        if !config.is_object() || !config["model_instructions_file"].is_null() {
            return Err(TalkError::Says(
                "Check the instructions file in your Codex settings before starting a chat.".into(),
            ));
        }
        let mut off = json!({"web_search":"disabled","default_permissions":":read-only",
            "notify":[],"developer_instructions":"","mcp_servers":{}});
        for name in OFF.split_ascii_whitespace() {
            off[name] = false.into();
        }
        if let Some(servers) = config.get("mcp_servers").filter(|v| !v.is_null()) {
            for name in servers.as_object().ok_or_else(version)?.keys() {
                off["mcp_servers"][name] = json!({"enabled":false});
            }
        }
        if self.offers_length(account.id, &run.model)
            && let Some(length) = run
                .tuning
                .0
                .get("model_verbosity")
                .filter(|v| *v != "default")
        {
            off["model_verbosity"] = length.clone();
        }
        let mut params = json!({"cwd":folder,"approvalPolicy":"never","sandbox":"read-only",
            "config":off,"model":run.model});
        let method = if let Some(id) = &run.their_id {
            params["threadId"] = id.clone().into();
            params["excludeTurns"] = true.into();
            "thread/resume"
        } else {
            params["ephemeral"] = false.into();
            params["experimentalRawEvents"] = true.into();
            for key in [
                "environments",
                "dynamicTools",
                "selectedCapabilityRoots",
                "runtimeWorkspaceRoots",
            ] {
                params[key] = json!([]);
            }
            "thread/start"
        };
        let started = request(link, method, params, stop).inspect_err(|error| {
            if *error == TalkError::NoLength {
                self.refused_length(account.id, run.model.clone());
            }
        })?;
        let id = started["thread"]["id"]
            .as_str()
            .filter(|s| !s.is_empty())
            .ok_or_else(version)?;
        if run.their_id.as_ref().is_some_and(|old| old != id)
            || started["modelProvider"] != "openai"
            || started["approvalPolicy"] != "never"
            || started["sandbox"]["type"] != "readOnly"
            || started["sandbox"]["networkAccess"] == true
            || started["model"] != run.model
        {
            return Err(version());
        }
        let allowed = instructions(places, account);
        for source in started["instructionSources"]
            .as_array()
            .ok_or_else(version)?
        {
            let path = Path::new(source.as_str().ok_or_else(version)?);
            if !allowed.iter().any(|p| p == path) {
                return Err(TalkError::Says("Codex found instructions outside its own folder. Check your Codex settings and try again.".into()));
            }
        }
        let mut turn = json!({"threadId":id,"approvalPolicy":"never","environments":[],
            "runtimeWorkspaceRoots":[],"serviceTierForTurn":"default"});
        if let Some(effort) = run.tuning.0.get("effort") {
            turn["effort"] = effort.clone();
        }
        if run.tuning.0.get("fast") == Some(&Value::Bool(true)) {
            turn["serviceTier"] = "fast".into();
            turn["serviceTierForTurn"] = "fast".into();
        }
        Ok(Box::new(Chat {
            servers: self.clone(),
            account: account.id,
            server,
            id: id.into(),
            turn,
            run: run.clone(),
            active: Arc::default(),
        }))
    }
}

struct Chat {
    servers: Arc<Servers>,
    account: Option<i64>,
    server: Arc<Process>,
    id: String,
    turn: Value,
    run: ChatToRun,
    active: Arc<Active>,
}

#[derive(Default)]
struct Active {
    said: i64,
    stop: AtomicBool,
    turn: Mutex<Option<String>>,
}

impl Active {
    fn interrupt(&self, link: &Link, id: &str) -> Result<(), TalkError> {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(turn) = self
            .turn
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .take()
        {
            link.interrupt(
                json!({"method":"turn/interrupt","params":{"threadId":id,"turnId":turn}}),
            )?;
        }
        Ok(())
    }
}

impl Talk for Chat {
    fn check_plan(&self) -> Option<super::PlanCheck> {
        let link = self.server.link.clone();
        Some(Box::new(move |stop, now| {
            plan(&link, stop)?;
            let unknown = || TalkError::Says(USAGE.into());
            let usage = request(&link, "account/rateLimits/read", json!({}), stop)
                .map_err(|_| unknown())?;
            let limit = reading(&usage["rateLimits"], now);
            match usage["ordinaryUsageAllowed"].as_bool() {
                Some(false) => Ok(limit.filter(|one| one.used >= 100.).unwrap_or_else(full)),
                Some(true) => limit.ok_or_else(unknown),
                None => Err(unknown()),
            }
        }))
    }

    fn say(&mut self, said: &Said) -> Result<(), TalkError> {
        let mut params = self.turn.clone();
        params["input"] = json!([{"type":"text","text":words(said,&self.run.instructions)?}]);
        let link = self.server.link.clone();
        let id = self.id.clone();
        let model = self.run.model.clone();
        let servers = self.servers.clone();
        let account = self.account;
        let to = said.answer.clone();
        let events = link.listen(&id, to.said)?;
        let active = Arc::new(Active {
            said: to.said,
            ..Active::default()
        });
        self.active = active.clone();
        thread::Builder::new()
            .spawn(move || {
                let result = (|| {
                    if active.stop.load(Ordering::SeqCst) {
                        return Err(TalkError::Failed);
                    }
                    // Even after Stop, collect the turn ID to interrupt a late start.
                    // end() releases its listener immediately for the next press.
                    let result = (|| {
                        let answer = request(&link, "turn/start", params, &AtomicBool::new(false))?;
                        let turn = answer["turn"]["id"].as_str().ok_or_else(version)?;
                        *active.turn.lock().unwrap_or_else(PoisonError::into_inner) =
                            Some(turn.into());
                        if active.stop.load(Ordering::SeqCst) {
                            active.interrupt(&link, &id)?;
                        }
                        if !safe_turn(&answer["turn"]) {
                            return Ok(Heard::Tool(String::new()));
                        }
                        if !to.send(Heard::Started {
                            their_id: id.clone(),
                            model: model.clone(),
                        }) {
                            return Err(TalkError::Failed);
                        }
                        receive(events, turn, &to, &active.stop)
                    })();
                    if !matches!(result, Ok(Heard::TurnEnded)) {
                        let _ = active.interrupt(&link, &id);
                    }
                    active
                        .turn
                        .lock()
                        .unwrap_or_else(PoisonError::into_inner)
                        .take();
                    link.leave(&id, to.said);
                    result
                })();
                if matches!(result, Err(TalkError::NoLength)) {
                    servers.refused_length(account, model);
                    if let Some(app) = to.app.upgrade() {
                        app.talks.look_again();
                    }
                    to.send(Heard::Problem(NO_LENGTH.into()));
                } else {
                    to.send(result.unwrap_or_else(ended));
                }
            })
            .map_err(|_| TalkError::Failed)?;
        Ok(())
    }

    fn stop_turn(&mut self) -> Result<(), TalkError> {
        self.active.interrupt(&self.server.link, &self.id)
    }
    fn has_ended(&self) -> bool {
        self.server.ended()
    }
    fn end(self: Box<Self>) {
        let _ = self.active.interrupt(&self.server.link, &self.id);
        self.server.link.leave(&self.id, self.active.said);
    }
}

fn reading(rates: &Value, now: i64) -> Option<LimitView> {
    let mut tightest: Option<LimitView> = None;
    for key in ["primary", "secondary"] {
        let item = &rates[key];
        if item.is_null() {
            continue;
        }
        let row = allowances::codex_window("codex", rates, item)?;
        if row.starts_anew.is_some_and(|at| at <= now) {
            continue;
        }
        let AllowanceLeft::Percent(left) = row.left else {
            return None;
        };
        let limit = LimitView {
            name: row.name,
            used: 100. - left,
            full_again: row.starts_anew,
            runs_out: None,
        };
        if tightest.as_ref().is_none_or(|old| limit.used > old.used) {
            tightest = Some(limit);
        }
    }
    tightest
}

fn receive(
    events: Receiver<Event>,
    turn: &str,
    to: &super::ReplyTo,
    stop: &AtomicBool,
) -> Result<Heard, TalkError> {
    let mut streamed = BTreeSet::new();
    let mut calls = BTreeSet::new();
    let tool = || Heard::Tool(String::new());
    let mut progress: Option<String> = None;
    loop {
        // The process can outlive this chat. Don't leave a reader behind
        // when an interrupt goes unanswered.
        let line = match events.recv_timeout(Duration::from_millis(250)) {
            Ok(line) => line?,
            Err(RecvTimeoutError::Timeout) if !stop.load(Ordering::SeqCst) => continue,
            Err(_) => break,
        };
        let p = &line["params"];
        if p["turnId"].as_str().is_some_and(|id| id != turn) {
            continue;
        }
        if line.get("id").is_some() {
            return Ok(tool());
        }
        let item = &p["item"];
        let method = line["method"].as_str().unwrap_or_default();
        if p["turn"]["id"] == turn && !safe_turn(&p["turn"]) {
            return Ok(tool());
        }
        if matches!(method, "item/started" | "item/completed") && !safe_item(item) {
            return Ok(tool());
        }
        // The same progress report can arrive both as a raw call and
        // as a visible message. Only the latter has a stream of its own.
        if item["type"] == "agentMessage" && item["delivery"] == "async" {
            progress = None;
        } else if (item["type"] == "agentMessage"
            || method == "item/agentMessage/delta"
            || (method == "turn/completed" && p["turn"]["id"] == turn))
            && let Some(words) = progress.take()
            && !to.send(Heard::Words(format!("{words}\n\n")))
        {
            break;
        }
        let piece = match method {
            "turn/completed" if p["turn"]["id"] == turn => {
                let done = &p["turn"];
                return match done["status"].as_str() {
                    Some("completed") if done["error"].is_null() => Ok(Heard::TurnEnded),
                    Some("interrupted") => Ok(Heard::Stopped("Codex stopped the answer.")),
                    _ if rejects_length(&done["error"]) => Err(TalkError::NoLength),
                    _ => Ok(failure(&done["error"])),
                };
            }
            "error" if p["willRetry"] != true => {
                if rejects_length(&p["error"]) {
                    return Err(TalkError::NoLength);
                }
                return Ok(failure(&p["error"]));
            }
            "account/updated" if p["authMode"] != "chatgpt" => return Ok(Heard::SignedOut),
            "account/rateLimits/updated" => {
                let app = to.app.upgrade().ok_or(TalkError::Failed)?;
                let Some(limit) = reading(&p["rateLimits"], app.store.now()) else {
                    continue;
                };
                Heard::Reading(limit)
            }
            "item/started" | "item/completed" => {
                if line["method"] != "item/completed" || item["type"] != "agentMessage" {
                    continue;
                }
                if streamed.remove(item["id"].as_str().ok_or_else(version)?) {
                    continue;
                }
                Heard::Words(item["text"].as_str().ok_or_else(version)?.into())
            }
            "rawResponseItem/completed" => match item["type"].as_str() {
                Some("message" | "reasoning") => continue,
                Some("configuration_update")
                    if item.as_object().is_some_and(|o| o.len() == 2)
                        && item["reasoning"].as_object().is_some_and(|o| o.len() == 1)
                        && item["reasoning"]["effort"].is_string() =>
                {
                    continue;
                }
                Some("function_call")
                    if item["name"] == "curr_time" && item["namespace"] == "clock" =>
                {
                    calls.insert(item["call_id"].as_str().ok_or_else(version)?.to_owned());
                    continue;
                }
                Some("function_call")
                    if item["name"] == "send_message_to_user_async"
                        && item["namespace"].is_null() =>
                {
                    let args: Value =
                        serde_json::from_str(item["arguments"].as_str().ok_or_else(version)?)
                            .map_err(|_| version())?;
                    let Some(words) = args["message"].as_str() else {
                        return Ok(tool());
                    };
                    if !args.as_object().is_some_and(|o| o.len() == 1) {
                        return Ok(tool());
                    }
                    if let Some(previous) = progress.replace(words.into())
                        && !to.send(Heard::Words(format!("{previous}\n\n")))
                    {
                        break;
                    }
                    calls.insert(item["call_id"].as_str().ok_or_else(version)?.to_owned());
                    continue;
                }
                Some("function_call_output")
                    if item["call_id"].as_str().is_some_and(|id| calls.remove(id)) =>
                {
                    continue;
                }
                _ => return Ok(tool()),
            },
            "item/agentMessage/delta" => {
                streamed.insert(p["itemId"].as_str().ok_or_else(version)?.to_owned());
                Heard::Words(p["delta"].as_str().ok_or_else(version)?.into())
            }
            name if name.starts_with("item/reasoning/") => continue,
            name if name.starts_with("item/") || p.get("item").is_some() => return Ok(tool()),
            _ => continue,
        };
        if !to.send(piece) {
            break;
        }
    }
    Ok(Heard::Ended(None))
}

fn safe_turn(turn: &Value) -> bool {
    turn.get("items").is_none_or(|list| {
        list.as_array()
            .is_some_and(|items| items.iter().all(safe_item))
    })
}

fn safe_item(item: &Value) -> bool {
    matches!(
        item["type"].as_str(),
        Some("agentMessage" | "userMessage" | "reasoning")
    ) && (item["questions"].is_null() || item["questions"] == json!([]))
}

fn failure(error: &Value) -> Heard {
    let code = &error["codexErrorInfo"];
    let kind = code
        .as_str()
        .or_else(|| code.as_object()?.keys().next().map(String::as_str));
    match kind {
        Some("unauthorized" | "apiKeySpendLimitExceeded") => Heard::SignedOut,
        Some("usageLimitExceeded") => Heard::Limit(full()),
        Some("rateLimitExceeded") => Heard::Problem("Codex is busy. Try again in a moment.".into()),
        Some("sessionBudgetExceeded") => {
            Heard::Problem("This session reached its limit. Start a new chat.".into())
        }
        _ => ended(TalkError::Failed),
    }
}

fn full() -> LimitView {
    LimitView {
        name: "Plan limit".into(),
        used: 100.,
        full_again: None,
        runs_out: None,
    }
}
