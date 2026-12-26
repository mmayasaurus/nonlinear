//! What each command does, and what it says about what came of it.

use std::ffi::OsString;
use std::io::Read;
use std::path::Path;

use nonlinear_wire::{
    AskView, Attached, AttachedFile, ClaimReply, CommentView, Hit, IssueView, ListFilter, Me,
    NewAsk, NewHandoff, NewIssue, NextItem, Notice, Op, Outcome, Place, ProofFile, Reply, Role,
    Saved, quoted, quoted_from,
};
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use crate::args::{self, Asks, Command, NotRead};
use crate::client::{Client, ClientError, PATIENCE, SignedIn, WAIT, home, shaped};
use crate::identity::{self, Named, Source};
use crate::output::{Printed, To, What, print};
use crate::place::{self, Here};
use crate::show::{Show, size};
use crate::{input, save};

/// Exactly this is what agents know.
const NOT_RUNNING: &str = "Nonlinear isn't running. Carry on with your work and try again later.";

const WORKED: u8 = 0;
const FAILED: u8 = 1;
const STAND_DOWN: u8 = 2;

/// What worked: what it gave back, and the same in words.
struct Done {
    ok: Value,
    text: String,
    notice: Option<Notice>,
    /// The command that shows all of a list, if this isn't all of it.
    more: Option<String>,
}

/// What didn't.
#[derive(Default)]
pub(crate) struct Failed {
    stand_down: Option<String>,
    message: String,
    detail: Value,
    /// What `non` itself can add to what the server said: which command to type.
    hint: Option<String>,
    notice: Option<Box<Notice>>,
}

impl Failed {
    pub(crate) fn new(message: impl Into<String>) -> Failed {
        Failed {
            message: message.into(),
            ..Failed::default()
        }
    }

    fn code(&self) -> u8 {
        if self.stand_down.is_some() {
            STAND_DOWN
        } else {
            FAILED
        }
    }

    fn json(&self) -> Value {
        json!({
            "stand_down": self.stand_down,
            "message": self.message,
            "detail": self.detail,
        })
    }

    fn text(&self) -> String {
        match &self.hint {
            Some(hint) => format!("{}\n{hint}", self.message),
            None => self.message.clone(),
        }
    }
}

impl From<String> for Failed {
    fn from(message: String) -> Failed {
        Failed::new(message)
    }
}

/// Runs a command line and gives back the exit code.
pub(crate) fn run(given: &[OsString], json: bool) -> u8 {
    let read = match args::read(given) {
        Ok(read) => read,
        Err(NotRead::Shown(text)) => {
            let done = Done {
                ok: json!(text),
                text,
                notice: None,
                more: None,
            };
            return Ending::new(json, false).end(Ok(done), None);
        }
        Err(NotRead::Wrong(why)) => {
            return Ending::new(json, false).end(Err(Failed::new(why)), None);
        }
    };
    let mut command = read.cli.command;
    let changes = changes(&command);
    let ending = Ending::new(json, changes);
    let agent = read.cli.agent.as_deref();
    let ready = Ready::for_command(&mut command, agent, read.dash_is_text, json);
    let mut ready = match ready {
        Ok(ready) => ready,
        Err(failed) => return ending.end(Err(failed), None),
    };
    if let Command::Claim { ids, anyway } = &command
        && ids.len() > 1
    {
        return ready.claim_each(ids, *anyway, ending);
    }
    let done = ready.carry_out(&command);
    ending.end(done, Some(&ready))
}

/// Says a crash in words. What the crash itself says is for whoever reads the
/// source, so only its place is given.
pub(crate) fn crashed(json: bool, at: Option<&str>) -> u8 {
    let at = at.map(|at| format!(" For a bug report: {at}"));
    let why = format!(
        "Something went wrong inside `non`, and it isn't known what was done. Look at the issue \
         before you try again.{}",
        at.unwrap_or_default()
    );
    Ending::new(json, false).end(Err(Failed::new(why)), None)
}

// ---- Saying what came of it ----

/// Prints what came of a command, and decides the exit code.
struct Ending {
    json: bool,
    /// Something was to be changed. Once it is, trouble with printing is no failure.
    changes: bool,
    /// What couldn't be printed.
    lost: Vec<To>,
    trouble: Option<String>,
}

impl Ending {
    fn new(json: bool, changes: bool) -> Ending {
        Ending {
            json,
            changes,
            lost: Vec::new(),
            trouble: None,
        }
    }

    fn print(&mut self, to: To, what: What) {
        match print(to, what) {
            Printed::Yes => {}
            // As `head` does. That is no trouble.
            Printed::NobodyReads => self.lost.push(to),
            Printed::No(error) => {
                self.lost.push(to);
                self.trouble = Some(error.to_string());
            }
        }
    }

