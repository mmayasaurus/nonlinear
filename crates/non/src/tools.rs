//! The commands as tools. Nothing is said about them here a second time: names, words and
//! inputs come from the definitions of the commands, and what a tool is given becomes the
//! same command that somebody could have typed.

use std::any::TypeId;

use clap::{ArgAction, CommandFactory, Parser};
use nonlinear_wire::for_a_shell;
use serde_json::{Map, Value, json};

use crate::args::{Cli, Command};
use crate::commands::changes;

/// What every tool can be given beside its own: the folder that the agent works in.
pub(crate) const FOLDER: &str = "folder";

const REVIEWER: &str = "Only the team’s designated reviewer can do this in the terminal";

/// The commands that have no tool, and why. An agent that asks for one gets to read it.
const NONE: [(&str, &str); 24] = [
    (
        "start",
        "Create a worktree with your own permissions in the terminal",
    ),
    (
        "pr",
        "Push your commits from your own worktree in the terminal",
    ),
    (
        "merge",
        "Ask GitHub to merge from your own worktree in the terminal",
    ),
    ("pause", "Only the owner can pause new claims"),
    ("resume", "Only the owner can resume new claims"),
    ("page new", "Create a page with non page new"),
    (
        "page add",
        "Use write_page with the complete section instead",
    ),
    (
        "page attach",
        "Opening files here would use the MCP server’s permissions",
    ),
    ("page versions", "List versions with non page versions"),
    ("page check", "Record your check with non page check"),
    (
        "attach",
        "Opening files here would use the MCP server’s permissions",
    ),
    (
        "save",
        "Saving files here would use the MCP server’s permissions",
    ),
    (
        "canvas picture",
        "Opening files here would use the MCP server’s permissions. You can include a picture in the screen’s HTML",
    ),
    (
        "note picture",
        "Saving files here would use the MCP server’s permissions",
    ),
    ("triage", "Review Triage in the terminal"),
    ("triage ask", REVIEWER),
    ("triage decline", REVIEWER),
    ("triage duplicate", REVIEWER),
    ("triage snooze", REVIEWER),
    ("triage take", REVIEWER),
    ("run", "Use this command to start an agent program"),
    ("hooks show", "Use this command to set up an agent program"),
    ("hook", "Agent programs run this command automatically"),
    ("mcp", "This command starts the MCP server"),
];

/// What a command takes and its tool doesn't.
const NOT_GIVEN: [(&str, &str); 11] = [
    ("review", "file"),
    ("review", "request"),
    ("page", "raw"),
    ("page write", "file"),
    // It lets go of everything that another run has, and that may be the one that asks. So it
    // is only typed, where the command knows who types it.
    ("sign-on", "take_over"),
    // These would be opened with the rights of this program. The text itself can be given.
    ("create", "description_file"),
    ("edit", "description_file"),
    ("canvas screen", "file"),
    ("canvas html", "to"),
    ("canvas shot", "to"),
    ("say", "file"),
];

/// Every agent reads each input at each start. These work, and an answer or the guide of
/// `canvas look` names them where they help.
const UNSAID: [(&str, &str); 9] = [
    ("canvas", "at"),
    ("canvas shot", "plain"),
    ("canvas shot", "selected"),
    ("canvas shot", "seen"),
    ("canvas shot", "large"),
    ("canvas shot", "width"),
    ("canvas check", "after"),
    ("canvas check", "seen"),
    ("cycles", "after"),
];

/// A command as a tool.
pub(crate) struct Tool {
    pub name: String,
    pub says: String,
    inputs: Vec<Input>,
    /// The command's own name, which can be two words.
    path: Vec<String>,
}

/// Something that a command takes.
struct Input {
    name: String,
    says: String,
    kind: Kind,
    needed: bool,
    /// The help says nothing of it, so neither does the tool. It is taken all the same, and
    /// then the server says who can do that.
    hidden: bool,
    usual: Option<Value>,
    /// Its name on a command line. Nothing if it is told by where it stands.
    option: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
    Text,
    Number,
    /// One that can have a point.
    Size,
    Flag,
    List,
}

impl Kind {
    fn schema(self) -> Value {
        match self {
            Kind::Text => json!({ "type": "string" }),
            Kind::Number => json!({ "type": "integer" }),
            Kind::Size => json!({ "type": "number" }),
            Kind::Flag => json!({ "type": "boolean" }),
            Kind::List => json!({ "type": "array", "items": { "type": "string" } }),
        }
    }

