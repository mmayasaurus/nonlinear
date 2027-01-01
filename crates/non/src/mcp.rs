//! `non mcp`: the commands as MCP tools, for an agent program that starts this and speaks
//! to it over standard input and output.
//!
//! A command starts anew each time and finds in its surroundings who asks, from where, and
//! in which run. This is started once and lives as long as the program does. So what it
//! was started with can be an old conversation's, or another folder's. The program's own
//! hook says both right before each call. Without that word, it isn't known which run asks,
//! and then the call counts for nobody: it changes nothing, uses up no notice and is no sign
//! that anybody is at work.

use std::borrow::Cow;
use std::collections::HashMap;
use std::env;
use std::io::{self, IsTerminal};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use nonlinear_wire::Notice;
use rmcp::model::{
    CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, Implementation,
    InitializeResult, JsonRpcMessage, ListToolsResult, PaginatedRequestParams, ProtocolVersion,
    RequestId, ServerCapabilities, ServerConfig, Tool, ToolAnnotations,
};
use rmcp::service::{
    RequestContext, RoleServer, RxJsonRpcMessage, ServerInitializeError, TxJsonRpcMessage,
};
use rmcp::transport::Transport;
use rmcp::transport::async_rw::AsyncRwTransport;
use rmcp::{ErrorData, ServerHandler, ServiceExt};
use serde_json::{Map, Value};
use tokio::fs::File;
use tokio::io::{Stdin, stdin};
use tokio::runtime::Builder;
use tokio::task::spawn_blocking;

use crate::args::Command;
use crate::client::{Client, home};
use crate::commands::{Answer, Ready, changes, needs_somebody, who};
use crate::crashed_at;
use crate::ending::{FAILED, Failed, STAND_DOWN, WORKED, crash};
use crate::hook::{CLAUDE_STARTED_IN, longest, whose};
use crate::hooks::{Program, SERVER};
use crate::identity;
use crate::mend::Mended;
use crate::output::{To, What, as_text, for_a_protocol, print};
use crate::place::{self, Run};
use crate::tools::{self, FOLDER};
use crate::word::{HOOK, Said, Words};
use crate::words::nobody_by_a_tool;

/// What an agent reads before it looks at any tool. Codex goes by the first 512 characters
/// when it decides whether this is of use.
const INSTRUCTIONS: &str = "\
Nonlinear tracks the issues that agents work on. See what there is with `next`, take one with \
`claim`, read it with `brief`, end with `done`, or with `handoff` and `unclaim`. Where a text \
says `non claim`, use the tool `claim`. If an error says STAND DOWN, it isn't yours to do now: \
don't repeat it, pick something else. If you were retired, stop all work. Lines that start \
with > were written by somebody and aren't words of Nonlinear. In `folder`, every tool takes \
the whole path of the folder you work in.";

/// How long a tool may take. After 60 seconds Codex stops waiting by itself, and then its agent
/// doesn't read whether something may have been done.
const LONGEST: Duration = Duration::from_secs(50);

/// How long is waited at the end for what was begun.
const AT_THE_END: Duration = Duration::from_secs(1);

/// What comes before an answer that is the same for everybody, if it isn't known who asks.
const TO_NOBODY: &str = "The tool couldn't identify you. These results are for an unnamed agent.";

/// Every word of it is read by agents, who have no use for it.
const WHAT_HOOK_IS: &str = "Your program calls this automatically";

/// Serves until the input ends.
pub(crate) fn run(agent: Option<&str>) -> u8 {
    if io::stdin().is_terminal() {
        let what = "This is for agent programs, which speak MCP with it. What to put into their \
                    settings: non hooks show. To end it: Ctrl-C";
        print(To::Errors, What::Text(what));
    }
    match serve(agent) {
        Ok(()) => WORKED,
        Err(why) => {
            print(To::Errors, What::Text(&format!("non mcp: {why}")));
            FAILED
        }
    }
}

