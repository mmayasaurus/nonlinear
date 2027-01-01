//! The hooks that Claude Code and Codex get: `non hooks show` prints them, and the server
//! puts them into a file. Both have to mean the same.

use serde_json::{Value, json};

use crate::shell::from_a_shell;
use crate::{AiProgram, HookFormat, for_a_shell};

/// The command of `non` that a program runs.
pub const HOOK: &str = "hook";

/// What each command ends with. If `non` isn't there any more, or is stopped, that is no
/// trouble of the agent's.
const QUIETLY: &str = " 2>/dev/null || true";

/// What stands before the command if `non` has to be told where the data folder is.
const HOME: &str = "NONLINEAR_HOME=";

/// The command that the program runs. `home` is the data folder, if it isn't the one that
/// this `non` goes to by itself.
pub fn hook_command(program: AiProgram, non: &str, home: Option<&str>) -> String {
    let home = home.map(|home| format!("{HOME}{} ", for_a_shell(home)));
    format!(
        "{}{} {HOOK} --program {}{QUIETLY}",
        home.unwrap_or_default(),
        for_a_shell(non),
        program.word(),
    )
}

/// Whether this is such a command for this program, of whichever `non` and data folder. Each
/// word of it has to be written as `hook_command` writes it. Anything else is a command of
/// somebody's own, and what is taken out here is gone from their settings.
pub fn is_hook_command(program: AiProgram, command: &str) -> bool {
    let end = format!(" {HOOK} --program {}{QUIETLY}", program.word());
    let Some(before) = command.strip_suffix(&end) else {
        return false;
    };
    let non = match before.strip_prefix(HOME) {
        // The data folder ends at the first space that isn't inside of its quotes.
        Some(rest) => {
            let ends = rest.match_indices(' ').map(|(at, _)| rest.split_at(at));
            let mut words = ends.filter(|(home, _)| from_a_shell(home).is_some());
            match words.next() {
                Some((_, non)) => &non[1..],
                None => return false,
            }
        }
        None => before,
    };
    from_a_shell(non).is_some_and(|non| non == "non" || non.ends_with("/non"))
}

/// Each event with the command that belongs in its list, in the order in which they come. None
/// for a program that has no hooks.
///
/// `non hooks show` has one more, which speaks to the tools of `non mcp`. The app doesn't add
/// that, because it doesn't set up those tools either. And a Codex before 0.148.0 that finds
/// that kind of hook in a file runs none of the others in it, the owner's included. Where
/// somebody has put it in by hand it counts as theirs, and stays.
pub fn hook_groups(
    program: AiProgram,
    non: &str,
    home: Option<&str>,
) -> Vec<(&'static str, Value)> {
    let command = hook_command(program, non, home);
    // In seconds. It takes less than 2 by itself, and Codex gives the last one 3 at most.
    let run = |timeout: u8| json!({ "hooks": [{ "type": "command", "command": command, "timeout": timeout }] });
    // A command can start another program, which would pass for the next agent here if
    // nothing had been heard from this one for long. Both programs call this tool the same,
    // whatever it is inside, and go on at once with one that runs beside them.
    let mut before_a_command = run(5);
    before_a_command["matcher"] = json!("Bash");
    before_a_command["hooks"][0]["async"] = json!(true);
    let mut groups = vec![
        ("SessionStart", run(5)),
        ("UserPromptSubmit", run(5)),
        ("PreToolUse", before_a_command),
        ("PostToolUse", run(5)),
        // Codex runs the one above, whether or not the tool did what it should.
        ("PostToolUseFailure", run(5)),
        ("Stop", run(5)),
        ("SubagentStart", run(5)),
        ("SubagentStop", run(5)),
        ("SessionEnd", run(3)),
    ];
    match program.facts().hooks {
        Some(HookFormat::Claude) => groups.push(("StopFailure", run(5))),
        Some(HookFormat::Codex) => groups.retain(|(event, _)| *event != "PostToolUseFailure"),
        Some(HookFormat::Grok | HookFormat::Muse | HookFormat::Kimi) => {
            // These programs don't all support an asynchronous command before a tool.
            // Only programs with helper hooks can report background tasks.
            groups.retain(|(event, _)| {
                !matches!(*event, "PreToolUse" | "SubagentStart" | "SubagentStop")
            });
            if program.facts().hooks == Some(HookFormat::Kimi) {
                groups.retain(|(event, _)| *event != "PostToolUseFailure");
            }
        }
        None => groups.clear(),
    }
    groups
}
