//! Which AI programs are on this Mac, and how each says that it is signed in. Nonlinear asks
//! the programs themselves, and never looks at a sign-in or a key.
//!
//! What they print can have an e-mail address or a part of a key in it. So nothing of that
//! leaves this file: an answer is one of a few, and every word about it is Nonlinear's own.

#[path = "usage/allowances.rs"]
pub(crate) mod allowances;

use std::collections::HashSet;
use std::env;
use std::ffi::{OsStr, OsString};
use std::io::{ErrorKind, Read};
use std::os::fd::AsFd;
use std::os::unix::fs::PermissionsExt;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use nix::unistd::{Uid, User};
use nonlinear_core::Account;
use nonlinear_wire::{ACCOUNTS_FOLDER, AiProgram, SignedIn, before_the_folder, take_out_paid};
use rustix::fs::{OFlags, fcntl_getfl, fcntl_setfl};
use rustix::process::{
    Pid, Signal, WaitId, WaitIdOptions, kill_process, kill_process_group, waitid,
};
use serde::Deserialize;

/// Settings in a work folder can start commands and servers. Include
/// project-only folders even when the program has no separate home.
pub(crate) fn project_settings(path: &str) -> bool {
    let path = format!("/{}/", nonlinear_wire::name_key(path));
    let under = |home: &str| {
        !home.is_empty() && path.contains(&format!("/{}/", nonlinear_wire::name_key(home)))
    };
    AiProgram::ALL
        .into_iter()
        .any(|program| under(program.facts().home))
        || [
            ".gemini",
            ".cursor",
            ".agent",
            ".agents",
            ".windsurf",
            ".opencode",
            ".github/hooks",
            ".github/copilot",
            ".vscode/mcp.json",
            ".mcp.json",
        ]
        .into_iter()
        .any(under)
}

/// How long a program may take for one answer.
const PATIENCE: Duration = Duration::from_secs(3);
/// How often is looked whether it has ended.
const PAUSE: Duration = Duration::from_millis(5);
/// How long is waited for its last words once it has ended. Something that it has started
/// and that goes on can hold them open for ever.
pub(crate) const LAST_WORDS: Duration = Duration::from_secs(1);
/// How much of an answer can be used as a reading.
const MOST: usize = 64 * 1024;
/// How long a version can be.
const VERSION: usize = 40;

/// How large a file of settings is that anybody looks into.
pub(crate) const SETTINGS_BYTES: u64 = 4 * 1024 * 1024;

/// How many programs run at the same time.
const AT_ONCE: usize = 4;

/// What is said about an account whose own folder isn't there.
pub(crate) const GONE: &str = "The account folder is missing. Restore it or add the account again \
                               under a different name.";

pub(crate) const LINK: &str = "A link replaced this account's folder. Nonlinear won't follow it. \
                               Restore the original folder.";

