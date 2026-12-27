//! Which AI programs are on this Mac, and how each says that it is signed in. Nonlinear asks
//! the programs themselves, and never looks at a sign-in or a key.
//!
//! What they print can have an e-mail address or a part of a key in it. So nothing of that
//! leaves this file: an answer is one of a few, and every word about it is Nonlinear's own.

use std::collections::HashSet;
use std::env;
use std::ffi::{OsStr, OsString};
use std::io::Read;
use std::os::unix::fs::PermissionsExt;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use nix::unistd::{Uid, User};
use nonlinear_core::Account;
use nonlinear_wire::{AiProgram, SignedIn, before_the_folder, paid};
use rustix::process::{Pid, Signal, kill_process_group};
use serde::Deserialize;

/// How long a program may take for one answer.
const PATIENCE: Duration = Duration::from_secs(3);
/// How often is looked whether it has ended.
const PAUSE: Duration = Duration::from_millis(5);
/// How long is waited for its last words once it has ended. Something that it has started
/// and that goes on can hold them open for ever.
const LAST_WORDS: Duration = Duration::from_secs(1);
/// How much of an answer is read. A real one has a few hundred bytes.
const MOST: u64 = 64 * 1024;
/// How long a version can be.
const VERSION: usize = 40;

/// The page of the maker of GLM that says where the key of its plan goes.
const GUIDE: &str = "https://docs.z.ai/devpack/tool/claude";

/// Where everything of the owner's is that has to do with AI programs. A server only knows
/// what it is given: without this, it starts no program and opens no settings. So a test
/// never gets near the real ones.
#[derive(Debug, Clone)]
pub struct Places {
    /// The owner's home folder.
    pub home: PathBuf,
    /// The folders in which programs are looked for, in this order.
    pub search: Vec<PathBuf>,
    /// The settings folder of `claude`, if it isn't the usual one in the home folder.
    pub claude: Option<PathBuf>,
    /// The same of `codex` in Terminal. The Codex app always takes the usual one.
    pub codex: Option<PathBuf>,
    /// The folder that has those of all accounts. Programs may keep sign-ins there, so it is
    /// outside the data folder and every backup.
    pub accounts: PathBuf,
    /// The `non` that hooks run.
    pub non: Option<PathBuf>,
    /// How long a program may take for one answer.
    pub patience: Duration,
}

impl Places {
    /// The usual places, all of them below one home folder.
    pub fn under(home: &Path) -> Places {
        Places {
            home: home.into(),
            search: vec![home.join(".local/bin")],
            claude: None,
            codex: None,
            accounts: home.join("Library/Application Support/Nonlinear Accounts"),
            non: None,
            patience: PATIENCE,
        }
    }

    /// The real ones of whoever runs this program. Only the finished app may ask for them.
    pub fn of_this_mac() -> Option<Places> {
        let variable = |name: &str| env::var_os(name);
        let this = env::current_exe().and_then(|this| this.canonicalize());
        let account = User::from_uid(Uid::current()).ok().flatten();
        let homes = account.map(|account| account.dir);
        Places::found(variable, this.ok().as_deref(), homes.as_deref())
    }

    /// What `of_this_mac` finds, by the environment, by where this program is, and by the
    /// home folder that the account has whatever `HOME` says.
    ///
    /// Whoever tries out a finished app gives it a `HOME` of its own. Then nothing outside of
    /// that is looked for, or it would start the owner's real programs.
    fn found(
        variable: impl Fn(&str) -> Option<OsString>,
        this: Option<&Path>,
        account: Option<&Path>,
    ) -> Option<Places> {
        let folder = |name: &str| {
            let folder = variable(name).map(PathBuf::from);
            folder.filter(|folder| folder.is_absolute())
        };
        let mut places = Places::under(&folder("HOME")?);
        // It comes with the app, beside the app's own program.
        places.non = this.and_then(Path::parent).map(|folder| folder.join("non"));
        if !account.is_some_and(|account| is_same(account, &places.home)) {
            return Some(places);
        }
        // An app that was started from the Finder gets a PATH with nothing of the owner's in
        // it. So the folders where the makers' own guides and Homebrew put programs come on
        // top.
        let path = variable("PATH").unwrap_or_default();
        let path = env::split_paths(&path).filter(|folder| folder.is_absolute());
        let more = ["/opt/homebrew/bin", "/usr/local/bin"].map(PathBuf::from);
        let mut search: Vec<PathBuf> = path.collect();
        search.append(&mut places.search);
        search.extend(more);
        let mut seen = HashSet::new();
        search.retain(|folder| seen.insert(folder.clone()));
        places.search = search;
        places.claude = folder("CLAUDE_CONFIG_DIR");
        places.codex = folder("CODEX_HOME");
        Some(places)
    }

