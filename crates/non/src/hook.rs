//! `non hook`: what Claude Code and Codex run by themselves when a session starts or
//! ends, after each tool, and before an agent stops.
//!
//! Whatever goes wrong here, the agent's program must not notice: the exit code is
//! always 0, nothing goes to the errors, and it takes less than 2 seconds.

use std::env;
use std::ffi::{OsStr, OsString};
use std::io::{self, Read};
use std::panic;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_wire::{
    NameCounts, Op, Place, Report, Reported, RunsWith, SettingsOf, Start, name_key,
};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::args::Command;
use crate::client::{Client, ClientError, SignedIn, home, shaped};
use crate::hooks::Program;
use crate::identity;
use crate::new_folder::InFile;
use crate::once::Once;
use crate::output::{Printed, To, What, as_text, print};
use crate::place;
use crate::words::{asked_for_a_handoff, failed, hint, not_there_yet, started, there_at_last};

#[path = "hook_tasks.rs"]
mod hook_tasks;

/// What the programs call it by.
pub(crate) const NAME: &str = nonlinear_wire::HOOK;

/// How long all of it may take, from the first byte that is read to the word that a
/// notice was heard. Then it ends where it stands.
const LONGEST: Duration = Duration::from_millis(1500);

/// The folder in which Claude Code was started, in the environment of its hooks. It stays
/// the same wherever the agent goes.
pub(crate) const CLAUDE_STARTED_IN: &str = "CLAUDE_PROJECT_DIR";

/// If this is `1` or `true`, Claude Code takes more out of the environment of its hooks, the
/// folder of its settings too (code.claude.com/docs/en/env-vars, "What the subprocess
/// environment scrub removes").
const SCRUB: &str = "CLAUDE_CODE_SUBPROCESS_ENV_SCRUB";

/// Grok Build also runs the hooks that are set up in Claude Code, and names what has happened
/// in this variable (docs.grok.com/build/features/hooks). A program that such a hook starts
/// has it too.
const GROK_EVENT: &str = "GROK_HOOK_EVENT";

/// How often it is said that an agent uses tools.
const EVERY: Duration = Duration::from_secs(20);

/// How much of what a program says is looked at. A tool can have given back anything.
const MOST: u64 = 64 * 1024 * 1024;

/// Whether somebody wants to read about it, instead of a program that runs it.
pub(crate) fn asks_for_help(given: &[OsString]) -> bool {
    given.iter().any(|word| word == "--help" || word == "-h")
}

/// Runs it, and gives back 0.
pub(crate) fn run(given: &[OsString]) -> u8 {
    // A crash has nothing to say either.
    panic::set_hook(Box::new(|_| {}));
    // This shortcut skips the usual refusal. Hooks only talk to the real board.
    if given.iter().any(|word| word == "--practice") {
        return 0;
    }
    let most = longest(LONGEST, "NON_TEST_LONGEST");
    let given = given.to_vec();
    within(most, move || {
        // Ordinary hooks only give the program and can have extra words.
        // An explicit name follows the same rules as on a typed command.
        let agent = if given
            .iter()
            .any(|word| word == "--agent" || word.as_encoded_bytes().starts_with(b"--agent="))
        {
            crate::args::read(&given).ok()?.cli.agent
        } else {
            None
        };
        work(crate::hooks::given(&given), agent.as_deref(), most)
    });
    0
}

/// How long something may take. On a busy computer a test could run out of time before
/// it has seen what it looks for, so only the programs that tests run can be given more,
/// in this variable.
pub(crate) fn longest(usual: Duration, name: &str) -> Duration {
    let given = || env::var(name).ok()?.parse().ok();
    let more = cfg!(debug_assertions).then(given).flatten();
    more.map_or(usual, Duration::from_secs)
}

/// Does something, and gives it no longer than this. Whatever it still waits for
/// then, such as a disk that doesn't answer, goes with the program.
pub(crate) fn within<T: Send + 'static>(
    most: Duration,
    work: impl FnOnce() -> T + Send + 'static,
) -> Option<T> {
    let (done, wait) = mpsc::channel();
    let work = move || drop(done.send(work()));
    thread::Builder::new()
        .stack_size(crate::args::STACK)
        .spawn(work)
        .ok()?;
    wait.recv_timeout(most).ok()
}

