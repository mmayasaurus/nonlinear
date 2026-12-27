//! `non hooks show`: what the owner puts into the settings of an agent program, so
//! that it runs `non hook` by itself. It is only shown. Nothing here opens a file.

use std::env;
use std::ffi::{OsStr, OsString};
use std::path::absolute;

use clap::ValueEnum;
use nonlinear_wire::is_readable_line;
use serde_json::{Value, json};

use crate::client::needs_a_named_home;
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
        let for_the_tools = match self {
            Program::Claude => format!(
                "Type this once, in a terminal, not in a conversation. If you use another settings \
                 folder too, type it once more with CLAUDE_CONFIG_DIR set to that:\n{mcp}\n\nTo \
                 see that it worked, type /mcp in a new conversation. \"{SERVER}\" has to be \
                 connected there.\n\nKeep the name \"{SERVER}\". The hook \
                 with \"mcp_tool\" goes by it: before each tool it says which conversation and \
                 which folder the agent is in. Without that hook they change nothing, and `next`, \
                 `mine` and `whoami` don't work, unless `non run` has started Claude Code."
            ),
            Program::Codex => format!(
                "Put this into the file below, in each settings folder:\n{}\n\n{mcp}\n\nKeep the \
                 name \"{SERVER}\". The hook with \"mcp_tool\" goes by it: before each tool it says \
                 which conversation and which folder the agent is in. Without that hook an agent \
                 has to say its folder each time that it changes something.",
                self.file("config.toml", &is_set)
            ),
        };
        let where_to = match self {
            Program::Claude => format!(
                "The file they belong in:\n{file}\nIf you start Claude Code with another settings \
                 folder too (CLAUDE_CONFIG_DIR), do the same there."
            ),
            Program::Codex => format!(
                "The file they belong in:\n{file}\nThis needs Codex 0.148.0 or newer. An older one \
                 doesn't know \"mcp_tool\", and then it runs none of the hooks in that file. If \
                 yours is older, leave out the part with \"mcp_tool\".\n\nThe Codex app and the `codex` command can have \
                 different settings folders (CODEX_HOME). Do it for each. They go there and not \
                 into a project, so that one approval is enough for every folder.\n\nThen approve \
                 them, in each of the two: in the app with \"Review hooks\" at the text field or in \
                 Settings > Hooks, in the command with /hooks. Until then Codex doesn't run them, \
                 and says nothing about it. If the text changes, it has to be approved again."
            ),
        };
        let home = match needs_a_named_home() {
            true => " The program needs the variable NONLINEAR_HOME.",
            false => "",
        };
        let text = format!(
            "With this in its settings, {} tells Nonlinear by itself when an agent is at work, and \
             an agent has the commands as tools. Nothing was changed: put it in yourself. The two \
             parts work without each other too.\n\n1. The hooks. They are at the end of this.\n\n\
             {where_to}\n\nIf there are \"hooks\" in it already, add these to them. If some of \
             those are Nonlinear's own from before, replace those, or each runs twice. They have \
             \"hook --program {name}\" or \"mcp_tool\" with \
             \"{SERVER}\" in them. Leave all others as they are. \
             The one for \"Bash\" runs beside the agent's commands, so none of them waits for \
             it. They run the `non` that shows this, where it is now. If you put it somewhere \
             else, show this again.{home} Where nobody \
             has said which agent works in a folder, the hooks do nothing{until}\n\n2. The \
             commands as \
             tools (MCP).\n\n{for_the_tools}\n\nThe hooks:\n{settings:#}",
            match self {
                Program::Claude => "Claude Code",
                Program::Codex => "Codex",
            },
            name = self.name(),
            // Only the commands of Claude Code say which conversation they come from.
            until = match self {
                Program::Claude => {
                    " until an agent has signed on from inside its conversation, with this \
                     command: non sign-on --agent NAME"
                }
                Program::Codex => ".",
            },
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
