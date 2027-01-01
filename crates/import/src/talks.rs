use std::collections::{BTreeMap, HashSet};
use std::io::{BufRead, BufReader, Read, Seek};

use nonlinear_wire::{BroughtFrom, OldLine, OldTalk};
use serde::de::{Deserializer as _, SeqAccess, Visitor};
use serde_json::Value;
use zip::ZipArchive;

const UNKNOWN: &str =
    "Nonlinear doesn’t know this format yet. Try a conversation file or paste the text.";
const BROKEN: &str = "This file couldn’t be read. Check the export and choose it again.";
const LARGE: &str =
    "This archive expands too far to read safely. Choose the conversation file inside it.";
const CANCELLED: &str = "The file wasn’t opened. Choose it again to continue.";

#[derive(Default)]
pub struct Report {
    pub unreadable: usize,
    pub skipped: usize,
    pub other_answers: usize,
}

fn fits(size: u64, free: Option<u64>) -> Result<(), &'static str> {
    if free.is_some_and(|bytes| size > bytes) {
        return Err(
            "There isn’t enough free memory to read this file. Close other apps and try again.",
        );
    }
    Ok(())
}

/// A single pass. Top-level arrays and JSON Lines are read as a stream.
/// Files in a ZIP never acquire paths, even if the archive names one.
pub fn read(
    input: impl Read + Seek,
    plain_html: fn(&str) -> String,
    free: Option<u64>,
    allow_archive: impl FnOnce(u64) -> bool,
    mut each: impl FnMut(OldTalk),
) -> Result<Report, &'static str> {
    let mut input = BufReader::new(input);
    let mut report = Report::default();
    if input.fill_buf().map_err(|_| BROKEN)?.starts_with(b"PK") {
        let mut archive = ZipArchive::new(input).map_err(|_| BROKEN)?;
        // Refuse overlapping entries before expanding even the first one.
        // The owner can approve a large, ordinary archive. No file gets to
        // expand past what the directory said when they chose it.
        if archive.has_overlapping_entries().map_err(|_| BROKEN)? {
            return Err(LARGE);
        }
        if archive.index_for_name("chat_session_index.json").is_some() {
            return deepseek(&mut archive, free, allow_archive, &mut each);
        }
        let mut total = 0_u64;
        let mut files = Vec::new();
        for i in 0..archive.len() {
            let Ok(file) = archive.by_index_raw(i) else {
                report.unreadable += 1;
                continue;
            };
            if !file.is_file() || file.is_symlink() || file.enclosed_name().is_none() {
                continue;
            }
            let Ok(name) = file.name() else {
                report.unreadable += 1;
                continue;
            };
            let name = name.to_ascii_lowercase();
            if name.ends_with(".json") || name.ends_with(".jsonl") {
                total = total.checked_add(file.size()).ok_or(LARGE)?;
                files.push(i);
            }
        }
        fits(total, free)?;
        if !allow_archive(total) {
            return Err(CANCELLED);
        }
        for i in files {
            let Ok(file) = archive.by_index(i) else {
                report.unreadable += 1;
                continue;
            };
            let size = file.size().checked_add(1).ok_or(LARGE)?;
            let mut part = BufReader::new(file.take(size));
            if records(&mut part, &mut report, plain_html, &mut each).is_err() {
                report.unreadable += 1;
            }
            if part.get_ref().limit() == 0 {
                return Err(LARGE);
            }
        }
    } else {
        let size = input.seek(std::io::SeekFrom::End(0)).map_err(|_| BROKEN)?;
        fits(size, free)?;
        if !allow_archive(size) {
            return Err(CANCELLED);
        }
        input.rewind().map_err(|_| BROKEN)?;
        let mut part = BufReader::new(input.take(size.checked_add(1).ok_or(BROKEN)?));
        if matches!(first_byte(&mut part)?, b'[' | b'{') {
            records(&mut part, &mut report, plain_html, &mut each)?;
        } else {
            let mut words = String::new();
            part.read_to_string(&mut words).map_err(|_| BROKEN)?;
            each(paste(&words)?);
        }
        if part.get_ref().limit() == 0 {
            return Err(BROKEN);
        }
    }
    Ok(report)
}