/// What a program says when it runs a hook, as far as it matters here. Each program
/// adds to it as it likes, so nothing is refused because it looks unusual.
#[derive(Default, Deserialize)]
#[serde(default)]
struct Event {
    hook_event_name: Value,
    session_id: Value,
    cwd: Value,
    source: Value,
    reason: Value,
    transcript_path: Value,
    stop_hook_active: Value,
    error: Value,
    background_tasks: Value,
    /// Claude Code and Codex say both of these in most of their events, but Codex says no
    /// effort (code.claude.com/docs/en/hooks and learn.chatgpt.com/docs/hooks, 2026-12-30).
    model: Value,
    /// `{ "level": "high" }`, or just the word.
    effort: Value,
    /// Only if it is about a helper that the agent started in its own program.
    agent_id: Value,
    agent_type: Value,
    last_assistant_message: Value,
    tool_name: Value,
    tool_input: Value,
    tool_response: Value,
    /// What Grok Build calls the event. Beside it stands the same event, and most of the
    /// rest, as Claude Code writes them. Claude Code and Codex have no such field.
    #[serde(rename = "hookEventName")]
    groks_event_name: Value,
    #[serde(rename = "sessionId")]
    groks_session: Value,
}

/// What is made of it.
struct Said {
    report: Report,
    /// Whether there is anybody to hear an answer. A helper isn't the agent, and
    /// after the end nobody is there.
    heard: bool,
}

impl Event {
    /// Reads all of it, also if none of it can be used. A program could mind that
    /// nobody takes what it says.
    fn read(from: impl Read) -> Option<Event> {
        let mut all = Vec::new();
        from.take(MOST).read_to_end(&mut all).ok()?;
        serde_json::from_slice(&all).ok()
    }

    /// Nothing if it is about a session that isn't an agent's.
    fn said(&self) -> Option<Said> {
        let helper = self.agent_id.is_string();
        let said = |report, heard: bool| {
            Some(Said {
                report,
                heard: heard && !helper,
            })
        };
        match self.hook_event_name.as_str()? {
            // The Codex app starts such a session by itself, beside the real one, and
            // ends it again. It has no conversation that is kept anywhere.
            "SessionStart" if self.source == "fork" && !self.transcript_path.is_string() => None,
            "SessionStart" => {
                let start = match self.source.as_str() {
                    Some("clear") => Start::Cleared,
                    Some("compact") => Start::Compacted,
                    _ => Start::New,
                };
                said(Report::Started(start), true)
            }
            "SessionEnd" if self.reason == "clear" => said(Report::Cleared, false),
            "SessionEnd" => said(Report::Ended, false),
            // It goes on because of a hook already, and isn't asked again. Or it only waits
            // for something that runs in the background, and goes on after that.
            "Stop" if self.stop_hook_active == true || helper || self.waits() => {
                said(Report::Working, false)
            }
            "StopFailure" if !helper && self.error == "rate_limit" => {
                said(Report::OutOfPlan, false)
            }
            "Stop" => said(Report::Stopping, true),
            "PostToolUse" | "PostToolUseFailure" => said(Report::Working, true),
            // Somebody has typed something, a command is about to be started, or somebody
            // has put it in for something else. It shows that it runs, and nothing is
            // answered: that would go in with what was typed, or could stop the command.
            _ => said(Report::Working, false),
        }
    }

    /// Whether a session of Grok Build says it, which is none of Claude Code or Codex. The
    /// variable alone doesn't show that: whoever was started in such a session can have it.
    fn is_from_grok(&self, variable: impl Fn(&str) -> Option<OsString>) -> bool {
        let is_set = variable(GROK_EVENT).is_some_and(|event| !event.is_empty());
        is_set && self.groks_event_name.is_string()
    }

    /// With which model the agent works, if the program says so here. In a helper it is that of
    /// the helper.
    fn with(&self) -> Option<RunsWith> {
        if self.agent_id.is_string() {
            return None;
        }
        let effort = (self.effort.as_str()).or_else(|| self.effort["level"].as_str());
        RunsWith::said(self.model.as_str(), effort)
    }

    fn waits(&self) -> bool {
        let tasks = self.background_tasks.as_array();
        tasks.is_some_and(|tasks| !tasks.is_empty())
    }

