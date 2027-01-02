//! Only a reading or our own explanation leaves here. In particular, a program's
//! error, the rest of its answer and errors from reading JSON can name the owner.

use std::io::Write;
use std::sync::atomic::AtomicBool;

use jiff::{Timestamp, civil::DateTime, tz::TimeZone};
use nonlinear_core::{
    Account, AiProgram, Allowance, AllowanceHolds, AllowanceLeft, ForModels, Limit, Ms,
    NotKnownWhy, is_a_models_name,
};
use nonlinear_wire::SignedIn;
use serde_json::Value;

use super::{NoAnswer, Places, Stdio, ask_until, is_own_folder, name_of, signed_in, starts};

const FIVE: u32 = 300;
const WEEK: u32 = 10_080;

pub(crate) fn unknown(why: NotKnownWhy) -> Allowance {
    Allowance {
        name: "Plan".into(),
        models: ForModels::All,
        left: AllowanceLeft::NotKnown(why),
        window: None,
        starts_anew: None,
        holds: AllowanceHolds::Together,
        costs_money: false,
        runs_out: None,
    }
}

pub(crate) fn ask(
    places: &Places,
    account: &Account,
    now: Ms,
    stop: &AtomicBool,
) -> Vec<Allowance> {
    let program = account.program;
    let name = name_of(program);
    let failed = |why: String| vec![unknown(NotKnownWhy::NoAnswer(why))];
    let Some(path) = places.find(program.facts().command) else {
        return failed(format!("Install {name} to check this plan."));
    };
    let folder = places.folder_of(account);
    if folder.as_ref().is_some_and(|path| !is_own_folder(path)) {
        return failed("Restore the account folder to check this plan.".into());
    }
    let sign_in = || failed(format!("Sign in to {name} with your plan."));
    if matches!(program, AiProgram::Claude | AiProgram::Codex) {
        match signed_in(places, account, &path, stop) {
            SignedIn::Plan => (),
            SignedIn::PaidKey => return vec![unknown(NotKnownWhy::PaidKey)],
            _ => return sign_in(),
        }
    }
    let Some(words) = program.facts().usage else {
        return vec![unknown(NotKnownWhy::NotTold)];
    };
    let command = starts(places, &path, words, program, folder.as_deref());
    let mut stage = 0;
    let input = if program == AiProgram::Codex {
        Stdio::piped()
    } else {
        Stdio::null()
    };
    let mut took_turn = false;
    let said = ask_until(command, places.patience, stop, input, |child, bytes| {
        if used_model(bytes) {
            took_turn = true;
            return Ok(true);
        }
        if program != AiProgram::Codex {
            return Ok(false);
        }
        // The app server stays open. It takes requests only after initialization.
        let question = match stage {
            0 => concat!(
                r#"{"id":1,"method":"initialize","params":{"clientInfo":{"name":"nonlinear","version":"1"}}}"#,
                "\n"
            ),
            1 if reply(bytes, 1).is_some_and(|one| !one["error"].is_null()) => return Ok(true),
            1 if reply(bytes, 1).is_some() => concat!(
                r#"{"method":"initialized"}"#,
                "\n",
                r#"{"id":2,"method":"account/rateLimits/read"}"#,
                "\n"
            ),
            _ => return Ok(reply(bytes, 2).is_some()),
        };
        child
            .stdin
            .as_mut()
            .ok_or(NoAnswer::Silent)?
            .write_all(question.as_bytes())
            .map_err(|_| NoAnswer::Silent)?;
        stage += 1;
        Ok(false)
    });
    let Ok(said) = said else {
        return failed(format!(
            "{name} didn't answer in time. Check usage in {name}."
        ));
    };
    if took_turn {
        return vec![unknown(NotKnownWhy::UsedModel)];
    }
    let busy = || {
        failed(format!(
            "{name} isn’t accepting more usage checks right now. Try again in a few minutes."
        ))
    };
    if said.code != Some(0) {
        if too_many(&said.out) || too_many(&said.err) {
            return busy();
        }
        // The sign-in can have ended, and an old version may not know the question.
        return failed(format!(
            "{name} didn't say how much is left. Check that it's up to date and that you're signed in."
        ));
    }
    let answer = match program {
        AiProgram::Claude => claude(&said.out, now),
        AiProgram::Codex => {
            let Some(one) = reply(said.out.as_bytes(), 2) else {
                return sign_in();
            };
            if too_many(&one["error"].to_string()) {
                return busy();
            }
            if !one["error"].is_null() {
                return sign_in();
            }
            codex(&one["result"])
        }
        AiProgram::Antigravity => serde_json::from_str(&said.out)
            .ok()
            .and_then(|one| antigravity(&one)),
        _ => None,
    };
    let mut kept: Vec<Allowance> = Vec::new();
    for mut one in answer.unwrap_or_default() {
        if one.name.len() > 100 {
            one = odd(program, None);
        }
        // One name can have only one reading at this time. Never pick a number
        // from two conflicting rows, or lose the other windows with them.
        if let Some(old) = kept.iter_mut().find(|old| old.name == one.name) {
            old.left = odd(program, None).left;
        } else {
            kept.push(one);
        }
    }
    if kept.is_empty() {
        kept.push(odd(program, None));
    }
    kept
}

