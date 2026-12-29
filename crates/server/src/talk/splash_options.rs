//! The options of `splash serve` that were looked at, from `docs/server.md` and
//! `server/serve_options.py` of Splash 1.9.1. Any other can be used as well: it says "Not
//! looked at yet", and the Mac's own yes shows the whole line.
//!
//! What opens something isn't taken in the free line. It has a switch of its own, so the page
//! always shows what is open.

use std::net::Ipv4Addr;

use nonlinear_wire::{ChatSetting, ChatStep, MORE, Tuning, is_hidden, is_invisible};
use serde_json::Value;
use unicode_normalization::char::is_combining_mark;

use super::engine::Opens;

pub(super) const INTERNET: &str = "internet";
pub(super) const PAGE: &str = "page";
pub(super) const PORT: &str = "port";
pub(super) const HOST: &str = "host";
pub(super) const ALLOWED_HOST: &str = "allowed_host";
pub(super) const ALLOWED_ORIGIN: &str = "allowed_origin";
pub(super) const AT_ONCE: &str = "--max-concurrent-requests";
/// How many requests Splash takes at once if nobody says.
pub(super) const USUAL_AT_ONCE: u32 = 4;

/// What the value of an option can be.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Takes {
    Nothing,
    /// One of these. The first one is what Splash takes by itself.
    One(&'static [&'static str]),
    /// Such as `28G`, or one of these words.
    Size(&'static [&'static str]),
    /// Such as `48K`, or `auto`.
    Tokens,
    /// Such as `90s` or `30m`, or `off`.
    Time,
    /// A number from here to there, or one of these words.
    Number(f64, f64, &'static [&'static str]),
    Text,
}