    fn end(mut self, done: Result<Done, Failed>, ready: Option<&Ready>) -> u8 {
        let (code, notice) = match done {
            Ok(done) => {
                if self.json {
                    let mut document = json!({ "ok": done.ok, "notice": done.notice });
                    // Only then, so that nobody has to look what is in it.
                    if let Some(more) = done.more {
                        document["more"] = json!(more);
                    }
                    self.print(To::Output, What::Json(&document));
                } else {
                    self.print(To::Output, What::Text(&done.text));
                }
                (WORKED, done.notice)
            }
            Err(failed) => {
                if self.json {
                    let document = json!({ "error": failed.json(), "notice": failed.notice });
                    self.print(To::Output, What::Json(&document));
                } else {
                    self.print(To::Errors, What::Text(&failed.text()));
                }
                (failed.code(), failed.notice.map(|notice| *notice))
            }
        };
        self.last_words(code, notice, ready)
    }

    /// The notice as the very last line, where everything else of this kind went,
    /// and then the word that it was read.
    fn last_words(mut self, code: u8, notice: Option<Notice>, ready: Option<&Ready>) -> u8 {
        let to = if self.json || code == WORKED {
            To::Output
        } else {
            To::Errors
        };
        if let Some(notice) = notice {
            if !self.json {
                self.print(to, What::Text(&format!("\n{}", notice.line)));
            }
            if let Some(ready) = ready
                && !self.lost.contains(&to)
            {
                ready.client.told(&ready.place, &notice);
            }
        }
        let Some(trouble) = self.trouble.take() else {
            return code;
        };
        if !self.json {
            let what = if self.changes && code == WORKED {
                "It was done, but what came of it"
            } else {
                "The answer"
            };
            let why = format!("{what} couldn't be written out. Details: {trouble}");
            print(To::Errors, What::Text(&why));
        }
        if self.changes { code } else { code.max(FAILED) }
    }
}

// ---- Before anything is asked for ----

/// Whether a command changes something, or is about somebody's own shift. For that it
/// has to be known who asks.
fn changes(command: &Command) -> bool {
    match command {
        Command::Whoami
        | Command::Next { .. }
        | Command::List { .. }
        | Command::Areas { .. }
        | Command::Mine
        | Command::View { .. }
        | Command::Comments { .. }
        | Command::Search { .. }
        | Command::Brief { .. }
        | Command::Save { .. }
        | Command::Ask {
            what: Some(Asks::List),
            ..
        } => false,
        Command::SignOn { .. }
        | Command::SignOff
        | Command::Claim { .. }
        | Command::Unclaim { .. }
        | Command::Comment { .. }
        | Command::Resolve { .. }
        | Command::Done { .. }
        | Command::Stuck { .. }
        | Command::Handoff { .. }
        | Command::Attach { .. }
        | Command::Prove { .. }
        | Command::Check { .. }
        | Command::Ask { .. }
        | Command::Create { .. }
        | Command::Learn { .. } => true,
    }
}

/// Whether a command can only be answered to somebody the crew has. These look, but
/// what they look for is the agent's own, so for nobody the answer would be wrong.
fn is_about_me(command: &Command) -> bool {
    matches!(
        command,
        Command::Next { .. } | Command::Mine | Command::List { mine: true, .. }
    )
}

const WHO: &str = "I don't know which agent you are.";

fn nobody() -> Failed {
    Failed::new(format!(
        "{WHO}\nSay it in one of these ways. The first that is there counts:\n\
         - the option --agent NAME\n\
         - the environment variable NONLINEAR_AGENT\n\
         - the environment variable FLEET_AGENT\n\
         - a file called .fleet-agent, with your name in it, in this folder or one above it\n\
         Your name is the one that the owner gave you. Never use somebody else's."
    ))
}

/// Says that the crew has nobody by a name, and where that name was found.
fn unknown(named: &Named) -> String {
    let name = quoted("", &named.name);
    match &named.source {
        Source::Option => {
            format!("Nobody in the crew has this name, which --agent gives:\n{name}")
        }
        Source::Variable(variable) => {
            format!("Nobody in the crew has this name, which {variable} gives:\n{name}")
        }
        Source::File(path) => format!(
            "Nobody in the crew has this name:\n{name}\nIt is in this file:\n{}",
            quoted("", &path.to_string_lossy())
        ),
    }
}

const SPELLING: &str = "Check how it is spelled, or ask the owner to add it to the crew.";

/// Everything that a command needs to ask for something.
struct Ready {
    client: Client,
    place: Place,
    show: Show,
    /// The agent's name as it was given, if the crew has it.
    name: Option<String>,
}