    /// The folder that the agent is in, which is most often this one.
    fn folder(&self) -> Option<PathBuf> {
        let named = self.cwd.as_str().map(Path::new);
        let named = named.filter(|folder| folder.is_absolute() && folder.is_dir());
        named
            .map(Path::to_owned)
            .or_else(|| env::current_dir().ok())
    }
}

/// All there is to do. Nothing means that there is nothing to say.
fn work(program: Option<Program>, agent: Option<&str>, most: Duration) -> Option<()> {
    let began = Instant::now();
    let event = Event::read(io::stdin().lock());
    let (mut event, program) = (event?, program?);
    if program == Program::Grok {
        if event.session_id.is_null() {
            event.session_id = event.groks_session.take();
        }
        if event.hook_event_name.is_null() {
            let name = event.groks_event_name.as_str()?;
            event.hook_event_name = json!(match name {
                "session_start" => "SessionStart",
                "session_end" => "SessionEnd",
                "stop" => "Stop",
                _ => name,
            });
        }
    } else if event.is_from_grok(|name| env::var_os(name)) {
        return None;
    }
    if program == Program::Kimi && event.agent_id == "main" {
        event.agent_id = Value::Null;
    }
    let Said { report, heard } = event.said()?;
    // Only count an answer as heard when we know how the program delivers it.
    let heard = heard && matches!(program, Program::Claude | Program::Codex);
    // The name that this place says, if it says one, and the folder that says it.
    let folder = event.folder()?;
    let (named, folder) = match whose(agent, folder.clone(), program) {
        Some((name, folder)) => (Some(name), folder),
        None => (None, folder),
    };
    // Without a name it could be any run here.
    let own = event.session_id.as_str();
    let own = own.filter(|own| !own.trim().is_empty())?;
    let mut place = place::of_a_hook(&folder, program.word(), own).ok()?;
    place.settings = settings(program, |name| env::var_os(name));
    let home = home().ok()?;
    let run = place.session.as_deref().unwrap_or_default();
    let said_here = named.as_ref().map_or("", |named| named.name.as_str());
    // What gets no answer is counted apart. Otherwise a sign before each command would
    // leave none for after it, and the agent would never hear what there is to say.
    let once = |heard: bool| {
        let kind = if heard { "heard" } else { "not heard" };
        Once::new(&[&home.to_string_lossy(), said_here, run, own, kind])
    };
    // Before anything is asked, so that a server that doesn't answer is waited for as
    // seldom. Most sessions on a Mac are none of an agent of ours, and they ask no more
    // often than this whose they are.
    let tasks = event.tasks(program);
    // Wake once per run and stop, even just after a normal check. Do this
    // before looking up the run: most hooks don't belong to Nonlinear.
    let stop = if heard && matches!(report, Report::Working | Report::Started(_)) {
        let marker = home.join(nonlinear_wire::STOP_FILE);
        marker
            .symlink_metadata()
            .ok()
            .filter(|file| {
                use nix::fcntl::OFlag;
                use std::os::unix::fs::OpenOptionsExt;
                let allowed = nonlinear_wire::WORK_ALLOWED;
                if !file.is_file() || file.len() != allowed.len() as u64 {
                    return true;
                }
                let mut bytes = Vec::new();
                std::fs::File::options()
                    .read(true)
                    .custom_flags((OFlag::O_NOFOLLOW | OFlag::O_NONBLOCK).bits())
                    .open(&marker)
                    .and_then(|f| f.take(file.len() + 1).read_to_end(&mut bytes))
                    .is_err()
                    || bytes != allowed
            })
            .and_then(|file| file.modified().ok())
    } else {
        None
    };
    let due = if report == Report::Working || stop.is_some() {
        once(heard).is_due_since(EVERY, stop) || report != Report::Working
    } else {
        true
    };
    // A sign of life can wait. A new helper, its end or a whole list cannot.
    if !due && tasks.is_none() {
        return None;
    }
    if report == Report::Ended {
        once(true).forget();
        once(false).forget();
    }
    let mut client = Client::hurried(home, most);
    // That somebody signed on from this very run is known. A name that a folder says is
    // only what is usual there. So the run is asked about first, and the place counts if
    // the run is nobody's.
    client.sign_in(None, Duration::ZERO).ok()?;
    let names = by_its_run(&mut client, &place)?;
    if !due && names.is_empty() {
        return None;
    }
    let mut report = report;
    // The words for a run that has waited for a yes, and what notes that it does.
    let mut at_last = None;
    if let Some(file) = named.as_ref().and_then(InFile::of_a_hook) {
        let waits = Waits::new(client.home(), &place, &file);
        if !names.is_empty() {
            // It came on shift in some other way, and waits for nothing any more.
            waits.forget();
        } else {
            let says = file.counts(&mut client, &place).ok()?;
            match waits.go_on(says, report, heard) {
                Next::AsAlways => {}
                Next::Starts => {
                    report = Report::Started(Start::Compacted);
                    at_last = Some((there_at_last(&file), waits));
                }
                Next::Says => {
                    say(program, &event, &not_there_yet(says, &file))?;
                    return Some(());
                }
                Next::Nothing => return None,
            }
        }
    }
    // One key lets the hook report what happened to the whole conversation.
    // Only the server can tell whether that says anything about one agent.
    // The start after a clear goes by the name that is said here, so that one's comes first.
    let its = names
        .iter()
        .find(|name| name_key(name) == name_key(said_here));
    let first = match its.or(names.first()) {
        Some(current) => current,
        None => {
            let named = named.as_ref()?;
            client.inherit_number(named).ok()?;
            &named.name
        }
    };
    let mut name = first;
    // A name can have gone from the crew since the hook asked whose run it is.
    let mut others = names.iter().filter(|other| *other != first);
    while client.sign_in(Some(name), Duration::ZERO).ok()? != SignedIn::Crew {
        name = others.next()?;
    }
    // A name known only to the hook doesn't carry over to the next command.
    let in_env = named.as_ref().is_some_and(|n| {
        matches!(n.source, identity::Source::Variable(_)) && name_key(&n.name) == name_key(name)
    });
    let explicit = !in_env && (agent.is_some() || !names.is_empty());
    let non = crate::words::non_for(explicit.then_some(name.as_str()));
    // Send even sixty tasks in one call. An older server can still take the
    // ordinary report, and the deadline above covers both.
    if let Some(tasks) = tasks
        && !names.is_empty()
    {
        let _ = client.call_with_notice(&place, Op::Runs(tasks), Duration::ZERO, false);
    }
    if !due {
        return None;
    }
    // After a clear the start has a new name. If only commands named the agents
    // here, that start cannot find them. Leave their shifts for the next command,
    // as at an ordinary end. A wrapper keeps its own name.
    let report = if report == Report::Cleared
        && place.program_run.is_none()
        && !names.is_empty()
        && its != Some(name)
    {
        Report::Ended
    } else {
        report
    };
    // A shared hook discards personal news even if one agent has left since the lookup.
    let is_read = heard && names.len() <= 1;
    client.with = event.with();
    let reply = client.call_with_notice(&place, Op::Run(report), Duration::ZERO, is_read);
    let (text, notice) = match reply {
        Ok(reply)
            if heard
                && report != Report::Stopping
                && reply.notice.as_ref().is_some_and(|n| n.stop.is_some()) =>
        {
            // Only the stop is for the whole run, even when several agents share it.
            (None, reply.notice)
        }
        Ok(_) if names.len() > 1 => {
            if !heard || report != Report::Started(Start::Compacted) {
                return None;
            }
            let who = if names.len() == 2 { "Two" } else { "Several" };
            let mut text =
                format!("{who} agents have signed on here. To see your issues, use your name:");
            let non = crate::words::non_for(None);
            for name in names {
                text.push_str(&format!("\n{non} mine"));
                crate::words::with_option(&mut text, "--agent", Some(&name));
            }
            (Some(text), None)
        }
        Ok(reply) => {
            let Reported { known, issues } = shaped(&reply.ok)?;
            let notice = reply
                .notice
                .filter(|n| report != Report::Stopping || n.rooms.is_empty() || n.from_owner);
            // The notice is for another run of the same agent then.
            if !known || !heard {
                return None;
            }
            let text = match report {
                Report::Started(_) => {
                    // The key file knows a new name only in capitals.
                    let mut current = client.current_name(name.clone());
                    // Leave time to print the issues even if the name never comes.
                    client.patience = most.saturating_sub(began.elapsed()) / 2;
                    if current != *name
                        && let Ok(reply) =
                            client.call_with_notice(&place, Op::Whoami, Duration::ZERO, false)
                        && let Some(name) =
                            shaped::<nonlinear_wire::Me>(&reply.ok).and_then(|me| me.name)
                    {
                        current = name;
                    }
                    Some(started(&non, &current, &issues))
                }
                Report::Stopping if !issues.is_empty() => Some(asked_for_a_handoff(&non, &issues)),
                // Only the owner's first delivery can ask for another turn.
                Report::Stopping
                    if notice
                        .as_ref()
                        .is_some_and(|n| n.from_owner && n.rooms.iter().any(|id| *id > 0)) =>
                {
                    None
                }
                Report::Stopping => return None,
                _ => None,
            };
            (text, notice)
        }
        Err(error) => (Some(refused(error, report, &non)?), None),
    };
    let line = notice.as_ref().map(|notice| notice.line.clone());
    // One without words is about what the answer has said already.
    let line = line.filter(|line| !line.is_empty());
    let at_last = at_last.map(|(words, waits)| {
        // Not before the server has answered, or the next hook wouldn't try again.
        waits.forget();
        words
    });
    let said: Vec<String> = at_last.into_iter().chain(text).chain(line).collect();
    if said.is_empty() {
        return None;
    }
    let printed = say(program, &event, &said.join("\n\n"))?;
    if let (Printed::Yes, Some(notice)) = (printed, notice) {
        client.told(&place, &notice);
    }
    Some(())
}