    fn name(self) -> &'static str {
        match self {
            Kind::Text => "a text",
            Kind::Number => "a whole number",
            Kind::Size => "a number",
            Kind::Flag => "true or false",
            Kind::List => "a list of texts",
        }
    }
}

/// Every command that has one, in the order of the commands.
pub(crate) fn all() -> Vec<Tool> {
    let mut found = Vec::new();
    let mut cli = Cli::command();
    cli.build();
    leaves(&cli, &[], &mut found);
    found.retain(|tool| why_none(&tool.path.join(" ")).is_none());
    found
}

/// Every command that can be typed as it is, those below others included.
fn leaves(command: &clap::Command, path: &[String], found: &mut Vec<Tool>) {
    // The library adds one of these to each that has others below it.
    let below = || command.get_subcommands().filter(|c| c.get_name() != "help");
    if !path.is_empty() && (below().next().is_none() || !command.is_subcommand_required_set()) {
        found.push(Tool::of(command, path));
    }
    for next in below() {
        leaves(next, &[path, &[next.get_name().to_owned()]].concat(), found);
    }
}

fn why_none(command: &str) -> Option<&'static str> {
    let mut none = NONE.iter();
    none.find(|(name, _)| *name == command).map(|(_, why)| *why)
}

/// What to say to whoever asks for a tool that isn't there.
pub(crate) fn unknown(name: &str, agent: Option<&str>) -> String {
    let command = NONE.iter().find(|(command, _)| tool_name(command) == name);
    match command {
        Some((command, why)) => {
            let start = shown(&start(agent), &[], false);
            format!("No matching tool. {why}. Command: {start} {command}")
        }
        None => "Unknown tool. Check the tool list.".into(),
    }
}

/// How a command begins that somebody types instead of using a tool. `agent` is the name that
/// `non mcp` was started with: without it the command would be somebody else's, or nobody's.
fn start(agent: Option<&str>) -> Vec<String> {
    let mut words = vec![crate::words::non_word()];
    if let Some(name) = agent {
        if name.starts_with('-') {
            words.push(format!("--agent={name}"));
        } else {
            words.push("--agent".to_owned());
            words.push(name.to_owned());
        }
    }
    words
}

fn tool_name(command: &str) -> String {
    match command {
        "page write" => return "write_page".into(),
        "suggestion" => return "decide_suggestion".into(),
        _ => {}
    }
    command.replace([' ', '-'], "_")
}

impl Tool {
    fn of(command: &clap::Command, path: &[String]) -> Tool {
        let name = path.join(" ");
        let says = command
            .get_about()
            .map(|about| about.to_string())
            .unwrap_or_default();
        let own = command.get_arguments().filter(|arg| {
            let action = arg.get_action();
            let input = (name.as_str(), arg.get_id().as_str());
            // The two that every command has are about the command line.
            !arg.is_global_set()
                && !matches!(action, ArgAction::Help | ArgAction::Version)
                && !NOT_GIVEN.contains(&input)
        });
        Tool {
            name: tool_name(&name),
            says,
            inputs: own
                .map(Input::of)
                .map(|mut input| {
                    if (name.starts_with("page ") && input.name == "text")
                        || (name == "canvas screen" && input.name == "html")
                    {
                        input.needed = true;
                    }
                    input.hidden |= UNSAID.contains(&(name.as_str(), input.name.as_str()));
                    input
                })
                .collect(),
            path: path.to_vec(),
        }
    }

    /// What an agent reads of.
    fn shown(&self) -> impl Iterator<Item = &Input> {
        self.inputs.iter().filter(|input| !input.hidden)
    }