impl Ready {
    fn for_command(
        command: &mut Command,
        agent: Option<&str>,
        dash_is_text: bool,
        json: bool,
    ) -> Result<Ready, Failed> {
        let home = home()?;
        let Here { place, unsure } = place::here()?;
        let named = identity::find(agent, &place.folder).map_err(|why| why.to_string())?;
        let needs_somebody = changes(command) || is_about_me(command);
        if needs_somebody && named.is_none() {
            return Err(nobody());
        }
        // Before anything goes out.
        if let Command::Save { to, .. } = command {
            save::must_be_free(to)?;
        }
        input::fill(command, dash_is_text, json)?;

        let mut client = Client::new(home);
        let name = named.as_ref().map(|named| named.name.as_str());
        let signed_in = client
            .sign_in(name, WAIT)
            .map_err(|error| failed(error, command))?;
        if let (SignedIn::Unknown, Some(named)) = (signed_in, &named) {
            let who = unknown(named);
            if needs_somebody {
                return Err(Failed::new(format!("{WHO}\n{who}\n{SPELLING}")));
            }
            // It was said in so many words, so it isn't passed over.
            if named.source == Source::Option {
                return Err(Failed::new(format!("{who}\n{SPELLING}")));
            }
            if !json {
                let only_reads = format!("{who}\nSo this only reads. {SPELLING}\n");
                print(To::Errors, What::Text(&only_reads));
            }
        }
        // Only an agent is anywhere. A guess could make it stand down from its own
        // work.
        if let Some(why) = unsure.filter(|_| signed_in == SignedIn::Crew) {
            return Err(Failed::new(why));
        }
        let name = named
            .filter(|_| signed_in == SignedIn::Crew)
            .map(|named| named.name);
        Ok(Ready {
            client,
            place,
            show: Show::new(name.as_deref()),
            name,
        })
    }

    // ---- Each command ----

    fn carry_out(&mut self, command: &Command) -> Result<Done, Failed> {
        self.ask_for(command).map_err(|failed| Failed {
            hint: failed.hint.clone().or_else(|| hint(&failed, command)),
            ..failed
        })
    }

    fn call(&mut self, command: &Command, op: Op) -> Result<Reply, Failed> {
        let reply = self.client.call(&self.place, op, WAIT);
        reply.map_err(|error| failed(error, command))
    }

    /// Asks for something that changes nothing, and shows what came.
    fn look<T: DeserializeOwned>(
        &mut self,
        command: &Command,
        op: Op,
        words: impl FnOnce(&Show, T) -> String,
    ) -> Result<Done, Failed> {
        let Reply { ok, notice } = self.call(command, op)?;
        let text = words(&self.show, found(&ok)?);
        Ok(Done {
            ok,
            text,
            notice,
            more: None,
        })
    }

    /// The same for a list. It asks for one more than it shows, which says whether
    /// there are more. `all` is the command that shows them all.
    fn look_at_some<T: DeserializeOwned>(
        &mut self,
        command: &Command,
        (limit, all): (usize, String),
        op: impl FnOnce(usize) -> Op,
        words: impl FnOnce(&Show, Vec<T>) -> String,
    ) -> Result<Done, Failed> {
        let one_more = match limit {
            0 => 0,
            limit => limit.saturating_add(1),
        };
        let Reply { mut ok, notice } = self.call(command, op(one_more))?;
        let mut more = None;
        if let Some(list) = ok.as_array_mut()
            && limit > 0
            && list.len() > limit
        {
            list.pop();
            more = Some(all);
        }
        let mut text = words(&self.show, found(&ok)?);
        if let Some(all) = &more {
            text.push_str(&format!(
                "\n\nThere are more than these {limit}. All of them: {all}"
            ));
        }
        Ok(Done {
            ok,
            text,
            notice,
            more,
        })
    }

    /// Asks for a change, and says what came of it.
    fn change<T: DeserializeOwned>(
        &mut self,
        command: &Command,
        op: Op,
        words: impl FnOnce(&Show, T) -> String,
    ) -> Result<Done, Failed> {
        let Reply { ok, notice } = self.call(command, op)?;
        let text = match shaped(&ok) {
            Some(came) => words(&self.show, came),
            // It is no failure that this can't be read.
            None => "That worked. Nonlinear is newer than this `non`, which can't say more about \
                     it. With --json it shows what came."
                .into(),
        };
        Ok(Done {
            ok,
            text,
            notice,
            more: None,
        })
    }

