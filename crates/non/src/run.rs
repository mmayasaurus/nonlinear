//! `non run`: starts an agent program on the agent's shift.
//!
//! It signs on, starts the companion in `follow`, and then becomes the program. So the
//! program's exit code, its terminal and every signal are its own, with nothing in
//! between that could pass them on wrongly or twice.

use std::env;
use std::ffi::OsString;
use std::io::{self, IsTerminal};
use std::os::unix::process::CommandExt;
use std::path::{Component, Path, PathBuf, absolute};
use std::process::{self, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_wire::{
    ACCOUNTS_FOLDER, AiProgram, Op, PAID, Place, RunsOn, SettingsOf, before_the_folder,
    is_readable_line, paid, quoted,
};
use uuid::Uuid;

use crate::args;
use crate::client::{Client, ClientError, home, shaped};
use crate::ending::{Ending, Failed};
use crate::follow::Follow;
use crate::hook::{longest, within};
use crate::identity::{self, Named};
use crate::output::{To, What, print};
use crate::place::{self, CLAUDE_RUN, CODEX_RUN, CODEX_THREAD, PROGRAM, RUN};
use crate::words::{
    NOT_RUNNING, SPELLING, WHO, before_the_start, failed, hint, nobody, retired, unknown,
};

/// What a shell says of a program that isn't there, and of one that can't be started.
const NOT_THERE: u8 = 127;
const NOT_STARTED: u8 = 126;

/// How long signing on may take. A server that isn't there keeps nobody from working.
const LONGEST: Duration = Duration::from_secs(3);

/// How long is waited for the run before this one to be over. Its companion says so
/// only after it has ended, and the next one may be quicker.
const BEFORE: Duration = Duration::from_secs(2);
const PAUSE: Duration = Duration::from_millis(100);

/// What the help says about all this.
pub(crate) fn help() -> String {
    let mut text = String::from(
        "Put -- before the program, so that its options stay its own.\n\n\
         While it runs, Nonlinear knows that you are at work. When it ends, what you have\n\
         claimed stays yours for up to 30 minutes, and your next run here goes on with it.\n\
         If Nonlinear isn't running, the program starts all the same.\n\n\
         It runs on the account that the owner has chosen for you. If that has a folder of its\n\
         own, the program gets it in CLAUDE_CONFIG_DIR or CODEX_HOME, and no token of your\n\
         shell that would go before the sign-in in there.\n\n\
         Start the agent first, and let it claim. What is claimed by hand before the start\n\
         can pass for somebody else's work in this folder, and then nothing is started.\n\n\
         A script that starts an agent again when it crashes: inside the script, start the\n\
         agent with `non run -- PROGRAM`, and not the script itself. Otherwise the crash\n\
         isn't noticed, and the next one is told that the last one is still at work.\n\n\
         The program gets the terminal, or else nothing on standard input. With --stdin it\n\
         gets what comes there.\n\n\
         The exit code is the program's own. If it can't be started: 127 it isn't there,\n\
         126 it can't be run, 2 you are retired or already at work in another run,\n\
         1 anything else.\n\n\
         So that nobody pays by accident, these variables are taken out of the program's\n\
         environment. It uses the sign-in of the plan instead. To keep one: --keep-env NAME\n",
    );
    for (whose, names) in PAID {
        text.push_str(&format!("  For {whose}:\n"));
        for name in names {
            text.push_str(&format!("    {name}\n"));
        }
    }
    text.push_str("An agent on an account with a folder of its own doesn't get these either:\n");
    for (whose, name) in goes_before() {
        text.push_str(&format!("  For {whose}:\n    {name}\n"));
    }
    text.push_str(
        "Every other variable stays. Those that are called like a key are named once, without\n\
         what is in them. A key in the program's own settings isn't touched.\n\n\
         Example:\n  non run -- claude -p \"Take the next issue\"",
    );
    text
}

/// Everything that a program would take before the sign-in in an account's folder, by whose
/// program it is.
fn goes_before() -> impl Iterator<Item = (&'static str, &'static str)> {
    let named = |program| match program {
        AiProgram::Claude => "Claude Code",
        AiProgram::Codex => "Codex",
        AiProgram::Antigravity => "Antigravity",
    };
    let all = AiProgram::ALL.into_iter();
    all.flat_map(move |program| {
        let names = before_the_folder(program).iter();
        names.map(move |name| (named(program), *name))
    })
}

/// What was typed.
pub(crate) struct Run<'a> {
    pub agent: Option<&'a str>,
    pub stdin: bool,
    pub keep_env: &'a [String],
    /// The program and its words.
    pub command: &'a [String],
    pub json: bool,
}

