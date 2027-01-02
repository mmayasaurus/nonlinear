//! A turn has its own HTTP agent. Shutting it down closes even a silent
//! response, without stopping other turns on the same key.
use std::io::Read;
use std::sync::{Arc, Mutex, PoisonError, Weak, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::{ChatToRun, company_keys::Hold};
use nonlinear_wire::{ChatState, ChatWait, KeyState, Part};
use serde_json::{Value, json};
use ureq::{Agent, Body, http::Response};

use super::{
    Heard, Said, Talk, TalkError, again,
    forms::{End, Form, LONGEST_ANSWER, Piece, Question},
    own,
};
use crate::keys::{
    self,
    companies::Effort,
    count::{self, Count},
    http::{self, Service},
};

pub(crate) struct Turn {
    id: i64,
    agent: Agent,
    stop: mpsc::Sender<Heard>,
}

impl Turn {
    fn stop(&self, end: Heard) {
        let _ = self.stop.send(end);
        self.agent.clone().shutdown();
    }
}

#[derive(Default)]
pub(crate) struct Active(Mutex<Vec<Weak<Turn>>>);
impl Active {
    pub fn stop(&self, id: i64) {
        let turns = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        for turn in turns
            .iter()
            .filter_map(Weak::upgrade)
            .filter(|t| t.id == id)
        {
            turn.stop(Heard::Stopped(
                "You stopped using this key. Choose another key to continue.",
            ));
        }
    }
}

struct Conversation {
    id: i64,
    run: ChatToRun,
    turn: Option<Arc<Turn>>,
}

pub(crate) fn context_limit(store: &nonlinear_core::Store, id: i64, name: &str) -> Option<u32> {
    store
        .key_models(id)
        .ok()?
        .models
        .iter()
        .find(|m| m.name == name)?
        .reads?
        .try_into()
        .ok()
}

pub(crate) fn talk(id: i64, run: &ChatToRun) -> Result<Box<dyn Talk>, TalkError> {
    Ok(Box::new(Conversation {
        id,
        run: run.clone(),
        turn: None,
    }))
}

impl Talk for Conversation {
    fn say(&mut self, said: &Said) -> Result<(), TalkError> {
        let app = said.answer.app.upgrade().ok_or(TalkError::Failed)?;
        let (stop, stopped) = mpsc::channel();
        let turn = Arc::new(Turn {
            id: self.id,
            agent: http::agent(app.here.port),
            stop,
        });
        let mut active = app
            .key_turns
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        active.retain(|t| t.strong_count() != 0);
        active.push(Arc::downgrade(&turn));
        drop(active);
        let request = Request {
            turn: turn.clone(),
            run: self.run.clone(),
            said: said.clone(),
            stopped,
        };
        thread::Builder::new()
            .spawn(move || {
                let result = request.answer();
                let end = request
                    .stopped
                    .try_recv()
                    .unwrap_or_else(|_| result.unwrap_or_else(Heard::Problem));
                request.said.answer.send(end);
                keys::balance_again(&request.said.answer.app, request.turn.id);
            })
            .map_err(|_| TalkError::Failed)?;
        self.turn = Some(turn);
        Ok(())
    }

    fn stop_turn(&mut self) -> Result<(), TalkError> {
        if let Some(turn) = self.turn.take() {
            turn.stop(Heard::TurnEnded);
        }
        Ok(())
    }

    fn end(mut self: Box<Self>) {
        let _ = self.stop_turn();
    }
}

struct Request {
    turn: Arc<Turn>,
    run: ChatToRun,
    said: Said,
    stopped: mpsc::Receiver<Heard>,
}

impl Request {
    fn answer(&self) -> Result<Heard, String> {
        let id = self.turn.id;
        let to = &self.said.answer;
        let app = to.app.upgrade().ok_or(http::AWAY)?;
        if app.store.work_stopped() {
            return Ok(super::STOPPED);
        }
        let key = app.store.company_key(id).map_err(|e| e.to_string())?;
        let settings = &key.row.settings;
        let seen = key.row.changed_at;
        let service = keys::service(&app, &key)?;
        let row = service.row;
        let (form, path) = row.chat(settings);
        let name = &self.run.model;
        let turns =
            own::turns_for(&app.store, &self.said, &mut Vec::new()).map_err(|e| match e {
                own::Ended::Says(why) => why,
                _ => "Couldn't read this chat. Open it and try again.".into(),
            })?;
        let mut instructions = self.run.instructions.clone();
        let remind = self.run.agent.is_some()
            && app
                .store
                .key_reminder(&key.row, to.chat)
                .map_err(|e| e.to_string())?;
        if remind {
            instructions.push_str("\n\nThis reminder comes from Nonlinear, not the owner. This API key is nearing its spending limit. Save your work now.");
        }
        let question = Question {
            model: Some(name.clone()),
            instructions,
            turns,
            fields: Default::default(),
        };
        let mut body = form.body(&question);
        if form == Form::Messages
            && let Some(limit) = self
                .run
                .tuning
                .0
                .get(LONGEST_ANSWER)
                .and_then(Value::as_f64)
        {
            body[LONGEST_ANSWER] = json!(limit as u64);
        }
        if let Some(effort) = self
            .run
            .tuning
            .0
            .get("effort")
            .and_then(Value::as_str)
            .filter(|s| row.levels.contains(s))
        {
            match row.effort {
                Effort::Reasoning => body["reasoning"] = json!({"effort":effort}),
                Effort::Top => body["reasoning_effort"] = json!(effort),
                Effort::Output => body["output_config"] = json!({"effort":effort}),
                Effort::None => {}
            }
        }
        let rates = count::rates(&app.store, id, row, settings, name)?;
        let input_guess = (body.to_string().len() as u64).div_ceil(4);
        let (hold, room) = app
            .store
            .hold(&Hold {
                key: id,
                seen,
                said: to.said,
                model: name,
                likely: rates.likely(row, name, input_guess),
            })
            .map_err(|e| e.to_string())?;
        app.live.name(Part::Chats);
        drop(app);
        let mut count = Count::default();
        let mut sent = false;
        let result = (|| {
            let field = row.reply_field(form);
            let mut capped = false;
            if let Some(room) = room
                && let Some(tokens) = rates.reply_tokens(row, name, input_guess, room.left)
            {
                if tokens < 16 {
                    return Err(room.exceeded().to_string());
                }
                let most = tokens.min(128_000);
                if body[field].as_u64().is_none_or(|old| most < old) {
                    body[field] = json!(most);
                    capped = tokens == most;
                }
            }
            let mut attempt = 0;
            let mut waited = Duration::ZERO;
            loop {
                let app = to.app.upgrade().ok_or(http::AWAY)?;
                if app.store.work_stopped() {
                    return Ok(super::STOPPED);
                }
                let current = app.store.company_key(id).map_err(|e| e.to_string())?.row;
                if current.state != KeyState::Saved || current.changed_at != seen {
                    return Err("The key settings changed. Review them and try again.".into());
                }
                if row.strict_hosts.is_some() {
                    body["provider"] = app.hosts.provider(
                        &service,
                        &self.turn.agent,
                        settings.hosts.as_ref(),
                        name,
                    )?;
                }
                drop(app);
                if let Ok(end) = self.stopped.try_recv() {
                    return Ok(end);
                }
                if !to.send(Heard::Now(ChatState::Writes)) {
                    return Ok(Heard::TurnEnded);
                }
                if to.stopped() {
                    return Ok(super::STOPPED);
                }
                let bytes = serde_json::to_vec(&body).map_err(|_| http::BROKEN)?;
                let mut response =
                    service.request(&self.turn.agent, path, Some((&bytes, &mut sent)), false)?;
                if response.status().is_success() {
                    // Only now did the company get it. If this isn't saved, it is said again.
                    if remind && let Some(app) = to.app.upgrade() {
                        let _ = app.store.key_reminded(&key.row, to.chat);
                    }
                    super::fill::included(&self.said, &question);
                    return self.listen(&service, form, response, &mut count, |count, longest| {
                        let room = room?;
                        let reached = (longest && capped)
                            || count
                                .spent(form, row, name, &rates, input_guess)
                                .is_some_and(|spent| spent >= room.left);
                        reached.then_some(room.stopped)
                    });
                }
                let status = response.status().as_u16();
                if status == 400
                    && form != Form::Messages
                    && let Some(fields) = body.as_object_mut()
                {
                    let removed = room.is_some() && fields.remove(field).is_some();
                    // One at a time: without the options nobody says what the reply cost.
                    let options = !removed
                        && settings.service.is_some()
                        && fields.remove("stream_options").is_some();
                    if removed || options {
                        capped = false;
                        continue;
                    }
                }
                let busy = status == 429
                    || (matches!(status, 402 | 403)
                        && row.strict_hosts.is_some()
                        && http::read_json(&mut response).is_ok_and(|v| {
                            v["error"]["metadata"]["limit_source"] == keys::companies::BUSY_BUDGET
                        }));
                let delay = busy
                    .then(|| {
                        again::after(response.headers(), attempt, waited, settings.retry_seconds)
                    })
                    .flatten();
                let Some(delay) = delay else {
                    let why = match status {
                        404 | 410 => "This model isn't available. Choose another model.",
                        400 | 422 => "Check the model, settings, and attachments, then try again.",
                        _ => http::refused(if busy { 429 } else { status }),
                    };
                    return Err(why.into());
                };
                drop(response);
                let why = format!(
                    "The service is busy. Retrying in {} seconds.",
                    delay.as_secs()
                );
                if !to.send(Heard::Now(ChatState::Waits(ChatWait::Problem(why)))) {
                    return Ok(Heard::TurnEnded);
                }
                let start = Instant::now();
                if let Ok(end) = self.stopped.recv_timeout(delay) {
                    return Ok(end);
                }
                waited = waited.saturating_add(start.elapsed());
                attempt += 1;
            }
        })();
        if let Some(app) = to.app.upgrade() {
            if sent && let Some(tokens) = count.tokens(form) {
                let name = count.answered_as.as_ref().unwrap_or(name);
                let of = context_limit(&app.store, id, name);
                super::fill::sent(to, tokens, of);
            }
            let bill = sent.then(|| count.cost(id, form, row, name, &rates, input_guess));
            app.store
                .settle(hold, bill)
                .map_err(|_| "Couldn't save the cost. The estimate still counts.")?;
            app.live.name(Part::Chats);
            app.live.name(Part::Usage);
        }
        result
    }

    fn listen(
        &self,
        service: &Service,
        form: Form,
        mut reply: Response<Body>,
        count: &mut Count,
        stop: impl Fn(&Count, bool) -> Option<&'static str>,
    ) -> Result<Heard, String> {
        let mut reader = form.reader();
        let mut end = None;
        let mut pending = String::new();
        let key = service
            .key
            .as_ref()
            .and_then(|k| std::str::from_utf8(k.open()).ok())
            .unwrap_or_default();
        let mut hear = |pieces: Vec<Piece>, count: &mut Count| -> Result<(), String> {
            for piece in pieces {
                match piece {
                    Piece::Words(words) if end.is_none() => {
                        count.bytes += words.len();
                        pending.push_str(&words);
                        if !key.is_empty() {
                            pending = pending.replace(key, "[redacted]");
                        }
                        // Don't send a partial key even when it spans two events.
                        let mut take = pending.len();
                        while take > 0
                            && pending.len() - take < key.len().saturating_sub(1)
                            && pending.as_bytes()[take - 1].is_ascii()
                        {
                            take -= 1;
                        }
                        while take < pending.len() && !key.starts_with(&pending[take..]) {
                            take += 1;
                        }
                        if take > 0 {
                            let words = pending.drain(..take).collect();
                            if !self.said.answer.send(Heard::Words(words)) {
                                return Err(http::BROKEN.into());
                            }
                        }
                    }
                    Piece::Model(name)
                        if (key.is_empty() || !name.contains(key))
                            && nonlinear_core::is_a_models_name(&name) =>
                    {
                        count.answered_as = Some(name.clone());
                        self.said.answer.send(Heard::AnsweredAs(name));
                    }
                    Piece::Tool(_) => {
                        return Err("This model requested a tool. Choose a chat model.".into());
                    }
                    Piece::End(e) => end = Some(e),
                    _ => {}
                }
            }
            Ok(())
        };
        if reply
            .headers()
            .get("content-type")
            .and_then(|s| s.to_str().ok())
            .is_some_and(|s| s.starts_with("application/json"))
        {
            let value = http::read_json(&mut reply)?;
            hear(whole(form, &value), count)?;
            if count.hear(form, &value["usage"]) {
                count.bytes = 0;
            }
        } else {
            let mut input = reply.body_mut().as_reader();
            let mut buffer = [0; 8192];
            'stream: while !reader.is_over() {
                let Ok(n) = input.read(&mut buffer) else {
                    break;
                };
                if n == 0 {
                    break;
                }
                // Several events can arrive together. Check each before taking the next.
                for line in buffer[..n].split_inclusive(|&byte| byte == b'\n') {
                    let mut counted = false;
                    let pieces = reader.read_with_usage(line, |usage| {
                        counted |= count.hear(form, usage);
                    });
                    if pieces.is_empty() && !counted {
                        continue;
                    }
                    // Stop or a removed key can close the chat as soon as the
                    // words arrive. Keep the counts sent with them first.
                    if counted && let Some(tokens) = count.tokens(form) {
                        self.said.answer.send(Heard::TurnTokens(tokens));
                    }
                    hear(pieces, count)?;
                    if counted {
                        count.bytes = 0;
                    }
                    if stop(count, false).is_some() {
                        break 'stream;
                    }
                }
            }
        }
        if !pending.is_empty() {
            self.said.answer.send(Heard::Words(pending));
        }
        // One that came to its end is whole, even if it cost a little more than was left.
        if end != Some(End::Whole)
            && let Some(why) = stop(count, end == Some(End::Longest))
        {
            return Ok(Heard::Stopped(why));
        }
        match end {
            Some(End::Whole) => Ok(Heard::TurnEnded),
            Some(End::Longest) => Ok(Heard::Stopped(
                "The reply reached its length limit. Press \"Continue\" to ask for more.",
            )),
            _ => Err(http::BROKEN.into()),
        }
    }
}

