//! Claude Code's stream-json protocol. initialize and get_usage ask the
//! program, not the model. The second check (system/init) follows each send.
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;

use nonlinear_core::{Account, ChatToRun, is_a_models_name};
use nonlinear_wire::{LimitView, ModelView};
use serde_json::{Value, json};
use uuid::Uuid;

use super::accounts::{command, ended, model, words};
use super::forms::{self, End, Piece};
use super::pipe::{Event, Link, Process};
use super::{Heard, ReplyTo, Said, Talk, TalkError};
use crate::Places;

const INIT: &str =
    "Claude Code didn’t confirm a text-only chat. Update Claude Code or choose another model.";
const USAGE: &str = "Claude Code couldn’t confirm that your plan covers this message. Check your plan and try again.";
const CREDITS: &str = "Claude Code reported paid usage. Check your plan before trying again.";

fn control(link: &Link, request: Value, stop: &AtomicBool) -> Result<Value, TalkError> {
    let mut reply = link.ask(json!({"type":"control_request","request":request}), stop)?;
    let response = &mut reply["response"];
    if response["subtype"] != "success" || !response["response"].is_object() {
        if response["error"]
            .as_str()
            .is_some_and(|s| s.starts_with("No conversation found with session ID"))
        {
            return Err(TalkError::Forgotten);
        }
        return Err(TalkError::Says(INIT.into()));
    }
    Ok(response["response"].take())
}

fn plan(kind: &Value) -> bool {
    matches!(kind.as_str(), Some("pro" | "max" | "ultra" | "team"))
}

fn open(
    places: &Places,
    account: &Account,
    chat: Option<(&Path, &ChatToRun)>,
    stop: &AtomicBool,
) -> Result<(Process, Value), TalkError> {
    let mut cmd = command(
        places,
        account,
        &[
            "-p",
            "--input-format",
            "stream-json",
            "--output-format",
            "stream-json",
            "--verbose",
            "--include-partial-messages",
            "--include-hook-events",
            "--restricted",
            r#"--settings={"disableAllHooks":true,"crossSessionInbound":"refuse"}"#,
            "--tools=",
            "--disallowedTools=mcp__*",
            "--strict-mcp-config",
            "--disable-slash-commands",
            "--no-chrome",
            "--permission-prompts",
            "none",
            "--system-prompt=Answer in text only. Do not use tools.",
        ],
    )?;
    cmd.env("CLAUDE_CODE_DISABLE_ARTIFACT", "1")
        .env("CLAUDE_CODE_DISABLE_CLAUDE_MDS", "1")
        .env("CLAUDE_CODE_DISABLE_AUTO_MEMORY", "1")
        .env("CLAUDE_CODE_DISABLE_FAST_MODE", "1")
        .env("ENABLE_CLAUDEAI_MCP_SERVERS", "false")
        .env("DISABLE_AUTOUPDATER", "1")
        .env("CLAUDE_CODE_MAX_RETRIES", "2");
    if let Some((folder, run)) = chat {
        cmd.current_dir(folder).arg("--model").arg(&run.model);
        if let Some(level) = run.tuning.0.get("effort").and_then(Value::as_str) {
            cmd.arg("--effort").arg(level);
        }
        if let Some(id) = &run.their_id {
            if Uuid::try_parse(id).is_err() {
                return Err(TalkError::Forgotten);
            }
            cmd.arg("--resume").arg(id);
        }
    } else {
        cmd.arg("--no-session-persistence");
    }
    let process = Process::start(cmd, false)?;
    let hello = control(
        &process.link,
        json!({"subtype":"initialize","hooks":null}),
        stop,
    )
    .map_err(|e| {
        if e == TalkError::Forgotten {
            e
        } else {
            TalkError::Says(INIT.into())
        }
    })?;
    let who = &hello["account"];
    if !plan(&who["subscriptionType"])
        || (!who["apiProvider"].is_null() && who["apiProvider"] != "firstParty")
        || (!who["apiKeySource"].is_null() && who["apiKeySource"] != "none")
    {
        return Err(TalkError::SignIn);
    }
    Ok((process, hello))
}