/// Where everything of the owner's is that has to do with AI programs. A server only knows
/// what it is given: without this, it starts no program and opens no settings. So a test
/// never gets near the real ones.
#[derive(Debug, Clone)]
pub struct Places {
    /// The owner's home folder.
    pub home: PathBuf,
    /// The folders in which programs are looked for, in this order.
    pub search: Vec<PathBuf>,
    /// Settings locations that the owner has moved with a program's folder variable.
    pub folders: Vec<(AiProgram, PathBuf)>,
    /// Whether the programs get a token that the environment has for their usual sign-in. Only
    /// where that is the owner's own: a home folder for tests has another sign-in, or none.
    pub tokens: bool,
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
            search: vec![home.join(nonlinear_wire::LOCAL_BIN)],
            folders: Vec::new(),
            tokens: false,
            accounts: home.join(PathBuf::from_iter(ACCOUNTS_FOLDER)),
            non: None,
            patience: PATIENCE,
        }
    }

    /// The real ones of whoever runs this program. Only the finished app may ask for them.
    pub fn of_this_mac() -> Option<Places> {
        let variable = |name: &str| env::var_os(name);
        let this = env::current_exe().and_then(|this| this.canonicalize());
        Places::found(variable, this.ok().as_deref(), home_by_account().as_deref())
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
        let more = nonlinear_wire::OTHER_BINS.map(PathBuf::from);
        let mut search: Vec<PathBuf> = path.collect();
        search.append(&mut places.search);
        search.extend(more);
        let mut seen = HashSet::new();
        search.retain(|folder| seen.insert(folder.clone()));
        places.search = search;
        places.folders = AiProgram::ALL
            .into_iter()
            .filter_map(|program| Some((program, folder(program.folder_variable()?)?)))
            .collect();
        places.tokens = true;
        Some(places)
    }

    /// Where GitHub's own program can be. It isn't started from here: see `gh.rs`.
    pub fn gh(&self) -> Vec<PathBuf> {
        let folders = self.search.iter();
        folders.map(|folder| folder.join("gh")).collect()
    }

    /// The first program by this name, if it can be started.
    pub(crate) fn find(&self, name: &str) -> Option<PathBuf> {
        if name.is_empty() {
            return None;
        }
        self.search
            .iter()
            .map(|folder| folder.join(name))
            .find(|file| can_run(file))
    }

    pub(crate) fn has(&self, program: AiProgram) -> bool {
        self.find(program.facts().command).is_some()
    }

    /// The settings folder of a program's usual sign-in, if it isn't the one in the home folder.
    pub(crate) fn usual_folder(&self, program: AiProgram) -> Option<&Path> {
        self.folders
            .iter()
            .find(|(p, _)| *p == program)
            .map(|(_, path)| path.as_path())
    }

    /// The account's own folder, if it has one.
    pub(crate) fn folder_of(&self, account: &Account) -> Option<PathBuf> {
        let name = account.folder.as_ref()?;
        Some(self.accounts.join(name))
    }

    /// The folder of an account that is to go, by its name. Nothing if that isn't one that
    /// Nonlinear gives: a damaged database mustn't lead anywhere else.
    pub(crate) fn own_folder(&self, name: &str) -> Option<PathBuf> {
        Account::is_folder_name(name).then(|| self.accounts.join(name))
    }
}

pub(crate) fn can_run(file: &Path) -> bool {
    let about = file.metadata();
    about.is_ok_and(|about| about.is_file() && about.permissions().mode() & 0o111 != 0)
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
    pub(crate) folder_problem: bool,
}

/// What a person calls a program.
pub(crate) fn name_of(program: AiProgram) -> &'static str {
    program.facts().name
}

pub(crate) fn guide_of(account: &Account) -> Option<&'static str> {
    account
        .own_key
        .then_some(account.program.facts().glm_guide)
        .flatten()
}

/// Asks the program of an account whether it is there and how it is signed in. This takes
/// as long as the program does, and at most `places.patience`, or until `stop` says so.
pub fn look(places: &Places, account: &Account, stop: &AtomicBool) -> Program {
    let all = look_at_all(places, std::slice::from_ref(account), stop);
    let one = all.into_iter().next();
    one.unwrap_or_else(|| Program::nobody_can_tell(account.program, None, BROKEN.into()))
}

const BROKEN: &str = "Asking it failed because of a mistake in Nonlinear.";

impl Program {
    pub(crate) fn not_asked(places: Option<&Places>, program: AiProgram, why: &str) -> Program {
        let path = places.and_then(|places| places.find(program.facts().command));
        Program::nobody_can_tell(program, path, why.into())
    }

    fn nobody_can_tell(program: AiProgram, path: Option<PathBuf>, why: String) -> Program {
        Program {
            name: name_of(program),
            path,
            version: None,
            signed_in: SignedIn::Unknown(why),
            folder_problem: false,
        }
    }
}

fn version(places: &Places, path: &Path, program: AiProgram, stop: &AtomicBool) -> Option<String> {
    // Never in the folder of an account. A version check could recreate a removed folder.
    let said = ask(
        starts(places, path, &["--version"], program, None),
        places.patience,
        stop,
    )
    .ok()?;
    version_in(&said.out)
}

/// The first versions with both events (the Claude Code changelog and the
/// list in codex-rs/hooks/src/lib.rs). Keep the original hooks when unsure.
pub(crate) fn helper_hooks(places: &Places, program: AiProgram, stop: &AtomicBool) -> bool {
    let since = match program {
        AiProgram::Claude => (2, 0, 43),
        AiProgram::Codex => (0, 133, 0),
        _ => return false,
    };
    let Some(path) = places.find(program.facts().command) else {
        return false;
    };
    let Some(word) = version(places, &path, program, stop) else {
        return false;
    };
    let mut parts = word.split('.').map(|part| part.parse::<u32>());
    matches!((parts.next(), parts.next(), parts.next()),
        (Some(Ok(a)), Some(Ok(b)), Some(Ok(c))) if (a, b, c) >= since)
}