/// Why the program isn't started.
struct Stopped {
    failed: Failed,
    /// The exit code, if it isn't the one that the failure has by itself.
    code: Option<u8>,
}

impl From<Failed> for Stopped {
    fn from(failed: Failed) -> Stopped {
        Stopped { failed, code: None }
    }
}

impl From<String> for Stopped {
    fn from(why: String) -> Stopped {
        Failed::new(why).into()
    }
}

impl Run<'_> {
    /// Becomes the program. This only comes back if that can't be done, with an exit
    /// code.
    pub(crate) fn start(&self) -> u8 {
        let Stopped { failed, code: own } = self.become_the_program();
        let code = Ending::new(self.json, false).end(Err(failed), None);
        own.unwrap_or(code)
    }

    fn become_the_program(&self) -> Stopped {
        match self.prepare() {
            Ok(mut program) => {
                let error = program.exec();
                let code = match error.kind() {
                    io::ErrorKind::NotFound => NOT_THERE,
                    _ => NOT_STARTED,
                };
                self.cant_start(&format!("can't be started. Details: {error}"), code)
            }
            Err(stopped) => stopped,
        }
    }

    fn cant_start(&self, why: &str, code: u8) -> Stopped {
        let name = self.command.first().map(String::as_str).unwrap_or_default();
        let failed = Failed::new(format!("The program below {why}\n{}", quoted("", name)));
        Stopped {
            failed,
            code: Some(code),
        }
    }

    fn prepare(&self) -> Result<Command, Stopped> {
        let (program, words) = self
            .command
            .split_first()
            .ok_or_else(|| Failed::new("Say which program to start."))?;
        let goes_before = |name: &&String| goes_before().any(|(_, one)| one == *name);
        if let Some(name) = self.keep_env.iter().find(goes_before) {
            return Err(Failed::new(format!(
                "This variable can't be kept or taken out by hand, so nothing was started. Its \
                 program would take it before the sign-in of an account with a folder of its own. \
                 So an agent on such an account never gets it, and every other agent does:\n{}\n\
                 Leave out --keep-env for it.",
                quoted("", name)
            ))
            .into());
        }
        if let Some(name) = self
            .keep_env
            .iter()
            .find(|name| !paid().any(|one| one == *name))
        {
            return Err(Failed::new(format!(
                "This variable isn't one of those that are taken out, so nothing has to keep \
                 it. If it is there, the program gets it:\n{}\nWhich ones are taken out: non run \
                 --help",
                quoted("", name)
            ))
            .into());
        }
        // Before anybody is told that it runs.
        if !is_there(program) {
            let why = "isn't there, so nothing was started. Check how it is spelled. Without a \
                       \"/\" in it, it has to be in one of the folders of PATH.";
            return Err(self.cant_start(why, NOT_THERE));
        }
        // As a whole path from here on. The program can go to another folder, and its
        // companion starts in another one.
        let home = home()?;
        let home = absolute(&home).unwrap_or(home);
        let here = place::here()?;
        let named = identity::find(self.agent, &here.folder).map_err(|why| why.to_string())?;
        let named = named.ok_or_else(nobody)?;
        // A run always has a new name, also if it is started inside another one.
        let run = Uuid::new_v4().to_string();
        let place = Place {
            program: label(program),
            session: Some(run.clone()),
            program_run: None,
            settings: None,
            ..here
        };
        let (runs_on, key) = match sign_on(&home, &named, &place) {
            Ok((runs_on, key)) => (Some(runs_on), key),
            Err(Trouble::Stop(stopped)) => return Err(stopped),
            Err(Trouble::Later(why)) => {
                self.say(&format!(
                    "{why}\nThe program starts all the same, on its usual sign-in. If this agent \
                     has an account with a folder of its own, this run isn't on it."
                ));
                // The old name may belong to somebody else by the time the server is back.
                let mut client = Client::hurried(home.clone(), LONGEST);
                let name = named.name.clone();
                let key = within(PAUSE, move || client.local_crew_key(&name)).flatten();
                (None, key)
            }
        };
        let signed_on = runs_on.is_some();
        let follow = Follow::new(&named.name, &place, signed_on, key);
        if !follow.start(process::id(), &home) {
            // Then nothing will be heard of this run by itself, and it mustn't look as if.
            follow.say_that_it_is_over(&home);
            self.say(
                "Nonlinear won't notice when this program ends, because `non` couldn't start what \
                 looks after that. The program starts all the same.",
            );
        }

        let mut command = Command::new(program);
        command
            .args(words)
            .env("NONLINEAR_AGENT", &named.name)
            .env("NONLINEAR_HOME", &home)
            .env(RUN, run)
            .env(PROGRAM, &place.program)
            // Those are names of the run around this one.
            .env_remove(CLAUDE_RUN)
            .env_remove(CODEX_RUN)
            .env_remove(CODEX_THREAD);
        if let Some(runs_on) = &runs_on {
            if let (false, Some(label)) = (runs_on.known, &runs_on.label) {
                self.say(&format!(
                    "This agent is to run on the account below, and Nonlinear has none by that \
                     name. So the program starts on its usual sign-in. The owner can choose \
                     another account on the page of the crew.\n{}",
                    quoted("", label)
                ));
            }
            if let Some(why) = not_for(runs_on, &place.program) {
                self.say(&why);
            }
        }
        // Also if nobody could be asked: then it is to be on its usual sign-in, as is said above.
        let usual = env::home_dir().map(|user| user.join(PathBuf::from_iter(ACCOUNTS_FOLDER)));
        let changes = folders(runs_on.as_ref(), usual.as_deref(), |name| env::var_os(name));
        for (name, folder) in changes {
            match folder {
                Some(folder) => command.env(name, folder),
                None => command.env_remove(name),
            };
        }
        for name in paid().filter(|name| !self.keep_env.iter().any(|kept| kept == name)) {
            command.env_remove(name);
        }
        // Some programs read whatever is open there to its end, which may never come.
        if !self.stdin && !io::stdin().is_terminal() {
            command.stdin(Stdio::null());
        }
        let keys = keys_left(&command);
        if !keys.is_empty() {
            self.say(&format!(
                "The program also gets these variables. By their names they hold keys, and they \
                 were set where you typed this:\n{}\nIf it needs none of them, take them out \
                 first: env -u NAME non run -- PROGRAM",
                quoted("", &keys.join("\n"))
            ));
        }
        Ok(command)
    }

    /// Something to know that keeps nothing from going on.
    fn say(&self, text: &str) {
        print(To::Errors, What::Text(text));
    }
}

