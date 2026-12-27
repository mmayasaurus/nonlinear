//! `non hooks show`: what the owner puts into the settings of an agent program, so
//! that it runs `non hook` by itself. It is only shown. Nothing here opens a file.

use std::env;
use std::ffi::{OsStr, OsString};
use std::path::absolute;

use clap::ValueEnum;
use nonlinear_wire::is_readable_line;
use serde_json::{Value, json};

use crate::hook;
use crate::place::{CLAUDE_RUN, PROGRAM, RUN};
use crate::word::HOOK;
use crate::words::for_a_shell;

/// An agent program that runs hooks.
#[derive(Debug, Clone, Copy, PartialEq, Eq, ValueEnum)]
pub(crate) enum Program {
    /// Claude Code
    Claude,
    /// Codex, the app and the command
    Codex,
}

/// What the owner calls `non mcp` in the settings. The hook that speaks to it goes by it.
pub(crate) const SERVER: &str = "nonlinear";

/// What Codex hands on to `non mcp`, which gets hardly anything of its surroundings by itself.
const HANDED_ON: [&str; 6] = [
    "NONLINEAR_HOME",
    "NONLINEAR_AGENT",
    "FLEET_AGENT",
    RUN,
    PROGRAM,
    CLAUDE_RUN,
];

/// What the owner needs to know to put it in.
pub(crate) struct Shown {
    /// Where it goes. A folder of the owner's own is only named by its variable.
    pub file: String,
    pub settings: Value,
    /// What makes the program start `non mcp`: a command to type, or lines for a file.
    pub mcp: String,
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

    /// The one that is called this.
    pub(crate) fn called(name: &str) -> Option<Program> {
        let both = [Program::Claude, Program::Codex];
        both.into_iter().find(|program| program.name() == name)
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
        Program::called(name)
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
        // `non mcp` was started once, and can't know which conversation uses a tool of it now,
        // or from where. The program tells it before each, in the same connection. The tool
        // that takes it is the only one with a capital, so it isn't run before itself.
        let mut before_each_tool = json!({
            "type": "mcp_tool",
            "server": SERVER,
            "tool": HOOK,
            "input": {
                "program": self.name(),
                "session": "${session_id}",
                "folder": "${cwd}",
                "tool": "${tool_name}",
                "call": "${tool_use_id}",
            },
        });
        before_each_tool["timeout"] = json!(5);
        let before_a_tool = json!([before_a_command[0], {
            "matcher": format!("mcp__{SERVER}__[a-z].*"),
            "hooks": [before_each_tool],
        }]);
        let mut hooks = json!({
            "SessionStart": run(5),
            "UserPromptSubmit": run(5),
            "PreToolUse": before_a_tool,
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

    /// What makes it start `non mcp`, in the form that its documentation gives.
    fn mcp(self, non: &str) -> String {
        match self {
            Program::Claude => format!(
                "claude mcp add --scope user --transport stdio {SERVER} -- {} mcp",
                for_a_shell(non)
            ),
            // A path in JSON is one in TOML too.
            Program::Codex => format!(
                "[mcp_servers.{SERVER}]\ncommand = {}\nargs = [\"mcp\"]\nenv_vars = {}",
                json!(non),
                json!(HANDED_ON)
            ),
        }
    }

    /// The file that it belongs in, and the variable that moves it, if that is set.
    fn file(self, file: &str, is_set: impl Fn(&str) -> bool) -> String {
        let (variable, usual) = match self {
            Program::Claude => ("CLAUDE_CONFIG_DIR", "~/.claude"),
            Program::Codex => ("CODEX_HOME", "~/.codex"),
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
        let of_the_hooks = match self {
            Program::Claude => "settings.json",
            Program::Codex => "hooks.json",
        };
        let (file, settings) = (self.file(of_the_hooks, &is_set), self.settings(non));
        let mcp = self.mcp(non);
        let the_tools = match self {
            Program::Claude => format!(
                "To give an agent the commands as tools too (MCP), type this once, for each \
                 settings folder:\n{mcp}"
            ),
            Program::Codex => format!(
                "To give an agent the commands as tools too (MCP), put this into {}:\n{mcp}",
                self.file("config.toml", &is_set)
            ),
        };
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
             the agent's commands, so none of them waits for it. The one with \"mcp_tool\" tells \
             the tools below which conversation and which folder a call comes from. It goes by \
             the name \"{SERVER}\", so keep that. They run the `non` that shows \
             this, where it is now. If you put it somewhere else, show this again. The program \
             needs the variable NONLINEAR_HOME. Where nobody has said which agent works in a folder, the \
             hooks do nothing.\n\n{the_tools}\n\nAnd this is what the hooks need:\n{settings:#}",
            match self {
                Program::Claude => "Claude Code",
                Program::Codex => "Codex",
            }
        );
        Shown {
            file,
            settings,
            mcp,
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