// Some compatible services ignore stream:true and return a single JSON answer.
fn whole(form: Form, value: &Value) -> Vec<Piece> {
    let mut pieces = Vec::new();
    if let Some(name) = value["model"].as_str() {
        pieces.push(Piece::Model(name.into()));
    }
    let mut text = |part: &Value| {
        if let Some(s) = part.as_str() {
            pieces.push(Piece::Words(s.into()))
        }
    };
    let termination = match form {
        Form::Chat => {
            let choice = &value["choices"][0];
            text(&choice["message"]["content"]);
            &choice["finish_reason"]
        }
        Form::Messages => {
            for part in value["content"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|p| p["type"] == "text")
            {
                text(&part["text"]);
            }
            &value["stop_reason"]
        }
        Form::Responses => {
            for item in value["output"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|p| p["type"] == "message")
            {
                for part in item["content"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter(|p| p["type"] == "output_text")
                {
                    text(&part["text"]);
                }
            }
            &value["status"]
        }
    };
    pieces.push(Piece::End(match termination.as_str() {
        Some("stop" | "end_turn" | "stop_sequence" | "completed") => End::Whole,
        Some("max_tokens" | "model_context_window_exceeded" | "length") => End::Longest,
        Some("incomplete") if value["incomplete_details"]["reason"] == "max_output_tokens" => {
            End::Longest
        }
        _ => End::Broken(None),
    }));
    pieces
}