    /// The first program by this name, if it can be started.
    fn find(&self, name: &str) -> Option<PathBuf> {
        let can_run = |file: &PathBuf| {
            let about = file.metadata();
            about.is_ok_and(|about| about.is_file() && about.permissions().mode() & 0o111 != 0)
        };
        self.search
            .iter()
            .map(|folder| folder.join(name))
            .find(can_run)
    }

    pub(crate) fn has(&self, program: AiProgram) -> bool {
        self.find(command_of(program).0).is_some()
    }

    /// The account's own folder, if it has one.
    pub(crate) fn folder_of(&self, account: &Account) -> Option<PathBuf> {
        let name = account.folder.as_ref()?;
        Some(self.accounts.join(name))
    }
}

/// An AI program as it says that it is, for one account.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Program {
    /// What a person calls it.
    pub name: &'static str,
    /// Where it is. None if it isn't on this Mac, as far as Nonlinear can tell.
    pub path: Option<PathBuf>,
    pub version: Option<String>,
    pub signed_in: SignedIn,
}

/// What a person calls a program.
pub(crate) fn name_of(program: AiProgram) -> &'static str {
    match program {
        AiProgram::Claude => "Claude",
        AiProgram::Codex => "Codex",
        AiProgram::Antigravity => "Antigravity",
    }
}

/// The command, and the words with which it says how it is signed in.
fn command_of(program: AiProgram) -> (&'static str, &'static [&'static str]) {
    match program {
        AiProgram::Claude => ("claude", &["auth", "status"]),
        AiProgram::Codex => ("codex", &["login", "status"]),
        AiProgram::Antigravity => ("agy", &["login", "--status"]),
    }
}

/// The model family of whoever runs on an account.
pub(crate) fn family_of(account: &Account) -> &'static str {
    match account.program {
        AiProgram::Claude if account.own_key => "GLM",
        AiProgram::Claude => "Claude",
        AiProgram::Codex => "Codex",
        AiProgram::Antigravity => "Gemini",
    }
}

pub(crate) fn guide_of(account: &Account) -> Option<&'static str> {
    account.own_key.then_some(GUIDE)
}

/// Asks the program of an account whether it is there and how it is signed in. This takes
/// as long as the program does, and at most `places.patience`.
pub fn look(places: &Places, account: &Account) -> Program {
    let name = name_of(account.program);
    let (command, words) = command_of(account.program);
    let unknown = |why: String| SignedIn::Unknown(why);
    let Some(path) = places.find(command) else {
        return Program {
            name,
            path: None,
            version: None,
            signed_in: unknown(format!("Nonlinear didn't find {name} on this Mac.")),
        };
    };
    let folder = places.folder_of(account);
    let gone = folder.as_ref().is_some_and(|folder| !folder.is_dir());
    let start = |words: &[&str]| starts(&path, words, account.program, folder.as_deref());
    let (version, signed_in) = thread::scope(|scope| {
        let version = scope.spawn(|| {
            let said = ask(start(&["--version"]), places.patience).ok()?;
            version_in(&said.out)
        });
        let signed_in = if gone {
            // The program would make a new one, without the sign-in.
            unknown(
                "The folder of this account isn't there any more. Put it back, or add the account \
                 again under another name."
                    .into(),
            )
        } else if account.own_key {
            unknown(format!(
                "It works with the key of your {} plan. You put that in yourself, so Nonlinear \
                 can't check it.",
                family_of(account)
            ))
        } else {
            match ask(start(words), places.patience) {
                Ok(said) => understood(account.program, &said).unwrap_or_else(|| {
                    unknown(format!(
                        "{name} answered in a way that Nonlinear doesn't know yet, so it can't \
                         tell what this account runs on."
                    ))
                }),
                Err(NoAnswer::NotStarted) => unknown(format!(
                    "{name} is there but can't be started. Try it once in Terminal, then ask \
                     again."
                )),
                Err(NoAnswer::Silent) => unknown(format!(
                    "{name} didn't answer in time. Ask again. If that doesn't help, start it once \
                     in Terminal."
                )),
            }
        };
        (version.join().ok().flatten(), signed_in)
    });
    Program {
        name,
        path: Some(path.clone()),
        version,
        signed_in,
    }
}