pub(super) fn models(
    places: &Places,
    account: &Account,
    stop: &AtomicBool,
) -> Result<Vec<ModelView>, TalkError> {
    let (_process, hello) = open(places, account, None, stop)?;
    let items = hello["models"]
        .as_array()
        .ok_or_else(|| TalkError::Says(INIT.into()))?;
    Ok(items
        .iter()
        .filter_map(|item| {
            let levels = item["supportedEffortLevels"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str);
            let mut view = model(
                account,
                item["value"].as_str()?,
                levels,
                item["defaultEffortLevel"].as_str(),
            )?;
            view.note = Some("Text only. Your organization’s managed settings may apply.".into());
            Some(view)
        })
        .collect())
}

pub(super) fn start(
    places: &Places,
    account: &Account,
    folder: &Path,
    run: &ChatToRun,
    stop: &AtomicBool,
) -> Result<Box<dyn Talk>, TalkError> {
    let (process, _) = open(places, account, Some((folder, run)), stop)?;
    let context = control(
        &process.link,
        json!({"subtype":"get_context_usage","detail":"summary"}),
        stop,
    )?;
    if ["memoryFiles", "mcpTools"]
        .iter()
        .any(|key| context.get(*key).is_some_and(|a| a != &json!([])))
    {
        return Err(TalkError::Says(
            "Claude Code loaded notes or tools. Check your settings or choose another model."
                .into(),
        ));
    }
    Ok(Box::new(Chat {
        process,
        run: run.clone(),
        stop: Arc::default(),
    }))
}

struct Chat {
    process: Process,
    run: ChatToRun,
    stop: Arc<AtomicBool>,
}

impl Talk for Chat {
    fn check_plan(&self) -> Option<super::PlanCheck> {
        let link = self.process.link.clone();
        let model = self.run.model.clone();
        Some(Box::new(move |stop, now| usage(&link, &model, stop, now)))
    }

    fn say(&mut self, said: &Said) -> Result<(), TalkError> {
        let text = words(said, &self.run.instructions)?;
        let to = said.answer.clone();
        let expected = said.their_id.clone();
        let link = self.process.link.clone();
        let stop = self.stop.clone();
        thread::Builder::new()
            .spawn(move || {
                let result = (|| {
                    if stop.load(Ordering::SeqCst) {
                        return Err(TalkError::Failed);
                    }
                    let events = link.listen("", to.said)?;
                    link.send(json!({
                        "type":"user",
                        "message":{"role":"user","content":[{"type":"text","text":text}]}
                    }))?;
                    let result = receive(events, &to, expected.as_deref());
                    link.leave("", to.said);
                    result
                })();
                to.send(result.unwrap_or_else(ended));
            })
            .map_err(|_| TalkError::Failed)?;
        Ok(())
    }

    fn needs_sign_in(&self) -> bool {
        true
    }
    fn has_ended(&self) -> bool {
        self.process.ended()
    }
    fn stop_turn(&mut self) -> Result<(), TalkError> {
        // Ending this process stops only this chat. The next turn resumes by number.
        Err(TalkError::Failed)
    }
    fn end(self: Box<Self>) {
        self.stop.store(true, Ordering::SeqCst);
    }
}