/// The company itself refuses, because it was asked too often. Only looked for in what went wrong.
fn too_many(said: &str) -> bool {
    let said = said.to_lowercase();
    [
        "too many requests",
        "rate limited",
        "rate_limit_error",
        "status 429",
        "429 too many",
    ]
    .iter()
    .any(|words| said.contains(words))
}

fn odd(program: AiProgram, title: Option<&str>) -> Allowance {
    let name = name_of(program);
    let mut one = unknown(NotKnownWhy::NoAnswer(format!(
        "Nonlinear couldn't read the response from {name}. Check usage in {name}."
    )));
    if let Some(title) = title.and_then(label) {
        one.name = title.into();
    }
    one
}

fn messages(bytes: &[u8]) -> impl Iterator<Item = Value> + '_ {
    bytes
        .split(|b| *b == b'\n')
        .filter_map(|line| serde_json::from_slice(line).ok())
}

fn used_model(bytes: &[u8]) -> bool {
    // A long line can arrive in many pieces. Wait for a whole object.
    if !bytes.trim_ascii_end().ends_with(b"}") && !bytes.contains(&b'\n') {
        return false;
    }
    let turn = |one: Value| {
        one["num_turns"].as_u64().is_some_and(|n| n > 0)
            || ["input_tokens", "output_tokens"].iter().any(|key| {
                [&one["usage"], &one["message"]["usage"]]
                    .iter()
                    .any(|usage| usage[key].as_u64().is_some_and(|n| n > 0))
            })
    };
    match serde_json::from_slice(bytes) {
        Ok(one) => turn(one),
        Err(_) => messages(bytes).any(turn),
    }
}

fn reply(bytes: &[u8], id: u32) -> Option<Value> {
    messages(bytes).find(|one| one["id"] == id && one.get("method").is_none())
}

// Only a label in a limit field can be kept. Never use a whole message, a path,
// an address, or a long run of digits like the number of an account.
fn label(name: &str) -> Option<&str> {
    let safe = !name.trim().is_empty()
        && name.len() <= 64
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b" .,-_()+&".contains(&b))
        && !name
            .split(|c: char| !c.is_ascii_digit())
            .any(|n| n.len() >= 7)
        // No name has such a long word, but a key does.
        && name.split(' ').all(|word| word.len() <= 32);
    safe.then_some(name)
}

fn window_name(window: Option<u32>) -> String {
    match window {
        Some(FIVE) => "5 hours".into(),
        Some(WEEK) => "This week".into(),
        Some(n) if n % 1440 == 0 => format!("{} days", n / 1440),
        Some(n) if n % 60 == 0 => format!("{} hours", n / 60),
        Some(n) => format!("{n} minutes"),
        None => "Plan".into(),
    }
}

fn percent(
    name: String,
    used: f64,
    window: Option<u32>,
    full_again: Option<Ms>,
) -> Option<Allowance> {
    if !used.is_finite() || used < 0.0 || window == Some(0) {
        return None;
    }
    Some(
        Limit {
            name,
            used,
            window,
            full_again,
        }
        .into(),
    )
}

fn credits(left: AllowanceLeft) -> Allowance {
    Allowance {
        name: "Paid credits".into(),
        models: ForModels::All,
        left,
        window: None,
        starts_anew: None,
        holds: AllowanceHolds::After,
        costs_money: true,
        runs_out: None,
    }
}