/// The same for several accounts, all at once.
pub fn look_at_all(places: &Places, accounts: &[Account]) -> Vec<Program> {
    thread::scope(|scope| {
        let asked: Vec<_> = accounts
            .iter()
            .map(|account| (account, scope.spawn(|| look(places, account))))
            .collect();
        let answers = asked.into_iter().map(|(account, asked)| {
            asked.join().unwrap_or_else(|_| Program {
                name: name_of(account.program),
                path: None,
                version: None,
                signed_in: SignedIn::Unknown(
                    "Asking it failed because of a mistake in Nonlinear.".into(),
                ),
            })
        });
        answers.collect()
    })
}

/// How an AI program is started for an account by whoever wants to know something of it. It
/// gets what `non run` gives an agent's program: nothing that is paid for by use, and the
/// folder of an account that has its own.
pub(crate) fn starts(
    path: &Path,
    words: &[&str],
    program: AiProgram,
    folder: Option<&Path>,
) -> Command {
    let mut command = Command::new(path);
    // Not the folder that the server happens to be in: a project can bring settings along.
    command.args(words).current_dir("/");
    for name in paid() {
        command.env_remove(name);
    }
    if let (Some(name), Some(folder)) = (program.folder_variable(), folder) {
        command.env(name, folder);
        for name in before_the_folder(program) {
            command.env_remove(name);
        }
    }
    command
}

// ---- What they answer ----

/// What a program said, and how it ended.
#[derive(Debug, Default)]
pub(crate) struct Said {
    pub code: Option<i32>,
    pub out: String,
    pub err: String,
}

/// Nothing if it isn't an answer that is known.
fn understood(program: AiProgram, said: &Said) -> Option<SignedIn> {
    match program {
        AiProgram::Claude => claude(said),
        AiProgram::Codex => codex(said),
        AiProgram::Antigravity => antigravity(said),
    }
}

/// As its documentation says (CLI reference, `claude auth status`): JSON, and the code 0 if
/// it is signed in and 1 if not.
fn claude(said: &Said) -> Option<SignedIn> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Status {
        logged_in: bool,
        auth_method: Option<String>,
        /// Not documented. Seen with `claude.ai` as the method, and a key that is used all
        /// the same.
        api_key_source: Option<String>,
        /// Not documented either. `firstParty` is Anthropic itself.
        api_provider: Option<String>,
    }
    let status: Status = serde_json::from_str(&said.out).ok()?;
    let method = status.auth_method.as_deref().unwrap_or_default();
    match (status.logged_in, said.code) {
        (true, Some(0)) => {}
        (false, Some(1)) => return Some(SignedIn::No),
        _ => return None,
    }
    let has_key = status.api_key_source.is_some_and(|key| key != "none");
    let elsewhere = status.api_provider.is_some_and(|by| by != "firstParty");
    match method {
        "api_key" | "api_key_helper" | "third_party" => Some(SignedIn::PaidKey),
        "claude.ai" if has_key || elsewhere => Some(SignedIn::PaidKey),
        "claude.ai" => Some(SignedIn::Plan),
        // One of `claude setup-token` belongs to a plan. A sign-in at the Console without a
        // key costs by use, and nothing says that it is called something else here.
        "oauth_token" => Some(SignedIn::Unknown(
            "Claude is signed in with a token, and doesn't say whether that belongs to a plan. \
             Sign in with your plan, and it will."
                .into(),
        )),
        _ => None,
    }
}

/// As its source says (`codex-rs/cli/src/login.rs`): one line, on standard error, and the
/// code 1 if it isn't signed in. Older versions have other words for a key.
fn codex(said: &Said) -> Option<SignedIn> {
    const PAID: [&str; 3] = [
        "Logged in using an API key",
        "API key configured",
        "Logged in using Amazon Bedrock",
    ];
    let lines = || said.err.lines().chain(said.out.lines()).map(str::trim);
    let says = |start: &str| lines().any(|line| line.starts_with(start));
    match said.code? {
        // Whatever else it says beside that: this one costs money.
        0 if PAID.iter().any(|start| says(start)) => Some(SignedIn::PaidKey),
        0 if lines().any(|line| line == "Logged in using ChatGPT") => Some(SignedIn::Plan),
        0 if says("Logged in using") => Some(SignedIn::Unknown(
            "Codex is signed in, and doesn't say whether that is with a plan. Sign in with \
             ChatGPT, and it will."
                .into(),
        )),
        1 if says("Not logged in") => Some(SignedIn::No),
        _ => None,
    }
}

