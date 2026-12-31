//! The three forms in which programs that run models answer: OpenAI's Chat Completions and
//! Responses, and Anthropic's Messages. Only what a chat without tools needs: words, that it
//! thinks, the end, and the tokens.
//!
//! Read for this: `docs/api.md` and `server/dialects/openai.py` of Splash 1.9.1, Anthropic's
//! page "Streaming messages" and OpenAI's page about the events of Responses. An error can come
//! in the middle of an answer, and `[DONE]` follows it all the same. So only a reason for the
//! end says that an answer is whole, never that mark.

use serde_json::{Map, Value, json};

/// What is longer than this is no piece of an answer, with line breaks in it or without.
const LONGEST: usize = 5 << 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Form {
    Chat,
    Messages,
    Responses,
}

impl Form {
    /// In the order in which they are tried.
    pub const ALL: [Form; 3] = [Form::Chat, Form::Messages, Form::Responses];
}

/// One message of the conversation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Turn {
    pub is_owner: bool,
    pub words: String,
    pub pictures: Vec<Picture>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Picture {
    /// Such as `image/png`.
    pub kind: &'static str,
    pub base64: String,
}

/// What is asked of a model.
#[derive(Debug, Clone, Default)]
pub struct Question {
    /// What the program calls it, if it runs more than one.
    pub model: Option<String>,
    pub instructions: String,
    pub turns: Vec<Turn>,
    /// The settings, by the names that Chat Completions has for them.
    pub fields: Map<String, Value>,
}

/// What came.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Piece {
    Model(String),
    Thinks,
    Words(String),
    /// It called a tool, which nobody gave it.
    Tool(String),
    Tokens {
        input: Option<i64>,
        output: Option<i64>,
    },
    End(End),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum End {
    Whole,
    /// It was as long as it may be.
    Longest,
    /// In words of the program's own, if it had any.
    Broken(Option<String>),
}

/// Messages needs a number. This is what goes along if the owner set none.
pub const MESSAGES_MOST: u32 = 32_000;
pub(crate) const LONGEST_ANSWER: &str = "max_tokens";

pub(crate) fn longest_answer() -> nonlinear_wire::ChatSetting {
    nonlinear_wire::ChatSetting::Number {
        name: LONGEST_ANSWER.into(),
        label: "Longest answer".into(),
        says: "In tokens.".into(),
        from: 1.0,
        to: 1e9,
        usual: f64::from(MESSAGES_MOST),
    }
}

impl Form {
    pub fn path(self) -> &'static str {
        match self {
            Form::Chat => "/v1/chat/completions",
            Form::Messages => "/v1/messages",
            Form::Responses => "/v1/responses",
        }
    }

    pub fn body(self, question: &Question) -> Value {
        let mut body = question.fields.clone();
        let turns = joined(&question.turns);
        let messages = turns.iter().map(|turn| self.turn(turn));
        let own = match self {
            Form::Chat => {
                let system = (!question.instructions.is_empty())
                    .then(|| json!({ "role": "system", "content": question.instructions }));
                json!({
                    "messages": system.into_iter().chain(messages).collect::<Vec<_>>(),
                    "stream_options": { "include_usage": true },
                })
            }
            Form::Messages => {
                rename(&mut body, "stop", "stop_sequences");
                body.entry(LONGEST_ANSWER).or_insert(json!(MESSAGES_MOST));
                let mut own = json!({ "messages": messages.collect::<Vec<_>>() });
                if !question.instructions.is_empty() {
                    own["system"] = json!(question.instructions);
                }
                own
            }
            Form::Responses => {
                rename(&mut body, "max_tokens", "max_output_tokens");
                let mut own = json!({ "input": messages.collect::<Vec<_>>(), "store": false });
                if !question.instructions.is_empty() {
                    own["instructions"] = json!(question.instructions);
                }
                own
            }
        };
        if let Value::Object(own) = own {
            body.extend(own);
        }
        if let Some(model) = &question.model {
            body.insert("model".into(), json!(model));
        }
        body.insert("stream".into(), json!(true));
        Value::Object(body)
    }

    fn turn(self, turn: &Turn) -> Value {
        let role = if turn.is_owner { "user" } else { "assistant" };
        let words = match (self, turn.is_owner) {
            (Form::Responses, true) => "input_text",
            (Form::Responses, false) => "output_text",
            _ => "text",
        };
        if turn.pictures.is_empty() && self != Form::Responses {
            return json!({ "role": role, "content": turn.words });
        }
        let pictures = turn.pictures.iter().map(|picture| {
            let url = || format!("data:{};base64,{}", picture.kind, picture.base64);
            match self {
                Form::Chat => json!({ "type": "image_url", "image_url": { "url": url() } }),
                Form::Messages => json!({ "type": "image", "source": {
                    "type": "base64", "media_type": picture.kind, "data": picture.base64 } }),
                Form::Responses => json!({ "type": "input_image", "image_url": url() }),
            }
        });
        let mut content: Vec<Value> = pictures.collect();
        if !turn.words.is_empty() {
            content.push(json!({ "type": words, "text": turn.words }));
        }
        json!({ "role": role, "content": content })
    }

    pub fn reader(self) -> Reader {
        Reader {
            form: self,
            line: Vec::new(),
            data: Vec::new(),
            unread: 0,
            has_ended: false,
            is_over: false,
        }
    }

    fn pieces(self, event: &Value) -> Vec<Piece> {
        match self {
            Form::Chat => chat(event),
            Form::Messages => messages(event),
            Form::Responses => responses(event),
        }
    }
}