/// What a program gets from here that is called like a key. No list of what to take out is
/// ever complete, so this is for whoever starts it. Only the names, never what is in them.
fn keys_left(command: &Command) -> Vec<String> {
    let like_a_key = |name: &str| {
        // So that each of these can also be the whole name.
        let name = format!("_{}", name.to_uppercase());
        let ends = ["_API_KEY", "_ACCESS_KEY", "_TOKEN", "_SECRET", "_PASSWORD"];
        ends.iter().any(|end| name.ends_with(end))
    };
    let own: Vec<_> = command.get_envs().map(|(name, _)| name).collect();
    let left = env::vars_os().filter(|(name, value)| !value.is_empty() && !own.contains(&&**name));
    let names = left.filter_map(|(name, _)| name.into_string().ok());
    let mut names: Vec<String> = names
        .filter(|name| like_a_key(name) && is_readable_line(name))
        .collect();
    names.sort();
    names
}

/// Why nobody is signed on.
enum Trouble {
    /// Nonlinear says that it can't be.
    Stop(Stopped),
    /// It couldn't be asked. The companion tries again.
    Later(String),
}

/// What came of asking to come on shift.
enum Came {
    /// On shift, and this is the account that the program is to run on.
    On(RunsOn, Option<String>),
    /// The server's word about the account can't be read.
    Unreadable,
    /// The crew has nobody by that name. With a name: the owner retired whoever had it.
    Nobody(Option<String>),
    LeftOut(String),
}