    fn ask_for(&mut self, command: &Command) -> Result<Done, Failed> {
        match command {
            Command::SignOn { take_over } => self.sign_on(command, *take_over),
            Command::SignOff => self.change(command, Op::SignOff, |_, (): ()| {
                "You're off shift. If you still had issues, they are free again, each with a \
                 handoff."
                    .into()
            }),
            Command::Whoami => self.look(command, Op::Whoami, whoami),
            Command::Next { area, limit } => {
                let mut all = String::from("non next --limit 0");
                with_option(&mut all, "--area", area.as_deref());
                let op = |limit| Op::Next {
                    area: area.clone(),
                    limit,
                };
                self.look_at_some(command, (*limit, all), op, |show, items: Vec<NextItem>| {
                    if items.is_empty() {
                        return nothing_next(area.is_some());
                    }
                    format!(
                        "{}\n\nTo take one: non claim ID. To read about it first: non brief ID",
                        show.next(&items)
                    )
                })
            }
            Command::List {
                team,
                area,
                mine,
                limit,
            } => {
                let mut all = String::from("non list --limit 0");
                with_option(&mut all, "--team", team.as_deref());
                with_option(&mut all, "--area", area.as_deref());
                if *mine {
                    all.push_str(" --mine");
                }
                let op = |limit| {
                    Op::List(ListFilter {
                        team: team.clone(),
                        area: area.clone(),
                        mine: *mine,
                        unclaimed: false,
                        limit,
                    })
                };
                let narrowed = team.is_some() || area.is_some() || *mine;
                self.look_at_some(
                    command,
                    (*limit, all),
                    op,
                    |show, issues: Vec<IssueView>| match (issues.is_empty(), narrowed) {
                        (false, _) => show.list(&issues),
                        (true, true) => {
                            "No open issue is like that. To see every open one: non list".into()
                        }
                        (true, false) => {
                            "There are no open issues. To file one: non create TITLE".into()
                        }
                    },
                )
            }
            Command::Areas { team } => {
                let op = Op::Areas { team: team.clone() };
                self.look(command, op, |show, areas: Vec<(String, u32)>| {
                    if areas.is_empty() {
                        return "No open issue is in an area. To see them all: non list".into();
                    }
                    format!(
                        "{}\n\nTo see the issues of one: non list --area AREA",
                        show.areas(&areas)
                    )
                })
            }
            Command::Mine => self.look(command, Op::Mine, |show, issues: Vec<IssueView>| {
                if issues.is_empty() {
                    return "You have claimed nothing and own nothing. What you could do now: \
                            non next"
                        .into();
                }
                show.list(&issues)
            }),
            Command::View { id } => {
                let op = Op::View { id: id.clone() };
                self.look(command, op, |show, issue: IssueView| show.view(&issue))
            }
            Command::Comments { id } => {
                let op = Op::Comments { id: id.clone() };
                self.look(command, op, |show, comments: Vec<CommentView>| {
                    if comments.is_empty() {
                        return format!("{id} has no comments. To add one: non comment {id} TEXT");
                    }
                    show.comments(&comments)
                })
            }
            Command::Search { words, limit } => {
                let mut again: Vec<String> = words.iter().map(|word| for_a_shell(word)).collect();
                if words.iter().any(|word| word.starts_with('-')) {
                    again.insert(0, "--".into());
                }
                let all = format!("non search --limit 0 {}", again.join(" "));
                let op = |limit| Op::Search {
                    words: words.join(" "),
                    limit,
                };
                self.look_at_some(command, (*limit, all), op, |show, hits: Vec<Hit>| {
                    if hits.is_empty() {
                        return "Nothing was found. Every word has to be there, so try fewer, or \
                                other ones."
                            .into();
                    }
                    show.hits(&hits)
                })
            }
            Command::Brief { id, part } => {
                let op = Op::Brief {
                    id: id.clone(),
                    part: part.clone(),
                };
                self.look(command, op, |_, brief: String| brief)
            }
            Command::Save { file, to, version } => self.save(command, (*file, *version), to),
            Command::Claim { ids, anyway } => {
                let id = ids.first().cloned().unwrap_or_default();
                let op = Op::Claim {
                    id: id.clone(),
                    anyway: *anyway,
                    with: Vec::new(),
                };
                self.change(command, op, |show, reply| claimed(show, &id, &reply))
            }
            Command::Unclaim { id, reason } => {
                let op = Op::Unclaim {
                    id: id.clone(),
                    reason: some(reason),
                };
                self.change(command, op, |_, (): ()| {
                    format!(
                        "You let go of {id}, and others can take it. Whoever does finds a \
                         handoff. What you could do now: non next"
                    )
                })
            }
            Command::Comment { id, text } => {
                let op = Op::Comment {
                    id: id.clone(),
                    body: text.join(" "),
                };
                self.change(command, op, |_, _: i64| {
                    format!("Your comment is on {id}. Everything on it: non comments {id}")
                })
            }
            Command::Resolve { id, text } => {
                let op = Op::Resolve {
                    id: id.clone(),
                    text: text.join(" "),
                };
                self.change(command, op, |_, (): ()| {
                    format!(
                        "It is written down on {id} how it was resolved. The issue is still open, \
                         and yours if you had it. When the work is finished: non done {id} TEXT"
                    )
                })
            }
            Command::Done { id, text } => {
                let op = Op::Done {
                    id: id.clone(),
                    text: text.join(" "),
                };
                self.change(command, op, |_, outcome| finished(id, &outcome))
            }
            Command::Stuck { id, why, clear } => {
                let op = Op::Stuck {
                    id: id.clone(),
                    why: (!clear).then(|| why.join(" ")),
                };
                self.change(command, op, |_, (): ()| {
                    if *clear {
                        return format!("{id} isn't marked as stuck any more.");
                    }
                    format!(
                        "{id} is marked as stuck, with your reason. If you had it, you still do. \
                         If only the owner can help: non ask {id} QUESTION. When it goes on: \
                         non stuck {id} --clear"
                    )
                })
            }
            Command::Handoff {
                id,
                tried,
                works,
                next,
                branch,
            } => {
                let op = Op::Handoff {
                    id: id.clone(),
                    handoff: NewHandoff {
                        tried: tried.clone().unwrap_or_default(),
                        works: works.clone().unwrap_or_default(),
                        next: next.clone().unwrap_or_default(),
                        branch: branch.clone(),
                    },
                };
                self.change(command, op, |_, (): ()| {
                    format!(
                        "Your handoff is on {id}. If you had the issue, you still do. To let it \
                         go: non unclaim {id}"
                    )
                })
            }
            Command::Attach { id, path, name } => self.attach(command, id, path, name.as_deref()),
            Command::Prove {
                id,
                text,
                line,
                file,
                version,
            } => {
                let op = Op::Prove {
                    id: id.clone(),
                    line: *line,
                    text: text.join(" "),
                    attachment: file.map(|id| ProofFile {
                        id,
                        version: *version,
                    }),
                };
                self.change(command, op, |_, (): ()| match line {
                    Some(line) => format!(
                        "Line {line} of what \"done\" means for {id} is met now, with your proof. \
                         All of them: non view {id}"
                    ),
                    None => format!(
                        "Your proof is on {id}. To show that one line of \"Done means\" is met: \
                         non prove {id} TEXT --line NUMBER"
                    ),
                })
            }
            Command::Check { id, verdict } => {
                let (pass, text) = match (&verdict.pass, &verdict.fail) {
                    (Some(text), _) => (true, text),
                    (None, Some(text)) => (false, text),
                    (None, None) => return Err(Failed::new("Say --pass TEXT or --fail TEXT.")),
                };
                let op = Op::Check {
                    id: id.clone(),
                    pass,
                    text: text.clone(),
                };
                self.change(command, op, |_, outcome| checked(id, &outcome))
            }
            Command::Ask {
                what: Some(Asks::List),
                ..
            } => self.look(command, Op::AskList, |show, asks: Vec<AskView>| {
                if asks.is_empty() {
                    return "No question waits for the owner.".into();
                }
                let asks: Vec<String> = asks.iter().map(|ask| show.question(ask)).collect();
                format!(
                    "{}\n\nIf the owner answered one in chat, pass that on: non ask answered \
                     NUMBER ANSWER",
                    asks.join("\n\n")
                )
            }),
            Command::Ask {
                what: Some(Asks::Answered { which, answer }),
                ..
            } => {
                let op = Op::AskAnswered {
                    issue: which.clone(),
                    answer: some(answer),
                };
                self.change(command, op, |show, ask: AskView| {
                    format!(
                        "The answer is kept as your report. The owner sees it, and can say that \
                         it isn't what they said.\n{}",
                        show.question(&ask)
                    )
                })
            }
            Command::Ask {
                what: None,
                id,
                question,
                choices,
                pick,
                reason,
                meanwhile,
            } => {
                let id = id.clone().unwrap_or_default();
                let op = Op::Ask(NewAsk {
                    issue: id.clone(),
                    question: question.join(" "),
                    choices: choices.clone(),
                    pick: pick.clone(),
                    reason: reason.clone(),
                    meanwhile: meanwhile.clone(),
                });
                self.change(command, op, |_, number: i64| {
                    format!(
                        "Question {number} waits for the owner. Don't wait for it: go on with \
                         {id}, or take something else, which lets {id} go. Once there is an \
                         answer, the last line of whatever `non` says will tell you.\nIf the \
                         owner answers you in chat: non ask answered {number} ANSWER"
                    )
                })
            }
            Command::Create { .. } => self.create(command),
            Command::Learn {
                fact,
                source,
                project,
            } => {
                let op = Op::Learn {
                    kind: "learned".into(),
                    text: fact.join(" "),
                    source: Some(source.clone()),
                    project: *project,
                };
                self.change(command, op, |_, number: i64| {
                    format!(
                        "It is kept as fact {number}. Others find it with non search, and in the \
                         briefs of issues that it fits."
                    )
                })
            }
        }
    }