fn rename(body: &mut Map<String, Value>, from: &str, to: &str) {
    if let Some(value) = body.remove(from) {
        body.insert(to.into(), value);
    }
}

/// Some models refuse two messages of the same side in a row, such as after an answer that
/// ended before its first word.
fn joined(turns: &[Turn]) -> Vec<Turn> {
    let mut all: Vec<Turn> = Vec::new();
    for turn in turns {
        match all.last_mut() {
            Some(last) if last.is_owner == turn.is_owner => {
                last.words.push_str("\n\n");
                last.words.push_str(&turn.words);
                last.pictures.extend(turn.pictures.iter().cloned());
            }
            _ => all.push(turn.clone()),
        }
    }
    all
}

/// Takes an answer as it comes, in pieces of any size.
pub struct Reader {
    form: Form,
    line: Vec<u8>,
    data: Vec<u8>,
    /// How many bytes came since the last piece that could be read.
    unread: usize,
    /// It said how it ended. Rubbish behind that doesn't change it.
    has_ended: bool,
    is_over: bool,
}

impl Reader {
    /// Nothing comes after an end or a tool.
    pub fn read(&mut self, bytes: &[u8]) -> Vec<Piece> {
        self.read_with_usage(bytes, |_| {})
    }

    pub(crate) fn read_with_usage(
        &mut self,
        bytes: &[u8],
        mut usage: impl FnMut(&Value),
    ) -> Vec<Piece> {
        let mut pieces = Vec::new();
        for &byte in bytes {
            if self.is_over {
                break;
            }
            self.unread += 1;
            if self.unread > LONGEST {
                self.is_over = true;
                if !self.has_ended {
                    pieces.push(Piece::End(End::Broken(None)));
                }
                break;
            }
            if byte != b'\n' {
                self.line.push(byte);
                continue;
            }
            let line = std::mem::take(&mut self.line);
            let line = line.strip_suffix(b"\r").unwrap_or(&line);
            if line.is_empty() {
                self.event(&mut pieces, &mut usage);
            } else if let Some(data) = line.strip_prefix(b"data:") {
                if !self.data.is_empty() {
                    self.data.push(b'\n');
                }
                self.data
                    .extend_from_slice(data.strip_prefix(b" ").unwrap_or(data));
            }
        }
        pieces
    }