// A DeepSeek export has its own index. Only a listed conversation file
// counts, never a JSON attachment in the same archive.
fn deepseek(
    archive: &mut ZipArchive<impl Read + Seek>,
    free: Option<u64>,
    approve: impl FnOnce(u64) -> bool,
    each: &mut impl FnMut(OldTalk),
) -> Result<Report, &'static str> {
    fn size(archive: &mut ZipArchive<impl Read + Seek>, path: &str) -> Option<u64> {
        let index = archive.index_for_name(path)?;
        let file = archive.by_index_raw(index).ok()?;
        (file.is_file() && !file.is_symlink() && file.enclosed_name().is_some())
            .then(|| file.size())
    }
    fn read(archive: &mut ZipArchive<impl Read + Seek>, path: &str) -> Result<Value, &'static str> {
        let file = archive.by_name(path).map_err(|_| BROKEN)?;
        let size = file.size().checked_add(1).ok_or(LARGE)?;
        let mut part = BufReader::new(file.take(size));
        let value = serde_json::from_reader(&mut part).map_err(|_| BROKEN);
        if part.get_ref().limit() == 0 {
            return Err(LARGE);
        }
        value
    }
    let mut total = size(archive, "manifest.json")
        .ok_or(BROKEN)?
        .checked_add(size(archive, "chat_session_index.json").ok_or(BROKEN)?)
        .ok_or(LARGE)?;
    fits(total, free)?;
    if read(archive, "manifest.json")?["export_format_version"] != 3 {
        return Err("Nonlinear reads version 3 of DeepSeek exports. Paste a conversation instead.");
    }
    let index = read(archive, "chat_session_index.json")?;
    let rows = index
        .as_array()
        .or_else(|| index["chat_sessions"].as_array())
        .or_else(|| index["sessions"].as_array())
        .ok_or(BROKEN)?;
    let mut report = Report::default();
    let mut seen = HashSet::new();
    let mut files = Vec::new();
    for row in rows {
        let Some(path) = row["export_path"].as_str().filter(|path| {
            path.strip_prefix("chat_sessions/")
                .is_some_and(|name| name.ends_with(".json") && !name.contains(['/', '\\']))
                && seen.insert(*path)
        }) else {
            report.unreadable += 1;
            continue;
        };
        let Some(bytes) = size(archive, path) else {
            report.unreadable += 1;
            continue;
        };
        total = total.checked_add(bytes).ok_or(LARGE)?;
        files.push((row, path));
    }
    fits(total, free)?;
    if !approve(total) {
        return Err(CANCELLED);
    }
    for (row, path) in files {
        let one = match read(archive, path) {
            Err(LARGE) => return Err(LARGE),
            Err(_) => None,
            Ok(value) => deepseek_branch(&value, row, &mut report),
        };
        if let Some(talk) = one.filter(|talk| !talk.said.is_empty()) {
            each(talk);
        } else {
            report.unreadable += 1;
        }
    }
    Ok(report)
}

fn deepseek_branch(file: &Value, row: &Value, report: &mut Report) -> Option<OldTalk> {
    let session = file.get("chat_session").unwrap_or(file);
    let mut messages = BTreeMap::new();
    for message in file["messages"].as_array()? {
        let id = message["id"].as_u64()?;
        if messages.insert(id, message).is_some() {
            return None;
        }
    }
    let mut next = session["current_message_id"]
        .as_u64()
        .filter(|id| messages.contains_key(id))
        .or_else(|| messages.keys().next_back().copied());
    let mut branch = Vec::new();
    while let Some(id) = next {
        let message = messages.remove(&id)?;
        branch.push(message);
        next = match message.get("parent_id")? {
            Value::Null => None,
            parent => Some(parent.as_u64()?),
        };
    }
    let id = session["id"]
        .as_str()
        .or_else(|| row["id"].as_str())
        .or_else(|| row["export_path"].as_str());
    let title = session["title"].as_str().or_else(|| row["title"].as_str());
    let mut talk = new(
        BroughtFrom::DeepSeek,
        id,
        title,
        time(&session["inserted_at"]),
    );
    for message in branch.into_iter().rev() {
        let mut pieces = Vec::new();
        let mut speaker = None;
        for part in message["fragments"].as_array()? {
            let role = match part["type"].as_str() {
                Some("REQUEST") => "user",
                Some("RESPONSE") => "assistant",
                _ => continue,
            };
            if let Some(words) = part["content"].as_str() {
                if speaker.is_some_and(|previous| previous != role) {
                    return None;
                }
                speaker = Some(role);
                pieces.push(words);
            }
        }
        if let Some(role) = speaker {
            add(
                &mut talk,
                role,
                pieces.join(""),
                time(&message["inserted_at"]),
            );
        }
    }
    report.other_answers += messages
        .values()
        .filter(|msg| {
            msg["fragments"]
                .as_array()
                .is_some_and(|parts| parts.iter().any(|part| part["type"] == "RESPONSE"))
        })
        .count();
    Some(talk)
}

fn first_byte<R: BufRead>(input: &mut R) -> Result<u8, &'static str> {
    loop {
        let first = *input
            .fill_buf()
            .map_err(|_| BROKEN)?
            .first()
            .ok_or(UNKNOWN)?;
        if !first.is_ascii_whitespace() {
            return Ok(first);
        }
        input.consume(1);
    }
}