/// As its documentation says (page "Install", `agy login --status`): the code 0 if it is
/// signed in, 1 otherwise. What it prints isn't documented, and Google also has sign-ins
/// that are paid for by use, so nobody can tell that it is a plan.
fn antigravity(said: &Said) -> Option<SignedIn> {
    match said.code? {
        0 => Some(SignedIn::Unknown(
            "Antigravity is signed in at Google, and doesn't say whether that is with a plan."
                .into(),
        )),
        1 => Some(SignedIn::No),
        _ => None,
    }
}

/// The first word that is a version, such as `2.1.354`. Nothing else is ever taken out of
/// what a program prints.
fn version_in(text: &str) -> Option<String> {
    let is_version = |word: &&str| {
        let of_a_version = |c: char| c.is_ascii_alphanumeric() || ".-+".contains(c);
        word.len() <= VERSION
            && word.starts_with(|c: char| c.is_ascii_digit())
            && word.contains('.')
            && word.chars().all(of_a_version)
    };
    text.split_whitespace()
        .map(|word| word.trim_start_matches('v'))
        .find(is_version)
        .map(str::to_owned)
}

// ---- Asking ----

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum NoAnswer {
    NotStarted,
    /// It takes too long.
    Silent,
}

/// A program that was asked something. If nobody waits for it any more, it ends, together
/// with whatever it has started.
struct Asked(Child);

impl Drop for Asked {
    fn drop(&mut self) {
        // Once it has ended by itself, its number can be another one's.
        if matches!(self.0.try_wait(), Ok(Some(_))) {
            return;
        }
        let _ = kill_process_group(Pid::from_child(&self.0), Signal::KILL);
        let _ = self.0.wait();
    }
}

/// Starts a program, and gives back what it says until it ends. Whoever asks takes out of it
/// what they need, and passes nothing on as it is.
pub(crate) fn ask(mut command: Command, patience: Duration) -> Result<Said, NoAnswer> {
    let until = Instant::now() + patience;
    command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        // So that all of it can be ended at once.
        .process_group(0);
    let mut asked = Asked(command.spawn().map_err(|_| NoAnswer::NotStarted)?);
    let (out, err) = (hear(asked.0.stdout.take()), hear(asked.0.stderr.take()));
    let ended = loop {
        match asked.0.try_wait() {
            Ok(Some(ended)) => break ended,
            Ok(None) if Instant::now() < until => thread::sleep(PAUSE),
            _ => return Err(NoAnswer::Silent),
        }
    };
    let until = Instant::now() + LAST_WORDS;
    Ok(Said {
        code: ended.code(),
        out: out.all(until),
        err: err.all(until),
    })
}

/// What comes out of a program, while it comes.
struct Heard {
    text: Arc<Mutex<Vec<u8>>>,
    reads: Option<thread::JoinHandle<()>>,
}

fn hear(from: Option<impl Read + Send + 'static>) -> Heard {
    let text = Arc::<Mutex<Vec<u8>>>::default();
    let into = Arc::clone(&text);
    let read = move || {
        let Some(from) = from else {
            return;
        };
        let (mut from, mut piece) = (from.take(MOST), [0; 4096]);
        while let Ok(count @ 1..) = from.read(&mut piece) {
            let mut all = into.lock().unwrap_or_else(PoisonError::into_inner);
            all.extend_from_slice(&piece[..count]);
        }
    };
    // Without a thread nothing is heard, and that is no answer that anybody knows.
    let reads = thread::Builder::new().name("answer".into()).spawn(read);
    Heard {
        text,
        reads: reads.ok(),
    }
}

impl Heard {
    fn all(self, until: Instant) -> String {
        let over = || {
            self.reads
                .as_ref()
                .is_none_or(thread::JoinHandle::is_finished)
        };
        while !over() && Instant::now() < until {
            thread::sleep(PAUSE);
        }
        let text = self.text.lock().unwrap_or_else(PoisonError::into_inner);
        String::from_utf8_lossy(&text).into_owned()
    }
}

/// Whether two paths lead to the same place.
pub(crate) fn is_same(one: &Path, other: &Path) -> bool {
    one == other || matches!((one.canonicalize(), other.canonicalize()), (Ok(a), Ok(b)) if a == b)
}

/// Whether a path can be one word of a command that stays: the Mac runs an app that was
/// just downloaded from a place that is another one each time.
pub(crate) fn stays(path: &Path) -> bool {
    !path
        .components()
        .any(|part| part.as_os_str() == OsStr::new("AppTranslocation"))
}

#[cfg(test)]
#[path = "programs_tests.rs"]
mod programs_tests;