fn usage(link: &Link, model: &str, stop: &AtomicBool, now: i64) -> Result<LimitView, TalkError> {
    let unknown = || TalkError::Says(USAGE.into());
    let usage = control(
        link,
        json!({"subtype":"get_usage","skip_behaviors":true}),
        stop,
    )
    .map_err(|_| unknown())?;
    if !plan(&usage["subscription_type"]) {
        return Err(TalkError::SignIn);
    }
    if usage["rate_limits_available"] != true {
        return Err(unknown());
    }
    let mut tightest: Option<LimitView> = None;
    let mut add = |name: &str, rate: &Value| -> Result<(), TalkError> {
        let used = rate["utilization"]
            .as_f64()
            .filter(|v| v.is_finite() && *v >= 0.)
            .ok_or_else(unknown)?;
        let full_again = rate["resets_at"]
            .as_str()
            .and_then(|s| s.parse::<jiff::Timestamp>().ok())
            .map(|t| t.as_millisecond());
        if full_again.is_some_and(|at| at <= now) {
            return Ok(());
        }
        if tightest.as_ref().is_none_or(|old| used > old.used) {
            tightest = Some(LimitView {
                name: name.into(),
                used,
                full_again,
                runs_out: None,
            });
        }
        Ok(())
    };
    let model = model.to_ascii_lowercase();
    for (key, rate) in usage["rate_limits"].as_object().ok_or_else(unknown)? {
        if rate.is_null() || key == "extra_usage" {
            continue;
        }
        match key.as_str() {
            "five_hour" => add("5 hours", rate)?,
            "seven_day" => add("This week", rate)?,
            "model_scoped" => {
                for item in rate.as_array().ok_or_else(unknown)? {
                    let family = item["display_name"]
                        .as_str()
                        .ok_or_else(unknown)?
                        .to_ascii_lowercase();
                    if model == "default" || model.contains(&family) {
                        add("Model limit", item)?;
                    }
                }
            }
            "seven_day_opus" | "seven_day_sonnet"
                if model != "default" && !model.contains(&key[10..]) => {}
            "seven_day_opus" | "seven_day_sonnet" | "seven_day_oauth_apps" => {
                add("Weekly limit", rate)?
            }
            _ => add("Plan limit", rate)?,
        }
    }
    tightest.ok_or_else(unknown)
}