struct Array<F>(F);
impl<'de, F: FnMut(Value)> Visitor<'de> for Array<F> {
    type Value = ();
    fn expecting(&self, out: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        out.write_str("a list of conversations")
    }
    fn visit_seq<A: SeqAccess<'de>>(mut self, mut seq: A) -> Result<(), A::Error> {
        while let Some(value) = seq.next_element()? {
            (self.0)(value);
        }
        Ok(())
    }
}

fn records(
    input: &mut impl BufRead,
    report: &mut Report,
    plain_html: fn(&str) -> String,
    each: &mut impl FnMut(OldTalk),
) -> Result<(), &'static str> {
    let array = first_byte(input)? == b'[';
    let mut session = None;
    let mut record = |one: Value| {
        if let Some(talk) = exported(&one, &mut report.other_answers, plain_html) {
            if talk.said.is_empty() {
                report.unreadable += 1;
            } else {
                each(talk);
            }
        } else if !local(&one, &mut session, each) {
            report.skipped += 1;
        }
    };
    if array {
        let mut de = serde_json::Deserializer::from_reader(input);
        if de
            .deserialize_seq(Array(record))
            .and_then(|()| de.end())
            .is_err()
        {
            // Whole conversations before a damaged tail still have a preview.
            report.unreadable += 1;
        }
    } else {
        let mut de = serde_json::Deserializer::from_reader(input).into_iter::<Value>();
        for one in &mut de {
            match one {
                Ok(value) => record(value),
                Err(_) => {
                    report.unreadable += 1;
                    break;
                }
            }
        }
    }
    if let Some(talk) = session.filter(|talk| !talk.said.is_empty()) {
        each(talk);
    }
    Ok(())
}

fn time(value: &Value) -> Option<i64> {
    let ms = if let Some(n) = value.as_f64() {
        if n.abs() < 1e11 {
            (n * 1000.) as i64
        } else {
            n as i64
        }
    } else {
        value
            .as_str()?
            .parse::<jiff::Timestamp>()
            .ok()?
            .as_millisecond()
    };
    // No date from a file can make the calendar or the history unreadable.
    let at = jiff::Timestamp::from_millisecond(ms).ok()?;
    (1970..=2200)
        .contains(&jiff::tz::Offset::UTC.to_datetime(at).year())
        .then_some(ms)
}

fn new(source: BroughtFrom, id: Option<&str>, title: Option<&str>, begun: Option<i64>) -> OldTalk {
    OldTalk {
        source,
        their_id: id.unwrap_or_default().into(),
        name: title.unwrap_or_default().into(),
        begun,
        said: Vec::new(),
    }
}

