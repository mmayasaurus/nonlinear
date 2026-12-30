//! Only a reading or our own explanation leaves here. In particular, a program's
//! error, the rest of its answer and errors from reading JSON can name the owner.

use std::io::Write;
use std::sync::atomic::AtomicBool;
use std::time::{Duration, Instant};

use jiff::{Timestamp, civil::DateTime, tz::TimeZone};
use nonlinear_core::{
    Account, AiProgram, Allowance, AllowanceHolds, AllowanceLeft, ForModels, Limit, Ms,
    NotKnownWhy, is_a_models_name,
};
use nonlinear_wire::SignedIn;
use serde_json::Value;

use super::{
    NoAnswer, Places, Stdio, ask_until, command_of, is_own_folder, name_of, signed_in, starts,
};

const FIVE: u32 = 300;
const WEEK: u32 = 10_080;
const WAIT: Duration = Duration::from_secs(5);

pub(crate) fn unknown(why: NotKnownWhy) -> Vec<Allowance> {
    vec![Allowance {
        name: "Plan".into(),
        models: ForModels::All,
        left: AllowanceLeft::NotKnown(why),
        window: None,
        starts_anew: None,
        holds: AllowanceHolds::Together,
        costs_money: false,
        runs_out: None,
    }]
}

pub(crate) fn ask(
    places: &Places,
    account: &Account,
    now: Ms,
    stop: &AtomicBool,
) -> Vec<Allowance> {
    let program = account.program;
    let name = name_of(program);
    let failed = |why: String| unknown(NotKnownWhy::NoAnswer(why));
    let Some(path) = places.find(command_of(program).0) else {
        return failed(format!("Install {name}, then ask again."));
    };
    let folder = places.folder_of(account);
    if folder.as_ref().is_some_and(|path| !is_own_folder(path)) {
        return failed("Put the account folder back and ask again.".into());
    }
    let since = Instant::now();
    // Only Claude's command could turn into a prompt. Never send it on a paid key.
    let words: &[&str] = match program {
        AiProgram::Claude => {
            match signed_in(places, account, &path, stop) {
                SignedIn::Plan => (),
                SignedIn::PaidKey => return unknown(NotKnownWhy::PaidKey),
                _ => return failed("Sign in to Claude with your plan, then ask again.".into()),
            }
            &[
                "-p",
                "/usage",
                "--output-format",
                "stream-json",
                "--verbose",
                "--no-session-persistence",
            ]
        }
        AiProgram::Codex => &["app-server"],
        AiProgram::Antigravity => &["usage", "--json"],
    };
    let command = starts(places, &path, words, program, folder.as_deref());
    let mut stage = 0;
    let input = if program == AiProgram::Codex {
        Stdio::piped()
    } else {
        Stdio::null()
    };
    let said = ask_until(
        command,
        WAIT.saturating_sub(since.elapsed()),
        stop,
        input,
        |child, bytes| {
            if used_model(bytes) {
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
        },
    );
    let Ok(said) = said else {
        return failed(format!(
            "{name} didn't answer in time. Ask again in a few minutes."
        ));
    };
    if used_model(said.out.as_bytes()) {
        return unknown(NotKnownWhy::UsedModel);
    }
    if said.code != Some(0) {
        return failed(format!(
            "Check that you're signed in to {name}, then ask again."
        ));
    }
    let answer = match program {
        AiProgram::Claude => claude(&said.out, now),
        AiProgram::Codex => reply(said.out.as_bytes(), 2).and_then(|one| codex(&one["result"])),
        AiProgram::Antigravity => serde_json::from_str(&said.out)
            .ok()
            .and_then(|one| antigravity(&one)),
    };
    match answer {
        Some(all)
            if !all.is_empty()
                && all.len() <= 64
                && all.iter().enumerate().all(|(i, one)| {
                    one.name.len() <= 100 && !all[..i].iter().any(|other| other.name == one.name)
                }) =>
        {
            all
        }
        _ => failed(format!(
            "{name} answered in a way Nonlinear doesn't know yet. Check usage in {name}."
        )),
    }
}

fn messages(bytes: &[u8]) -> impl Iterator<Item = Value> + '_ {
    bytes
        .split(|b| *b == b'\n')
        .filter_map(|line| serde_json::from_slice(line).ok())
}