    fn event(&mut self, pieces: &mut Vec<Piece>, usage: &mut impl FnMut(&Value)) {
        let data = std::mem::take(&mut self.data);
        if data.is_empty() {
            return;
        }
        if data == b"[DONE]" {
            self.is_over = true;
            return;
        }
        let Ok(event) = serde_json::from_slice::<Value>(&data) else {
            // Words could have been in it. So the answer can't be called whole.
            self.is_over = true;
            pieces.push(Piece::End(End::Broken(None)));
            return;
        };
        self.unread = 0;
        for part in [
            &event["usage"],
            &event["response"]["usage"],
            &event["message"]["usage"],
        ] {
            if part.is_object() {
                usage(part);
            }
        }
        for piece in self.form.pieces(&event) {
            // An end comes before the tokens in one form, so those may still follow it.
            self.has_ended |= matches!(piece, Piece::End(_));
            self.is_over |= matches!(piece, Piece::Tool(_) | Piece::End(End::Broken(_)));
            pieces.push(piece);
            if self.is_over {
                break;
            }
        }
        // The last one of its form. Its tokens stand in it or came before.
        let kind = event["type"].as_str().unwrap_or_default();
        self.is_over |= match self.form {
            Form::Chat => false,
            Form::Messages => kind == "message_stop",
            Form::Responses => matches!(kind, "response.completed" | "response.incomplete"),
        };
    }

    /// Nothing that comes now belongs to the answer.
    pub fn is_over(&self) -> bool {
        self.is_over
    }
}

fn text(value: &Value) -> Option<String> {
    let text = value.as_str().filter(|text| !text.is_empty());
    text.map(str::to_owned)
}

fn tokens(usage: &Value, input: &str, output: &str) -> Option<Piece> {
    let (input, output) = (usage[input].as_i64(), usage[output].as_i64());
    (input.is_some() || output.is_some()).then_some(Piece::Tokens { input, output })
}

/// What went wrong, in the program's own words. All three forms have it in the same place.
pub fn error_in(value: &Value) -> Option<String> {
    let error = &value["error"];
    text(&error["message"]).or_else(|| text(error))
}

fn chat(event: &Value) -> Vec<Piece> {
    if !event["error"].is_null() {
        return vec![Piece::End(End::Broken(error_in(event)))];
    }
    let choice = &event["choices"][0];
    let delta = &choice["delta"];
    let mut pieces = Vec::new();
    // Only the first piece has a role, so the name is passed on once.
    if !delta["role"].is_null() {
        pieces.extend(text(&event["model"]).map(Piece::Model));
    }
    if let Some(call) = delta["tool_calls"].as_array().and_then(|all| all.first()) {
        return vec![Piece::Tool(
            text(&call["function"]["name"]).unwrap_or_default(),
        )];
    }
    if text(&delta["reasoning_content"]).is_some() || text(&delta["reasoning"]).is_some() {
        pieces.push(Piece::Thinks);
    }
    pieces.extend(text(&delta["content"]).map(Piece::Words));
    pieces.extend(match choice["finish_reason"].as_str() {
        None => None,
        Some("stop") => Some(Piece::End(End::Whole)),
        Some("length") => Some(Piece::End(End::Longest)),
        Some("tool_calls" | "function_call") => Some(Piece::Tool(String::new())),
        Some(_) => Some(Piece::End(End::Broken(None))),
    });
    pieces.extend(tokens(
        &event["usage"],
        "prompt_tokens",
        "completion_tokens",
    ));
    pieces
}

pub(super) fn messages(event: &Value) -> Vec<Piece> {
    let one = |piece: Option<Piece>| piece.into_iter().collect();
    match event["type"].as_str().unwrap_or_default() {
        "message_start" => {
            let message = &event["message"];
            let model = text(&message["model"]).map(Piece::Model);
            let used = tokens(&message["usage"], "input_tokens", "output_tokens");
            model.into_iter().chain(used).collect()
        }
        "content_block_start" => {
            let block = &event["content_block"];
            match block["type"].as_str().unwrap_or_default() {
                "text" => one(text(&block["text"]).map(Piece::Words)),
                "thinking" | "redacted_thinking" => vec![Piece::Thinks],
                kind if kind.ends_with("tool_use") => {
                    vec![Piece::Tool(text(&block["name"]).unwrap_or_default())]
                }
                _ => Vec::new(),
            }
        }
        "content_block_delta" => {
            let delta = &event["delta"];
            match delta["type"].as_str().unwrap_or_default() {
                "text_delta" => one(text(&delta["text"]).map(Piece::Words)),
                "thinking_delta" => vec![Piece::Thinks],
                _ => Vec::new(),
            }
        }
        "message_delta" => {
            let used = tokens(&event["usage"], "input_tokens", "output_tokens");
            let end = match event["delta"]["stop_reason"].as_str() {
                None => None,
                Some("end_turn" | "stop_sequence") => Some(Piece::End(End::Whole)),
                Some("max_tokens" | "model_context_window_exceeded") => {
                    Some(Piece::End(End::Longest))
                }
                Some("tool_use") => Some(Piece::Tool(String::new())),
                Some(_) => Some(Piece::End(End::Broken(None))),
            };
            used.into_iter().chain(end).collect()
        }
        "error" => vec![Piece::End(End::Broken(error_in(event)))],
        _ => Vec::new(),
    }
}

