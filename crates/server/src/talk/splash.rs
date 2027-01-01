//! Splash, which Nonlinear starts and ends itself. What it takes is from its own pages and its
//! source at version 1.9.1 (`docs/server.md`, `docs/api.md`, `install/launcher.py`,
//! `server/unix_socket.py`). The program itself was never started to write this.
//!
//! At first it is shut in: it isn't given the internet, it has no port, only a socket file, and
//! nobody gets in without the key of this start. `--port` still goes along with the socket
//! file. Nothing listens there. Splash names the lock in its own folder by it, and without it
//! that would be the one of a Splash that the owner runs by themselves.

use std::fs;
use std::net::{IpAddr, Ipv4Addr};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::time::Duration;

use nonlinear_core::{MacEngine, MacModel, ModelAt};
use nonlinear_wire::{ChatSetting, ChatStep, EngineKind, MORE, MacPick, RunsWhere, Tuning};
use serde_json::{Value, json};

use super::engine::{
    Doing, Door, Engine, EngineCan, EngineError, EngineLook, EngineModel, Opens, Reach, Script,
    StartLine, Started,
};
use super::{splash_options, splash_script};
use crate::Places;
use crate::programs::{ask, can_run, version_in};

const STOP: &str = "stop";
/// The most places that Splash takes for a word that ends an answer.
const STOPS: usize = 4;

#[derive(Debug)]
pub struct Splash {
    places: Places,
}

impl Splash {
    pub fn new(places: Places) -> Splash {
        Splash { places }
    }
}

impl Engine for Splash {
    fn kind(&self) -> EngineKind {
        EngineKind::Splash
    }

    fn look(&self, engine: &MacEngine, stop: &AtomicBool) -> EngineLook {
        let Some(program) = self.program(engine) else {
            return EngineLook::default();
        };
        // `--version` says one line and begins nothing.
        let mut command = std::process::Command::new(program);
        command.arg("--version").env_clear().current_dir("/");
        command.env("HOME", &self.places.home);
        if let Some(path) = std::env::var_os("PATH") {
            command.env("PATH", path);
        }
        let said = ask(command, self.places.patience, stop).ok();
        EngineLook {
            is_there: true,
            version: said.and_then(|said| version_in(&said.out)),
        }
    }

    fn models(&self, _: &MacEngine) -> Result<Vec<EngineModel>, EngineError> {
        Ok(Vec::new())
    }

    fn reach(&self, _: &MacModel) -> Result<(Reach, Option<u64>), EngineError> {
        // Its start says where it is.
        Err(EngineError::NotRunning)
    }

    fn runs(&self, _: &MacModel) -> RunsWhere {
        RunsWhere::ThisMac
    }

    fn can(&self, model: &MacModel) -> EngineCan {
        let looked = splash_options::look(&model.start).unwrap_or_default();
        let at_once = looked.after(splash_options::AT_ONCE);
        let at_once = at_once.and_then(|n| n.parse::<f64>().ok());
        let at_once = at_once.map(|n| n as u32);
        EngineCan {
            chat: Some(true),
            messages: Some(true),
            responses: Some(true),
            at_once: at_once.unwrap_or(splash_options::USUAL_AT_ONCE),
        }
    }

    fn settings(&self, _: &MacModel) -> Vec<ChatSetting> {
        settings()
    }

    fn field(&self, name: &str, value: &Value) -> Option<(String, Value)> {
        shared_field(name, value)
    }

    fn size(&self, model: &MacModel) -> Option<u64> {
        match &model.model {
            ModelAt::Folder(path) | ModelAt::File(path) => size_of(path, 0),
            // Where Hugging Face's own programs keep what they fetched, unless a variable says
            // otherwise, which Splash isn't given here.
            ModelAt::Hub(name) => {
                let repo = name.split(':').next()?.replace('/', "--");
                let fetched = self.places.home.join(".cache/huggingface/hub");
                size_of(&fetched.join(format!("models--{repo}")).join("blobs"), 0)
            }
            ModelAt::Named(_) => None,
        }
    }

    fn ours(&self) -> Option<&dyn Started> {
        Some(self)
    }
}

/// All the files in a folder, or the one file. A link counts as what it leads to.
fn size_of(path: &Path, deep: u32) -> Option<u64> {
    let about = fs::metadata(path).ok()?;
    if !about.is_dir() {
        return Some(about.len());
    }
    if deep > 8 {
        return None;
    }
    let mut all = 0_u64;
    for one in fs::read_dir(path).ok()?.flatten() {
        all = all.saturating_add(size_of(&one.path(), deep + 1).unwrap_or(0));
    }
    Some(all)
}