    /// What it takes, as a JSON Schema.
    pub(crate) fn takes(&self) -> Map<String, Value> {
        let mut inputs = Map::new();
        for input in self.shown() {
            let mut schema = input.kind.schema();
            // A tool list goes into every conversation. Leave out explanations that
            // repeat the field name. Keep the fuller help on the command line.
            if !input.says.is_empty()
                && !matches!(
                    (input.name.as_str(), input.kind),
                    ("id" | "team", Kind::Text) | ("canvas", Kind::Number)
                )
                && !matches!(
                    (self.name.as_str(), input.name.as_str()),
                    (
                        _,
                        "area"
                            | "branch"
                            | "next"
                            | "works"
                            | "question"
                            | "parent"
                            | "related"
                            | "no_related"
                            | "no_label"
                            | "no_touches"
                            | "no_duplicate"
                            | "duplicate"
                            | "blocked_by"
                            | "no_blocked_by"
                            | "milestone"
                            | "fact"
                            | "why"
                            | "choice"
                    ) | (_, "canvas" | "project")
                        | ("canvas" | "note", "id")
                        | ("canvas_new" | "canvas_list", "of")
                        | ("canvas_new", "title")
                        | ("canvas_draw" | "canvas_screen", "say" | "note" | "seen")
                        | ("canvas_screen", "html" | "name")
                        | ("canvas_html", "version" | "part" | "name")
                        | ("canvas_shot" | "canvas_check", _)
                        | ("note", "did" | "change")
                        | ("notes", "page" | "issue" | "before" | "limit")
                        | ("note_new", "thing" | "issue" | "file")
                        | ("note" | "note_new", "text")
                        | ("set", "field" | "value" | "clear")
                        | ("react", "emoji" | "comment")
                        | ("list", "view")
                        | ("review", "stop" | "answer")
                        | ("votes", "after")
                        | ("opinions", "limit" | "live_offset")
                        | ("folder", "name" | "path" | "offset")
                        | ("edit_folder", "name" | "path" | "text" | "from")
                        | ("pages", "words")
                        | ("projects", "name" | "before")
                        | ("update", "text" | "health" | "over" | "correct")
                        | (
                            "page",
                            "page"
                                | "section"
                                | "version"
                                | "live"
                                | "live_list"
                                | "live_offset"
                                | "suggestions"
                        )
                        | ("write_page", "text" | "page" | "section" | "suggest")
                        | (
                            "decide_suggestion",
                            "id" | "accept" | "decline" | "undo" | "version" | "revision"
                        )
                        | ("comment" | "resolve", "text")
                        | (
                            "create",
                            "label" | "desc" | "done_means" | "template" | "title"
                        )
                        | ("stuck", "clear")
                        | ("search", "words" | "words_only")
                        | ("map", "all" | "name")
                        | ("brief", "part")
                )
            {
                schema["description"] = json!(input.says);
            }
            if let Some(usual) = &input.usual {
                schema["default"] = usual.clone();
            }
            inputs.insert(input.name.clone(), schema);
        }
        // What it is for is said once for all of them.
        inputs.insert(FOLDER.into(), json!({ "type": "string" }));
        let text = matches!(self.name.as_str(), "comment" | "resolve" | "done");
        let needed = self
            .inputs
            .iter()
            .filter(|input| input.needed || (text && input.name == "text"));
        let needed: Vec<&str> = needed.map(|input| input.name.as_str()).collect();
        let mut takes = Map::new();
        takes.insert("type".into(), json!("object"));
        takes.insert("properties".into(), Value::Object(inputs));
        if !needed.is_empty() {
            takes.insert("required".into(), json!(needed));
        }
        takes
    }

    /// Whether it changes nothing. The command itself says so, once it is read from the
    /// least that it can be given.
    pub(crate) fn only_looks(&self) -> bool {
        // Without an answer it only shows the suggestion. An agent program must still ask before it.
        if self.name == "decide_suggestion" {
            return false;
        }
        let mut least = Map::new();
        for input in self.inputs.iter().filter(|input| input.needed) {
            let value = match input.kind {
                Kind::Text => json!("1"),
                Kind::Number | Kind::Size => json!(1),
                Kind::Flag => json!(true),
                Kind::List => json!(["1"]),
            };
            least.insert(input.name.clone(), value);
        }
        self.typed(least, None)
            .is_ok_and(|typed| !changes(&typed.command))
    }

