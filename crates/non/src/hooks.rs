//! `non hooks show`: what the owner puts into the settings of an agent program, so
//! that it runs `non hook` by itself. It is only shown. Nothing here opens a file.

use std::env;
use std::ffi::{OsStr, OsString};
use std::path::absolute;

use clap::ValueEnum;
use nonlinear_wire::is_readable_line;
use serde_json::{Value, json};

use crate::hook;
use crate::words::for_a_shell;

/// An agent program that runs hooks.
#[derive(Debug, Clone, Copy, PartialEq, Eq, ValueEnum)]
pub(crate) enum Program {
    /// Claude Code
    Claude,
    /// Codex, the app and the command
    Codex,
}

/// What the owner needs to know to put it in.
pub(crate) struct Shown {
    /// Where it goes. A folder of the owner's own is only named by its variable.
    pub file: String,
    pub settings: Value,
    /// All of it in words.
    pub text: String,
}

impl Program {
    pub(crate) fn name(self) -> &'static str {
        match self {
            Program::Claude => "claude",
            Program::Codex => "codex",
        }
    }

    /// The one that comes after `--program`, without a word if it isn't one of these.
    pub(crate) fn given(words: &[OsString]) -> Option<Program> {
        let words: Vec<&str> = words.iter().filter_map(|word| word.to_str()).collect();
        let name = words.iter().enumerate().find_map(|(at, word)| {
            let next = || words.get(at + 1).copied();
            match word.strip_prefix("--program")? {
                "" => next(),
                rest => rest.strip_prefix('='),
            }
        })?;
        [Program::Claude, Program::Codex]
            .into_iter()
            .find(|program| program.name() == name)
    }

    /// The command that the program runs. If `non` isn't there any more, or is
    /// stopped, that is no trouble of the agent's either.
    fn command(self, non: &str) -> String {
        format!(
            "{} {} --program {} 2>/dev/null || true",
            for_a_shell(non),
            hook::NAME,
            self.name()
        )
    }

    /// The part that belongs into the settings.
    fn settings(self, non: &str) -> Value {
        // In seconds. It takes less than 2 by itself, and Codex gives the last one 3 at
        // most.
        let run = |timeout: u8| {
            json!([{ "hooks": [
                { "type": "command", "command": self.command(non), "timeout": timeout },
            ] }])
        };
        // A command can start another program, which would pass for the next agent here if
        // nothing had been heard from this one for long. Both programs call this tool the
        // same, whatever it is inside, and go on at once with one that runs beside them.
        let mut before_a_command = run(5);
        before_a_command[0]["matcher"] = json!("Bash");
        before_a_command[0]["hooks"][0]["async"] = json!(true);
        let mut hooks = json!({
            "SessionStart": run(5),
            "UserPromptSubmit": run(5),
            "PreToolUse": before_a_command,
            "PostToolUse": run(5),
            "Stop": run(5),
            "SessionEnd": run(3),
        });
        // Codex runs the same one, whether or not the tool did what it should.
        if self == Program::Claude {
            hooks["PostToolUseFailure"] = run(5);
        }
        json!({ "hooks": hooks })
    }

    /// The file that it belongs in, and the variable that moves it, if that is set.
    fn file(self, is_set: impl Fn(&str) -> bool) -> String {
        let (variable, usual, file) = match self {
            Program::Claude => ("CLAUDE_CONFIG_DIR", "~/.claude", "settings.json"),
            Program::Codex => ("CODEX_HOME", "~/.codex", "hooks.json"),
        };
        if is_set(variable) {
            format!("${variable}/{file}")
        } else {
            format!("{usual}/{file}")
        }
    }

    pub(crate) fn show(self) -> Shown {
        let is_set = |name: &str| env::var_os(name).is_some_and(|value| value != OsStr::new(""));
        self.shown(&this_non(), is_set)
    }

    fn shown(self, non: &str, is_set: impl Fn(&str) -> bool) -> Shown {
        let (file, settings) = (self.file(is_set), self.settings(non));
        let where_to = match self {
            Program::Claude => format!(
                "The file it belongs in:\n{file}\nIf you start Claude Code with another settings \
                 folder too (CLAUDE_CONFIG_DIR), do the same there."
            ),
            Program::Codex => format!(
                "The file it belongs in:\n{file}\nThe Codex app and the `codex` command can have \
                 different settings folders (CODEX_HOME). Do it for each. It goes there and not \
                 into a project, so that one approval is enough for every folder.\n\nThen approve \
                 it, in each of the two: in the app with \"Review hooks\" at the text field or in \
                 Settings > Hooks, in the command with /hooks. Until then Codex doesn't run them, \
                 and says nothing about it. If the text changes, it has to be approved again."
            ),
        };
        let text = format!(
            "With this in its settings, {} tells Nonlinear by itself when an agent is at work. \
             Nothing was changed: put it in yourself.\n\n{where_to}\n\nIf there are \"hooks\" in \
             it already, add these to them, and replace none. The one at PreToolUse runs beside \
             the agent's commands, so none of them waits for it. They run the `non` that shows \
             this, where it is now. If you put it somewhere else, show this again. The program \
             needs the variable NONLINEAR_HOME. Where nobody has said which agent works in a folder, the \
             hooks do nothing.\n\n{settings:#}",
            match self {
                Program::Claude => "Claude Code",
                Program::Codex => "Codex",
            }
        );
        Shown {
            file,
            settings,
            text,
        }
    }
}

/// Where the `non` is that runs now. An agent can be in a folder that brings its own
/// `non`, and what that prints would pass for Nonlinear's word. If it can't be said, the
/// name has to do.
fn this_non() -> String {
    let path = env::current_exe().and_then(absolute).ok();
    let path = path.and_then(|path| path.into_os_string().into_string().ok());
    path.filter(|path| is_readable_line(path))
        .unwrap_or_else(|| "non".into())
}

#[cfg(test)]
#[path = "hooks_tests.rs"]
mod hooks_tests;