/// Hands a text to the agent, in the form of its program.
fn say(program: Program, event: &Event, text: &str) -> Option<Printed> {
    let event = event.hook_event_name.as_str()?;
    let answer = answer(program, event, &as_text(text));
    Some(print(To::Output, What::Json(&answer)))
}

/// What a run has heard about the name in the file of its folder. It is kept as `Once` keeps
/// things, because each hook is a program of its own.
pub(crate) struct Waits {
    /// It isn't on shift, because the name didn't count.
    waits: Once,
    /// It has heard of a no, or there was one from the start.
    knows_no: Once,
}

/// What a hook does about it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Next {
    /// The name counts, and nothing was ever in the way.
    AsAlways,
    /// It counts by now. The start of this run is over, so its shift starts here.
    Starts,
    /// It doesn't, and the agent has to hear that.
    Says,
    Nothing,
}

impl Waits {
    /// A command whose program doesn't tell it the name of its run finds nothing here.
    pub(crate) fn new(home: &Path, place: &Place, file: &InFile) -> Waits {
        let (home, path) = (home.to_string_lossy(), file.path());
        let path = path.to_string_lossy();
        let part = |part: &Option<String>| part.clone().unwrap_or_default();
        let (run, own) = (part(&place.session), part(&place.program_run));
        let of = |what| Once::new(&[&*home, &*run, &*own, &*file.name, &*path, what]);
        Waits {
            waits: of("waits"),
            knows_no: of("knows no"),
        }
    }