    fn sign_on(&mut self, command: &Command, take_over: bool) -> Result<Done, Failed> {
        let op = Op::SignOn {
            hooked: false,
            wrapped: false,
            take_over,
        };
        let name = self.name.clone().unwrap_or_default();
        let here = self.place.worktree.as_ref().unwrap_or(&self.place.folder);
        let here = quoted("", &here.to_string_lossy());
        self.change(command, op, |_, _: String| {
            format!(
                "You're on shift as \"{name}\", here:\n{here}\nType `non` in this folder or below \
                 it: from anywhere else you'd be taken for another run with your name. What you \
                 could do now: non next"
            )
        })
    }

    fn create(&mut self, command: &Command) -> Result<Done, Failed> {
        let Command::Create {
            title,
            team,
            desc,
            kind,
            area,
            platform,
            priority,
            labels,
            parent,
            done_means,
            touches,
            anyway,
        } = command
        else {
            return Err(Failed::new("That isn't a new issue."));
        };
        let mut labels = labels.clone();
        // One of a group, of which an issue has only one.
        labels.extend(platform.iter().map(|name| format!("Platform › {name}")));
        let op = Op::Create {
            issue: NewIssue {
                team: team.clone(),
                title: title.join(" "),
                description: desc.clone().unwrap_or_default(),
                kind: kind.clone(),
                area: area.clone(),
                priority: priority.unwrap_or_default(),
                project: None,
                parent: parent.clone(),
                labels,
                done_means: done_means.clone(),
                touches: touches.clone(),
                outside: false,
            },
            anyway: *anyway,
        };
        self.change(command, op, |_, id: String| {
            format!("{id}\nIt is filed, and nobody has it yet. To take it: non claim {id}")
        })
    }