/// What Splash takes with a message, by the names and within the limits of its page.
fn settings() -> Vec<ChatSetting> {
    let number = |name: &str, label: &str, says: &str, (from, to): (f64, f64), usual: f64| {
        ChatSetting::Number {
            name: name.into(),
            label: label.into(),
            says: says.into(),
            from,
            to,
            usual,
        }
    };
    let words = |name: &str, label: &str, says: &str| ChatSetting::Words {
        name: name.into(),
        label: label.into(),
        says: says.into(),
        usual: String::new(),
    };
    const MANY: f64 = 1e9;
    let steps = [
        ("none", "Off"),
        ("minimal", "Hardly"),
        ("low", "A little"),
        ("medium", "Some"),
        ("high", "Long"),
        ("xhigh", "Longer"),
        ("max", "As long as it takes"),
    ];
    vec![
        ChatSetting::Steps {
            name: "reasoning_effort".into(),
            label: "Reasoning effort".into(),
            steps: steps
                .iter()
                .map(|(value, label)| ChatStep {
                    value: (*value).into(),
                    label: (*label).into(),
                })
                .collect(),
            usual: "medium".into(),
        },
        number(
            "thinking_token_budget",
            "Reasoning limit",
            "In tokens. Use -1 for no limit.",
            (-1.0, MANY),
            -1.0,
        ),
        number(
            "max_tokens",
            "Reply limit",
            "In tokens. Leave blank to let the model finish.",
            (1.0, MANY),
            4096.0,
        ),
        number(
            "temperature",
            "Temperature",
            "At 0, the model always chooses the most likely token.",
            (0.0, 2.0),
            1.0,
        ),
        number(
            "top_p",
            "Top P",
            "At 1, all tokens are eligible.",
            (0.01, 1.0),
            0.95,
        ),
        number(
            "top_k",
            "Top K",
            "Number of top choices to consider. Use 0 for no limit.",
            (0.0, MANY),
            20.0,
        ),
        number(
            "min_p",
            "Min P",
            "Minimum probability relative to the top choice. Use 0 to allow all tokens.",
            (0.0, 1.0),
            0.0,
        ),
        number(
            "presence_penalty",
            "Presence penalty",
            "Values above 0 discourage tokens already used.",
            (-2.0, 2.0),
            0.0,
        ),
        number(
            "frequency_penalty",
            "Frequency penalty",
            "Use 0 for no penalty.",
            (-2.0, 2.0),
            0.0,
        ),
        number(
            "repetition_penalty",
            "Repetition penalty",
            "Use 1 for no penalty.",
            (0.01, 10.0),
            1.0,
        ),
        number(
            "seed",
            "Random seed",
            "Enter a number for repeatable results.",
            (0.0, 9e15),
            0.0,
        ),
        words(
            STOP,
            "Stops at",
            "Enter up to 4 stop sequences, one per line.",
        ),
        words(
            MORE,
            "Other Splash options",
            "Enter one per line as name = value. These options are unreviewed and may not work.",
        ),
    ]
}

impl Started for Splash {
    fn program(&self, engine: &MacEngine) -> Option<PathBuf> {
        match &engine.address {
            Some(chosen) => Some(PathBuf::from(chosen)).filter(|path| can_run(path)),
            None => self.places.find("splash"),
        }
    }

    fn picks(&self) -> &'static [MacPick] {
        &[
            MacPick::Folder,
            MacPick::File,
            MacPick::Script,
            MacPick::Engine,
        ]
    }

    fn can_start(&self) -> Vec<ChatSetting> {
        splash_options::can_start()
    }

    fn opens(&self, start: &Tuning) -> Result<Vec<Opens>, String> {
        splash_options::look(start).map(|looked| looked.opens)
    }

    fn line(&self, model: &MacModel, socket: &Path, number: u16) -> Result<StartLine, String> {
        let program = self
            .program(&model.engine)
            .ok_or("Splash wasn't found on this Mac. Choose its location or install it.")?;
        let looked = splash_options::look(&model.start)?;
        let ends_in = ends_in(looked.after("--shutdown-timeout"));
        let mut args = vec![
            "serve".into(),
            "--model".into(),
            named(&model.model)?.into(),
        ];
        if let ModelAt::Folder(path) | ModelAt::File(path) = &model.model {
            super::own::check_files(model)?;
            args.extend(["--model-dir".into(), path.into()]);
        }
        if let Some(helper) = &model.helper {
            args.extend(["--draft-model".into(), helper.into()]);
        }
        let door = match looked.port {
            Some(port) => {
                let host = looked.host.unwrap_or(Ipv4Addr::LOCALHOST);
                args.extend(["--host".into(), host.to_string().into()]);
                args.extend(["--port".into(), port.to_string().into()]);
                Door::at(IpAddr::V4(host), port)
            }
            None => {
                let mut host = std::ffi::OsString::from("unix:");
                host.push(socket);
                args.extend(["--host".into(), host]);
                args.extend(["--port".into(), number.to_string().into()]);
                Door::Socket(socket.into())
            }
        };
        args.extend(looked.args.into_iter().map(Into::into));
        Ok(StartLine {
            program,
            args,
            key_name: "SPLASH_API_KEY",
            door,
            ends_in,
        })
    }

    fn ready(&self) -> &'static str {
        "/ready"
    }

    fn status(&self) -> &'static str {
        "/status"
    }

    fn doing(&self, status: &Value) -> Doing {
        Doing {
            is_asleep: status["weights"]["released"].as_bool(),
            memory: status["memory_actual"]["current_bytes"].as_u64(),
        }
    }

    fn why(&self, lines: &[String]) -> String {
        why(lines).into()
    }

    fn read_script(&self, text: &str) -> Result<Script, String> {
        splash_script::read(text, &self.places.home)
    }
}