/// Signs on, and gives back which account the program is to run on.
fn sign_on(home: &Path, named: &Named, place: &Place) -> Result<(RunsOn, Option<String>), Trouble> {
    let most = longest(LONGEST, "NON_TEST_LONGEST");
    let until = Instant::now() + longest(BEFORE, "NON_TEST_BEFORE");
    loop {
        let (mut client, name, mut place) = (
            Client::hurried(home.into(), most),
            named.name.clone(),
            place.clone(),
        );
        let asked = within(most, move || {
            let mut key = None;
            if !client.for_run(&name, &mut key, Duration::ZERO)? {
                let retired = client.retired(&place, &name);
                if retired.is_none()
                    && let Some(why) = client.left_out(&place, &name)
                {
                    return Ok(Came::LeftOut(why));
                }
                return Ok(Came::Nobody(retired));
            }
            // First, because without its account nobody comes on shift. Also not if the answer
            // isn't known: then nothing is started, and a sign-on would keep the next run out.
            let runs_on = client.call(&place, Op::RunsOn, Duration::ZERO)?;
            let Some(runs_on) = shaped::<RunsOn>(&runs_on.ok) else {
                return Ok(Came::Unreadable);
            };
            // The agent may have been moved since we were told where to start. The folder helps
            // only the account's own program: any other is on its usual sign-in.
            let folder = runs_on.folder.as_ref();
            place.settings = Some(
                match folder.filter(|_| for_another(&runs_on, &place.program).is_none()) {
                    Some(folder) => SettingsOf::Folder(folder.clone()),
                    None => SettingsOf::Usual,
                },
            );
            let on = Op::SignOn {
                hooked: false,
                wrapped: true,
                take_over: false,
            };
            client.call(&place, on, Duration::ZERO)?;
            Ok(Came::On(runs_on, key))
        });
        let error = match asked {
            Some(Ok(Came::On(runs_on, key))) => return Ok((runs_on, key)),
            Some(Ok(Came::Unreadable)) => {
                let why = "Nonlinear answered in a way that this `non` doesn't know, so it can't \
                           tell which account this agent runs on. Both have to be from the same \
                           version.\nNothing was started.";
                return Err(Trouble::Stop(why.to_owned().into()));
            }
            Some(Ok(Came::Nobody(Some(name)))) => {
                let mut failed = retired(&name);
                failed.message.push_str("\nNothing was started.");
                return Err(Trouble::Stop(failed.into()));
            }
            Some(Ok(came @ (Came::Nobody(None) | Came::LeftOut(_)))) => {
                let who = unknown(named);
                let advice = if let Came::LeftOut(why) = &came {
                    why
                } else {
                    SPELLING
                };
                let why = format!("{WHO}\n{who}\n{advice}\nNothing was started.");
                return Err(Trouble::Stop(why.into()));
            }
            Some(Err(error)) => error,
            None => ClientError::Late(LONGEST),
        };
        let refused = match &error {
            ClientError::Refused(body) => body,
            ClientError::Words(why) => return Err(Trouble::Later(why.clone())),
            _ => return Err(Trouble::Later(NOT_RUNNING.into())),
        };
        let ends_soon = refused.detail["same_place"] == true;
        if ends_soon && Instant::now() < until {
            thread::sleep(PAUSE);
            continue;
        }
        let nameless = ends_soon && refused.detail["no_run"] == true;
        let on = args::Command::SignOn { take_over: false };
        let mut failed = failed(error, &on);
        failed.hint = match nameless {
            true => Some(before_the_start(&failed)),
            false => hint(&failed, &on),
        };
        failed.message.push_str("\nNothing was started.");
        return Err(Trouble::Stop(failed.into()));
    }
}

/// Where a run keeps what the owner has in a program's variable while an account's folder is in
/// there, so that a run inside of it finds the usual sign-in again.
fn kept_in(name: &str) -> String {
    format!("NONLINEAR_USUAL_{name}")
}