/// The same for several accounts, a few at a time.
pub fn look_at_all(places: &Places, accounts: &[Account], stop: &AtomicBool) -> Vec<Program> {
    enum Answer {
        Version(Option<String>),
        SignedIn(Result<SignedIn, &'static str>),
    }
    let is_asked = |program: &AiProgram| accounts.iter().any(|one| one.program == *program);
    let there = AiProgram::ALL.into_iter().filter(is_asked);
    let there = there.filter_map(|one| Some((one, places.find(one.facts().command)?)));
    let there: Vec<(AiProgram, PathBuf)> = there.collect();
    let path_of = |program: AiProgram| {
        let found = there.iter().find(|(one, _)| *one == program);
        found.map(|(_, path)| path)
    };
    // Each program once for its version, which is the same for all of its accounts, and then
    // once for each account.
    let count = there.len() + accounts.len();
    let mut answers = a_few_at_a_time(count, |nth| {
        let Some(account) = nth.checked_sub(there.len()) else {
            let (program, path) = &there[nth];
            return Answer::Version(version(places, path, *program, stop));
        };
        let account = &accounts[account];
        Answer::SignedIn(match path_of(account.program) {
            Some(path) => check_sign_in(places, account, path, stop),
            None => Ok(SignedIn::Unknown(format!(
                "Nonlinear didn't find {} on this Mac.",
                name_of(account.program)
            ))),
        })
    });
    let of_accounts = answers.split_off(there.len());
    let programs = accounts.iter().zip(of_accounts).map(|(account, answer)| {
        let nth = there.iter().position(|(one, _)| *one == account.program);
        let version = match nth.map(|nth| &answers[nth]) {
            Some(Some(Answer::Version(version))) => version.clone(),
            _ => None,
        };
        if account.program == AiProgram::Other {
            return Program::nobody_can_tell(
                account.program,
                None,
                "Start this command in Terminal.".into(),
            );
        }
        let path = path_of(account.program).cloned();
        match answer {
            Some(Answer::SignedIn(signed_in)) => Program {
                name: name_of(account.program),
                path,
                version,
                folder_problem: signed_in.is_err(),
                signed_in: signed_in.unwrap_or_else(|why| SignedIn::Unknown(why.into())),
            },
            _ => Program::nobody_can_tell(account.program, path, BROKEN.into()),
        }
    });
    programs.collect()
}

/// Does as many things as there are, never more than `AT_ONCE` at the same time, and gives
/// back what came of each. Nothing where it went wrong.
fn a_few_at_a_time<T: Send>(count: usize, work: impl Fn(usize) -> T + Sync) -> Vec<Option<T>> {
    let next = AtomicUsize::new(0);
    let done: Mutex<Vec<Option<T>>> = Mutex::new((0..count).map(|_| None).collect());
    let works = || {
        loop {
            let nth = next.fetch_add(1, Ordering::SeqCst);
            if nth >= count {
                return;
            }
            let one = work(nth);
            done.lock().unwrap_or_else(PoisonError::into_inner)[nth] = Some(one);
        }
    };
    thread::scope(|scope| {
        let all: Vec<_> = (0..count.min(AT_ONCE))
            .map(|_| scope.spawn(works))
            .collect();
        for one in all {
            let _ = one.join();
        }
    });
    done.into_inner().unwrap_or_else(PoisonError::into_inner)
}

/// How an account is signed in, as its program says.
pub(crate) fn signed_in(
    places: &Places,
    account: &Account,
    path: &Path,
    stop: &AtomicBool,
) -> SignedIn {
    check_sign_in(places, account, path, stop).unwrap_or_else(|why| SignedIn::Unknown(why.into()))
}

/// Only a missing or replaced folder prevents opening the sign-in itself.
fn check_sign_in(
    places: &Places,
    account: &Account,
    path: &Path,
    stop: &AtomicBool,
) -> Result<SignedIn, &'static str> {
    let name = name_of(account.program);
    let folder = places.folder_of(account);
    let unknown = |why: String| SignedIn::Unknown(why);
    if let Some(folder) = &folder
        && !is_own_folder(folder)
    {
        // The program would make a new one, or follow a link to another sign-in.
        return Err(if folder.is_symlink() { LINK } else { GONE });
    }
    if let Some(folder) = &folder
        && (account.own_key || account.program == AiProgram::Dsh)
    {
        let at = crate::hooks::as_read(places, folder);
        return Ok(unknown(if account.own_key {
            format!(
                "Set up your GLM Coding Plan key for {name} in {at}. Nonlinear can’t check it.{}",
                if account.program == AiProgram::Claude {
                    ""
                } else {
                    " Not tried yet. It may not work."
                }
            )
        } else {
            format!("Set up DeepSeek Harness in {at} before starting an agent.")
        }));
    }
    let Some(words) = account.program.facts().who else {
        return Ok(unknown(match folder {
            Some(folder) => format!(
                "Check your sign-in in {name}. This account’s settings are in {}.",
                crate::hooks::as_read(places, &folder)
            ),
            None => format!("Check your sign-in in {name}."),
        }));
    };
    let command = starts(places, path, words, account.program, folder.as_deref());
    let retry = "Choose “Check again” in setup or “Refresh” in AI accounts.";
    Ok(match ask(command, places.patience, stop) {
        Ok(said) => understood(account.program, &said).unwrap_or_else(|| {
            unknown(format!(
                "Nonlinear couldn't read the response from {name} or determine how this account is \
                 signed in."
            ))
        }),
        Err(NoAnswer::NotStarted) => unknown(format!(
            "Nonlinear found {name} but couldn't start it. Open it in Terminal. {retry}"
        )),
        Err(NoAnswer::Silent) => unknown(format!(
            "{name} didn't answer in time. {retry} If that doesn't help, start it once in Terminal."
        )),
    })
}

