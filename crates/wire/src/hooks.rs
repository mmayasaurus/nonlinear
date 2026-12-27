//! The hooks that Claude Code and Codex get: `non hooks show` prints them, and the server
//! puts them into a file. Both have to mean the same.

use serde_json::{Value, json};

use crate::{AiProgram, for_a_shell};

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

/// Whether this is such a command for this program, of whichever `non` and data folder.
pub fn is_hook_command(program: AiProgram, command: &str) -> bool {
    let end = format!(" {HOOK} --program {}{QUIETLY}", program.word());
    let Some(before) = command.strip_suffix(&end) else {
        return false;
    };
    // Nothing but the data folder comes before it, and its path is one word. Anything else
    // is a command of somebody's own.
    let non = match before.strip_prefix(HOME) {
        Some(home) => match home.split_at(end_of_word(home)) {
            (_, rest) if rest.starts_with(' ') => &rest[1..],
            _ => return false,
        },
        None => before,
    };
    let name = non.strip_suffix('\'').unwrap_or(non);
    end_of_word(non) == non.len() && (name == "non" || name.ends_with("/non"))
}

/// Where the first word ends that `for_a_shell` has written.
fn end_of_word(text: &str) -> usize {
    let mut quoted = false;
    let mut chars = text.char_indices();
    while let Some((at, c)) = chars.next() {
        match c {
            '\'' => quoted = !quoted,
            '\\' if !quoted => drop(chars.next()),
            ' ' if !quoted => return at,
            _ => {}
        }
    }
    text.len()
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
        ("SessionEnd", run(3)),
    ];
    match program {
        AiProgram::Claude => {}
        AiProgram::Codex => groups.retain(|(event, _)| *event != "PostToolUseFailure"),
        AiProgram::Antigravity => groups.clear(),
    }
    groups
}
