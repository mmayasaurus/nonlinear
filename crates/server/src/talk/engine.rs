//! The programs that run the owner's own models, and what each has to say about itself. An
//! engine's own file has only what is different. What is the same for all is in `own.rs`,
//! and starting and ending one is in `run.rs`.

use std::ffi::OsString;
use std::fmt::Debug;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicI32, Ordering};
use std::time::Duration;

use nonlinear_core::{MacEngine, MacModel};
use nonlinear_wire::{AiProgram, ChatSetting, EngineKind, MacPick, RunsWhere, Tuning};
use serde_json::Value;

use super::forms::Form;
use crate::safe::Secret;

/// How an engine on this Mac is reached.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Door {
    Socket(PathBuf),
    /// A port, at the address of this Mac where the engine listens.
    Here(SocketAddr),
}

impl Door {
    /// Where one is asked that listens at this address. One that listens at all of them is
    /// asked inside this Mac.
    pub fn at(listens: IpAddr, port: u16) -> Door {
        let to = match listens {
            IpAddr::V4(ip) if ip.is_unspecified() => Ipv4Addr::LOCALHOST.into(),
            IpAddr::V6(ip) if ip.is_unspecified() => Ipv6Addr::LOCALHOST.into(),
            one => one,
        };
        Door::Here(SocketAddr::new(to, port))
    }
}

/// The program that Nonlinear started for one model, by its number. There is none before the
/// start and after the end.
#[derive(Debug, Default)]
pub struct Begun(AtomicI32, pub(super) Option<nonlinear_wire::Process>);

impl Begun {
    /// An engine listening in this very process, as in the server's tests.
    pub fn here() -> Self {
        Self(AtomicI32::new(std::process::id().cast_signed()), None)
    }

    pub(super) fn pinned(process: nonlinear_wire::Process) -> Self {
        Self(AtomicI32::new(process.pid.cast_signed()), Some(process))
    }

    pub(super) fn set(&self, pid: i32) {
        self.0.store(pid, Ordering::SeqCst);
    }

    pub fn now(&self) -> Option<i32> {
        Some(self.0.load(Ordering::SeqCst)).filter(|pid| *pid > 1)
    }
}

/// The door, the key for it if it wants one, and who has to be behind it.
#[derive(Clone)]
pub struct Reach {
    pub door: Door,
    pub key: Option<Arc<Secret>>,
    /// At a port, nothing is sent before this program or a child of it has taken the connection.
    /// A socket file needs no such look: it is in a folder that only the owner can open.
    pub only: Option<Arc<Begun>>,
}

/// Why an engine that runs already can't be asked.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EngineError {
    NotRunning,
    Silent,
    /// In words for the owner.
    Says(String),
}

/// What an engine says about one of its models. Nothing: it doesn't say.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct EngineModel {
    pub name: String,
    /// On the disk, in bytes.
    pub size: Option<u64>,
    pub pictures: Option<bool>,
    pub tools: Option<bool>,
    /// In tokens.
    pub keeps_in_mind: Option<u64>,
    /// It is in the memory now, and takes this much of it if that is known.
    pub is_loaded: bool,
    /// Only when LM Studio has exactly one copy of this model in memory.
    pub instance: Option<String>,
    pub memory: Option<u64>,
}

/// What an engine can. Nothing: not known, and the page says that.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EngineCan {
    pub chat: Option<bool>,
    pub messages: Option<bool>,
    pub responses: Option<bool>,
    /// How many requests a model or a computer takes at the same time.
    pub at_once: u32,
}

impl EngineCan {
    pub fn has(&self, form: Form) -> Option<bool> {
        match form {
            Form::Chat => self.chat,
            Form::Messages => self.messages,
            Form::Responses => self.responses,
        }
    }

    /// Whether it can chat and help: any of the three forms is enough. Where it runs has
    /// nothing to do with it.
    pub fn can_chat(&self) -> Option<bool> {
        let all = Form::ALL.map(|form| self.has(form));
        if all.contains(&Some(true)) {
            Some(true)
        } else if all.contains(&None) {
            None
        } else {
            Some(false)
        }
    }

    /// The programs through which it could work in a project. Codex speaks Responses, and
    /// Claude Code speaks Messages.
    pub fn crew_in(&self) -> Vec<AiProgram> {
        let needs = [
            (AiProgram::Codex, self.responses),
            (AiProgram::Claude, self.messages),
        ];
        let can = needs.into_iter().filter(|(_, has)| *has == Some(true));
        can.map(|(program, _)| program).collect()
    }
}

/// Whether it was found on this Mac.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct EngineLook {
    pub is_there: bool,
    pub version: Option<String>,
}