/// How many times as long signing out may take: the program may tell its maker.
const SIGNING_OUT: u32 = 5;

/// Has the program of an account sign out in the account's own folder, and asks it whether it
/// has. The folder has to be there: without one, the program would sign out of its usual sign-in.
/// The error is a sentence of Nonlinear's own.
///
/// For Claude: code.claude.com/docs/en/cli-reference, `claude auth logout`. That page doesn't say
/// how it ends if it fails, so what `claude auth status` says afterwards is what counts. For
/// Codex: learn.chatgpt.com/docs/auth, `codex logout`. Its source (`compute_store_key` in
/// `codex-rs/login/src/auth/storage.rs`) finds the sign-in in the Keychain by the path of the
/// folder, and so does Claude Code (`authentication`, "Credential management").
pub(crate) fn sign_out(
    places: &Places,
    program: AiProgram,
    folder: &Path,
    stop: &AtomicBool,
) -> Result<(), String> {
    let name = name_of(program);
    let Some(words) = program
        .facts()
        .sign_out
        .filter(|_| program.folder_variable().is_some())
    else {
        return Err(format!("Sign out in {name} before removing this account."));
    };
    if !is_own_folder(folder) {
        return Err("The account's folder isn't there.".into());
    }
    let path = places.find(program.facts().command);
    let path = path.ok_or_else(|| format!("Nonlinear didn't find {name} on this Mac."))?;
    // As for a run, hide the shared profiles. Otherwise signing out here could also
    // end a Console sign-in without a key outside this account's folder.
    let start = |words: &[&str]| starts(places, &path, words, program, Some(folder));
    let silent = |why| match why {
        NoAnswer::NotStarted => format!("{name} is there but can't be started."),
        NoAnswer::Silent => format!("{name} didn't answer in time."),
    };
    ask(start(words), places.patience * SIGNING_OUT, stop).map_err(silent)?;
    // Signing out may have moved or replaced the folder.
    if !is_own_folder(folder) {
        return Err("The account's folder changed while signing out.".into());
    }
    let Some(check) = program.facts().who else {
        return Err(format!("Check in {name} that you’re signed out."));
    };
    let said = ask(start(check), places.patience, stop).map_err(silent)?;
    match understood(program, &said) {
        Some(SignedIn::No) => Ok(()),
        Some(_) => Err(format!("{name} says that it is still signed in.")),
        None => Err(format!("{name} doesn't say whether it is signed out.")),
    }
}