fn receive(
    events: std::sync::mpsc::Receiver<Event>,
    to: &ReplyTo,
    expected: Option<&str>,
) -> Result<Heard, TalkError> {
    let invalid = || TalkError::Says(INIT.into());
    let first = events.recv().map_err(|_| TalkError::Failed)??;
    let id = first["session_id"]
        .as_str()
        .filter(|s| Uuid::try_parse(s).is_ok())
        .ok_or_else(invalid)?;
    let model = first["model"]
        .as_str()
        .filter(|s| is_a_models_name(s))
        .ok_or_else(invalid)?;
    if first["type"] != "system"
        || first["subtype"] != "init"
        || first["tools"] != json!([])
        || first["mcp_servers"] != json!([])
        || first["apiKeySource"] != "none"
        || first.get("served_by_anthropic").is_some_and(|v| v != true)
        || first.get("fast_mode_state").is_some_and(|v| v != "off")
        || expected.is_some_and(|was| was != id)
    {
        return Err(invalid());
    }
    if !to.send(Heard::Started {
        their_id: id.into(),
        model: model.into(),
    }) {
        return Err(TalkError::Failed);
    }
    let mut streamed = false;
    let mut shown = false;
    let tool = || Heard::Tool(String::new());
    for line in events {
        let line = line?;
        if line.get("session_id").is_some_and(|other| other != id)
            || !line["parent_tool_use_id"].is_null()
            || line.get("served_by_anthropic").is_some_and(|v| v != true)
            || line["subtype"]
                .as_str()
                .is_some_and(|s| s.starts_with("hook_") || s == "init")
            || line["type"]
                .as_str()
                .is_some_and(|s| s.contains("tool") || s == "control_request")
        {
            return Ok(tool());
        }
        match line["type"].as_str() {
            Some("stream_event") => {
                let event = &line["event"];
                if event["type"] == "content_block_start"
                    && !matches!(
                        event["content_block"]["type"].as_str(),
                        Some("text" | "thinking" | "redacted_thinking")
                    )
                    || event["delta"]["type"] == "input_json_delta"
                    || event["delta"]["stop_reason"] == "tool_use"
                {
                    return Ok(tool());
                }
                for piece in forms::messages(event) {
                    match piece {
                        Piece::Words(text) => {
                            streamed = true;
                            shown = true;
                            if !to.send(Heard::Words(text)) {
                                return Err(TalkError::Failed);
                            }
                        }
                        Piece::Tool(_) => return Ok(tool()),
                        Piece::End(End::Longest) => {
                            return Ok(Heard::Stopped("Claude reached the answer length limit."));
                        }
                        Piece::End(End::Broken(_)) => return Err(TalkError::Failed),
                        _ => (),
                    }
                }
            }
            Some("assistant") => {
                match line["error"].as_str() {
                    Some("authentication_failed" | "oauth_org_not_allowed") => {
                        return Err(TalkError::SignIn);
                    }
                    Some("rate_limit") => {
                        return Ok(Heard::Problem(
                            "Claude is busy. Try again in a moment.".into(),
                        ));
                    }
                    Some("billing_error") => {
                        return Ok(Heard::Problem(
                            "Check your Claude billing settings, then try again.".into(),
                        ));
                    }
                    Some(_) => return Err(TalkError::Failed),
                    None => (),
                }
                let parts = line["message"]["content"].as_array().ok_or_else(invalid)?;
                if parts.iter().any(|part| {
                    !matches!(
                        part["type"].as_str(),
                        Some("text" | "thinking" | "redacted_thinking")
                    )
                }) {
                    return Ok(tool());
                }
                if !streamed {
                    for part in parts.iter().filter(|p| p["type"] == "text") {
                        let text = part["text"].as_str().ok_or_else(invalid)?;
                        shown = true;
                        if !to.send(Heard::Words(text.into())) {
                            return Err(TalkError::Failed);
                        }
                    }
                }
            }
            Some("rate_limit_event") => {
                let rate = &line["rate_limit_info"];
                if rate["isUsingOverage"] == true
                    || rate["overageInUse"] == true
                    || rate["rateLimitType"] == "overage"
                {
                    return Err(TalkError::Says(CREDITS.into()));
                }
                let reset = rate["resetsAt"]
                    .as_i64()
                    .and_then(|s| jiff::Timestamp::from_second(s).ok())
                    .map(|t| t.as_millisecond());
                if rate["status"] == "rejected" {
                    return Ok(full(reset));
                }
                if let Some(used) = rate["utilization"]
                    .as_f64()
                    .filter(|v| (0.0..=1.).contains(v))
                {
                    let name = match rate["rateLimitType"].as_str() {
                        Some("five_hour") => "5 hours",
                        Some("seven_day") => "This week",
                        _ => "Plan limit",
                    };
                    if !to.send(Heard::Reading(LimitView {
                        name: name.into(),
                        used: used * 100.,
                        full_again: reset,
                        runs_out: None,
                    })) {
                        return Err(TalkError::Failed);
                    }
                }
            }
            Some("result") => {
                if line["permission_denials"]
                    .as_array()
                    .is_some_and(|a| !a.is_empty())
                {
                    return Ok(tool());
                }
                if line["modelUsage"].as_object().is_some_and(|entries| {
                    entries
                        .values()
                        .any(|v| !v["provider"].is_null() && v["provider"] != "firstParty")
                }) {
                    return Err(TalkError::SignIn);
                }
                if line["is_error"] != false || line["subtype"] != "success" {
                    return Err(TalkError::Failed);
                }
                if !shown && let Some(text) = line["result"].as_str() {
                    to.send(Heard::Words(text.into()));
                }
                return Ok(Heard::TurnEnded);
            }
            _ => (),
        }
    }
    Ok(Heard::Ended(None))
}

fn full(full_again: Option<i64>) -> Heard {
    Heard::Limit(LimitView {
        name: "Plan limit".into(),
        used: 100.,
        full_again,
        runs_out: None,
    })
}