fn time(text: &str) -> Option<Ms> {
    Some(text.parse::<Timestamp>().ok()?.as_millisecond())
}

// The year isn't printed. Only a date in the coming window can be the answer.
// A repeated hour when summer time ends could be either one, so don't pick one.
fn claude_reset(text: &str, now: Ms) -> Result<Option<Ms>, ()> {
    if let Some(at) = time(text) {
        return Ok(Some(at));
    }
    let (date, zone) = text
        .strip_suffix(')')
        .and_then(|s| s.rsplit_once(" ("))
        .ok_or(())?;
    let zone = TimeZone::get(zone).map_err(|_| ())?;
    let today = zone
        .to_datetime(Timestamp::from_millisecond(now).map_err(|_| ())?)
        .date();
    let clock = if date.contains(':') {
        "%I:%M%p"
    } else {
        "%I%p"
    };
    let dated = date.contains(',');
    let form = if dated {
        format!("%Y %b %d, {clock}")
    } else {
        format!("%F {clock}")
    };
    let year = today.year();
    let candidates = if dated {
        vec![
            (year - 1).to_string(),
            year.to_string(),
            (year + 1).to_string(),
        ]
    } else {
        vec![
            today.to_string(),
            today.tomorrow().map_err(|_| ())?.to_string(),
        ]
    };
    for prefix in candidates {
        let Ok(local) = DateTime::strptime(&form, format!("{prefix} {date}")) else {
            continue;
        };
        let at = zone.to_ambiguous_timestamp(local);
        let latest = at.later().map_err(|_| ())?.as_millisecond();
        if latest >= now - 60_000 && latest <= now + 32 * 86_400_000 {
            return Ok(at.unambiguous().ok().map(|t| t.as_millisecond()));
        }
    }
    Err(())
}

// Claude's /usage is text for people. Read complete rows only. In particular a
// percentage in another sentence might mean what is left instead of what was used.
fn claude(out: &str, now: Ms) -> Option<Vec<Allowance>> {
    let mut result = None;
    for line in out.lines().filter(|s| !s.trim().is_empty()) {
        let one: Value = serde_json::from_str(line).ok()?;
        if one["type"] == "result" && result.replace(one).is_some() {
            return None;
        }
    }
    let result = result?;
    if result["num_turns"] != 0 || result["is_error"] == true {
        return None;
    }
    let mut all = Vec::new();
    let mut lines = result["result"]
        .as_str()?
        .lines()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .peekable();
    while let Some(line) = lines.next() {
        let (title, amount) = match line.split_once(": ") {
            Some(pair) => pair,
            None => (
                line,
                lines
                    .next_if(|s| !s.contains(": ") && (s.contains('%') || s.starts_with('$')))
                    .unwrap_or_default(),
            ),
        };
        let (used, reset) = match amount
            .split_once(" · resets ")
            .or_else(|| amount.split_once(" · Resets "))
        {
            Some((used, at)) => (used, Some(at)),
            None => (
                amount,
                lines.next_if(|s| s.starts_with("Resets ")).map(|s| &s[7..]),
            ),
        };
        all.push(
            claude_row(title, used, reset, now).unwrap_or_else(|| odd(AiProgram::Claude, None)),
        );
    }
    Some(all)
}