    /// The command that somebody would have typed to get the same, as `agent`, if that name
    /// came with the start.
    pub(crate) fn typed(
        &self,
        mut given: Map<String, Value>,
        agent: Option<&str>,
    ) -> Result<Typed, String> {
        let name = &self.name;
        let (mut options, mut plain) = (Vec::new(), Vec::new());
        for input in &self.inputs {
            let value = given.remove(&input.name).filter(|value| !value.is_null());
            let Some(value) = value else {
                if input.needed {
                    let (needs, says) = (&input.name, &input.says);
                    return Err(format!(
                        "`{name}` needs `{needs}`: {says}. Nothing was done."
                    ));
                }
                continue;
            };
            let words = input.words(&value).ok_or_else(|| {
                let (what, kind) = (&input.name, input.kind.name());
                format!("In `{name}`, `{what}` has to be {kind}. Nothing was done.")
            })?;
            match &input.option {
                Some(option) if input.kind == Kind::Flag => {
                    options.extend(words.iter().map(|_| format!("--{option}")));
                }
                // In one piece, so that no text is taken for an option.
                Some(option) => {
                    options.extend(words.iter().map(|word| format!("--{option}={word}")));
                }
                None => plain.extend(words),
            }
        }
        if let Some(other) = given.keys().next() {
            let own = self.shown().map(|input| input.name.as_str());
            let own: Vec<String> = own
                .chain([FOLDER])
                .map(|name| format!("`{name}`"))
                .collect();
            let own = own.join(", ");
            return Err(format!(
                "`{name}` takes no `{other}`. It takes {own}. Nothing was done."
            ));
        }
        let own = [self.path.as_slice(), &options].concat();
        let line = shown(
            &[start(agent), own.clone()].concat(),
            &plain,
            self.name == "page",
        );
        let mut words = [start(None), own].concat();
        if !plain.is_empty() {
            words.push("--".into());
            words.append(&mut plain);
        }
        match Cli::try_parse_from(words) {
            Ok(mut cli) => {
                // The line already puts a bare dash after --. A dash in an option
                // would still read standard input.
                let literal = crate::input::dashes(&mut cli.command, true).is_empty();
                Ok(Typed {
                    command: cli.command,
                    line: literal.then_some(line),
                })
            }
            Err(error) => {
                let why = error.render().to_string();
                // After that comes how to type it.
                let why = why.split("\n\n").next().unwrap_or_default();
                let why = why.strip_prefix("error: ").unwrap_or(why).trim_end();
                Err(format!(
                    "`{name}` can't be used like that: {why}\nNothing was done."
                ))
            }
        }
    }
}

/// A command, and the line that a shell would run it by.
pub(crate) struct Typed {
    pub command: Command,
    pub line: Option<String>,
}

fn shown(words: &[String], plain: &[String], page: bool) -> String {
    let mut words: Vec<String> = words.iter().map(|word| for_a_shell(word)).collect();
    // A page title can be a subcommand. A lone "help" after an ID is ambiguous too.
    if page
        || plain
            .iter()
            .any(|word| word.starts_with('-') || word == "help")
    {
        words.push("--".into());
    }
    words.extend(plain.iter().map(|word| for_a_shell(word)));
    words.join(" ")
}

impl Input {
    fn of(arg: &clap::Arg) -> Input {
        let option = arg.get_long().map(str::to_owned);
        let says = arg.get_help().map(ToString::to_string).unwrap_or_default();
        let one_word = |name: &clap::builder::Str| name == "ID";
        let ids = arg
            .get_value_names()
            .is_some_and(|names| names.iter().all(one_word));
        let value = arg.get_value_parser().type_id();
        let numbers = [
            TypeId::of::<u8>(),
            TypeId::of::<u32>(),
            TypeId::of::<i64>(),
            TypeId::of::<usize>(),
        ];
        let kind = match arg.get_action() {
            ArgAction::SetTrue => Kind::Flag,
            // The words of a text come one by one from a shell, and in one piece here.
            ArgAction::Append if option.is_some() || ids => Kind::List,
            _ if numbers.iter().any(|number| value == *number) => Kind::Number,
            _ if value == TypeId::of::<f64>() => Kind::Size,
            _ => Kind::Text,
        };
        let usual = arg
            .get_default_values()
            .first()
            .and_then(|usual| usual.to_str());
        Input {
            name: match &option {
                // Search already takes the query in `words`.
                Some(option) if option == "words" => arg.get_id().to_string(),
                Some(option) => option.replace('-', "_"),
                None => arg.get_id().to_string(),
            },
            says,
            kind,
            needed: arg.is_required_set(),
            hidden: arg.is_hide_set(),
            usual: usual
                .filter(|_| kind == Kind::Number)
                .and_then(|usual| usual.parse::<u64>().ok())
                .map(Value::from),
            option,
        }
    }

    /// What it is given, as the words of a command line. Nothing if it is of another kind.
    fn words(&self, value: &Value) -> Option<Vec<String>> {
        let text = |value: &Value| value.as_str().map(str::to_owned);
        match (self.kind, value) {
            (Kind::Flag, Value::Bool(true)) => Some(vec![String::new()]),
            (Kind::Flag, Value::Bool(false)) => Some(Vec::new()),
            (Kind::Number, Value::Number(number)) if !number.is_f64() => {
                Some(vec![number.to_string()])
            }
            (Kind::Size, Value::Number(number)) => Some(vec![number.to_string()]),
            // These edit options only tell the server which refusal to give.
            (Kind::Text, Value::Array(_)) if self.hidden => Some(vec![value.to_string()]),
            (Kind::Text, value) => text(value).map(|text| vec![text]),
            (Kind::List, Value::Array(values)) => values.iter().map(text).collect(),
            _ => None,
        }
    }
}

#[cfg(test)]
#[path = "tools_tests.rs"]
mod tools_tests;
