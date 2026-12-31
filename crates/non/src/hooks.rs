//! `non hooks show`: what the owner puts into the settings of an agent program, so
//! that it runs `non hook` by itself. It is only shown. Nothing here opens a file.

use std::env;
use std::ffi::{OsStr, OsString};
use std::path::absolute;

use nonlinear_wire::{HookFormat, for_a_shell, hook_groups, is_readable_line};
use serde_json::{Map, Value, json};

use crate::client::needs_a_named_home;
use crate::place::{CLAUDE_RUN, PROGRAM, RUN};
use crate::word::HOOK;

pub(crate) use nonlinear_wire::AiProgram as Program;

/// What the owner calls `non mcp` in the settings. The hook that speaks to it goes by it.
pub(crate) const SERVER: &str = "nonlinear";

/// What Codex hands on to `non mcp`, which gets hardly anything of its surroundings by itself.
const HANDED_ON: [&str; 7] = [
    "NONLINEAR_HOME",
    "NONLINEAR_AGENT",
    "FLEET_AGENT",
    RUN,
    crate::place::RUN_CREW,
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

pub(crate) fn called(name: &str) -> Option<Program> {
    Program::ALL
        .into_iter()
        .find(|one| one.word() == name && one.facts().hooks.is_some())
}

pub(crate) fn parse(name: &str) -> Result<Program, String> {
    called(name).ok_or_else(|| "Choose a program with hooks.".to_owned())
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
    called(name)
}

pub(crate) trait ForHooks {
    fn show(self) -> Shown;
    fn shown(self, non: &str, is_set: impl Fn(&str) -> bool) -> Shown;
    fn settings(self, non: &str) -> Value;
    fn mcp(self, non: &str) -> String;
    fn file(self, file: &str, is_set: impl Fn(&str) -> bool) -> String;
}

impl ForHooks for Program {
    /// The part that belongs into the settings.
    fn settings(self, non: &str) -> Value {
        let groups = hook_groups(self, non, None).into_iter();
        if self.facts().hooks == Some(HookFormat::Kimi) {
            let lines = groups
                .map(|(event, group)| {
                    let hook = &group["hooks"][0];
                    format!(
                        "[[hooks]]\nevent = \"{event}\"\ncommand = {}\ntimeout = {}\n",
                        hook["command"], hook["timeout"]
                    )
                })
                .collect::<Vec<_>>();
            return Value::String(lines.join("\n"));
        }
        let mut events: Map<String, Value> = groups
            .map(|(event, group)| (event.into(), json!([group])))
            .collect();
        // `non mcp` was started once, and can't know which conversation uses a tool of it now,
        // or from where. The program tells it before each, in the same connection. The tool
        // that takes it is the only one with a capital, so it isn't run before itself. This
        // one belongs to the tools, so the app doesn't put it in with the others: see
        // `hook_groups`.
        let before_each_tool = json!({
            "type": "mcp_tool",
            "server": SERVER,
            "tool": HOOK,
            "input": {
                "program": self.word(),
                "session": "${session_id}",
                "folder": "${cwd}",
                "tool": "${tool_name}",
                "call": "${tool_use_id}",
            },
            "timeout": 5,
        });
        let before_a_tool = json!({
            "matcher": format!("mcp__{SERVER}__[a-z].*"),
            "hooks": [before_each_tool],
        });
        if let Some(Value::Array(groups)) = events.get_mut("PreToolUse") {
            groups.push(before_a_tool);
        }
        if self.facts().hooks == Some(HookFormat::Muse) {
            return json!({ "schema_version": 1, "hooks": events });
        }
        json!({ "hooks": events })
    }

    /// What makes it start `non mcp`, in the form that its documentation gives.
    fn mcp(self, non: &str) -> String {
        match self.facts().hooks {
            Some(HookFormat::Claude) => format!(
                "claude mcp add --scope user --transport stdio {SERVER} -- {} mcp",
                for_a_shell(non)
            ),
            // A path in JSON is one in TOML too.
            Some(HookFormat::Codex) => format!(
                "[mcp_servers.{SERVER}]\ncommand = {}\nargs = [\"mcp\"]\nenv_vars = {}",
                json!(non),
                json!(HANDED_ON)
            ),
            _ => format!("{} mcp", for_a_shell(non)),
        }
    }

    /// The file that it belongs in, and the variable that moves it, if that is set.
    fn file(self, file: &str, is_set: impl Fn(&str) -> bool) -> String {
        if let Some(variable) = self.folder_variable().filter(|name| is_set(name)) {
            format!("${variable}/{file}")
        } else {
            format!("~/{}/{file}", self.facts().home)
        }
    }

    fn show(self) -> Shown {
        let is_set = |name: &str| env::var_os(name).is_some_and(|value| value != OsStr::new(""));
        self.shown(&this_non(), is_set)
    }

    fn shown(self, non: &str, is_set: impl Fn(&str) -> bool) -> Shown {
        let of_the_hooks = self.facts().hook_file;
        let (file, settings) = (self.file(of_the_hooks, &is_set), self.settings(non));
        let mcp = self.mcp(non);
        if !matches!(
            self.facts().hooks,
            Some(HookFormat::Claude | HookFormat::Codex)
        ) {
            let lines = match self.facts().hooks {
                Some(HookFormat::Kimi) => settings.as_str().unwrap_or_default().to_owned(),
                Some(HookFormat::Muse) => format!(
                    "{{\n  \"schema_version\": 1,\n  \"hooks\": {:#}\n}}",
                    settings["hooks"]
                ),
                _ => format!("{settings:#}"),
            };
            let text = format!(
                "{} hooks. Not tried yet. It may not work.\n\nAdd these lines to {file}. Keep your existing settings and replace only earlier Nonlinear hooks for this program.\n\nSign on with non sign-on --agent NAME. For MCP, use this server command:\n{mcp}\n\n{lines}",
                self.facts().title,
            );
            return Shown {
                file,
                settings,
                mcp,
                text,
            };
        }
        let for_the_tools = match self.facts().hooks {
            Some(HookFormat::Claude) => format!(
                "Type this once, in a terminal, not in a conversation. If you use another settings \
                 folder too, type it once more with CLAUDE_CONFIG_DIR set to that:\n{mcp}\n\nTo \
                 see that it worked, type /mcp in a new conversation. \"{SERVER}\" has to be \
                 connected there.\n\nKeep the name \"{SERVER}\". The hook \
                 with \"mcp_tool\" goes by it: before each tool it says which conversation and \
                 which folder the agent is in. Without that hook, give `folder` each time you change \
                 something. If neither the hook nor `non run` is there, you can't change anything or use `next`, \
                 `mine`, `list --mine` or `whoami` in Claude Code."
            ),
            _ => format!(
                "For Codex, use the tools of `non mcp` when the sandbox blocks `non`, since Codex \
                 starts the tools itself and they should run outside the sandbox. The owner can also \
                 allow network access, which opens the whole internet to that agent.\n\nPut this into the file below, in each settings folder:\n{}\n\n{mcp}\n\nKeep the \
                 name \"{SERVER}\". The hook with \"mcp_tool\" goes by it: before each tool it says \
                 which conversation and which folder the agent is in. Without that hook an agent \
                 has to say its folder each time that it changes something. If you set this up before, \
                 add `NONLINEAR_CREW` to `env_vars` in config.toml so the tools follow a rename.",
                self.file("config.toml", &is_set)
            ),
        };
        let where_to = match self.facts().hooks {
            Some(HookFormat::Claude) => format!(
                "The file they belong in:\n{file}\nIf you start Claude Code with another settings \
                 folder too (CLAUDE_CONFIG_DIR), do the same there."
            ),
            _ => format!(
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
             has said which agent works in a folder, the hooks do nothing{until}\n\n\
             If two agents sign on in one conversation, the hooks count for neither. Type a \
             `non` command at least every 2 hours until the helper has signed off.\n\n\
             2. The commands as tools (MCP).\n\n{for_the_tools}\n\nThe hooks:\n{settings:#}",
            self.facts().title,
            name = self.word(),
            // Only the commands of Claude Code say which conversation they come from.
            until = match self.facts().hooks {
                Some(HookFormat::Claude) => {
                    " until an agent has signed on from inside its conversation, with this \
                     command: non sign-on --agent NAME"
                }
                _ => ".",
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
pub(crate) fn this_non() -> String {
    let path = env::current_exe().and_then(absolute).ok();
    let path = path.and_then(|path| path.into_os_string().into_string().ok());
    path.filter(|path| is_readable_line(path))
        .unwrap_or_else(|| "non".into())
}

#[cfg(test)]
#[path = "hooks_tests.rs"]
mod hooks_tests;