fn claude_row(title: &str, amount: &str, reset: Option<&str>, now: Ms) -> Option<Allowance> {
    let reset = reset.map_or(Ok(None), |at| claude_reset(at, now));
    if title == "Paid credits" || title == "Usage credits" {
        let amount = amount.strip_suffix(" left")?.strip_prefix('$')?;
        let (dollars, fraction) = amount.split_once('.').unwrap_or((amount, ""));
        if fraction.len() > 6 || !fraction.bytes().all(|n| n.is_ascii_digit()) {
            return None;
        }
        let left: u64 = format!("{dollars}{fraction:0<6}").parse().ok()?;
        if left > 1 << 53 {
            return None;
        }
        let mut one = credits(AllowanceLeft::Money { left, of: None });
        one.starts_anew = reset.ok()?;
        return Some(one);
    }
    let used = amount
        .trim_start_matches(['█', '▏', '▎', '▍', '▌', '▋', '▊', '▉', '░', ' '])
        .strip_suffix("% used")
        .and_then(|n| n.parse().ok());
    let (name, window, models) = match title {
        "Current session" | "5 hours" => ("5 hours".into(), Some(FIVE), ForModels::All),
        "Current week" | "Current week (all models)" | "This week, all models" => {
            ("This week, all models".into(), Some(WEEK), ForModels::All)
        }
        _ if title.starts_with("Current week (") => {
            let model = title.strip_prefix("Current week (")?.strip_suffix(')')?;
            let model = label(model.strip_suffix(" only").unwrap_or(model))?;
            if !is_a_models_name(model) {
                return None;
            }
            (
                format!("This week, {model}"),
                Some(WEEK),
                ForModels::Named(vec![model.into()]),
            )
        }
        "Extra usage" => ("Extra usage".into(), None, ForModels::All),
        // Only a complete usage row identifies a new label. Other text can
        // be about the account itself.
        _ => return percent(label(title)?.into(), used?, None, reset.ok()?),
    };
    let mut one = match (used, reset) {
        (Some(used), Ok(reset)) => percent(name, used, window, reset)?,
        _ => odd(AiProgram::Claude, Some(&name)),
    };
    one.models = models;
    if title == "Extra usage" {
        one.holds = AllowanceHolds::After;
        one.costs_money = true;
    }
    Some(one)
}

// account/rateLimits/read: rateLimits repeats the default bucket of the map.
fn codex(result: &Value) -> Option<Vec<Allowance>> {
    let mut all = Vec::new();
    let mut balance = None;
    let mut read_credits = |info: &Value| {
        if info.is_null()
            || (info["balance"].is_null()
                && (info["hasCredits"] == false || info["unlimited"] == true))
        {
            return;
        }
        let left = match &info["balance"] {
            Value::String(n) => n.parse::<f64>().ok(),
            n => n.as_f64(),
        };
        let left = left.filter(|n| n.is_finite() && *n >= 0.0);
        // A repeated balance counts once. A disagreement concerns only the credits.
        balance = Some(if balance.is_some_and(|old| old != left) {
            None
        } else {
            left
        });
    };
    let single = &result["rateLimits"];
    let mut bucket = |id: &str, group: &Value| {
        read_credits(&group["credits"]);
        if group["primary"].is_null() && group["secondary"].is_null() && group["credits"].is_null()
        {
            all.push(odd(AiProgram::Codex, group["limitName"].as_str()));
        }
        for side in ["primary", "secondary"] {
            let item = &group[side];
            if !item.is_null() {
                all.push(codex_window(id, group, item).unwrap_or_else(|| {
                    odd(AiProgram::Codex, group["limitName"].as_str().or(Some(id)))
                }));
            }
        }
    };
    if result["rateLimitsByLimitId"].is_null() {
        bucket(single["limitId"].as_str().unwrap_or("codex"), single);
    } else {
        for (id, group) in result["rateLimitsByLimitId"].as_object()? {
            bucket(id, group);
        }
        read_credits(&single["credits"]);
    }
    if let Some(amount) = balance {
        let left = amount.map_or_else(|| odd(AiProgram::Codex, None).left, AllowanceLeft::Credits);
        all.push(credits(left));
    }
    Some(all)
}

pub(crate) fn codex_window(id: &str, group: &Value, item: &Value) -> Option<Allowance> {
    let name = match &group["limitName"] {
        Value::Null if id == "codex" => None,
        Value::Null => Some(label(id)?),
        other => Some(label(other.as_str()?)?),
    };
    let specific = match &group["model"] {
        Value::Null => None,
        model => Some(label(model.as_str()?)?),
    };
    let window = match &item["windowDurationMins"] {
        Value::Null => None,
        n => Some(u32::try_from(n.as_u64()?).ok()?),
    };
    let mut title = window_name(window);
    if let Some(name) = name.or(specific) {
        title = if window.is_some() {
            format!("{name}, {title}")
        } else {
            name.into()
        };
    }
    let reading = || {
        let reset = match &item["resetsAt"] {
            Value::Null => None,
            n => Some(Timestamp::from_second(n.as_i64()?).ok()?.as_millisecond()),
        };
        percent(title.clone(), item["usedPercent"].as_f64()?, window, reset)
    };
    let mut one = reading().unwrap_or_else(|| odd(AiProgram::Codex, Some(&title)));
    if let Some(model) = specific {
        if !is_a_models_name(model) {
            return None;
        }
        one.models = ForModels::Named(vec![model.into()]);
    }
    Some(one)
}