fn used_model(bytes: &[u8]) -> bool {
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
            .any(|n| n.len() >= 7);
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
fn claude_reset(text: &str, now: Ms) -> Option<Ms> {
    if let Some(at) = time(text) {
        return Some(at);
    }
    let (date, zone) = text.strip_suffix(')')?.rsplit_once(" (")?;
    let zone = TimeZone::get(zone).ok()?;
    let year = Timestamp::from_millisecond(now)
        .ok()?
        .to_zoned_datetime(zone.clone())
        .year();
    let form = if date.contains(':') {
        "%Y %b %d, %I:%M%p"
    } else {
        "%Y %b %d, %I%p"
    };
    [year, year + 1].into_iter().find_map(|y| {
        let local = DateTime::strptime(form, format!("{y} {date}")).ok()?;
        let at = zone
            .to_ambiguous_timestamp(local)
            .unambiguous()
            .ok()?
            .as_millisecond();
        (at >= now - 60_000 && at <= now + 32 * 86_400_000).then_some(at)
    })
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
            None => (line, lines.next()?),
        };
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
            all.push(credits(AllowanceLeft::Money { left, of: None }));
            continue;
        }
        let (used, reset) = match amount
            .split_once(" · resets ")
            .or_else(|| amount.split_once(" · Resets "))
        {
            Some((used, at)) => (used, Some(claude_reset(at, now)?)),
            None => (
                amount,
                lines
                    .next_if(|s| s.starts_with("Resets "))
                    .map(|s| claude_reset(&s[7..], now).ok_or(()))
                    .transpose()
                    .ok()?,
            ),
        };
        let used = used
            .trim_start_matches(['█', '▏', '▎', '▍', '▌', '▋', '▊', '▉', '░', ' '])
            .strip_suffix("% used")?
            .parse()
            .ok()?;
        let (name, window, models) = match title {
            "Current session" | "5 hours" => ("5 hours".into(), Some(FIVE), ForModels::All),
            "Current week" | "Current week (all models)" | "This week, all models" => {
                ("This week, all models".into(), Some(WEEK), ForModels::All)
            }
            _ if title.starts_with("Current week (") => {
                let model = label(title.strip_prefix("Current week (")?.strip_suffix(')')?)?;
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
            _ => (label(title)?.to_owned(), None, ForModels::All),
        };
        let mut one = percent(name, used, window, reset)?;
        one.models = models;
        if title == "Extra usage" {
            one.holds = AllowanceHolds::After;
            one.costs_money = true;
        }
        all.push(one);
    }
    Some(all)
}

// account/rateLimits/read: rateLimits repeats the default bucket of the map.
fn codex(result: &Value) -> Option<Vec<Allowance>> {
    let mut all = Vec::new();
    let mut balance = None;
    let mut read_credits = |info: &Value| {
        if !info.is_null() {
            let left = match &info["balance"] {
                Value::String(n) => n.parse::<f64>().ok()?,
                Value::Number(n) => n.as_f64()?,
                Value::Null if info["hasCredits"] == false && info["unlimited"] == false => 0.0,
                Value::Null if info["unlimited"] == true => return Some(()),
                _ => return None,
            };
            if !left.is_finite() || left < 0.0 || balance.is_some_and(|n| n != left) {
                return None;
            }
            balance = Some(left);
        }
        Some(())
    };
    let single = &result["rateLimits"];
    read_credits(&single["credits"])?;
    let mut bucket = |id: &str, group: &Value| {
        if group["primary"].is_null() && group["secondary"].is_null() && group["credits"].is_null()
        {
            return None;
        }
        let name = match &group["limitName"] {
            Value::Null if id == "codex" => None,
            Value::Null => Some(label(id)?),
            other => Some(label(other.as_str()?)?),
        };
        let specific = match &group["model"] {
            Value::Null => None,
            model => Some(label(model.as_str()?)?),
        };
        for side in ["primary", "secondary"] {
            let item = &group[side];
            if item.is_null() {
                continue;
            }
            let window = match &item["windowDurationMins"] {
                Value::Null => None,
                n => Some(u32::try_from(n.as_u64()?).ok()?),
            };
            let reset = match &item["resetsAt"] {
                Value::Null => None,
                n => Some(Timestamp::from_second(n.as_i64()?).ok()?.as_millisecond()),
            };
            let mut title = window_name(window);
            if let Some(name) = name.or(specific) {
                title = if window.is_some() {
                    format!("{name}, {title}")
                } else {
                    name.into()
                };
            }
            let mut one = percent(title, item["usedPercent"].as_f64()?, window, reset)?;
            if let Some(model) = specific {
                if !is_a_models_name(model) {
                    return None;
                }
                one.models = ForModels::Named(vec![model.into()]);
            }
            all.push(one);
        }
        read_credits(&group["credits"])
    };
    if result["rateLimitsByLimitId"].is_null() {
        bucket(single["limitId"].as_str().unwrap_or("codex"), single)?;
    } else {
        for (id, group) in result["rateLimitsByLimitId"].as_object()? {
            bucket(id, group)?;
        }
    }
    if let Some(n) = balance {
        all.push(credits(AllowanceLeft::Credits(n)));
    }
    Some(all)
}

// agy usage --json reports the fraction LEFT, separately for each model group.
fn antigravity(result: &Value) -> Option<Vec<Allowance>> {
    let mut all = Vec::new();
    for group in result["groups"].as_array()? {
        let name = label(group["name"].as_str()?)?;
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
        let items = match group.get("buckets") {
            Some(buckets) => buckets.as_array()?.as_slice(),
            None => std::slice::from_ref(group),
        };
        if items.is_empty() {
            return None;
        }
        for item in items {
            let window = match &item["window"] {
                Value::Null => None,
                w => match w.as_str()? {
                    "5h" | "5 hours" => Some(FIVE),
                    "weekly" | "7d" | "week" => Some(WEEK),
                    _ => None,
                },
            };
            let reset = match &item["reset_time"] {
                Value::Null => None,
                at => Some(time(at.as_str()?)?),
            };
            let left = item["remaining_fraction"].as_f64()?;
            if !(0.0..=1.0).contains(&left) {
                return None;
            }
            let title = if window.is_some() {
                format!("{name}, {}", window_name(window))
            } else if let Some(bucket) = item.get("name") {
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
            all.push(Allowance {
                name: title,
                models: models.clone(),
                left: AllowanceLeft::Percent(left * 100.0),
                starts_anew: reset,
                window,
                holds: AllowanceHolds::Together,
                costs_money: false,
                runs_out: None,
            });
        }
    }
    Some(all)
}
