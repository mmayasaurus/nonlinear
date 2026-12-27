//! `non run`: starts an agent program on the agent's shift.
//!
//! It signs on, starts the companion in `follow`, and then becomes the program. So the
//! program's exit code, its terminal and every signal are its own, with nothing in
//! between that could pass them on wrongly or twice.

use std::env;
use std::io::{self, IsTerminal};
use std::os::unix::process::CommandExt;
use std::path::{Path, absolute};
use std::process::{self, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_wire::{Op, Place, is_readable_line, quoted};
use uuid::Uuid;

use crate::args;
use crate::client::{Client, ClientError, SignedIn, home};
use crate::ending::{Ending, Failed};
use crate::follow::Follow;
use crate::hook::{longest, within};
use crate::identity::{self, Named};
use crate::output::{To, What, print};
use crate::place::{self, CLAUDE_RUN, CODEX_RUN, CODEX_THREAD, PROGRAM, RUN};
use crate::words::{NOT_RUNNING, SPELLING, WHO, before_the_start, failed, hint, nobody, unknown};

/// What a shell says of a program that isn't there, and of one that can't be started.
const NOT_THERE: u8 = 127;
const NOT_STARTED: u8 = 126;

/// How long signing on may take. A server that isn't there keeps nobody from working.
const LONGEST: Duration = Duration::from_secs(3);

/// How long is waited for the run before this one to be over. Its companion says so
/// only after it has ended, and the next one may be quicker.
const BEFORE: Duration = Duration::from_secs(2);
const PAUSE: Duration = Duration::from_millis(100);

/// What is taken out of the program's environment: keys that are paid for by use, and
/// what else goes before the sign-in of the owner's plan. A token that belongs to a plan
/// stays.
pub(crate) const TAKEN: [(&str, &[&str]); 3] = [
    (
        "Claude Code",
        &[
            "ANTHROPIC_API_KEY",
            "ANTHROPIC_AUTH_TOKEN",
            "ANTHROPIC_BASE_URL",
            "ANTHROPIC_CUSTOM_HEADERS",
            "ANTHROPIC_PROFILE",
            "ANTHROPIC_CONFIG_DIR",
            "ANTHROPIC_FEDERATION_RULE_ID",
            "ANTHROPIC_AWS_API_KEY",
            "ANTHROPIC_FOUNDRY_API_KEY",
            "ANTHROPIC_FOUNDRY_AUTH_TOKEN",
            "AWS_BEARER_TOKEN_BEDROCK",
            "CLAUDE_CODE_USE_ANTHROPIC_AWS",
            "CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD",
            "CLAUDE_CODE_USE_BEDROCK",
            "CLAUDE_CODE_USE_FOUNDRY",
            "CLAUDE_CODE_USE_MANTLE",
            "CLAUDE_CODE_USE_VERTEX",
        ],
    ),
    (
        "Codex",
        &[
            "OPENAI_API_KEY",
            "CODEX_API_KEY",
            "OPENAI_FEDERATION_RULE_ID",
        ],
    ),
    (
        "Google's programs",
        &[
            "GEMINI_API_KEY",
            "GOOGLE_API_KEY",
            "GOOGLE_GEMINI_BASE_URL",
            "CODE_ASSIST_ENDPOINT",
            "GOOGLE_GENAI_USE_VERTEXAI",
            "GOOGLE_GENAI_USE_ENTERPRISE",
            "AGY_ADC_AUTH",
        ],
    ),
];

fn taken() -> impl Iterator<Item = &'static str> {
    TAKEN.iter().flat_map(|(_, names)| names.iter().copied())
}

/// What the help says about all this.
pub(crate) fn help() -> String {
    let mut text = String::from(
        "Put -- before the program, so that its options stay its own.\n\n\
         While it runs, Nonlinear knows that you are at work. When it ends, what you have\n\
         claimed stays yours for up to 30 minutes, and your next run here goes on with it.\n\
         If Nonlinear isn't running, the program starts all the same.\n\n\
         Start the agent first, and let it claim. What is claimed by hand before the start\n\
         can pass for somebody else's work in this folder, and then nothing is started.\n\n\
         A script that starts an agent again when it crashes: inside the script, start the\n\
         agent with `non run -- PROGRAM`, and not the script itself. Otherwise the crash\n\
         isn't noticed, and the next one is told that the last one is still at work.\n\n\
         The program gets the terminal, or else nothing on standard input. With --stdin it\n\
         gets what comes there.\n\n\
         The exit code is the program's own. If it can't be started: 127 it isn't there,\n\
         126 it can't be run, 2 you are at work already in another run, 1 anything else.\n\n\
         So that nobody pays by accident, these variables are taken out of the program's\n\
         environment. It uses the sign-in of the plan instead. To keep one: --keep-env NAME\n",
    );
    for (whose, names) in TAKEN {
        text.push_str(&format!("  For {whose}:\n"));
        for name in names {
            text.push_str(&format!("    {name}\n"));
        }
    }
    text.push_str(
        "Every other variable stays. Those that are called like a key are named once, without\n\
         what is in them. A key in the program's own settings isn't touched.\n\n\
         Example:\n  non run -- claude -p \"Take the next issue\"",
    );
    text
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
        if let Some(name) = self
            .keep_env
            .iter()
            .find(|name| !taken().any(|one| one == *name))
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
            ..here
        };
        let signed_on = match sign_on(&home, &named, &place) {
            Ok(()) => true,
            Err(Trouble::Stop(stopped)) => return Err(stopped),
            Err(Trouble::Later(why)) => {
                self.say(&format!("{why}\nThe program starts all the same."));
                false
            }
        };
        let follow = Follow::new(&named.name, &place, signed_on);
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
        for name in taken().filter(|name| !self.keep_env.iter().any(|kept| kept == name)) {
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

fn sign_on(home: &Path, named: &Named, place: &Place) -> Result<(), Trouble> {
    let most = longest(LONGEST, "NON_TEST_LONGEST");
    let until = Instant::now() + longest(BEFORE, "NON_TEST_BEFORE");
    loop {
        let (mut client, name, place) = (
            Client::hurried(home.into(), most),
            named.name.clone(),
            place.clone(),
        );
        let asked = within(most, move || {
            let signed_in = client.sign_in(Some(&name), Duration::ZERO)?;
            if signed_in == SignedIn::Crew {
                let on = Op::SignOn {
                    hooked: false,
                    wrapped: true,
                    take_over: false,
                };
                client.call(&place, on, Duration::ZERO)?;
            }
            Ok(signed_in)
        });
        let error = match asked {
            Some(Ok(SignedIn::Crew)) => return Ok(()),
            Some(Ok(SignedIn::Unknown | SignedIn::Nobody)) => {
                let who = unknown(named);
                let why = format!("{WHO}\n{who}\n{SPELLING}\nNothing was started.");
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