/// Splash lets answers finish for as long as `--shutdown-timeout` says: 5 seconds without it,
/// and 15 at most. Its engine has 6 more to write down what it keeps.
fn ends_in(set: Option<&str>) -> Duration {
    let answers = match set {
        None => 5.0,
        Some("off") => 0.0,
        Some(set) => set.trim_end_matches('s').parse::<f64>().unwrap_or(15.0),
    };
    Duration::from_secs_f64(answers.clamp(0.0, 15.0)) + Duration::from_secs(7)
}

/// What `--model` gets. For files on this Mac it is only the name that Splash gives back.
pub(crate) fn named(model: &ModelAt) -> Result<String, String> {
    let path = match model {
        ModelAt::Hub(name) | ModelAt::Named(name) => return Ok(name.clone()),
        ModelAt::Folder(path) | ModelAt::File(path) => path,
    };
    let name = path.file_name().and_then(|name| name.to_str());
    let name = name.ok_or("Nonlinear can't use a file with this name. Give it a plain name.")?;
    let plain = |c: char| match c {
        c if c.is_ascii_alphanumeric() || "-_.".contains(c) => c,
        _ => '-',
    };
    // In the form that such names have everywhere on its pages.
    Ok(format!(
        "local/{}",
        name.chars().map(plain).collect::<String>()
    ))
}

/// The three usual reasons, by words that its pages have for them.
fn why(lines: &[String]) -> &'static str {
    let said = lines.join("\n").to_lowercase();
    let has = |all: &[&str]| all.iter().any(|one| said.contains(one));
    if has(&[
        "not enough free memory",
        "memory budget",
        "does not fit",
        "cannot fit",
        "out of memory",
    ]) {
        "Not enough memory right now. Quit a memory-intensive app or start a smaller model."
    } else if has(&[
        "unrecognized arguments",
        "invalid choice",
        "requires macos",
        "unsupported",
        "needs python",
    ]) {
        "This version of Splash can't run it like this. Get the newest Splash from its makers, or \
         take out what you added to its settings."
    } else if has(&[
        "no such file",
        "missing",
        "not installed",
        "download or verification failed",
        "model preparation failed",
        "corrupt",
    ]) {
        "A model file is missing or incomplete. Download the model again, then start it."
    } else {
        "Splash stopped before the model loaded. Check the last lines of its output."
    }
}

#[cfg(test)]
#[path = "splash_tests.rs"]
mod splash_tests;

pub(super) fn shared_field(name: &str, value: &Value) -> Option<(String, Value)> {
    let value = match (name, value) {
        (STOP, Value::String(words)) => {
            let words = words.lines().filter(|line| !line.is_empty());
            let words: Vec<&str> = words.take(STOPS).collect();
            if words.is_empty() {
                return None;
            }
            json!(words)
        }
        // A page has only one kind of number. Splash wants some of them whole.
        (_, Value::Number(number)) => match number.as_f64() {
            Some(n) if n.fract() == 0.0 && n.abs() < 9e15 => json!(n as i64),
            _ => value.clone(),
        },
        _ => value.clone(),
    };
    Some((name.to_owned(), value))
}

pub(super) fn shared_settings() -> Vec<ChatSetting> {
    settings()
        .into_iter()
        .filter(|setting| {
            matches!(
                setting.name(),
                "temperature" | "max_tokens" | "top_p" | "seed" | "stop"
            )
        })
        .collect()
}