    /// Sends the file first, and then puts it on the issue.
    fn attach(
        &mut self,
        command: &Command,
        id: &str,
        path: &Path,
        name: Option<&str>,
    ) -> Result<Done, Failed> {
        let own = || path.file_name().map(|name| name.to_string_lossy());
        let name = match name.map(Into::into).or_else(own) {
            Some(name) => name.into_owned(),
            None => {
                return Err(Failed::new(
                    "That path doesn't end with the name of a file. Give one that does.",
                ));
            }
        };
        let sent = self.client.send_file(&self.place, path, WAIT);
        let sent = sent.map_err(|error| failed(error, command))?;
        let Saved { sha, .. } = found(&sent.ok)?;
        let op = Op::Attach {
            issue: id.into(),
            name,
            sha,
        };
        self.change(command, op, |_, attached: Attached| {
            let Attached { id: number, .. } = attached;
            let what = match attached.version {
                1 => format!("The file is on {id} now, as file number {number}."),
                version => format!(
                    "The file is on {id} now, as version {version} of file number {number}, which \
                     had this name before."
                ),
            };
            format!(
                "{what} It is called:\n{}\nTo show with it that the work does what it should: \
                 non prove {id} TEXT --file {number}",
                quoted("", &attached.name)
            )
        })
    }

    fn save(
        &mut self,
        command: &Command,
        (id, version): (i64, Option<u32>),
        to: &Path,
    ) -> Result<Done, Failed> {
        let Reply { ok, notice } = self.call(command, Op::File { id, version })?;
        let file: AttachedFile = found(&ok)?;
        let keep = |from: &mut dyn Read| save::save(from, &file.sha, to);
        let saved = self.client.fetch(&self.place, &file.sha, WAIT, keep);
        saved.map_err(|error| failed(error, command))?;
        let newer = if file.newest > file.version {
            format!(" Version {} is newer.", file.newest)
        } else {
            String::new()
        };
        let path = to.to_string_lossy();
        let text = format!(
            "File number {id} of {}, version {}, {}, is saved here:\n{}\nIt was only copied, \
             never opened. Somebody else may have made it, so look before you run anything in it.\
             {newer}",
            file.issue,
            file.version,
            size(file.size),
            quoted("", &path)
        );
        let mut ok = ok;
        ok["path"] = json!(path);
        Ok(Done {
            ok,
            text,
            notice,
            more: None,
        })
    }

    /// Claims several issues, one after the other, and says of each what came of it.
    fn claim_each(&mut self, ids: &[String], anyway: bool, mut ending: Ending) -> u8 {
        let command = |id: &String| Command::Claim {
            ids: vec![id.clone()],
            anyway,
        };
        let (mut results, mut notice) = (Vec::new(), None);
        let (mut stand_down, mut failures) = (false, false);
        let mut taken: Vec<&str> = Vec::new();
        // Those that it went out for, and nobody can tell what came of it.
        let mut unsure: Vec<&str> = Vec::new();
        let mut untried: Vec<&str> = Vec::new();
        let mut left = ids.iter();
        for id in left.by_ref() {
            let command = command(id);
            let op = Op::Claim {
                id: id.clone(),
                anyway,
                with: ids.iter().filter(|other| *other != id).cloned().collect(),
            };
            let reply = self.client.call(&self.place, op, WAIT);
            // Whoever refuses is there, so the next one is worth a try.
            let gone = match &reply {
                Ok(_) | Err(ClientError::Refused(_)) => false,
                Err(ClientError::Later(why)) => !matches!(**why, ClientError::Refused(_)),
                Err(_) => true,
            };
            match &reply {
                Err(error) if error.is_unsure() => unsure.push(id),
                Err(_) if gone => untried.push(id),
                _ => {}
            }
            match reply {
                Ok(reply) => {
                    let text = match shaped(&reply.ok) {
                        Some(claim) => claimed(&self.show, id, &claim),
                        None => format!("{id} is yours."),
                    };
                    if !ending.json {
                        ending.print(To::Output, What::Text(&text));
                    }
                    results.push(json!({ "id": id, "ok": reply.ok }));
                    taken.push(id);
                    notice = reply.notice.or(notice);
                }
                Err(error) => {
                    let mut failed = failed(error, &command);
                    failed.hint = failed.hint.take().or_else(|| hint(&failed, &command));
                    if !ending.json {
                        ending.print(To::Errors, What::Text(&failed.text()));
                    }
                    results.push(json!({ "id": id, "error": failed.json() }));
                    stand_down |= failed.stand_down.is_some();
                    failures = true;
                    notice = failed.notice.take().map(|notice| *notice).or(notice);
                }
            }
            if gone {
                break;
            }
        }
        for id in left {
            let why = Failed::new("This one wasn't tried, because Nonlinear went away before.");
            results.push(json!({ "id": id, "error": why.json() }));
            untried.push(id);
        }
        let answered = unsure.is_empty() && untried.is_empty();
        if !ending.json && !answered {
            let text = summed_up(&taken, &unsure, &untried);
            ending.print(To::Errors, What::Text(&text));
        }
        if ending.json {
            let document = json!({ "ok": results, "notice": notice });
            ending.print(To::Output, What::Json(&document));
        }
        let code = match (stand_down, failures) {
            (true, _) => STAND_DOWN,
            (false, true) => FAILED,
            (false, false) => WORKED,
        };
        ending.last_words(code, notice, Some(self))
    }
}