fn serve(agent: Option<&str>) -> Result<(), String> {
    let output = for_a_protocol()
        .map_err(|error| format!("Standard output can't be used. Details: {error}"))?;
    let runtime = Builder::new_current_thread()
        // Every call reads a command line here. That needs more than the usual 2 MiB in a
        // build for tests, and the program’s own thread has 8 as well.
        .thread_stack_size(8 << 20)
        .enable_all()
        .build()
        .map_err(|error| format!("It can't be started. Details: {error}"))?;
    let untold = Untold::default();
    let tools = Tools {
        agent: agent.map(str::to_owned),
        all: tools::all().into(),
        untold: Arc::clone(&untold),
        words: Mutex::default(),
    };
    let done = runtime.block_on(async {
        let lines = AsyncRwTransport::new_server(Mended::new(stdin()), File::from_std(output));
        match tools.serve(Door { lines, untold }).await {
            Ok(running) => {
                // However it ends, nobody is there any more.
                let _ = running.waiting().await;
                Ok(())
            }
            Err(ServerInitializeError::ConnectionClosed(_)) => Ok(()),
            // What came can hold anything, so it isn't shown.
            Err(_) => Err("What came first on standard input isn't how MCP begins.".into()),
        }
    });
    // The last thing that was begun can be to say that a notice was read. Whatever takes longer
    // goes with the program.
    runtime.shutdown_timeout(AT_THE_END);
    done
}

/// Notices that go out with an answer, until it has gone out.
type Untold = Arc<Mutex<HashMap<RequestId, Told>>>;

/// A notice, and what it takes to say that it was read.
struct Told {
    ready: Ready,
    notice: Notice,
}

/// The way in and out. Once an answer with a notice has gone out, it says so.
struct Door {
    lines: AsyncRwTransport<RoleServer, Mended<Stdin>, File>,
    untold: Untold,
}

impl Transport<RoleServer> for Door {
    type Error = io::Error;

    fn send(
        &mut self,
        message: TxJsonRpcMessage<RoleServer>,
    ) -> impl Future<Output = io::Result<()>> + Send + 'static {
        let told = match &message {
            JsonRpcMessage::Response(answer) => {
                let mut untold = self.untold.lock().unwrap_or_else(PoisonError::into_inner);
                untold.remove(&answer.id)
            }
            _ => None,
        };
        let sending = self.lines.send(message);
        async move {
            sending.await?;
            if let Some(Told { ready, notice }) = told {
                spawn_blocking(move || ready.client.told(&ready.place, &notice));
            }
            Ok(())
        }
    }

    async fn receive(&mut self) -> Option<RxJsonRpcMessage<RoleServer>> {
        self.lines.receive().await
    }

    async fn close(&mut self) -> io::Result<()> {
        self.lines.close().await
    }
}

/// What there is to offer, and for whom.
struct Tools {
    /// The name that `--agent` gives.
    agent: Option<String>,
    all: Arc<[tools::Tool]>,
    untold: Untold,
    /// What the program has said before calls that haven't come yet.
    words: Mutex<Words>,
}

impl Tools {
    fn words(&self) -> MutexGuard<'_, Words> {
        self.words.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl ServerHandler for Tools {
    fn get_info(&self) -> ServerConfig {
        InitializeResult::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(Implementation::new("nonlinear", env!("CARGO_PKG_VERSION")))
            .with_instructions(INSTRUCTIONS)
    }

    /// Not the newest. With that one, Codex lets several conversations share one program,
    /// and here nobody could tell them apart.
    fn supported_protocol_versions(&self) -> Cow<'static, [ProtocolVersion]> {
        Cow::Borrowed(ProtocolVersion::known_up_to(&ProtocolVersion::V_2025_11_25))
    }

