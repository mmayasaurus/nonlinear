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
    ACCOUNTS_FOLDER, AiProgram, FolderId, NO_PROFILES, NameCounts, Op, Place, RunsOn, RunsWith,
    SettingsOf, before_the_folder, is_readable_line, paid, quoted, take_out_paid,
};
use uuid::Uuid;

use crate::args;
use crate::client::{Client, ClientError, SignedIn, home, shaped};
use crate::ending::{Ending, Failed};
use crate::follow::Follow;
use crate::hook::{longest, within};
use crate::identity::{self, Named};
use crate::new_folder::InFile;
use crate::output::{To, What, print};
use crate::place::{self, CLAUDE_RUN, CODEX_RUN, CODEX_THREAD, PROGRAM, RUN};
use crate::words::{
    FOLDER_CHANGED, NO_ANSWER, NOT_RUNNING, SPELLING, WHO, before_the_start, failed, hint, nobody,
    not_there, retired, unknown,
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

/// What it means for the program if nobody can sign on now.
const STARTS_ANYWAY: &str = "The program still starts with its usual sign-in. This run won't use a \
                             separate account folder, even if the agent has one.";

/// What the help says about all this.
pub(crate) fn help() -> String {
    let mut text = String::from(
        "Put -- before the program to pass its options through unchanged.\n\n\
         While it runs, Nonlinear knows that you are at work. When it ends, what you have\n\
         claimed stays yours for up to 30 minutes, and your next run here goes on with it.\n\
         If Nonlinear can't answer or save the sign-on, the program starts with a warning.\n\
         It stops on a stand-down or an unknown name, or if it can't read or find the\n\
         crew number passed down by a run.\n\
         It also stops if it can't read the account in the reply or the account folder is\n\
         missing or refused. If the data folder changes, it asks again. A second change\n\
         stops the run.\n\n\
         The program uses the account the owner chose for you. If the account has its\n\
         own settings folder, non run removes shell tokens that would override the\n\
         sign-in there.\n\n\
         Start the agent before claiming work. A manual claim can look like another\n\
         agent’s work in this folder and prevent the program from starting.\n\n\
         If a script restarts an agent after a crash, use `non run -- PROGRAM` inside\n\
         the script to start the agent. Wrapping the script hides the crash, so the\n\
         next agent is told the previous one is still working.\n\n\
         The program reads from the terminal if available. Otherwise it gets no input.\n\
         Use --stdin to forward standard input.\n\n\
         The exit code is the program's own. If it can't be started: 127 it isn't there,\n\
         126 it can't be run, 2 you are retired or already at work in another run,\n\
         1 anything else.\n\n\
         So that nobody pays by accident, the program starts without the values of these\n\
         variables. To keep one: --keep-env NAME\n",
    );
    for program in AiProgram::ALL {
        let facts = program.facts();
        if facts.command.is_empty() {
            continue;
        }
        let (whose, names) = (facts.title, facts.paid);
        text.push_str(&format!("  For {whose}:\n"));
        for prefix in facts.strip_prefixes {
            text.push_str(&format!("    {prefix}*\n"));
        }
        for name in names {
            text.push_str(&format!("    {name}\n"));
        }
    }
    text.push_str(
        "Even when a script starts Claude Code, it looks in an empty folder for Anthropic\n\
         profiles. That also hides a Console sign-in without a key. To use your profiles,\n\
         add --keep-env ANTHROPIC_CONFIG_DIR before --. Each request can cost money.\n\n\
         An agent on an account with a folder of its own doesn't get these either:\n",
    );
    for (whose, name) in goes_before() {
        text.push_str(&format!("  For {whose}:\n    {name}\n"));
    }
    text.push_str(
        "All other variables stay. For names that suggest a key, only the name is\n\
         shown, once. Keys in the program's own settings are unchanged.\n\n\
         Example:\n  non run -- claude -p \"Take the next issue\"",
    );
    text
}

/// Everything that a program would take before the sign-in in an account's folder, by whose
/// program it is.
fn goes_before() -> impl Iterator<Item = (&'static str, &'static str)> {
    let named = |program: AiProgram| program.facts().title;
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
        if let Some(name) = self.keep_env.iter().find(|name| {
            !nonlinear_wire::strip_by_prefix(name.as_bytes()) && !paid().any(|one| one == *name)
        }) {
            return Err(Failed::new(format!(
                "This variable isn't one of those that are taken out, so nothing has to keep \
                 it. If it is there, the program gets it:\n{}\nWhich ones are taken out: non run \
                 --help",
                quoted("", name)
            ))
            .into());
        }
        // Before anybody is told that it runs.
        let path = path_for_run(program);
        if !is_there(program, &path) {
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
        let most = longest(LONGEST, "NON_TEST_LONGEST");
        let file = InFile::of(&named);
        let mut retried = false;
        let mut is_nameless = false;
        let (follow, runs_on) = loop {
            let mut client = Client::hurried(home.clone(), most);
            let mut follow = Follow::new(&place);
            follow.with = asked_for(&place.program, words);
            // Whether the name that a file gives counts comes before everything that needs it: the
            // key, the environment of the program, and what its companion says.
            if let Some(file) = &file {
                let why = match counts_here(client, file, &place, most) {
                    Ok((NameCounts::Yes, same)) => Ok(same),
                    Ok((NameCounts::No, there)) if is_another(&home, there.folder) => {
                        start_over(&mut retried)?;
                        continue;
                    }
                    Ok((NameCounts::No, _)) => {
                        let why = not_there(NameCounts::No, file);
                        return Err(format!("{why}\nNothing was started.").into());
                    }
                    Ok((says, _)) => Err(format!("{}\n", not_there(says, file))),
                    Err(Trouble::Changed) => {
                        start_over(&mut retried)?;
                        continue;
                    }
                    // One line, as everywhere where nobody can be asked.
                    Err(Trouble::Later(why)) => {
                        Err(format!("{} ", why.lines().next().unwrap_or_default()))
                    }
                    Err(Trouble::Stop(_)) => Err(format!("{NO_ANSWER} ")),
                };
                match why {
                    Ok(same) => client = same,
                    Err(why) => {
                        self.say(&format!("{why}{STARTS_ANYWAY}"));
                        follow.waits_for = Some(file.clone());
                        is_nameless = true;
                        break (follow, None);
                    }
                }
            }
            if let Err(why) = client.inherit_number(&named) {
                return Err(format!("{why}\nNothing was started.").into());
            }
            let mut runs_on = None;
            let mut signed = sign_on(client, &named, &mut follow, most, &mut runs_on);
            if matches!(signed, Err(Trouble::Later(_) | Trouble::Stop(_)))
                && is_another(&home, follow.folder)
            {
                signed = Err(Trouble::Changed);
            }
            follow.signed_on = match signed {
                Ok(()) => true,
                Err(Trouble::Changed) => {
                    start_over(&mut retried)?;
                    continue;
                }
                Err(Trouble::Stop(stopped)) => return Err(stopped),
                Err(Trouble::Later(why)) => {
                    let why = why.lines().next().unwrap_or_default();
                    let how = match &runs_on {
                        Some(_) if matches!(follow.place.settings, Some(SettingsOf::Folder(_))) => {
                            "It starts on its own account."
                        }
                        Some(_) => "The program starts on its usual sign-in.",
                        None => STARTS_ANYWAY,
                    };
                    self.say(&format!("{why} {how}"));
                    false
                }
            };
            break (follow, runs_on);
        };
        if !follow.start(process::id(), &home) {
            // Then nothing will be heard of this run by itself, and it mustn't look as if.
            follow.say_that_it_is_over(&home);
            self.say(
                "Nonlinear won't notice when this program ends, because `non` couldn't start what \
                 looks after that. The program starts all the same.",
            );
        }

        let mut command = Command::new(program);
        command.env("PATH", path);
        let mut args = words;
        if let Some(ai) = AiProgram::from_command(&place.program) {
            let facts = ai.facts();
            let prompt = facts.prompts.iter().find(|prefix| {
                words
                    .iter()
                    .map(String::as_str)
                    .take(prefix.len())
                    .eq(prefix.iter().copied())
            });
            if let Some(prefix) = prompt {
                command.args(*prefix);
                args = &words[prefix.len()..];
            }
            if words.is_empty() || prompt.is_some() {
                for option in facts.run_args.as_chunks::<2>().0 {
                    if !args
                        .iter()
                        .take_while(|arg| *arg != "--")
                        .any(|arg| arg.split('=').next() == Some(option[0]))
                    {
                        command.args(option);
                    }
                }
            }
            for (name, value) in facts.run_env {
                command.env(name, value);
            }
        }
        command.env_remove(place::RUN_CREW);
        if let Some(crew) = follow.crew {
            command.env(
                place::RUN_CREW,
                serde_json::to_string(&crew)
                    .map_err(|_| "This run could not pass on its crew number.".to_owned())?,
            );
        }
        command
            .args(args)
            .env("NONLINEAR_HOME", &home)
            .env(RUN, run)
            .env(PROGRAM, &place.program)
            // Those are names of the run around this one.
            .env_remove(CLAUDE_RUN)
            .env_remove(CODEX_RUN)
            .env_remove(CODEX_THREAD);
        // Whatever is started in there under a name from here would count as named by hand.
        match is_nameless {
            true => command.env_remove("NONLINEAR_AGENT"),
            false => command.env("NONLINEAR_AGENT", &named.name),
        };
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
        let hidden = take_out_paid(&mut command, self.keep_env);
        let own = runs_on.as_ref().is_some_and(|account| {
            account.program == Some(AiProgram::Claude) && account.folder.is_some()
        });
        if hidden
            && AiProgram::from_command(&place.program) == Some(AiProgram::Claude)
            && !own
            && env::var_os("ANTHROPIC_CONFIG_DIR").as_deref() != Some(NO_PROFILES.as_ref())
        {
            self.say(
                "Claude Code can't see saved Anthropic profiles. To use a profile, add --keep-env \
                 ANTHROPIC_CONFIG_DIR before --. Each request can cost money.",
            );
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

/// Whether the name that the file of a folder gives counts there. The answer goes for the data
/// folder that it came from. So whoever goes on under the name does it with this client, which
/// notices if there is another one.
fn counts_here(
    mut client: Client,
    file: &InFile,
    place: &Place,
    most: Duration,
) -> Result<(NameCounts, Client), Trouble> {
    let (file, place) = (file.clone(), place.clone());
    let asked = within(most, move || {
        client.sign_in(None, Duration::ZERO)?;
        Ok((file.counts(&mut client, &place)?, client))
    });
    let asked = asked.ok_or_else(|| Trouble::Later(NO_ANSWER.into()))?;
    asked.map_err(|error| trouble(error, "non"))
}

/// Whether there is another data folder by now. A refusal or a lost answer can belong to the one
/// from before. One that can't be looked at is no other one.
fn is_another(home: &Path, was: Option<FolderId>) -> bool {
    let Some(was) = was else {
        return false;
    };
    let home = home.to_owned();
    let differs = move || FolderId::of(&home).is_ok_and(|here| here != was);
    within(PAUSE, differs) == Some(true)
}

/// The data folder has changed, so everything begins once more: the new one has its own keys,
/// crew numbers and accounts, and what the owner has said about folders is its own too. After a
/// second change nothing is started.
fn start_over(retried: &mut bool) -> Result<(), Stopped> {
    if *retried {
        return Err(format!("{FOLDER_CHANGED}\nNothing was started.").into());
    }
    *retried = true;
    Ok(())
}

/// Why nobody is signed on.
enum Trouble {
    /// What we learned about this run belongs to the previous data folder.
    Changed,
    /// Nonlinear says that it can't be.
    Stop(Stopped),
    /// The program can start. The companion tries again.
    Later(String),
}

/// Keep the account even if the following sign-on never answers. Both calls
/// share the same time limit.
fn sign_on(
    mut client: Client,
    named: &Named,
    follow: &mut Follow,
    most: Duration,
    runs_on: &mut Option<RunsOn>,
) -> Result<(), Trouble> {
    let until = Instant::now() + longest(BEFORE, "NON_TEST_BEFORE");
    let non =
        crate::words::non_for((named.source == identity::Source::Option).then_some(&named.name));
    let name = named.name.clone();
    let started = Instant::now();
    let late = || Trouble::Later(NO_ANSWER.into());
    // Even the first look at the disk can outlast our wait.
    follow.crew = client.crew.clone();
    follow.folder = client.folder;
    let (mut client, local) = within(most, move || {
        let key = client.local_crew_key(&name);
        (client, key)
    })
    .ok_or_else(late)?;
    if matches!(local, Err(ClientError::FolderChanged)) {
        return Err(Trouble::Changed);
    }
    let missing = matches!(local, Ok(None)) && client.crew.is_some();
    follow.key = local.ok().flatten();
    follow.folder = client.folder;
    let place = &mut follow.place;
    follow.crew = client.crew.clone();
    let name = named.name.clone();
    let left = || most.saturating_sub(started.elapsed());
    // A missing number already rules out a start. Only retirement is still in question.
    let who = if missing {
        SignedIn::Unknown
    } else {
        let (back, who) = within(left(), move || {
            let who = client.sign_in(Some(&name), Duration::ZERO);
            (client, who)
        })
        .ok_or_else(late)?;
        client = back;
        follow.crew = client.crew.clone();
        who.map_err(|error| trouble(error, &non))?
    };
    if who != SignedIn::Crew {
        let here = place.clone();
        let name = named.name.clone();
        let by_name = follow.crew.is_none();
        let (retired_name, left_out) = within(left(), move || {
            let retired = client.retired(&here, &name);
            let left_out = if retired.is_none() && by_name {
                client.left_out(&here, &name)
            } else {
                None
            };
            (retired, left_out)
        })
        .unwrap_or_default();
        if let Some(name) = retired_name {
            let mut failed = retired(&name);
            failed.message.push_str("\nNothing was started.");
            return Err(Trouble::Stop(failed.into()));
        }
        if follow.crew.is_some() {
            return Err(Trouble::Stop(
                format!("{}\nNothing was started.", crate::client::LOST_NUMBER).into(),
            ));
        }
        let who = unknown(named);
        let advice = left_out.as_deref().unwrap_or(SPELLING);
        return Err(Trouble::Stop(
            format!("{WHO}\n{who}\n{advice}\nNothing was started.").into(),
        ));
    }
    follow.key = client.signed_key();
    follow.folder = client.folder;
    // Keep what each call learned before waiting for the next one.
    let ask = |mut client: Client, here: Place, op, left| {
        within(left, move || {
            let answer = client.call_with_notice(&here, op, left, false);
            (client, answer)
        })
        .ok_or_else(late)
    };
    let (mut client, answer) = ask(client, place.clone(), Op::RunsOn, left())?;
    if let Some(key) = client.signed_key() {
        follow.key = Some(key);
    }
    let answer = answer.map_err(|error| match error {
        ClientError::Unclear {
            why,
            status: Some(200),
        } => Trouble::Stop(format!("{why}\nNothing was started.").into()),
        other => trouble(other, &non),
    })?;
    *runs_on = shaped(&answer.ok);
    let Some(account) = runs_on.as_ref() else {
        return Err(Trouble::Stop(
            "This version of `non` couldn't read Nonlinear's response or determine the agent's \
             account. Nothing started. Use matching versions of `non` and Nonlinear."
                .to_owned()
                .into(),
        ));
    };
    // The crew's choice may already have changed. Say which folder the program will use.
    place.settings = Some(match &account.folder {
        Some(folder) if for_another(account, &place.program).is_none() => {
            SettingsOf::Folder(folder.clone())
        }
        _ => SettingsOf::Usual,
    });
    let mut wait = left();
    loop {
        let on = Op::SignOn {
            hooked: false,
            wrapped: true,
            take_over: false,
        };
        client.with.clone_from(&follow.with);
        let (back, answer) = ask(client, place.clone(), on, wait)?;
        if let Some(key) = back.signed_key() {
            follow.key = Some(key);
        }
        if back.knows_no_with {
            follow.with = None;
        }
        match answer {
            Ok(_) => return Ok(()),
            Err(ClientError::Refused(body))
                if body.stand_down.is_some()
                    && body.detail["same_place"] == true
                    && Instant::now() < until =>
            {
                client = back;
                wait = most;
                thread::sleep(PAUSE);
            }
            Err(error) => return Err(trouble(error, &non)),
        }
    }
}

fn trouble(error: ClientError, non: &str) -> Trouble {
    let refused = match error {
        ClientError::FolderChanged => return Trouble::Changed,
        ClientError::Refused(body)
            if body.stand_down.is_some()
                || body.detail["account_folder_gone"] == true
                || body.detail["crew_gone"] == true =>
        {
            body
        }
        ClientError::Refused(body) => return Trouble::Later(body.message),
        ClientError::Words(why) | ClientError::Unclear { why, .. } => return Trouble::Later(why),
        ClientError::NotRunning => return Trouble::Later(NOT_RUNNING.into()),
        ClientError::Later(why) => return trouble(*why, non),
        _ => return Trouble::Later(NO_ANSWER.into()),
    };

    let nameless = refused.detail["same_place"] == true && refused.detail["no_run"] == true;
    let on = args::Command::SignOn { take_over: false };
    let mut failed = failed(ClientError::Refused(refused), &on);
    failed.hint = match nameless {
        true => Some(before_the_start(non, &failed)),
        false => hint(non, &failed, &on),
    };
    failed.message.push_str("\nNothing was started.");
    Trouble::Stop(failed.into())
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
    let named = |program: AiProgram| program.facts().name;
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

/// A session started by the whole path to non must be able to call it by name.
/// For a known AI command, look where the app looks after Terminal's own folders.
fn path_for_run(program: &str) -> OsString {
    let path = env::var_os("PATH").unwrap_or_else(|| "/usr/bin:/bin".into());
    let mut folders = env::split_paths(&path).collect::<Vec<_>>();
    if let Ok(non) = env::current_exe()
        && let Some(bin) = non.parent()
        && bin.is_absolute()
    {
        let first = folders.iter().map(|folder| folder.join("non"));
        match first.into_iter().find(|one| one.is_file()) {
            Some(one) if one.canonicalize().ok() == non.canonicalize().ok() => (),
            // Another one would answer to the name.
            Some(_) => folders.insert(0, bin.into()),
            // Last, so that no other program in that folder goes before one of theirs.
            None => folders.push(bin.into()),
        }
    }
    if !program.contains('/') && AiProgram::from_command(program).is_some() {
        if let Some(home) = env::home_dir().filter(|home| home.is_absolute()) {
            folders.push(home.join(nonlinear_wire::LOCAL_BIN));
        }
        folders.extend(nonlinear_wire::OTHER_BINS.map(PathBuf::from));
    }
    env::join_paths(folders).unwrap_or(path)
}

/// Whether there is something by this name that could be started. Whether it can be is
/// for the system to say.
fn is_there(program: &str, path: &std::ffi::OsStr) -> bool {
    let is_file = |path: &Path| path.metadata().is_ok_and(|about| !about.is_dir());
    if program.contains('/') {
        return is_file(Path::new(program));
    }
    env::split_paths(path).any(|folder| is_file(&folder.join(program)))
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

/// The model and the effort that the command asks for, which can be a short name such as `opus`.
/// The options are from the pages of the three programs, read on 2026-12-30:
/// code.claude.com/docs/en/cli-reference, learn.chatgpt.com/docs/developer-commands with
/// `model_reasoning_effort` in its config reference, and antigravity.google/docs/cli/reference.
fn asked_for(program: &str, words: &[String]) -> Option<RunsWith> {
    let program = AiProgram::from_command(program)?;
    let (mut model, mut effort) = (None, None);
    // Behind it is what the agent gets to read.
    let mut words = words.iter().take_while(|word| *word != "--");
    while let Some(word) = words.next() {
        let (name, value) = match word.split_once('=') {
            Some((name, value)) if name.starts_with("--") => (name, Some(value)),
            _ => (word.as_str(), None),
        };
        let mut value = || value.or_else(|| words.next().map(String::as_str));
        match (program, name) {
            (_, "--model") | (AiProgram::Codex, "-m") => model = value(),
            (AiProgram::Claude | AiProgram::Antigravity, "--effort") => effort = value(),
            (AiProgram::Codex, "-c" | "--config") => {
                let (key, value) = value().and_then(|one| one.split_once('=')).unzip();
                let value = value.map(|value| value.trim().trim_matches(['"', '\'']));
                match key.map(str::trim) {
                    Some("model") => model = value,
                    Some("model_reasoning_effort") => effort = value,
                    _ => {}
                }
            }
            _ => {}
        }
    }
    RunsWith::said(model, effort)
}

#[cfg(test)]
#[path = "run_tests.rs"]
mod run_tests;