/// How an AI program is started for an account by whoever wants to know something of it. It
/// gets what `non run` gives an agent's program: nothing that is paid for by use, and the
/// folder of an account that has its own. What `places` didn't take over from the environment,
/// it doesn't get either.
pub(crate) fn starts(
    places: &Places,
    path: &Path,
    words: &[&str],
    program: AiProgram,
    folder: Option<&Path>,
) -> Command {
    let mut command = Command::new(path);
    // Not the folder that the server happens to be in: a project can bring settings along.
    command.args(words).current_dir("/");
    take_out_paid(&mut command, &[]);
    command.env("HOME", &places.home);
    for one in AiProgram::ALL {
        let own = folder.filter(|_| one == program);
        if let Some(name) = one.folder_variable() {
            match own.or(places.usual_folder(one)) {
                Some(folder) => command.env(name, folder),
                None => command.env_remove(name),
            };
        }
        if own.is_some() || !places.tokens {
            for name in before_the_folder(one) {
                command.env_remove(name);
            }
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
        // Only add a status command when we can recognize its answer.
        _ => None,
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
pub(crate) fn version_in(text: &str) -> Option<String> {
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

/// A program that was asked something. When nobody waits for it any more, it ends, together
/// with whatever it has started. Something that means to go on has a group of its own.
pub(crate) struct Asked {
    pub(crate) program: Child,
    /// From then on its number can be another one's.
    is_over: bool,
}

impl Asked {
    /// A chat keeps its input open. A question about the program has none.
    /// Both end with all their children, including after a failed start of a reader.
    pub(crate) fn start(
        mut command: Command,
        input: Stdio,
        output: Stdio,
    ) -> Result<Self, NoAnswer> {
        use std::os::unix::ffi::OsStrExt;
        for (name, _) in env::vars_os() {
            if name.as_bytes().starts_with(b"NONLINEAR_") || name == "FLEET_AGENT" {
                command.env_remove(name);
            }
        }
        command
            .stdin(input)
            .stdout(output)
            .stderr(Stdio::piped())
            .process_group(0);
        Ok(Self {
            program: command.spawn().map_err(|_| NoAnswer::NotStarted)?,
            is_over: false,
        })
    }

    /// Whether it has ended. The system still keeps its number then, so that nobody else can
    /// have it before the rest of its group is gone too.
    pub(crate) fn has_ended(&self) -> bool {
        let look = WaitIdOptions::EXITED | WaitIdOptions::NOWAIT | WaitIdOptions::NOHANG;
        !matches!(
            waitid(WaitId::Pid(Pid::from_child(&self.program)), look),
            Ok(None)
        )
    }

    /// Asks only the program itself. What it has started is its own to end, and whoever asks
    /// still ends all of them by letting go of this.
    pub(crate) fn ask_to_end(&self) {
        if !self.is_over {
            let _ = kill_process(Pid::from_child(&self.program), Signal::TERM);
        }
    }

    /// Ends whatever is left of its group, and says what the program itself ended with.
    pub(crate) fn code(&mut self) -> Option<i32> {
        self.end()
    }

    fn end(&mut self) -> Option<i32> {
        if !self.is_over {
            let _ = kill_process_group(Pid::from_child(&self.program), Signal::KILL);
        }
        self.is_over = true;
        self.program.wait().ok()?.code()
    }
}

impl Drop for Asked {
    fn drop(&mut self) {
        self.end();
    }
}

/// Starts a program, and gives back what it says until it ends. Whoever asks takes out of it
/// what they need, and passes nothing on as it is. Once `stop` says so, it is given up on: the
/// server ends, and nobody would be there to end the program.
pub(crate) fn ask(
    command: Command,
    patience: Duration,
    stop: &AtomicBool,
) -> Result<Said, NoAnswer> {
    ask_until(command, patience, stop, Stdio::null(), |_, _| Ok(false))
}

/// A program that stays open for questions can be stopped as soon as it has answered.
fn ask_until(
    command: Command,
    patience: Duration,
    stop: &AtomicBool,
    input: Stdio,
    answered: impl FnMut(&mut Child, &[u8]) -> Result<bool, NoAnswer>,
) -> Result<Said, NoAnswer> {
    ask_up_to(command, patience, stop, input, MOST, answered)
}

/// A document reader has a whole attachment on standard input. Never use
/// the larger allowance for answers about the owner's programs.
pub(crate) fn read_document(
    command: Command,
    file: std::fs::File,
    stop: &AtomicBool,
) -> Option<Option<String>> {
    let said = ask_up_to(
        command,
        // The first start after an update takes a second or two by itself, and a long PDF more.
        Duration::from_secs(20),
        stop,
        Stdio::from(file),
        nonlinear_wire::MAX_TEXT,
        |_, _| Ok(false),
    )
    .ok()?;
    Some((said.code == Some(0) && !said.out.trim().is_empty()).then_some(said.out))
}

fn ask_up_to(
    command: Command,
    patience: Duration,
    stop: &AtomicBool,
    input: Stdio,
    most: usize,
    mut answered: impl FnMut(&mut Child, &[u8]) -> Result<bool, NoAnswer>,
) -> Result<Said, NoAnswer> {
    let over = |until: Instant| Instant::now() >= until || stop.load(Ordering::SeqCst);
    let mut until = Instant::now() + patience;
    if over(until) {
        return Err(NoAnswer::Silent);
    }
    let mut asked = Asked::start(command, input, Stdio::piped())?;
    let mut out = Heard::from(asked.program.stdout.take());
    let mut err = Heard::from(asked.program.stderr.take());
    let mut ended = false;
    let mut heard = None;
    let answered = loop {
        if !ended && asked.has_ended() {
            ended = true;
            until = Instant::now() + LAST_WORDS;
        }
        // Check the last words too. A short-lived program can finish before
        // the first look, and a long answer may still say that it used a model.
        let more = out.hear(most) | err.hear(MOST);
        let changed = heard != Some(out.text.len());
        if changed {
            if answered(&mut asked.program, &out.text)? {
                break true;
            }
            // After a long introduction only keep the unfinished line. A turn
            // itself can be as long as a line in a session file.
            if out.is_too_long {
                if let Some(end) = out.text.iter().rposition(|b| *b == b'\n') {
                    out.text.drain(..=end);
                } else if out.text.len() as u64 >= crate::usage::LINE {
                    out.text.clear();
                }
            }
            heard = Some(out.text.len());
        }
        if err.is_too_long {
            err.text.clear();
        }
        if ended && (!more || over(until)) {
            break false;
        }
        if over(until) {
            return Err(NoAnswer::Silent);
        }
        if !changed || !out.is_too_long {
            thread::sleep(PAUSE);
        }
    };
    if !answered && (out.is_too_long || err.is_too_long) {
        // The first part of it could say something that the rest takes back.
        return Ok(Said::default());
    }
    Ok(Said {
        code: if answered { Some(0) } else { asked.end() },
        out: out.text(),
        err: err.text(),
    })
}

/// What comes out of a program, while it comes.
struct Heard<R> {
    /// Nothing once that is over.
    from: Option<R>,
    text: Vec<u8>,
    is_too_long: bool,
}

pub(crate) fn never_waits(from: &impl AsFd) -> rustix::io::Result<()> {
    let flags = fcntl_getfl(from)?;
    fcntl_setfl(from, flags | OFlags::NONBLOCK)
}

impl<R: Read + AsFd> Heard<R> {
    fn from(from: Option<R>) -> Self {
        // Reading never waits: something that goes on could keep it waiting for ever. Where
        // that can't be had, nothing is heard, and that is no answer that anybody knows.
        Heard {
            from: from.filter(|from| never_waits(from).is_ok()),
            text: Vec::new(),
            is_too_long: false,
        }
    }

    /// Takes what there is, and says whether more can come.
    fn hear(&mut self, most: usize) -> bool {
        let before = self.text.len();
        let mut piece = [0; 4096];
        while let Some(from) = &mut self.from {
            match from.read(&mut piece) {
                Ok(count @ 1..) => {
                    self.text.extend_from_slice(&piece[..count]);
                    self.is_too_long |= self.text.len() > most;
                    if self.text.len() - before >= MOST {
                        return true;
                    }
                }
                Err(error) if error.kind() == ErrorKind::WouldBlock => return true,
                Err(error) if error.kind() == ErrorKind::Interrupted => {}
                _ => self.from = None,
            }
        }
        false
    }

    fn text(&self) -> String {
        String::from_utf8_lossy(&self.text).into_owned()
    }
}

/// The home folder that the Mac has for whoever runs this program, whatever `HOME` says.
pub(crate) fn home_by_account() -> Option<PathBuf> {
    let account = User::from_uid(Uid::current()).ok().flatten();
    account.map(|account| account.dir)
}

/// Whether the folder of an account is there itself. A link leads to a folder that somebody else
/// has, such as that of the usual sign-in, and what is changed there isn't this account's.
pub(crate) fn is_own_folder(path: &Path) -> bool {
    path.symlink_metadata().is_ok_and(|it| it.is_dir())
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