/// `look`, `models`, `reach` and `is_loaded` may ask the program, and come back within a few
/// seconds also if it is silent. All the others answer at once from what is known.
pub trait Engine: Send + Sync + Debug {
    fn kind(&self) -> EngineKind;
    /// Looks whether it is there. Sends no message to any model.
    fn look(&self, engine: &MacEngine, stop: &AtomicBool) -> EngineLook;
    /// What it holds itself. An engine that Nonlinear starts has none: the owner adds them.
    fn models(&self, engine: &MacEngine) -> Result<Vec<EngineModel>, EngineError>;
    /// How to reach it and the context size in the same catalog, if given. For one that Nonlinear starts, its start says both.
    fn reach(&self, model: &MacModel) -> Result<(Reach, Option<u64>), EngineError>;
    /// Only by a separate request in the owner's window.
    fn unload(&self, _: &MacModel) -> Result<(), EngineError> {
        Err(EngineError::NotRunning)
    }
    /// Whether one that runs already has this model in the memory. A message to one that isn't
    /// there loads it, so what there is to think about is asked first. Nothing: it doesn't say,
    /// and holds nobody up.
    fn is_loaded(&self, _: &MacModel) -> Option<bool> {
        None
    }
    fn runs(&self, model: &MacModel) -> RunsWhere;
    fn can(&self, model: &MacModel) -> EngineCan;
    /// What can be set for a message.
    fn settings(&self, model: &MacModel) -> Vec<ChatSetting>;
    /// One of those settings as the field that this engine names, or nothing if it isn't sent.
    fn field(&self, name: &str, value: &Value) -> Option<(String, Value)>;
    /// What the model's files have on the disk, in bytes.
    fn size(&self, model: &MacModel) -> Option<u64>;
    /// How it is started and ended, for those that Nonlinear starts itself.
    fn ours(&self) -> Option<&dyn Started>;
}

/// The whole line that starts a program, and where it answers then.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartLine {
    pub program: PathBuf,
    /// The key is never among them: every program on the Mac could read it there.
    pub args: Vec<OsString>,
    /// The key goes in by this name, in the environment.
    pub key_name: &'static str,
    pub door: Door,
    /// How long it may take to end by itself, if the model alone is stopped. When the server
    /// ends, every program has 3 seconds.
    pub ends_in: Duration,
}

/// What a setting for the start opens.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Opens {
    /// Behind the name of the model, such as "may use the internet".
    pub words: String,
    /// What it names, as the owner has to see it: a file, a folder, an address, or an option
    /// that nobody has looked at. The Mac's own window shows it whole. With another one it is
    /// another thing. Nothing: the words say it all.
    pub with: Option<String>,
    /// The setting has nothing to do with being shut in, and nobody has looked at it yet.
    pub is_unknown: bool,
}

/// What is known about one that runs.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Doing {
    pub is_asleep: Option<bool>,
    pub memory: Option<u64>,
}

/// A script that somebody started a model with until now.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Script {
    pub name: String,
    pub model: nonlinear_core::ModelAt,
    pub helper: Option<PathBuf>,
    pub start: Tuning,
    /// What wasn't taken over, one sentence each.
    pub left_out: Vec<String>,
}

/// An engine that Nonlinear starts and ends.
pub trait Started: Send + Sync {
    /// Where the program is, or nothing if it isn't on this Mac.
    fn program(&self, engine: &MacEngine) -> Option<PathBuf>;
    /// What the owner can choose for it in the Mac's own window: folders of models, files, or
    /// a script.
    fn picks(&self) -> &'static [MacPick];
    /// What can be set for the start.
    fn can_start(&self) -> Vec<ChatSetting>;
    /// Looks at the settings for a start. Gives back what they open, which needs the Mac's
    /// own yes, or why they can't be used.
    fn opens(&self, start: &Tuning) -> Result<Vec<Opens>, String>;
    /// `socket`: a place for a socket file, in a folder that only the owner can open.
    /// `number`: a port that is free, for a program that names something by one. With the same
    /// two the line is the same.
    fn line(&self, model: &MacModel, socket: &Path, number: u16) -> Result<StartLine, String>;
    /// Answers 200 once the model is there. Needs no key and wakes nothing.
    fn ready(&self) -> &'static str;
    /// Where it says how it is doing, and what of that is known. Asking wakes nothing.
    fn status(&self) -> &'static str;
    fn doing(&self, status: &Value) -> Doing;
    /// Why it ended before it was ready, in plain words, by the last lines that it printed.
    fn why(&self, lines: &[String]) -> String;
    /// Reads such a script. It is never run.
    fn read_script(&self, text: &str) -> Result<Script, String>;
}

/// Where a model runs and where the words go, as the page says it below a chat.
pub fn where_line(engine: &str, runs: &RunsWhere, is_ours: bool, is_opened: bool) -> String {
    match runs {
        RunsWhere::ThisMac if is_ours && is_opened => {
            "It no longer stays on this Mac alone.".into()
        }
        RunsWhere::ThisMac if is_ours => "Stays on this Mac.".into(),
        RunsWhere::ThisMac => format!("Runs on this Mac, in {engine}."),
        RunsWhere::MaybeElsewhere => "May run on another computer of yours.".into(),
        RunsWhere::Computer { name, .. } => format!("Runs on {name}. What you write goes there."),
        RunsWhere::OllamasCloud => {
            "Runs at Ollama. What you write goes there, and it counts toward your account there."
                .into()
        }
    }
}

/// Whether what is known about this Mac's memory holds a start up. Another computer's memory
/// is its own business.
pub fn takes_this_macs_memory(runs: &RunsWhere) -> bool {
    match runs {
        RunsWhere::ThisMac | RunsWhere::MaybeElsewhere => true,
        RunsWhere::Computer { .. } | RunsWhere::OllamasCloud => false,
    }
}