/// What becomes of an option that the owner writes in the free line.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Rule {
    /// It changes how the model runs, and lets nobody in or out.
    Fine(Takes),
    /// It works, and needs the Mac's own yes. Behind the name of the model.
    Opens(&'static str),
    /// Why not here, and where instead.
    NotHere(&'static str),
}

use Rule::{Fine, NotHere, Opens as Yes};
use Takes::{Nothing, Number, One, Size, Text, Time, Tokens};

const READS: &str = "may read a file or folder that you name in its options";
const SWITCH: &str = "It has a switch of its own on this page. Use that one.";

const OPTIONS: [(&str, Rule); 56] = [
    ("--activations", Fine(One(&["auto", "bf16"]))),
    ("--allow-idle-sleep", Fine(Nothing)),
    ("--allowed-host", NotHere(SWITCH)),
    ("--allowed-origin", NotHere(SWITCH)),
    ("--announce-served-name", Fine(Nothing)),
    (
        "--api-key",
        NotHere("Nonlinear makes a new key at each start, because it needs to get in itself."),
    ),
    (
        "--cache-dir",
        Yes("may write to a folder that you name in its options"),
    ),
    ("--cache-history-spacing", Fine(Tokens)),
    ("--cached-states", Fine(One(&["int8", "exact"]))),
    ("--chat-template-file", Yes(READS)),
    ("--decode-gap", Fine(Number(1.0, 30_000.0, &[]))),
    ("--decode-share", Fine(Number(0.0, f64::MAX, &[]))),
    ("--default-reasoning-effort", Fine(One(EFFORTS))),
    ("--disable-ane", Fine(Nothing)),
    (
        "--draft-model",
        NotHere("Choose the model that makes it quicker on this page."),
    ),
    ("--draft-revision", Fine(Text)),
    ("--expert-file-cache", Fine(One(&["off", "on"]))),
    ("--expert-memory", Fine(Size(&["auto", "off"]))),
    ("--gpu-share", Fine(Number(50.0, 100.0, &[]))),
    ("--host", NotHere(SWITCH)),
    ("--idle-release", Fine(Time)),
    (
        "--kv-format",
        Fine(One(&["int8", "bf16", "nvfp4", "q4_gs32_zpf16"])),
    ),
    ("--language-only", Fine(Nothing)),
    ("--loop-adapter", Yes(READS)),
    ("--lora", Yes(READS)),
    ("--max-cache-disk", Fine(Size(&["auto"]))),
    ("--max-cache-disk-writes", Fine(Size(&[]))),
    (AT_ONCE, Fine(Number(1.0, 64.0, &[]))),
    ("--max-context", Fine(Tokens)),
    ("--max-image-pixels", Fine(Number(1.0, f64::MAX, &[]))),
    ("--max-memory", Fine(Size(&["auto"]))),
    ("--max-request-size", Fine(Size(&[]))),
    ("--mmproj", Yes(READS)),
    ("--model", NotHere("This is the model that you added.")),
    ("--model-dir", NotHere("This is the model that you added.")),
    ("--no-webui", NotHere(SWITCH)),
    ("--offline", NotHere(SWITCH)),
    (
        "--persistent-cache",
        Yes("may keep what it read in chats on the disk after it ends"),
    ),
    ("--ple-file-cache", Fine(One(&["auto", "on", "off"]))),
    ("--ple-memory", Fine(Size(&["auto", "off"]))),
    ("--port", NotHere(SWITCH)),
    ("--queue-size", Fine(Number(1.0, f64::MAX, &["auto"]))),
    ("--reasoning-effort", Fine(One(EFFORTS))),
    ("--recalibrate-ane", Fine(Nothing)),
    ("--request-timeout", Fine(Time)),
    ("--revision", Fine(Text)),
    ("--sampling-default", Fine(Text)),
    ("--served-model-name", Fine(Text)),
    ("--shutdown-timeout", Fine(Time)),
    ("--sparse-kv-memory", Fine(Size(&["auto"]))),
    ("--state-format", Fine(One(&["fp32", "bf16"]))),
    ("--strict-thinking", Fine(One(&["off", "auto", "on"]))),
    ("--thinking-end-text", Fine(Text)),
    ("--thinking-token-budget", Fine(Number(0.0, f64::MAX, &[]))),
    ("--verify-rows", Fine(One(&["auto", "all"]))),
    ("--weights", Fine(One(&["original", "auto"]))),
];

pub(super) const EFFORTS: &[&str] = &[
    "none", "minimal", "low", "medium", "high", "xhigh", "max", "off",
];

/// Those that the page shows by themselves, with a name in plain words. All the others can be
/// written into the free line.
pub(super) fn can_start() -> Vec<ChatSetting> {
    let words = |name: &str, label: &str, says: &str| ChatSetting::Words {
        name: name.into(),
        label: label.into(),
        says: says.into(),
        usual: String::new(),
    };
    let switch = |name: &str, label: &str, says: &str| ChatSetting::Switch {
        name: name.into(),
        label: label.into(),
        says: says.into(),
        on: false,
    };
    let pick = |name: &str, label: &str, says: &str, choices: &[(&str, &str)]| ChatSetting::Pick {
        name: name.into(),
        label: label.into(),
        says: says.into(),
        choices: choices
            .iter()
            .map(|(value, label)| ChatStep {
                value: (*value).into(),
                label: (*label).into(),
            })
            .collect(),
        usual: choices[0].0.into(),
    };
    vec![
        // What opens something. Always in sight.
        switch(
            INTERNET,
            "Internet",
            "It no longer stays on this Mac alone.",
        ),
        words(
            PORT,
            "Port for other programs",
            "A number, such as 8010. Empty for none. Other programs on this Mac can then use this \
             model with its key.",
        ),
        switch(
            PAGE,
            "A page of its own",
            "Splash shows a page of its own at that port.",
        ),
        words(
            HOST,
            "Who can reach that port",
            "Empty for this Mac alone. 0.0.0.0 lets other computers in your network in.",
        ),
        words(
            ALLOWED_HOST,
            "Other names for this Mac",
            "Names by which other computers may ask for it, one on each line.",
        ),
        words(
            ALLOWED_ORIGIN,
            "Web pages that may use it",
            "Such as https://example.com, one on each line.",
        ),
        // The rest.
        words(
            "--max-context",
            "Keeps in mind",
            "In tokens, such as 48K. Empty: as much as fits. More takes more memory.",
        ),
        words(
            "--max-memory",
            "Takes at most",
            "Of this Mac's memory, such as 28G. Empty: Splash decides.",
        ),
        words(
            "--idle-release",
            "Sleeps after",
            "Without a word, such as 10m. Then it gives the memory back. \"off\" always keeps it.",
        ),
        ChatSetting::Number {
            name: AT_ONCE.into(),
            label: "Chats at the same time".into(),
            says: "More at once, each one slower.".into(),
            from: 1.0,
            to: 64.0,
            usual: f64::from(USUAL_AT_ONCE),
        },
        switch(
            "--language-only",
            "Text only",
            "It looks at no pictures, and takes less memory.",
        ),
        pick(
            "--cached-states",
            "Memory of the chat",
            "Exact takes about twice the memory.",
            &[("int8", "Small, almost as exact"), ("exact", "Exact")],
        ),
        words(
            "--max-cache-disk",
            "Keeps old chats ready",
            "On the disk, until it ends, such as 32G. 0 for nothing. Going on with a long chat \
             starts sooner then.",
        ),
        words(
            MORE,
            "Anything else Splash takes",
            "One on each line, such as --gpu-share 80. Each is looked at before it starts.",
        ),
    ]
}

/// An option as the owner wrote it, with its value if it has one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Typed {
    pub name: String,
    pub value: Option<String>,
}

impl Typed {
    /// As it goes into the line. One word with `=`, so that a value never passes for another
    /// option.
    fn word(&self) -> String {
        match &self.value {
            Some(value) => format!("{}={value}", self.name),
            None => self.name.clone(),
        }
    }
}