    pub(crate) fn forget(&self) {
        self.waits.forget();
        self.knows_no.forget();
    }

    /// `heard` is whether anybody hears what is said now.
    fn go_on(&self, says: NameCounts, report: Report, heard: bool) -> Next {
        if matches!(report, Report::Ended | Report::Cleared) {
            self.forget();
            return match says {
                NameCounts::Yes => Next::AsAlways,
                _ => Next::Nothing,
            };
        }
        let starts = matches!(report, Report::Started(_));
        // What is said at a stop would keep the agent from stopping.
        let can_hear = heard && (starts || report == Report::Working);
        match says {
            NameCounts::Yes if !self.waits.is_noted() => Next::AsAlways,
            NameCounts::Yes if starts => {
                self.forget();
                Next::AsAlways
            }
            NameCounts::Yes if can_hear => Next::Starts,
            NameCounts::Yes => Next::Nothing,
            _ if !can_hear => Next::Nothing,
            NameCounts::No => {
                // Whoever starts in a folder with a no is nobody there, as in one without a
                // file. Only who was told that the owner is asked waits for a word.
                let waited = !self.waits.is_first();
                let is_news = self.knows_no.is_first();
                if waited && is_news {
                    Next::Says
                } else {
                    Next::Nothing
                }
            }
            // Each start is a new beginning, and the agent may have forgotten what it read.
            NameCounts::Asked | NameCounts::NotNow => {
                let is_first = self.waits.is_first();
                if starts || is_first {
                    Next::Says
                } else {
                    Next::Nothing
                }
            }
        }
    }
}