// ---- Words ----

/// What an answer to a look holds.
fn found<T: DeserializeOwned>(ok: &Value) -> Result<T, Failed> {
    // Without the notice, which comes again then.
    shaped(ok).ok_or_else(|| {
        Failed::new(
            "Nonlinear is newer than this `non`, which can't read what came. Ask the owner to \
             bring both to the same version.",
        )
    })
}

/// The words after an ID, or nothing if there are none.
fn some(words: &[String]) -> Option<String> {
    (!words.is_empty()).then(|| words.join(" "))
}

/// Adds an option to a command that somebody may copy.
fn with_option(command: &mut String, name: &str, value: Option<&str>) {
    if let Some(value) = value {
        command.push_str(&format!(" {name} {}", for_a_shell(value)));
    }
}

/// A word as a shell has to get it, so that it stays one word and nothing else.
fn for_a_shell(word: &str) -> String {
    let plain = |c: char| c.is_alphanumeric() || "-_./:@".contains(c);
    if !word.is_empty() && word.chars().all(plain) {
        word.into()
    } else {
        format!("'{}'", word.replace('\'', r"'\''"))
    }
}

fn whoami(show: &Show, me: Me) -> String {
    let Some(name) = me.name.filter(|_| me.role == Role::Crew) else {
        return format!(
            "You didn't say who you are, or nobody in the crew is called that, so you can only \
             read.\n{}",
            nobody().message
        );
    };
    let mut lines = vec![format!("You are \"{name}\".")];
    if let Some(family) = me.family {
        lines.push(format!("Your model family:\n{}", quoted("", &family)));
    }
    lines.push(match me.teams.as_slice() {
        [] => "You can work in every team.".into(),
        teams => format!("You can work in: {}.", teams.join(", ")),
    });
    lines.push(match me.session {
        None => "You aren't on shift. To start: non sign-on".into(),
        Some(shift) => {
            let here = shift.worktree.as_ref().unwrap_or(&shift.folder);
            format!(
                "You're on shift since {}, here:\n{}\nWhat you have: non mine",
                show.at(shift.since),
                quoted("", &here.to_string_lossy())
            )
        }
    });
    lines.join("\n")
}

fn nothing_next(in_an_area: bool) -> String {
    let first = if in_an_area {
        "There is nothing in that area that you could claim now. Anywhere: non next"
    } else {
        "There is nothing that you could claim now."
    };
    format!(
        "{first}\nIssues that others have, that are blocked, stuck or in the backlog, or that wait \
         for an answer aren't offered. To see every open one: non list"
    )
}

/// What came of a claim.
fn claimed(show: &Show, id: &str, reply: &ClaimReply) -> String {
    let check = reply.kind == "check";
    let mut lines = vec![match (reply.already_yours, check) {
        (true, false) => format!("{id} is already yours. To read it: non brief {id}"),
        (true, true) => format!("{id} is already yours to check."),
        (false, false) => format!("{id} is yours. To read it: non brief {id}"),
        (false, true) => format!("{id} is yours to check. Nobody else can take it now."),
    }];
    if check {
        lines.push(format!(
            "Look at what it should do and what shows that it does: non view {id}\nThen say what \
             you found: non check {id} --pass TEXT, or non check {id} --fail TEXT"
        ));
    }
    for overlap in &reply.overlaps {
        lines.push(format!(
            "Take care: {} is being worked on at the moment, and it changes the same files:\n{}",
            overlap.issue,
            quoted_from(&overlap.files.join("\n"), overlap.outside)
        ));
    }
    if let Some(handoff) = reply.handoffs.first() {
        lines.push(format!(
            "There is a handoff on it from {}: non brief {id} --part handoff",
            show.at(handoff.at)
        ));
    }
    if !reply.let_go.is_empty() {
        lines.push(format!(
            "Not yours any more: {}. You wait for an answer there, and took another issue.",
            reply.let_go.join(", ")
        ));
    }
    lines.join("\n")
}

/// What became of several claims, if it wasn't an answer that ended them.
fn summed_up(taken: &[&str], unsure: &[&str], untried: &[&str]) -> String {
    let mut said = Vec::new();
    match (taken, unsure) {
        // Only if that is known.
        ([], []) => said.push("You got none of them.".into()),
        ([], _) => {}
        (taken, _) => said.push(format!("You got {}.", taken.join(", "))),
    }
    if !unsure.is_empty() {
        let unsure = unsure.join(", ");
        said.push(format!("It isn't known whether you got {unsure}."));
    }
    if !untried.is_empty() {
        said.push(format!("These weren't tried: {}.", untried.join(", ")));
    }
    said.join(" ")
}