/// What has to change in the program's environment, so that it runs on its agent's account
/// and on no other: the folder of an account that has its own, without what its program would
/// take before the sign-in in there. In a run that was started inside another one, the folder
/// of that one's account goes, and the owner's own comes back. A folder that the owner has set
/// themselves stays.
///
/// Those of the accounts are where the server says, and in `usual`: a server that can't be asked,
/// or that knows of no accounts, says nothing of them.
///
/// Only folders come back. A token that was taken out is a secret, and isn't left lying in the
/// environment of an agent on another account.
fn folders(
    runs_on: Option<&RunsOn>,
    usual: Option<&Path>,
    variable: impl Fn(&str) -> Option<OsString>,
) -> Vec<(String, Option<OsString>)> {
    let program = runs_on.and_then(|runs_on| runs_on.program);
    let own = program.and_then(AiProgram::folder_variable);
    let own = own.zip(runs_on.and_then(|runs_on| runs_on.folder.as_deref()));
    let said = runs_on.and_then(|runs_on| runs_on.all.as_deref());
    let is_an_accounts = |folder: &OsString| {
        let mut all = said.into_iter().chain(usual);
        // One that goes up again isn't in there, however it begins. No account's does.
        all.any(|all| {
            let rest = Path::new(folder).strip_prefix(all);
            rest.is_ok_and(|rest| !rest.components().any(|part| part == Component::ParentDir))
        })
    };
    let mut changes = Vec::new();
    let names = AiProgram::ALL
        .into_iter()
        .filter_map(AiProgram::folder_variable);
    for name in names {
        let (set, kept) = (variable(name), variable(&kept_in(name)));
        let owners = match set.as_ref().is_some_and(is_an_accounts) {
            true => kept.clone().filter(|kept| !is_an_accounts(kept)),
            false => set.clone(),
        };
        let (now, keep) = match own.filter(|(own, _)| *own == name) {
            Some((_, folder)) => (Some(folder.into()), owners),
            None => (owners, None),
        };
        if now != set {
            changes.push((name.to_owned(), now));
        }
        if keep != kept {
            changes.push((kept_in(name), keep));
        }
    }
    let before = own.and(program).map(before_the_folder);
    let before = before.into_iter().flatten();
    changes.extend(before.map(|name| ((*name).to_owned(), None)));
    changes
}

/// Which program the account is for, if that is known to be another than this one.
fn for_another(runs_on: &RunsOn, program: &str) -> Option<AiProgram> {
    let started = AiProgram::from_command(program)?;
    runs_on.program.filter(|of| *of != started)
}

/// What there is to know if the agent has no account, or if that is for another program than this
/// one. Of a program that nobody knows, such as a script that starts one, nothing can be said.
fn not_for(runs_on: &RunsOn, program: &str) -> Option<String> {
    let started = AiProgram::from_command(program)?;
    let named = |program| match program {
        AiProgram::Claude => "Claude",
        AiProgram::Codex => "Codex",
        AiProgram::Antigravity => "Antigravity",
    };
    let Some(label) = runs_on.label.as_deref() else {
        return Some(format!(
            "This agent has no AI account, so {program} starts on the usual sign-in of {}. The owner \
             can choose an account for it on the page of the crew.",
            named(started)
        ));
    };
    let of = named(for_another(runs_on, program)?);
    Some(format!(
        "The account of this agent, \"{label}\", is one for {of}. So {program} starts on its usual \
         sign-in."
    ))
}

/// Whether there is something by this name that could be started. Whether it can be is
/// for the system to say.
fn is_there(program: &str) -> bool {
    let is_file = |path: &Path| path.metadata().is_ok_and(|about| !about.is_dir());
    if program.contains('/') {
        return is_file(Path::new(program));
    }
    let folders = env::var_os("PATH").unwrap_or_else(|| "/usr/bin:/bin".into());
    env::split_paths(&folders).any(|folder| is_file(&folder.join(program)))
}

/// What the program is called where agents are listed.
fn label(program: &str) -> String {
    let name = Path::new(program)
        .file_name()
        .map(|name| name.to_string_lossy());
    let fits = |name: &str| {
        !name.trim().is_empty() && name.chars().count() <= 200 && is_readable_line(name)
    };
    let name = name.filter(|name| fits(name));
    name.map_or_else(|| "a program".into(), |name| name.into_owned())
}

#[cfg(test)]
#[path = "run_tests.rs"]
mod run_tests;