fn responses(event: &Value) -> Vec<Piece> {
    let answer = &event["response"];
    let used = || tokens(&answer["usage"], "input_tokens", "output_tokens");
    let and = |end: End| used().into_iter().chain([Piece::End(end)]).collect();
    match event["type"].as_str().unwrap_or_default() {
        "response.created" => text(&answer["model"])
            .map(Piece::Model)
            .into_iter()
            .collect(),
        "response.output_text.delta" => text(&event["delta"])
            .map(Piece::Words)
            .into_iter()
            .collect(),
        kind if kind.starts_with("response.reasoning") && kind.ends_with(".delta") => {
            vec![Piece::Thinks]
        }
        "response.output_item.added" => {
            let item = &event["item"];
            match item["type"].as_str().unwrap_or_default() {
                "message" | "reasoning" | "" => Vec::new(),
                kind => vec![Piece::Tool(
                    text(&item["name"]).unwrap_or_else(|| kind.to_owned()),
                )],
            }
        }
        "response.completed" => and(End::Whole),
        "response.incomplete" => and(match answer["incomplete_details"]["reason"].as_str() {
            Some("max_output_tokens") => End::Longest,
            _ => End::Broken(None),
        }),
        "response.failed" => and(End::Broken(error_in(answer))),
        "error" => {
            let why = error_in(event).or_else(|| text(&event["message"]));
            vec![Piece::End(End::Broken(why))]
        }
        _ => Vec::new(),
    }
}

/// What the owner wrote in the free line of a chat: fields that Nonlinear doesn't know, one
/// on each line, `name = value`. They are sent as they are. What would give the model a tool,
/// or change what Nonlinear itself sends, isn't among them.
pub fn free_fields(typed: &str) -> Result<Map<String, Value>, String> {
    const OURS: [&str; 9] = [
        "messages",
        "model",
        "input",
        "system",
        "instructions",
        "stream",
        "stream_options",
        "store",
        "previous_response_id",
    ];
    let mut fields = Map::new();
    for line in typed.lines().map(str::trim).filter(|line| !line.is_empty()) {
        let (name, value) = line
            .split_once('=')
            .ok_or_else(|| "Write each one on a line of its own, as `name = value`.".to_owned())?;
        let (name, value) = (name.trim(), value.trim());
        let plain = |c: char| c.is_ascii_alphanumeric() || c == '_';
        if name.is_empty() || !name.chars().all(plain) {
            return Err("The name of a setting has only letters, digits and `_`.".into());
        }
        let small = name.to_ascii_lowercase();
        let gives_one = ["tool", "function", "search", "plugin", "interpreter"];
        if gives_one.iter().any(|one| small.contains(one)) || small.starts_with("mcp") {
            return Err(format!(
                "`{name}` would give the model a tool. In a chat it has none."
            ));
        }
        if OURS.contains(&&*small) {
            return Err(format!("Nonlinear sets `{name}` itself. Leave it out."));
        }
        let value = serde_json::from_str(value).unwrap_or_else(|_| json!(value));
        fields.insert(name.into(), value);
    }
    Ok(fields)
}

#[cfg(test)]
#[path = "forms_tests.rs"]
mod forms_tests;