fn finished(id: &str, outcome: &Outcome) -> String {
    let next = "What you could do now: non next";
    match outcome {
        Outcome::Done => format!("{id} is done, and nobody has to check it. {next}"),
        Outcome::NeedsProof { level } => {
            let who = if level == "owner" {
                "the owner checks it. Only they can do that"
            } else {
                "another agent checks it"
            };
            format!(
                "Your part of {id} is done, and it isn't yours any more. It waits until {who}. If \
                 you have more that shows that it works: non prove {id} TEXT\n{next}"
            )
        }
        Outcome::SentBack => format!("{id} is back in To do. {next}"),
    }
}

fn checked(id: &str, outcome: &Outcome) -> String {
    let next = "What you could do now: non next";
    match outcome {
        Outcome::Done => format!("{id} passed, and it is done. {next}"),
        Outcome::NeedsProof { .. } => {
            format!("Your verdict is on {id}, and it still waits for the owner. {next}")
        }
        Outcome::SentBack => format!(
            "{id} didn't pass, so it is open again. Whoever takes it next finds what you wrote. \
             {next}"
        ),
    }
}

/// Which command to type after a refusal, where the server only says what to do.
fn hint(failed: &Failed, command: &Command) -> Option<String> {
    let others = "What else there is: non next";
    let hint = match (failed.stand_down.as_deref()?, command) {
        ("name_in_use", _) if failed.message.contains("--take-over") => return None,
        ("name_in_use", _) => "To take over: non sign-on --take-over\nTo use another name of \
                               yours: --agent NAME"
            .into(),
        ("blocked", Command::Claim { ids, .. }) => {
            let id = ids.first()?;
            format!("{others}\nTo claim it all the same: non claim {id} --anyway")
        }
        ("likely_duplicate", _) => "To do that, repeat the command with --anyway. If it is the \
                                    same, add what you know to the one that is there: \
                                    non comment ID TEXT"
            .into(),
        ("claim_ended", _) => match id_of(command) {
            Some(id) => format!("To claim it: non claim {id}\n{others}"),
            None => others.into(),
        },
        _ => others.into(),
    };
    Some(hint)
}

/// The issue that a command is about, if it is about one.
fn id_of(command: &Command) -> Option<&str> {
    match command {
        Command::Unclaim { id, .. }
        | Command::Comment { id, .. }
        | Command::Resolve { id, .. }
        | Command::Done { id, .. }
        | Command::Stuck { id, .. }
        | Command::Handoff { id, .. }
        | Command::Attach { id, .. }
        | Command::Prove { id, .. }
        | Command::Check { id, .. } => Some(id),
        Command::Claim { ids, .. } => ids.first().map(String::as_str),
        _ => None,
    }
}

/// Says why there is no answer, and what that means for what was asked for.
fn failed(error: ClientError, command: &Command) -> Failed {
    let unsure = || {
        let look = match (id_of(command), command) {
            (Some(id), _) => format!("non view {id}"),
            (None, Command::SignOn { .. } | Command::SignOff) => "non whoami".into(),
            (None, Command::Ask { .. }) => "non ask list".into(),
            _ => "non search, with words from it".into(),
        };
        format!("It isn't known whether that was done. Look before you repeat it: {look}")
    };
    let changes = changes(command);
    match error {
        ClientError::NotRunning => Failed::new(NOT_RUNNING),
        ClientError::Lost { running: false } if !changes => Failed::new(NOT_RUNNING),
        ClientError::Lost { running: false } => Failed::new(format!("{NOT_RUNNING}\n{}", unsure())),
        ClientError::Lost { running: true } | ClientError::Late => {
            let what = match error {
                ClientError::Late => format!(
                    "Nonlinear hasn't answered for {} seconds.",
                    PATIENCE.as_secs()
                ),
                _ => {
                    "The connection to Nonlinear broke each time before there was an answer.".into()
                }
            };
            let then = if changes {
                unsure()
            } else {
                "This only looks, so nothing was changed. Try again in a moment.".into()
            };
            Failed::new(format!("{what}\n{then}"))
        }
        ClientError::Words(why) => Failed::new(why),
        ClientError::Unclear(why) if changes => Failed::new(format!("{why}\n{}", unsure())),
        ClientError::Unclear(why) => Failed::new(why),
        ClientError::Later(error) => {
            let mut failed = failed(*error, command);
            if changes {
                failed.message.push_str(&format!(
                    "\nIt was sent before that, though, and no answer came. {}",
                    unsure()
                ));
            }
            failed
        }
        ClientError::Refused(body) => {
            let mut hint = None;
            if body.stand_down.is_none() && body.message.contains("Sign on first") {
                hint = Some("To sign on: non sign-on".into());
            }
            Failed {
                stand_down: body.stand_down,
                message: body.message,
                detail: body.detail,
                notice: body.notice.map(Box::new),
                hint,
            }
        }
    }
}

#[cfg(test)]
#[path = "commands_tests.rs"]
mod commands_tests;