/// The agents who signed on from the conversation itself, even if the owner
/// only told them their names and they give them with `--agent`.
fn by_its_run(client: &mut Client, place: &Place) -> Option<Vec<String>> {
    let whose = client
        .call_with_notice(place, Op::WhoseRun, Duration::ZERO, false)
        .ok()?;
    match whose.ok {
        Value::Null => Some(Vec::new()),
        Value::String(name) => Some(vec![name]),
        names => shaped(&names),
    }
}

/// The name of the agent that a place says, and the folder that says it. It counts if the
/// run is nobody's. An agent can go to a folder
/// without a name in the middle of its work, or to one that is nobody's. Claude Code
/// says where it was started, and that is where the agent is at work then. A name in the
/// folder itself goes before that.
///
/// A program can name a folder by a link. A name is looked for in the folders above the
/// real one, as for a command that is typed there. Those above the link are others.
pub(crate) fn whose(
    agent: Option<&str>,
    folder: PathBuf,
    program: Program,
) -> Option<(identity::Named, PathBuf)> {
    let folder = real(&folder)?;
    if let Some(named) = identity::find(agent, &folder).ok()? {
        return Some((named, folder));
    }
    // Codex has no such variable, and one that Claude Code has started may have got it.
    let started_in = env::var_os(CLAUDE_STARTED_IN).filter(|_| program == Program::Claude);
    let started_in = PathBuf::from(started_in?);
    if !started_in.is_absolute() {
        return None;
    }
    let started_in = real(&started_in)?;
    Some((identity::find(None, &started_in).ok()??, started_in))
}

/// The folder that a path really leads to, if there is one.
fn real(folder: &Path) -> Option<PathBuf> {
    folder.canonicalize().ok().filter(|real| real.is_dir())
}

/// Which settings the program read that runs this hook: its hooks have the same environment.
/// Nothing if it was given a folder that nobody else can find by this, or if there may be one
/// that hooks don't get to see.
fn settings(program: Program, variable: impl Fn(&str) -> Option<OsString>) -> Option<SettingsOf> {
    let Some(name) = program.folder_variable() else {
        return Some(SettingsOf::Usual);
    };
    match variable(name).filter(|folder| !folder.is_empty()) {
        None if program == Program::Claude && variable(SCRUB).is_some_and(|it| is_on(&it)) => None,
        None => Some(SettingsOf::Usual),
        Some(folder) => {
            let folder = PathBuf::from(folder);
            let can_be_said = folder.is_absolute() && folder.to_str().is_some();
            can_be_said.then_some(SettingsOf::Folder(folder))
        }
    }
}

/// Whether a switch is on. Somebody can also set it to `0`, to have it off.
fn is_on(switch: &OsStr) -> bool {
    ["1", "true"]
        .iter()
        .any(|on| switch.eq_ignore_ascii_case(on))
}

/// What an agent has to know when it starts and can't go on shift: who is there, and
/// what to do about it. Everything else it hears from `non` once it asks.
fn refused(error: ClientError, report: Report, non: &str) -> Option<String> {
    let on = Command::SignOn { take_over: false };
    let refused = matches!(&error, ClientError::Refused(body) if body.stand_down.is_some());
    if !refused || !matches!(report, Report::Started(_)) {
        return None;
    }
    let mut failed = failed(error, &on);
    failed.hint = hint(non, &failed, &on);
    Some(failed.text())
}

/// A text in the form in which this program hands it to its agent.
fn answer(program: Program, event: &str, text: &str) -> Value {
    match (program, event) {
        (Program::Codex, "Stop") => json!({ "decision": "block", "reason": text }),
        _ => json!({
            "hookSpecificOutput": { "hookEventName": event, "additionalContext": text },
        }),
    }
}

#[cfg(test)]
#[path = "hook_tests.rs"]
mod hook_tests;