fn text(content: &Value) -> String {
    if let Some(words) = content.as_str() {
        return words.into();
    }
    let Some(parts) = content.as_array() else {
        return String::new();
    };
    parts
        .iter()
        .filter_map(|part| {
            if let Some(words) = part.as_str() {
                return Some(words);
            }
            match part["type"]
                .as_str()
                .or_else(|| part["content_type"].as_str())?
            {
                "text" | "input_text" | "output_text" => part["text"].as_str(),
                "image" | "input_image" | "image_asset_pointer" => Some("[Picture not included]"),
                "file" | "input_file" | "document" => Some("[File not included]"),
                _ => None,
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn add(talk: &mut OldTalk, role: &str, words: String, at: Option<i64>) {
    let owner = match role {
        "user" | "human" => true,
        "assistant" | "model" | "gemini" => false,
        _ => return,
    };
    if words.trim().is_empty() {
        return;
    }
    talk.said.push(OldLine { owner, words, at });
}

fn exported(
    one: &Value,
    other_answers: &mut usize,
    plain_html: fn(&str) -> String,
) -> Option<OldTalk> {
    let title = one["title"].as_str().or_else(|| one["name"].as_str());
    let id = one["uuid"]
        .as_str()
        .or_else(|| one["conversation_id"].as_str())
        .or_else(|| one["id"].as_str());
    if let Some(messages) = one["chat_messages"].as_array() {
        let mut talk = new(BroughtFrom::Claude, id, title, time(&one["created_at"]));
        for message in messages {
            let mut words = text(&message["content"]);
            if words.is_empty() && message["content"].as_array().is_none_or(Vec::is_empty) {
                words = text(&message["text"]);
            }
            add(
                &mut talk,
                message["sender"].as_str()?,
                words,
                time(&message["created_at"]),
            );
        }
        return Some(talk);
    }
    if let Some(mapping) = one["mapping"].as_object() {
        // Follow the selected branch only. A file can contain cycles.
        let mut next = one["current_node"].as_str();
        let mut seen = HashSet::new();
        let mut path = Vec::new();
        while let Some(key) = next {
            if !seen.insert(key) {
                return None;
            }
            let node = mapping.get(key)?;
            path.push(&node["message"]);
            next = node["parent"].as_str();
        }
        let shown = |message: &Value| {
            message["metadata"]["is_visually_hidden_from_conversation"] != true
                && message["recipient"].as_str().is_none_or(|to| to == "all")
        };
        *other_answers += mapping
            .iter()
            .filter(|(id, node)| {
                !seen.contains(id.as_str())
                    && node["message"]["author"]["role"] == "assistant"
                    && shown(&node["message"])
            })
            .count();
        let mut talk = new(BroughtFrom::ChatGpt, id, title, time(&one["create_time"]));
        for message in path.into_iter().rev() {
            if !shown(message) {
                continue;
            }
            let role = message["author"]["role"].as_str().unwrap_or_default();
            add(
                &mut talk,
                role,
                text(&message["content"]["parts"]),
                time(&message["create_time"]),
            );
        }
        return Some(talk);
    }
    if one["header"]
        .as_str()
        .is_some_and(|name| name.starts_with("Gemini"))
    {
        let mut talk = new(BroughtFrom::Gemini, id, None, time(&one["time"]));
        let prompt = title?.strip_prefix("Prompted ")?;
        add(&mut talk, "user", prompt.into(), time(&one["time"]));
        for item in one["safeHtmlItem"].as_array().into_iter().flatten() {
            if let Some(html) = item["html"].as_str() {
                add(&mut talk, "model", plain_html(html), None);
            }
        }
        for answer in one["details"].as_array().into_iter().flatten() {
            if let Some(words) = answer["name"].as_str() {
                add(&mut talk, "model", words.into(), None);
            }
        }
        return Some(talk);
    }
    if let Some(messages) = one["messages"].as_array() {
        let mut talk = new(BroughtFrom::File, id, title, time(&one["created_at"]));
        for msg in messages {
            if let Some(role) = msg["role"].as_str() {
                add(
                    &mut talk,
                    role,
                    text(&msg["content"]),
                    time(&msg["timestamp"]),
                );
            }
        }
        return Some(talk);
    }
    None
}

fn local(one: &Value, session: &mut Option<OldTalk>, each: &mut impl FnMut(OldTalk)) -> bool {
    let kind = one["type"].as_str().unwrap_or_default();
    let at = time(&one["timestamp"]);
    let data = &one["payload"];
    let (source, id) = if kind == "session_meta" {
        (BroughtFrom::Codex, data["id"].as_str())
    } else if kind == "response_item" && data["type"] == "message" {
        let Some(talk) = session.as_mut().filter(|t| t.source == BroughtFrom::Codex) else {
            return false;
        };
        let role = data["role"].as_str().unwrap_or_default();
        let words = text(&data["content"]);
        if !words.starts_with("<environment_context>")
            && !words.starts_with("# AGENTS.md instructions")
        {
            add(talk, role, words, at);
        }
        return true;
    } else if matches!(kind, "user" | "assistant")
        && one["isSidechain"] != true
        && one["isMeta"] != true
    {
        (BroughtFrom::ClaudeCode, one["sessionId"].as_str())
    } else {
        return false;
    };
    let Some(id) = id.filter(|id| !id.is_empty()) else {
        return false;
    };
    if session
        .as_ref()
        .is_none_or(|talk| talk.their_id != id || talk.source != source)
    {
        if let Some(old) = session.take().filter(|talk| !talk.said.is_empty()) {
            each(old);
        }
        *session = Some(new(source, Some(id), None, at));
    }
    if let Some(talk) = session
        && source == BroughtFrom::ClaudeCode
    {
        add(talk, kind, text(&one["message"]["content"]), at);
    }
    true
}

pub fn paste(words: &str) -> Result<OldTalk, &'static str> {
    if words.trim().is_empty() || words.contains('\0') {
        return Err(UNKNOWN);
    }
    let mut talk = new(BroughtFrom::File, None, None, None);
    let mut role = "user";
    let mut part = String::new();
    for line in words.split_inclusive('\n') {
        if let Some((speaker, rest)) = line.split_once(':')
            && let Some(found) = match speaker.trim().to_ascii_lowercase().as_str() {
                "user" | "you" | "human" => Some("user"),
                "assistant" | "claude" | "chatgpt" | "gemini" | "codex" => Some("assistant"),
                _ => None,
            }
        {
            add(&mut talk, role, std::mem::take(&mut part), None);
            role = found;
            part.push_str(rest.strip_prefix(' ').unwrap_or(rest));
        } else {
            part.push_str(line);
        }
    }
    add(&mut talk, role, part, None);
    if talk.said.is_empty() {
        return Err(UNKNOWN);
    }
    Ok(talk)
}