/// Reads what stands in the free line, or behind `serve` in a script.
pub(super) fn typed(words: &[String]) -> Result<Vec<Typed>, String> {
    let mut all: Vec<Typed> = Vec::new();
    for word in words {
        if word.starts_with("--") && word.len() > 2 {
            let (name, value) = match word.split_once('=') {
                Some((name, value)) => (name, Some(value.to_owned())),
                None => (&**word, None),
            };
            all.push(Typed {
                name: name.to_owned(),
                value,
            });
            continue;
        }
        match all.last_mut() {
            Some(last) if last.value.is_none() => last.value = Some(word.clone()),
            _ => {
                return Err(
                    "Write each one on a line of its own, such as `--gpu-share 80`.".into(),
                );
            }
        }
    }
    Ok(all)
}

/// Which option is meant, whatever way it is written: in capitals, or shortened as far as it
/// is still only one. So none gets by under another spelling.
fn known(name: &str) -> Option<(&'static str, Rule)> {
    let small = name.to_ascii_lowercase();
    if let Some(found) = OPTIONS.iter().find(|(one, _)| *one == small) {
        return Some(*found);
    }
    // Any of several could be meant. The strictest one counts.
    let mut meant = OPTIONS.iter().filter(|(one, _)| one.starts_with(&small));
    let first = meant.next()?;
    let strict = |rule: &Rule| match rule {
        NotHere(_) => 2,
        Yes(_) => 1,
        Fine(_) => 0,
    };
    let strictest = meant.fold(
        first,
        |a, b| if strict(&b.1) > strict(&a.1) { b } else { a },
    );
    Some(*strictest)
}

/// Whether a value fits. Where Splash knows better than this list, it says so itself.
fn fits(takes: Takes, value: Option<&str>) -> bool {
    let Some(value) = value else {
        // `--strict-thinking` alone is "on".
        return matches!(takes, Nothing | One(["off", "auto", "on"]));
    };
    let with_unit = |units: &str| {
        let digits = value.trim_end_matches(|c: char| units.contains(c.to_ascii_lowercase()));
        value.len() - digits.len() <= 3 && digits.parse::<f64>().is_ok_and(|n| n >= 0.0)
    };
    match takes {
        Nothing => false,
        One(all) => all.contains(&value),
        Size(words) => words.contains(&value) || with_unit("kmgtib"),
        Tokens => value == "auto" || with_unit("km"),
        Time => value == "off" || with_unit("smh"),
        Number(from, to, words) => {
            let number = value.parse::<f64>();
            words.contains(&value) || number.is_ok_and(|n| from <= n && n <= to)
        }
        Text => !value.is_empty() && !value.contains('\0'),
    }
}

/// The words of the line that the settings for a start make, and what they open. `host` and
/// `port` aren't among them: `splash.rs` puts those where they belong.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(super) struct Looked {
    pub args: Vec<String>,
    pub opens: Vec<Opens>,
    pub port: Option<u16>,
    pub host: Option<Ipv4Addr>,
}