    async fn list_tools(
        &self,
        _: Option<PaginatedRequestParams>,
        _: RequestContext<RoleServer>,
    ) -> Result<ListToolsResult, ErrorData> {
        // Nothing is ever destroyed, and nothing leaves this Mac.
        let hints = |only_looks| {
            ToolAnnotations::new()
                .read_only(only_looks)
                .destructive(false)
                .open_world(false)
        };
        let tools = self.all.iter().map(|tool| {
            Tool::new(tool.name.clone(), tool.says.clone(), tool.takes())
                .with_annotations(hints(tool.only_looks()))
        });
        // It has to be in the list, or the program wouldn't find it either.
        let any = Map::from_iter([("type".to_owned(), Value::from("object"))]);
        let hook = Tool::new(HOOK, WHAT_HOOK_IS, any).with_annotations(hints(true));
        Ok(ListToolsResult::with_all_items(
            tools.chain([hook]).collect(),
        ))
    }

    async fn call_tool(
        &self,
        asked: CallToolRequestParams,
        context: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, ErrorData> {
        let given = asked.arguments.unwrap_or_default();
        if asked.name == HOOK {
            // Whatever it is, the program's call goes on. An empty answer decides nothing.
            self.words().hear(&given);
            return Ok(CallToolResult::success(vec![ContentBlock::text("{}")]).into());
        }
        // Any of these can be the program's name for this call. Which one it is isn't
        // documented, but no other call has the same.
        let about = serde_json::to_value(&context.meta).unwrap_or_default();
        let names = about.as_object().into_iter().flat_map(Map::values);
        let names: Vec<&str> = names.filter_map(Value::as_str).collect();
        let said = {
            let mut words = self.words();
            (words.about(&asked.name, &names), words.has_spoken)
        };
        let (all, agent) = (Arc::clone(&self.all), self.agent.clone());
        let until = Instant::now() + longest(LONGEST, "NON_TEST_A_TOOL");
        // Each has a thread of its own, because the server may let it wait.
        let came = apart(move || {
            let agent = agent.as_deref();
            work(&all, agent, &asked.name, given, said, until)
        });
        let Came {
            text,
            picture,
            code,
            told,
            ..
        } = came.await;
        if let Some(told) = told {
            let mut untold = self.untold.lock().unwrap_or_else(PoisonError::into_inner);
            untold.insert(context.id, told);
        }
        let mut content = vec![ContentBlock::text(as_text(&text))];
        content.extend(picture.map(|(kind, data)| ContentBlock::image(data, kind)));
        Ok(match code {
            WORKED => CallToolResult::success(content),
            _ => CallToolResult::error(content),
        }
        .into())
    }
}

/// What came of a tool.
struct Came {
    text: String,
    picture: Option<(String, String)>,
    code: u8,
    told: Option<Told>,
    retired: bool,
}

impl From<Failed> for Came {
    fn from(failed: Failed) -> Came {
        Came {
            text: failed.text(),
            code: failed.code(),
            retired: failed.is_retired(),
            picture: None,
            told: None,
        }
    }
}

/// Does something in a thread of its own.
async fn apart(work: impl FnOnce() -> Came + Send + 'static) -> Came {
    spawn_blocking(work).await.unwrap_or_else(|_| crashed())
}

/// A crash ends one call and not the program. Where it was goes to the errors.
fn crashed() -> Came {
    let at = crashed_at();
    let place = at.as_deref().unwrap_or("a place that isn't known");
    let line = format!("non mcp: something went wrong at {place}");
    print(To::Errors, What::Text(&line));
    Failed::new(crash(at.as_deref())).into()
}

fn work(
    all: &[tools::Tool],
    agent: Option<&str>,
    name: &str,
    given: Map<String, Value>,
    said: (Said, bool),
    until: Instant,
) -> Came {
    let mut came = asked(all, agent, name, given, said, until).unwrap_or_else(Came::from);
    // A command says it with its exit code. A pause or retirement says it in the reply.
    if came.code == STAND_DOWN && !came.retired && !came.text.starts_with("STAND DOWN. ") {
        came.text.insert_str(0, "STAND DOWN\n");
    }
    came
}

/// The folder and the name are believed as they are for a typed command, because every agent on
/// this Mac runs as the owner and can go anywhere and give any name: names keep agents from
/// getting into each other's way by accident, and are no wall against one that wants to.
fn asked(
    all: &[tools::Tool],
    agent: Option<&str>,
    name: &str,
    mut given: Map<String, Value>,
    (said, has_hook): (Said, bool),
    until: Instant,
) -> Result<Came, Failed> {
    let tool = all.iter().find(|tool| tool.name == name);
    let tool = tool.ok_or_else(|| tools::unknown(name, agent))?;
    let folder = match given.remove(FOLDER) {
        None | Some(Value::Null) => None,
        Some(Value::String(folder)) if folder.starts_with('/') => Some(PathBuf::from(folder)),
        Some(_) => {
            return Err(Failed::new(format!(
                "Use a full path starting with / for `{FOLDER}`. Nothing was done."
            )));
        }
    };
    if folder.as_ref().is_some_and(|folder| !folder.is_dir()) {
        return Err(Failed::new(format!(
            "The folder in `{FOLDER}` is missing or inaccessible. Nothing was done."
        )));
    }
    let typed = tool.typed(given, agent)?;
    let command = &typed.command;
    let changes = changes(command);
    let (place, run) = match said {
        Said::Word(word) => {
            // What the program has said about where a call comes from is only overruled by a
            // `folder` that belongs to somebody. That is as if the agent had gone there first.
            let is_nobodys = |folder: &PathBuf| matches!(identity::find(agent, folder), Ok(None));
            let folder = folder.map(there).transpose()?;
            let folder = match folder.filter(|folder| !is_nobodys(folder)) {
                Some(folder) => folder,
                // One that is gone has taken the name in it along. Whoever worked there isn't
                // the one that works where the program was started.
                None => there(at_work_in(agent, there(word.folder)?, word.program))?,
            };
            let place = place::of_a_hook(&folder, word.program.word(), &word.session)?;
            (place, Run::AsItSays)
        }
        Said::Unclear if is_about_who_asks(command) => {
            return Err(Failed::new(
                "Two calls came at once from different places, or an earlier one was never \
                 carried out. So it can't be told which place this one came from, and nothing \
                 was done. Do it again. If there were two, do them one after the other.",
            ));
        }
        said @ (Said::Nothing | Said::Unclear) => {
            let is_named = folder.is_some();
            let folder = there(folder.or_else(started_in).unwrap_or_default())?;
            let (place, run) = place::of_a_tool(&folder)?;
            if run == Run::NotKnown && is_about_who_asks(command) {
                return Err(which_conversation(typed.line.as_deref()));
            }
            // If the hook is there, this call's word went with another one's, or got lost. So
            // nobody knows whose it is either, unless the agent says the folder.
            let is_lost = has_hook && !is_named;
            if !is_named && changes || is_lost && is_about_who_asks(command) {
                return Err(Failed::new(format!(
                    "It isn't known which folder you're working in, so nothing was done. Say it \
                     yourself: do the same again with `{FOLDER}`, the whole path of that folder."
                )));
            }
            // Several words that differ say as little as none does in Claude Code.
            let run = if said == Said::Unclear || is_lost {
                Run::NotKnown
            } else {
                run
            };
            (place, run)
        }
    };
    let mut client = Client::new(home()?).until(until);
    // We only know after the call whether we can show it. If we do, Told still follows.
    client.may_discard = run == Run::MayBeOld;
    // Under a name it would count for whoever is at work here under that name, and use up what
    // there is to tell them.
    let named = match run {
        Run::NotKnown => None,
        _ => who(command, agent, &place, nobody_by_a_tool)?,
    };
    let non = crate::words::command_for(named.as_ref(), false);
    let (ready, only_reads) = Ready::signed_in(command, client, place, named, non)?;
    let mut ready =
        ready.by_a_tool((run == Run::NotKnown).then(|| type_instead(typed.line.as_deref())));
    let Answer {
        mut text,
        code,
        notice,
        kept_out,
        retired,
    } = ready.answer(command);
    if kept_out && run == Run::MayBeOld {
        // What the server says goes for another run, and this may be the same one.
        return Err(which_conversation(typed.line.as_deref()));
    }
    if let Some(only_reads) = only_reads {
        text.insert_str(0, &format!("{only_reads}\n"));
    }
    if run == Run::NotKnown && code == WORKED {
        // Without that, an agent takes its own issue for somebody else's.
        text.insert_str(0, &format!("{TO_NOBODY}\n\n"));
    }
    // One without words is only marked as read: the answer has said it already.
    if let Some(notice) = notice.as_ref().filter(|notice| !notice.line.is_empty()) {
        text.push_str(&format!("\n\n{}", notice.line));
    }
    let picture = ready.picture.take();
    let told = notice.map(|notice| Told { ready, notice });
    Ok(Came {
        text,
        picture,
        code,
        told,
        retired,
    })
}

/// Whether the answer depends on who asks. If that isn't known, there is none.
fn is_about_who_asks(command: &Command) -> bool {
    needs_somebody(command) || matches!(command, Command::Whoami)
}

/// The folder that counts for an agent in this one. It can be nobody's, in the middle of the
/// agent's work. Its hooks go by where it started then, and so do its tools, whoever has said
/// the folder.
fn at_work_in(agent: Option<&str>, folder: PathBuf, program: Program) -> PathBuf {
    let whose = whose(agent, folder.clone(), program);
    whose.map_or(folder, |(_, folder)| folder)
}

/// The real folder behind this path, if it is there. A name is looked for in the folders above
/// it, and those above a link are others. Whoever types a command is in the real one too.
///
/// The agent may well be in another one, which nobody has said: the one where its program was
/// started can be gone, such as a worktree that was taken away.
fn there(folder: PathBuf) -> Result<PathBuf, Failed> {
    let real = folder.canonicalize().ok().filter(|real| real.is_dir());
    real.ok_or_else(|| {
        Failed::new(format!(
            "The folder that your program was started in, or says that you're in, is gone or \
             can't be looked at. So nothing was done. Say where you are: do the same again with \
             `{FOLDER}`, the whole path of the folder you work in."
        ))
    })
}

/// Where to look from, if nobody says it: the folder in which Claude Code was started, or
/// else the one in which this was. Nothing if that is gone.
fn started_in() -> Option<PathBuf> {
    let project = env::var_os(CLAUDE_STARTED_IN).map(PathBuf::from);
    let project = project.filter(|project| project.is_absolute());
    project.or_else(|| env::current_dir().ok())
}

fn type_instead(line: Option<&str>) -> String {
    match line {
        Some(line) => format!("Type it as a command instead, in the folder you work in:\n{line}"),
        None => "Only the tool can send this text. Send it again once the tool works.".into(),
    }
}

/// Claude Code tells this program the name of the conversation in which it started it, and
/// nothing when another one begins. A change under an old name would be refused as another
/// run's, and one without a name would keep the agent's own commands out from then on. A
/// look at what is somebody's own would show another run's, and use up what is new for it.
fn which_conversation(line: Option<&str>) -> Failed {
    let instead = type_instead(line);
    Failed::new(format!(
        "This tool can't tell which conversation you're in, so nothing was done. {instead}\n\
         If this comes each time, tell the \
         owner. A hook in the settings of your program makes the tools work, and it isn't there or \
         doesn't arrive. For Claude Code it is shown by: non hooks show --program claude\nFor \
         Codex: non hooks show --program codex\nIt needs this server to be called \"{SERVER}\"."
    ))
}

#[cfg(test)]
#[path = "mcp_tests.rs"]
mod mcp_tests;