// agy usage --json reports the fraction LEFT, separately for each model group.
fn antigravity(result: &Value) -> Option<Vec<Allowance>> {
    let mut all = Vec::new();
    for group in result["groups"].as_array()? {
        let Some(name) = group["name"].as_str().and_then(label) else {
            all.push(odd(AiProgram::Antigravity, None));
            continue;
        };
        let models = match name {
            "Gemini" | "Gemini Models" => ForModels::Families(vec!["Gemini".into()]),
            "Anthropic and OpenAI"
            | "Claude and OpenAI"
            | "Claude and GPT models"
            | "Claude & GPT Models" => {
                ForModels::Families(vec!["Anthropic".into(), "OpenAI".into()])
            }
            _ => ForModels::All,
        };
        let items = match &group["buckets"] {
            Value::Null => std::slice::from_ref(group),
            Value::Array(items) if !items.is_empty() => items.as_slice(),
            _ => {
                all.push(odd(AiProgram::Antigravity, Some(name)));
                continue;
            }
        };
        for item in items {
            let mut one = antigravity_window(name, item)
                .unwrap_or_else(|| odd(AiProgram::Antigravity, Some(name)));
            one.models = models.clone();
            all.push(one);
        }
    }
    Some(all)
}

fn antigravity_window(name: &str, item: &Value) -> Option<Allowance> {
    let window = match &item["window"] {
        Value::Null => None,
        w => match w.as_str()? {
            "5h" | "5 hours" => Some(FIVE),
            "weekly" | "7d" | "week" => Some(WEEK),
            _ => None,
        },
    };
    let title = if window.is_some() {
        format!("{name}, {}", window_name(window))
    } else if let Some(bucket) = item.get("name").filter(|v| !v.is_null()) {
        let title = label(bucket.as_str()?)?;
        if title == name {
            name.into()
        } else {
            format!("{name}, {title}")
        }
    } else if let Some(other) = item["window"].as_str() {
        format!("{name}, {}", label(other)?)
    } else {
        name.into()
    };
    let reading = || {
        let reset = match &item["reset_time"] {
            Value::Null => None,
            at => Some(time(at.as_str()?)?),
        };
        let left = item["remaining_fraction"].as_f64()?;
        if !(0.0..=1.0).contains(&left) {
            return None;
        }
        Some(Allowance {
            name: title.clone(),
            models: ForModels::All,
            left: AllowanceLeft::Percent(left * 100.0),
            starts_anew: reset,
            window,
            holds: AllowanceHolds::Together,
            costs_money: false,
            runs_out: None,
        })
    };
    Some(reading().unwrap_or_else(|| odd(AiProgram::Antigravity, Some(&title))))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reset_times_use_the_clock_where_the_program_is() {
        let reading = |now: &str, reset: &str| {
            let out = json!({"type":"result", "num_turns":0,
                "result":format!("Current week (Sonnet only): 15% used\nResets {reset}")});
            let rows = claude(&out.to_string(), time(now)?)?;
            let row = rows.first()?;
            assert!(row.models.covers("Sonnet", "", false));
            assert_eq!(row.left, AllowanceLeft::Percent(85.0));
            Some(row.starts_anew)
        };
        assert_eq!(
            reading("2026-01-01T19:00:00Z", "4pm (America/New_York)"),
            Some(time("2026-01-01T21:00:00Z"))
        );
        assert_eq!(
            reading("2026-01-01T23:30:00Z", "1:15am (UTC)"),
            Some(time("2026-01-02T01:15:00Z"))
        );
        assert_eq!(
            reading("2026-01-01T00:00:00Z", "Dec 31, 11:59pm (UTC)"),
            Some(time("2025-12-31T23:59:00Z"))
        );
        assert_eq!(
            reading("2026-11-01T04:00:00Z", "Nov 1, 1:30am (America/New_York)"),
            Some(None)
        );
    }
}