pub(super) fn look(start: &Tuning) -> Result<Looked, String> {
    let mut looked = Looked::default();
    let text = |name: &str| match start.0.get(name) {
        Some(Value::String(text)) => Some(text.trim()).filter(|text| !text.is_empty()),
        _ => None,
    };
    let is_on = |name: &str| start.0.get(name) == Some(&Value::Bool(true));
    let known_names = can_start();
    if let Some(name) = start
        .0
        .keys()
        .find(|name| !known_names.iter().any(|one| one.name() == *name))
    {
        return Err(format!("Splash has no setting called `{name}`."));
    }

    // Off unless somebody turned it on.
    if is_on(INTERNET) {
        looked.open("may use the internet", None);
    } else {
        looked.args.push("--offline".into());
    }
    if let Some(port) = text(PORT) {
        let number = port.parse::<u16>().ok().filter(|port| *port > 0);
        let number = number.ok_or("A port is a number from 1 to 65535.")?;
        looked.port = Some(number);
        looked.open(
            &format!("lets other programs use it at port {number}"),
            None,
        );
    }
    let has_a_port = looked.port.is_some();
    let needs_a_port = |name: &str| match has_a_port {
        true => Ok(()),
        false => Err(format!("{name} needs a port. Set one first.")),
    };
    if is_on(PAGE) {
        needs_a_port("A page of its own")?;
        looked.open("shows a page of its own there", None);
    } else {
        looked.args.push("--no-webui".into());
    }
    if let Some(host) = text(HOST) {
        needs_a_port("Letting others reach it")?;
        let address = host.parse::<Ipv4Addr>();
        let address = address.map_err(|_| "Write an address of this Mac, such as 0.0.0.0.")?;
        if !address.is_loopback() {
            looked.open("lets other computers in", Some(host));
            looked.host = Some(address);
        }
    }
    for (setting, option, words) in [
        (ALLOWED_HOST, "--allowed-host", "answers to other names"),
        (ALLOWED_ORIGIN, "--allowed-origin", "lets web pages in"),
    ] {
        let Some(all) = text(setting) else { continue };
        needs_a_port("Letting others in")?;
        for one in all.lines().map(str::trim).filter(|one| !one.is_empty()) {
            // They are compared with what a browser sends, which has no other signs. So a letter
            // of another alphabet can't pass for one of these.
            if !one.chars().all(|c| c.is_ascii_graphic()) {
                return Err(
                    "Write names and addresses without spaces, and only with plain letters, \
                            such as example.com. A name with other letters begins with xn-- there."
                        .into(),
                );
            }
            looked.open(words, Some(one));
            looked.args.push(format!("{option}={one}"));
        }
    }

    for setting in &known_names {
        let name = setting.name();
        let Some(value) = start.0.get(name).filter(|_| name.starts_with("--")) else {
            continue;
        };
        let value = match value {
            Value::Bool(true) => None,
            Value::Bool(false) => continue,
            Value::String(text) if text.trim().is_empty() => continue,
            Value::String(text) => Some(text.trim().to_owned()),
            other => Some(other.to_string().trim_end_matches(".0").to_owned()),
        };
        looked.take(&Typed {
            name: name.to_owned(),
            value,
        })?;
    }
    if let Some(more) = text(MORE) {
        let words = shlex::split(more).ok_or("A quotation mark is missing in the last field.")?;
        for one in typed(&words)? {
            looked.take(&one)?;
        }
    }
    Ok(looked)
}

/// Every option stands in the Mac's own window before the owner says yes. So nothing in it may
/// move the rest out of sight, or look like something else. What a real name may hold, such as
/// the joiner in an emoji, gets through, and the question writes it out.
fn can_be_seen(value: &str) -> Result<(), String> {
    let breaks = |c: char| c.is_control() || matches!(c, '\u{2028}' | '\u{2029}');
    if value.chars().any(|c| breaks(c) || is_hidden(c)) {
        return Err(
            "One of the settings has a line break or a sign in it that can't be seen. Take it out."
                .into(),
        );
    }
    Ok(())
}

/// What a question can show as it is: the plain signs of a keyboard, and the letters and digits
/// of every language, and the mark for what was cut. Everything else is written out. A list of
/// what can't be seen would never be whole, because each year brings new signs. Marks that stand
/// over or under a letter are written out as well: many of them would reach into the next lines.
pub(super) fn shows_itself(c: char) -> bool {
    let is_letter = || c.is_alphanumeric() && !is_invisible(c) && !is_combining_mark(c);
    matches!(c, ' ' | '…') || c.is_ascii_graphic() || is_letter()
}

/// The longest name of an option. Those of Splash have less than half of that.
const LONGEST: usize = 60;

impl Looked {
    /// What the line has behind an option. If it is there twice, the last one counts.
    pub(super) fn after(&self, option: &str) -> Option<&str> {
        let all = self.args.iter().rev();
        let mut all = all.filter_map(|one| one.strip_prefix(option)?.strip_prefix('='));
        all.next()
    }

    fn open(&mut self, words: &str, with: Option<&str>) {
        self.opens.push(Opens {
            words: words.into(),
            with: with.map(str::to_owned),
            is_unknown: false,
        });
    }

    fn take(&mut self, typed: &Typed) -> Result<(), String> {
        let name = &typed.name;
        let plain = |c: char| c.is_ascii_alphanumeric() || c == '-' || c == '_';
        if name.len() > LONGEST || !name.chars().all(plain) {
            return Err(
                "The name of an option has only letters, digits and `-`, such as `--gpu-share`."
                    .into(),
            );
        }
        can_be_seen(typed.value.as_deref().unwrap_or_default())?;
        match known(name) {
            Some((_, NotHere(why))) => {
                return Err(format!("`{name}` can't be written here. {why}"));
            }
            Some((option, Fine(takes))) if option == name => {
                if !fits(takes, typed.value.as_deref()) {
                    return Err(format!(
                        "`{}` isn't a value that Splash takes.",
                        typed.word()
                    ));
                }
            }
            Some((_, Yes(words))) => self.open(words, Some(&typed.word())),
            // One that nobody looked at, or a spelling that Splash may not take.
            _ => self.opens.push(Opens {
                words: format!("uses `{name}`, which nobody has looked at yet. It may not work"),
                with: Some(typed.word()),
                is_unknown: true,
            }),
        }
        self.args.push(typed.word());
        Ok(())
    }
}

#[cfg(test)]
#[path = "splash_options_tests.rs"]
mod splash_options_tests;
