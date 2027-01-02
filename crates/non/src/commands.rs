//! What each command asks for, and carrying it out.

use std::collections::BTreeSet;
use std::ffi::OsString;
use std::io::Read;
use std::path::{Path, PathBuf};

use nonlinear_wire::{
    AskView, Attached, AttachedFile, CommentView, HeldForOwner, IssueView, ListFilter, Me,
    NameCounts, NewAsk, NewHandoff, NewIssue, NextItem, NotesOf, Notice, Op, Place, ProjectLine,
    ProofFile, Reply, Saved, VoteTaken, VotesPage, quoted, quoted_from,
};
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use crate::args::{self, Asks, Command, Hooks, NotRead};
use crate::client::{Client, ClientError, SignedIn, WAIT, home, shaped};
use crate::edit::{number_of, was_read};
use crate::ending::{Done, Ending, FAILED, Failed, STAND_DOWN, WORKED};
use crate::hook::Waits;
use crate::identity::{self, Named, Source};
use crate::new_folder::InFile;
use crate::output::{To, What, print};
use crate::place;
use crate::run::Run;
use crate::words::{
    READS_AFTER_A_NO, SPELLING, WHO, checked, claimed, failed, failed_for, finished, hint, nobody,
    not_saved, not_there, nothing_next, open_questions, retired, summed_up, unknown, whoami,
    with_option,
};
use crate::{from_where, input, mcp, save};
use nonlinear_wire::{Show, size};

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
                held: None,
            };
            return Ending::new(json, false).end(Ok(done), None);
        }
        Err(NotRead::Wrong(why)) => {
            return Ending::new(json, false).end(Err(Failed::new(why)), None);
        }
    };
    let mut command = read.cli.command;
    let changes = changes(&command);
    let mut ending = Ending::new(json, changes);
    ending.search = matches!(command, Command::Search { .. });
    let agent = read.cli.agent.as_deref();
    let practice = read.cli.practice;
    ending.practice = practice;
    ending.markdown = matches!(
        command,
        Command::Page {
            what: None,
            raw: true,
            ..
        }
    );
    if practice
        && matches!(
            command,
            Command::Run { .. }
                | Command::Hooks { .. }
                | Command::Hook { .. }
                | Command::Mcp
                | Command::Start { .. }
                | Command::Pr { .. }
                | Command::Merge { .. }
        )
    {
        return ending.end(Err(Failed::new(crate::client::REAL_BOARD)), None);
    }
    match &command {
        Command::Run {
            stdin,
            keep_env,
            command,
        } => {
            let run = Run {
                agent,
                stdin: *stdin,
                keep_env,
                command,
                json,
            };
            return run.start();
        }
        Command::Hooks {
            what: Hooks::Show { program },
        } => {
            let shown = crate::hooks::ForHooks::show(*program);
            let done = Done {
                ok: json!({ "file": shown.file, "settings": shown.settings, "mcp": shown.mcp }),
                text: shown.text,
                notice: None,
                more: None,
                held: None,
            };
            return ending.end(Ok(done), None);
        }
        Command::Hook { .. } => return crate::hook::run(given),
        Command::Mcp => return mcp::run(agent),
        _ => {}
    }
    let ready = Ready::for_command(&mut command, agent, read.dash_is_text, json, practice);
    let mut ready = match ready {
        Ok(ready) => ready,
        Err(failed) => return ending.end(Err(failed), None),
    };
    if let Command::Claim { ids, anyway } = &command
        && ids.len() > 1
    {
        let mut ending = ending;
        // Each as soon as it is known. In JSON it is one document, at the end.
        let claims = ready.claim_each(ids, *anyway, |to, text| {
            if !json {
                if practice {
                    ending.print(to, What::Text("Practice"));
                }
                ending.print(to, What::Text(text));
            }
        });
        if json {
            let mut document = json!({ "ok": claims.results, "notice": claims.notice });
            if practice {
                document["practice"] = json!(true);
            }
            ending.print(To::Output, What::Json(&document));
        }
        return ending.last_words(claims.code, claims.notice, Some(&ready));
    }
    let done = ready.carry_out(&command);
    ending.end(done, Some(&ready))
}

// ---- Before anything is asked for ----

/// Whether a command changes something, or is about somebody's own shift. For that it
/// has to be known who asks.
pub(crate) fn changes(command: &Command) -> bool {
    match command {
        Command::Whoami
        | Command::Wait { .. }
        | Command::Notes { .. }
        | Command::Canvas {
            what:
                None
                | Some(
                    args::CanvasCommand::List { .. }
                    | args::CanvasCommand::Html { .. }
                    | args::CanvasCommand::Shot { .. }
                    | args::CanvasCommand::Check { .. }
                    | args::CanvasCommand::Look { .. },
                ),
            ..
        }
        | Command::Note {
            what: Some(args::NoteCommand::Picture { .. }),
            ..
        }
        | Command::Hooks { .. }
        | Command::Hook { .. }
        | Command::Mcp
        | Command::Next { .. }
        | Command::Fields { .. }
        | Command::Cycles { .. }
        | Command::Opinions { .. }
        | Command::Votes { .. }
        | Command::Roadmap
        | Command::Automations { .. }
        | Command::Templates { .. }
        | Command::Rules
        | Command::Triage { what: None, .. }
        | Command::List { .. }
        | Command::Areas { .. }
        | Command::Folders
        | Command::Folder { .. }
        | Command::Pages { .. }
        | Command::Suggestion {
            accept: false,
            decline: false,
            withdraw: false,
            undo: false,
            ..
        }
        | Command::Page {
            what: None | Some(crate::args::PageCommand::Versions { .. }),
            ..
        }
        | Command::Projects { .. }
        | Command::Mine
        | Command::View { .. }
        | Command::Rooms
        | Command::Comments { .. }
        | Command::Search { .. }
        | Command::Map { .. }
        | Command::Brief { .. }
        | Command::Save { .. }
        | Command::Ask {
            what: Some(Asks::List),
            ..
        } => false,
        Command::Pause { .. }
        | Command::Resume { .. }
        | Command::EditFolder { .. }
        | Command::Page { .. }
        | Command::Suggestion { .. }
        | Command::Canvas { .. }
        | Command::Note { .. }
        | Command::SignOn { .. }
        | Command::SignOff
        | Command::Run { .. }
        | Command::Start { .. }
        | Command::Pr { .. }
        | Command::Merge { .. }
        | Command::Claim { .. }
        | Command::Unclaim { .. }
        | Command::Set { .. }
        | Command::React { .. }
        | Command::Read { .. }
        | Command::Say { .. }
        | Command::Comment { .. }
        | Command::Resolve { .. }
        | Command::Done { .. }
        | Command::Stuck { .. }
        | Command::Handoff { .. }
        | Command::Attach { .. }
        | Command::Prove { .. }
        | Command::Check { .. }
        | Command::Ask { .. }
        | Command::Triage { what: Some(_), .. }
        | Command::Review { .. }
        | Command::Opinion { .. }
        | Command::Vote { .. }
        | Command::Create { .. }
        | Command::Edit { .. }
        | Command::Update { .. }
        | Command::Learn { .. } => true,
    }
}

/// Whether a command can only be answered to somebody the crew has. These look, but
/// what they look for is the agent's own, so for nobody the answer would be wrong.
fn is_about_me(command: &Command) -> bool {
    matches!(
        command,
        Command::Rooms
            | Command::Wait { .. }
            | Command::Next { .. }
            | Command::Mine
            | Command::Rules
            | Command::List { mine: true, .. }
    )
}

/// Who `--agent`, the environment or a file near the place says it is. A command that is
/// somebody's own needs one. `nobody` says how to give one, for whoever typed a command or
/// for whoever used a tool.
pub(crate) fn who(
    command: &Command,
    agent: Option<&str>,
    place: &Place,
    nobody: fn() -> Failed,
) -> Result<Option<Named>, Failed> {
    let named = identity::find(agent, &place.folder).map_err(|why| why.to_string())?;
    if named.is_some() && matches!(command, Command::Pause { .. } | Command::Resume { .. }) {
        return Err(Failed::new(
            "Only the owner can do this. Use Crew and accounts in the app.",
        ));
    }
    if needs_somebody(command) && named.is_none() {
        return Err(nobody());
    }
    Ok(named)
}

/// Whether the name that a file gives counts in this place. If it doesn't, a command that needs
/// somebody is refused, and there are words about it for one that only looks.
fn only_reads_here(
    client: &mut Client,
    command: &Command,
    place: &Place,
    file: &InFile,
) -> Result<Option<String>, Failed> {
    // What was typed wasn't asked for yet. So what goes wrong here is about a look only, and
    // leaves nothing open.
    let of_a_look = |error| failed(error, &Command::Whoami);
    client.sign_in(None, WAIT).map_err(of_a_look)?;
    let why = match file.counts(client, place) {
        Ok(NameCounts::Yes) => return Ok(None),
        Ok(NameCounts::No) if !needs_somebody(command) => {
            return Ok(Some(READS_AFTER_A_NO.into()));
        }
        Ok(says) => not_there(says, file),
        // The server may be older than this, and not know the question. Reading goes on.
        Err(ClientError::Refused(no)) => no.message,
        Err(error) => return Err(of_a_look(error)),
    };
    if needs_somebody(command) {
        return Err(Failed::new(format!("{why}\nSo nothing was done.")));
    }
    Ok(Some(format!("{why}\nSo this only reads.\n")))
}

pub(crate) fn needs_somebody(command: &Command) -> bool {
    (changes(command) || is_about_me(command))
        && !matches!(command, Command::Pause { .. } | Command::Resume { .. })
}

/// What came of a command, for whoever hands it on instead of printing it.
pub(crate) struct Answer {
    pub text: String,
    /// The exit code that the command would have.
    pub code: u8,
    pub notice: Option<Notice>,
    /// Another run has the name, so this one was kept out.
    pub kept_out: bool,
    pub retired: bool,
}

/// What came of several claims.
struct Claims {
    results: Vec<Value>,
    code: u8,
    notice: Option<Notice>,
    kept_out: bool,
    retired: bool,
}

/// Why a reading won't count, if there's no name to put it under.
#[derive(Clone)]
enum Unnamed {
    Missing,
    Refused,
    TypeInstead(String),
}

/// Everything that a command needs to ask for something.
pub(crate) struct Ready {
    pub client: Client,
    pub place: Place,
    pub(crate) show: Show,
    /// What a tool shows beside its words: a kind such as `image/png`, and the picture in base64.
    pub(crate) picture: Option<(String, String)>,
    /// The agent's name as it was given, if the crew has it.
    name: Result<String, Unnamed>,
    /// What the hooks of this run have noted while the name in a file didn't count yet.
    waits: Option<Waits>,
}

impl Ready {
    fn for_command(
        command: &mut Command,
        agent: Option<&str>,
        dash_is_text: bool,
        json: bool,
        practice: bool,
    ) -> Result<Ready, Failed> {
        let (home, may_work) = if practice {
            crate::client::practice_home()?
        } else {
            (home()?, true)
        };
        if !may_work && needs_somebody(command) {
            return Err(Failed::new(crate::client::REAL_BOARD));
        }
        let place = place::here()?;
        let named = if may_work {
            who(command, agent, &place, nobody)?
        } else {
            None
        };
        // Before anything goes out.
        if let Command::Save { to, .. } = command {
            save::must_be_free(to)?;
        }
        let non = crate::words::command_for(named.as_ref(), practice);
        let from = input::fill(command, &home, dash_is_text, json, &non)?;
        let (mut ready, only_reads) =
            Ready::signed_in(command, Client::new(home), place, named, non).map_err(
                |mut why| {
                    if practice && why.message == crate::words::NOT_RUNNING {
                        why.message = crate::client::CLOSED.into();
                    }
                    why
                },
            )?;
        if !may_work {
            ready.name = Err(Unnamed::Refused);
        }
        if let Some(from) = from {
            let (works, _) = ready.works_in()?;
            from.must_be_below(&works)?;
        }
        if let Some(only_reads) = only_reads
            && !json
        {
            print(To::Errors, What::Text(&only_reads));
        }
        Ok(ready)
    }

    /// Finds the server and the key. If the crew has nobody by a name, or if it doesn't count
    /// here, a command that only looks goes on without one, and there are words about that.
    pub(crate) fn signed_in(
        command: &Command,
        mut client: Client,
        place: Place,
        mut named: Option<Named>,
        non: String,
    ) -> Result<(Ready, Option<String>), Failed> {
        let mut only_reads = None;
        let mut waits = None;
        if let Some(file) = named.as_ref().and_then(InFile::of) {
            only_reads = only_reads_here(&mut client, command, &place, &file)?;
            match only_reads {
                Some(_) => named = None,
                None => waits = Some(Waits::new(client.home(), &place, &file)),
            }
        }
        if let Some(named) = &named {
            client.inherit_number(named).map_err(Failed::new)?;
        }
        let name = named.as_ref().map(|named| named.name.as_str());
        let signed_in = client
            .sign_in(name, WAIT)
            .map_err(|error| failed_for(&non, error, command))?;
        if let (SignedIn::Unknown, Some(named)) = (signed_in, &named) {
            // The name of somebody who was retired is in no file any more either. That one
            // has to stop, whatever it asks for.
            if let Some(name) = client.retired(&place, &named.name) {
                return Err(retired(&name));
            }
            if client.crew.is_some() {
                return Err(Failed::new(crate::client::LOST_NUMBER));
            }
            let who = unknown(named);
            // If Nonlinear went back to a backup that doesn't have them, the spelling isn't
            // what is wrong.
            let left_out = client.left_out(&place, &named.name);
            let advice = left_out.as_deref().unwrap_or(SPELLING);
            if needs_somebody(command) {
                return Err(Failed::new(format!("{WHO}\n{who}\n{advice}")));
            }
            // It was said in so many words, so it isn't passed over.
            if named.source == Source::Option {
                return Err(Failed::new(format!("{who}\n{advice}")));
            }
            only_reads = Some(format!("{who}\nSo this only reads. {advice}\n"));
        }
        let name = named
            .filter(|_| signed_in == SignedIn::Crew)
            .map(|named| client.current_name(named.name));
        let mut show = Show::new(name.as_deref());
        show.non = non;
        let ready = Ready {
            client,
            place,
            show,
            picture: None,
            name: name.ok_or(if only_reads.is_some() {
                Unnamed::Refused
            } else {
                Unnamed::Missing
            }),
            waits,
        };
        Ok((ready, only_reads))
    }

    /// A tool that can't tell which conversation this is can't use a name from a folder.
    pub(crate) fn by_a_tool(mut self, instead: Option<String>) -> Ready {
        self.show.by_a_tool = true;
        if let Some(line) = instead {
            self.name = Err(Unnamed::TypeInstead(line));
        }
        self
    }

    // ---- Each command ----

    fn carry_out(&mut self, command: &Command) -> Result<Done, Failed> {
        let done = self.ask_for(command).map_err(|failed| Failed {
            hint: failed
                .hint
                .clone()
                .or_else(|| hint(&self.show.non, &failed, command)),
            ..failed
        })?;
        // It came on shift by its own word, and leaves by its own word. Whoever only looks isn't
        // there by that, and the next hook still has to bring them on shift.
        if let Some(waits) = &self.waits
            && changes(command)
        {
            waits.forget();
        }
        Ok(done)
    }

    /// The same in the words that would be printed.
    pub(crate) fn answer(&mut self, command: &Command) -> Answer {
        if let Command::Claim { ids, anyway } = command
            && ids.len() > 1
        {
            let mut texts = Vec::new();
            let claims = self.claim_each(ids, *anyway, |_, text| texts.push(text.to_owned()));
            return Answer {
                text: texts.join("\n"),
                code: claims.code,
                notice: claims.notice,
                kept_out: claims.kept_out,
                retired: claims.retired,
            };
        }
        match self.carry_out(command) {
            Ok(done) => Answer {
                text: done.text,
                code: WORKED,
                notice: done.notice,
                kept_out: false,
                retired: false,
            },
            Err(failed) => Answer {
                text: failed.text(),
                code: failed.code(),
                kept_out: failed.is_kept_out(),
                retired: failed.is_retired(),
                notice: failed.notice.map(|notice| *notice),
            },
        }
    }

    pub(crate) fn call(&mut self, command: &Command, op: Op) -> Result<Reply, Failed> {
        let reply = self.client.call(&self.place, op, WAIT);
        reply.map_err(|error| {
            let lost = not_saved(&self.show.non, &error, command);
            let mut failed = failed_for(&self.show.non, error, command);
            // Here and not in the hint, so that it is in the JSON too.
            failed.message.extend(lost.map(|lost| format!("\n{lost}")));
            failed
        })
    }

    /// Only the command that follows this lookup shows its notice.
    pub(crate) fn before<T: DeserializeOwned>(
        &mut self,
        command: &Command,
        op: Op,
    ) -> Result<T, Failed> {
        let reply = self.client.call_with_notice(&self.place, op, WAIT, false);
        found(
            &reply
                .map_err(|error| failed_for(&self.show.non, error, command))?
                .ok,
            None,
        )
    }

    /// Asks for something that changes nothing, and shows what came.
    pub(crate) fn look<T: DeserializeOwned>(
        &mut self,
        command: &Command,
        op: Op,
        words: impl FnOnce(&Show, T) -> String,
    ) -> Result<Done, Failed> {
        let Reply { ok, notice, .. } = self.call(command, op)?;
        let mut text = words(&self.show, found(&ok, notice.as_ref())?);
        if let Err(why) = &self.name
            && matches!(command, Command::View { .. } | Command::Brief { .. })
        {
            const NOTE: &str = "This reading won't count toward a check or proof.";
            match why {
                Unnamed::Missing => {
                    let how = if self.show.by_a_tool {
                        "Set `folder` to the full path of your working folder. Put your name in \
                         .fleet-agent there or in a parent folder."
                    } else {
                        "Give your name with --agent NAME."
                    };
                    text.push_str(&format!("\n\n{WHO} {NOTE} {how}"));
                }
                // The reason and what to do about it came before the answer.
                Unnamed::Refused => text.push_str(&format!("\n\n{NOTE}")),
                Unnamed::TypeInstead(instead) => text.push_str(&format!("\n\n{NOTE} {instead}")),
            }
        }
        Ok(Done {
            ok,
            text,
            notice,
            more: None,
            held: None,
        })
    }

    /// The same for a list. It asks for one more than it shows, which says whether
    /// there are more. `all` is the command that shows them all.
    pub(crate) fn look_at_some<T: DeserializeOwned>(
        &mut self,
        command: &Command,
        (limit, all): (usize, String),
        op: impl FnOnce(usize) -> Op,
        words: impl FnOnce(&Show, Vec<T>, Option<&HeldForOwner>) -> String,
    ) -> Result<Done, Failed> {
        let one_more = match limit {
            0 => 0,
            limit => limit.saturating_add(1),
        };
        let Reply {
            mut ok,
            notice,
            nearly,
            held,
            ..
        } = self.call(command, op(one_more))?;
        let mut more = None;
        if let Some(list) = ok.as_array_mut()
            && limit > 0
            && list.len() > limit
        {
            list.pop();
            more = Some(all);
        }
        let mut text = words(&self.show, found(&ok, notice.as_ref())?, held.as_ref());
        if nearly {
            text.insert_str(
                0,
                "An allowance is nearly used up. Take something small.\n\n",
            );
        }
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
            held,
        })
    }

    /// Asks for a change, and says what came of it.
    pub(crate) fn change<T: DeserializeOwned>(
        &mut self,
        command: &Command,
        op: Op,
        words: impl FnOnce(&Show, T) -> String,
    ) -> Result<Done, Failed> {
        self.change_with(command, op, |show, came, _| words(show, came))
    }

    /// The same for a list of issues, with what a template did to them.
    fn change_with<T: DeserializeOwned>(
        &mut self,
        command: &Command,
        op: Op,
        words: impl FnOnce(&Show, T, Vec<nonlinear_wire::Filed>) -> String,
    ) -> Result<Done, Failed> {
        let Reply {
            ok, notice, filed, ..
        } = self.call(command, op)?;
        let text = match shaped(&ok) {
            Some(came) => words(&self.show, came, filed.unwrap_or_default()),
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
            held: None,
        })
    }

    fn wait_for_canvas(
        &mut self,
        command: &Command,
        canvas: Option<i64>,
        duration: Option<&str>,
    ) -> Result<Done, Failed> {
        use std::time::{Duration, Instant};
        let (usual, max) = if self.show.by_a_tool {
            (50, 1500)
        } else {
            (100, 3600)
        };
        let seconds = match duration {
            None => usual,
            Some(value) => {
                let (time, scale) = if let Some(minutes) = value.strip_suffix('m') {
                    (minutes, 60)
                } else {
                    (value.strip_suffix('s').unwrap_or(value), 1)
                };
                time.parse::<u64>()
                    .ok()
                    .and_then(|n| n.checked_mul(scale))
                    .filter(|n| *n <= max)
                    .ok_or_else(|| {
                        Failed::new(format!(
                            "Use a time up to {} minutes, like 30s or 5m.",
                            max / 60
                        ))
                    })?
            }
        };
        let start = Instant::now();
        let limit = Duration::from_secs(seconds);
        self.client.allow_for_wait(limit);
        let mut after = None;
        loop {
            let remaining = limit.saturating_sub(start.elapsed()).as_millis();
            let hold_ms = after.and_then(|_| u32::try_from(remaining.min(10_000)).ok());
            let Reply { ok, notice, .. } = self.call(
                command,
                Op::Wait {
                    canvas,
                    after,
                    hold_ms,
                },
            )?;
            let news: nonlinear_wire::CanvasNews = found(&ok, notice.as_ref())?;
            let non = &self.show.non;
            let text = match (news.canvas, news.note) {
                (None, Some(note)) if news.page.is_some() => {
                    let id = news.page.unwrap_or_default();
                    format!("Note {note} changed. Read it with {non} notes --page {id}.")
                }
                (None, Some(note)) if news.issue.is_some() => {
                    let id = news.issue.as_deref().unwrap_or_default();
                    format!("Note {note} changed. Read it with {non} notes --issue {id}.")
                }
                (Some(id), Some(note)) => {
                    format!("Note {note} changed. Read it with {non} notes --canvas {id}.")
                }
                (Some(id), None) => format!("Canvas {id} changed. Read it with {non} canvas {id}."),
                _ if start.elapsed() >= limit => "No changes while you waited.".into(),
                _ => {
                    after = Some(news.at);
                    continue;
                }
            };
            return Ok(Done {
                ok,
                text,
                notice,
                more: None,
                held: None,
            });
        }
    }

    fn ask_for(&mut self, command: &Command) -> Result<Done, Failed> {
        let non = self.show.non.clone();
        match command {
            Command::SignOn { take_over } => self.sign_on(command, *take_over),
            Command::SignOff => self.change(command, Op::SignOff, |_, (): ()| {
                "You're off shift. Any claims you held are released. Your notes stay on the issues."
                    .into()
            }),
            Command::Whoami => self.look(command, Op::Whoami, whoami),
            Command::Canvas { what, id, at } => self.drawing(command, what.as_ref(), (*id, *at)),
            Command::Notes { canvas, issue, page, before, limit } => {
                let of = match (canvas, issue, page) {
                    (Some(canvas), Some(issue), _) => NotesOf::Filed {
                        canvas: *canvas,
                        issue: issue.clone(),
                    },
                    (Some(canvas), _, _) => NotesOf::Canvas(*canvas),
                    (_, Some(issue), _) => NotesOf::Issue(issue.clone()),
                    (_, _, Some(page)) => NotesOf::PagePart {
                        page: *page,
                        before: *before,
                        limit: limit.unwrap_or(100),
                        selected: None,
                    },
                    _ => NotesOf::All,
                };
                self.threads(command, of)
            }
            Command::Note {
                what: Some(what), ..
            } => self.new_note(command, what),
            Command::Note {
                id: Some(note),
                text: Some(text),
                did,
                change,
                ..
            } => self.change(
                command,
                Op::AnswerNote {
                    note: *note,
                    text: text.clone(),
                    did: *did,
                    change_ref: change.map(|n| n.to_string()),
                },
                |_, _: i64| match did {
                    // An agent that is through with a note often has an issue too.
                    true => format!(
                        "Replied to note {note} and marked the work done. Only the owner can resolve the note. \
                         If the note is linked to an issue, the issue still needs proof. Add it with {non} prove."
                    ),
                    false => format!("Replied to note {note}."),
                },
            ),
            Command::Note { .. } => Err(Failed::new("Enter the note number and your reply.")),
            Command::Wait { canvas, duration } => {
                self.wait_for_canvas(command, *canvas, duration.as_deref())
            }
            Command::Pause { scope, until } => self.change(
                command,
                Op::AskPause {
                    what: scope.what(),
                    until: *until,
                    resume: false,
                },
                |_, _: Vec<i64>| "New claims are paused.".into(),
            ),
            Command::Resume { scope } => self.change(
                command,
                Op::AskPause {
                    what: scope.what(),
                    until: None,
                    resume: true,
                },
                |_, _: Vec<i64>| {
                    "Resumed new claims for this selection. Other pauses still apply.".into()
                },
            ),
            Command::Next { area, limit } => {
                let mut all = format!("{non} next --limit 0");
                with_option(&mut all, "--area", area.as_deref());
                let op = |limit| Op::Next {
                    area: area.clone(),
                    limit,
                };
                self.look_at_some(
                    command,
                    (*limit, all),
                    op,
                    |show, items: Vec<NextItem>, held| {
                        if let Some(held) = held {
                            return crate::words::held_for_owner(
                                show,
                                &items,
                                held,
                                area.is_some(),
                            );
                        }
                        if items.is_empty() {
                            return nothing_next(&non, area.is_some());
                        }
                        format!(
                            "{}\n\nClaim an issue with {non} claim ID. To read it first: {non} brief ID",
                            show.next(&items)
                        )
                    },
                )
            }
            Command::Cycles { team, after } => self.look(
                command,
                Op::CyclesPage {
                    team: team.clone(),
                    after: *after,
                },
                |_, page: nonlinear_wire::CyclesPage| {
                    if page.cycles.is_empty() {
                        return if page.total > 0 {
                            format!("No later cycles. From the first: {non} cycles --team {team} --after 0")
                        } else {
                            "No cycles to show. Only cycles on your teams appear here.".into()
                        };
                    }
                    let mut more = String::new();
                    if let (Some(first), Some(last)) = (page.cycles.first(), page.cycles.last())
                        && (page.before > 0 || page.next.is_some())
                    {
                        more = format!("\n\nCycles {} to {} of {}.", first.number, last.number, page.total);
                        if let Some(next) = page.next {
                            more.push_str(&format!(" Later: {non} cycles --team {team} --after {next}."));
                        }
                        if page.before > 0 {
                            more.push_str(&format!(" From the first: {non} cycles --team {team} --after 0."));
                        }
                    }
                    page.cycles
                        .into_iter()
                        .map(|c| {
                            let state = match c.state {
                                nonlinear_wire::CycleState::Next => "Upcoming",
                                nonlinear_wire::CycleState::Running => "Current",
                                nonlinear_wire::CycleState::Over => "Finished",
                            };
                            let ids = c.at_start.into_iter().chain(c.later).collect::<Vec<_>>();
                            format!(
                                "{} · Cycle {} · {} to {} · {} of {} done  {}",
                                state,
                                c.number,
                                c.starts_on,
                                c.ends_on,
                                c.completed,
                                c.total,
                                ids.join(" ")
                            )
                        })
                        .collect::<Vec<_>>()
                        .join("\n")
                        + &more
                },
            ),
            Command::Roadmap => {
                self.look(command, Op::Roadmap, |_, map: nonlinear_wire::Roadmap| {
                    if map.projects.is_empty() && map.initiatives.is_empty() {
                        return "No projects or initiatives yet.".into();
                    }
                    let mut lines = Vec::new();
                    for goal in map.initiatives {
                        let projects = goal.projects.iter().map(i64::to_string).collect::<Vec<_>>();
                        let mut line = format!("Initiative {}", goal.id);
                        if let Some(parent) = goal.parent {
                            line.push_str(&format!(" under initiative {parent}"));
                        }
                        if !projects.is_empty() {
                            line.push_str(&format!(" · Projects {}", projects.join(", ")));
                        }
                        lines.push(format!("{line}\n{}", quoted_from(&goal.name, false)));
                        if !goal.goal.is_empty() {
                            lines.push(quoted_from(&goal.goal, false));
                        }
                    }
                    for p in map.projects {
                        lines.push(format!(
                            "Project {} · {} to {}\n{}",
                            p.id,
                            p.starts_on.as_deref().unwrap_or("No start date"),
                            p.due_on.as_deref().unwrap_or("no end date"),
                            quoted_from(&p.name, p.outside)
                        ));
                    }
                    lines.join("\n")
                })
            }
            Command::Automations { team } => self.look(
                command,
                Op::Automations { team: team.clone() },
                |_, all: Vec<nonlinear_wire::Automation>| {
                    if all.is_empty() {
                        return "No automations to show. Only automations on your teams appear here.".into();
                    }
                    all.into_iter()
                        .map(automation_line)
                        .collect::<Vec<_>>()
                        .join("\n")
                },
            ),
            Command::Rules => {
                self.look(command, Op::Rules, |_, told: nonlinear_wire::RulesTold| {
                    if told.text.is_empty() {
                        return "No rules from the owner apply to you right now.".into();
                    }
                    told.text
                })
            }
            Command::Templates { team } => self.look(
                command,
                Op::Templates { team: team.clone() },
                |_, all: Vec<nonlinear_wire::IssueTemplate>| {
                    if all.is_empty() {
                        return "No issue templates. Ask the owner to add one in team settings."
                            .into();
                    }
                    all.into_iter()
                        .map(|one| {
                            let team = one.team.as_deref().unwrap_or("All teams");
                            let used = if matches!(
                                one.shape.default_for,
                                nonlinear_wire::DefaultFor::Agents
                                    | nonlinear_wire::DefaultFor::Both
                            ) {
                                " (agent default)"
                            } else {
                                ""
                            };
                            quoted("", &format!("{team} — {} (#{}){used}", one.name, one.id))
                        })
                        .collect::<Vec<_>>()
                        .join("\n")
                },
            ),
            Command::Review { .. } => crate::review::run(self, command),
            Command::Opinions { id, limit, live_offset } => self.look(
                command,
                Op::Opinions { id: id.clone(), limit: *limit, offset: *live_offset },
                |show, page| crate::votes::opinions(show, id, &page),
            ),
            Command::Opinion { id, round, answer, summary } => {
                use nonlinear_wire::OpinionReply;
                let reply = if let Some(text) = answer {
                    serde_json::from_str(text).map(OpinionReply::Answer)
                } else {
                    serde_json::from_str(summary.as_deref().unwrap_or_default())
                        .map(OpinionReply::Summary)
                }
                .map_err(|_| Failed::new("Couldn’t read the JSON. Check non opinion --help for the fields."))?;
                self.change(
                    command,
                    Op::Opinion { id: id.clone(), round: *round, reply },
                    |_, (): ()| format!("Recorded your response. Check progress with non opinions {id}."),
                )
            }
            Command::Votes { id, all, after } => {
                let one = id.is_some();
                let op = Op::Votes {
                    id: id.clone(),
                    rounds: all.then_some(u32::MAX),
                    after: *after,
                };
                self.look(command, op, |show, page: VotesPage| {
                    let of = page.issues.iter();
                    let mut lines: Vec<_> =
                        of.map(|votes| crate::votes::say(show, votes, one)).collect();
                    if lines.is_empty() {
                        let more = if page.total > 0 { "other " } else { "" };
                        return format!("No {more}issue needs your vote.");
                    }
                    if let Some(next) = page.next {
                        lines.push(format!(
                            "These are {} of {} issues. See more with non votes --after {next}",
                            lines.len(),
                            page.total
                        ));
                    }
                    lines.join("\n\n")
                })
            }
            Command::Vote {
                id,
                size,
                why,
                skip,
            } => self.change(
                command,
                Op::Vote {
                    id: id.clone(),
                    size: *size,
                    why: why.clone().or(skip.clone()).unwrap_or_default(),
                },
                |_, taken: VoteTaken| {
                    let action = if skip.is_some() { "skipped the vote" } else { "voted" };
                    if taken.ended {
                        return format!("You {action} on {id}. Voting ended. See the results with {non} votes {id}");
                    }
                    let agents = if taken.of == 1 { "agent has" } else { "agents have" };
                    format!(
                        "You {action} on {id}. {} of {} {agents} responded. You can vote again until voting ends.",
                        taken.voted, taken.of
                    )
                },
            ),
            Command::Triage { team, what } => {
                use args::TriageCommand::*;
                use nonlinear_wire::{Triage, TriageAnswer};
                let op = Op::Triage { team: team.clone() };
                let Some(action) = what else {
                    return self.look(command, op, |show, queue: Triage| {
                        if queue.waiting.is_empty() {
                            return "No issues in Triage.".into();
                        }
                        let mut lines = Vec::new();
                        for item in queue.waiting {
                            let mut line = show.list(&[item.issue]);
                            if let Some(sorter) = item.sorter {
                                line.push_str(&format!("\nFor review by {}.", show.who(&sorter)));
                            }
                            if let Some(away) = item.away {
                                line.push_str(&format!(
                                    "\nSnoozed until {}.",
                                    away.until_ms
                                        .map(|ms| nonlinear_wire::Times::here().at(ms))
                                        .or(away.until)
                                        .unwrap_or_else(|| "the next update".into())
                                ));
                            }
                            lines.push(line);
                        }
                        lines.join("\n")
                    });
                };
                let (id, verdict) = match action {
                    Take { id, to } => (id, TriageAnswer::Take { to: to.clone() }),
                    Decline { id, why } => (id, TriageAnswer::Decline { why: why.clone() }),
                    Duplicate { id, of } => (id, TriageAnswer::Duplicate { of: of.clone() }),
                    Snooze { id, .. } | Ask { id, .. } => {
                        let queue: Triage = self.before(command, op)?;
                        let from = queue
                            .waiting
                            .into_iter()
                            .find(|line| line.issue.id.eq_ignore_ascii_case(id))
                            .ok_or_else(|| {
                                Failed::new(format!("Check the issue ID with {non} triage."))
                            })?
                            .away;
                        (
                            id,
                            if let Snooze { until, .. } = action {
                                TriageAnswer::PutAway {
                                    until_ms: None,
                                    until: until.clone(),
                                    from,
                                }
                            } else if let Ask { question, .. } = action {
                                TriageAnswer::AskBack {
                                    question: question.clone(),
                                    from,
                                }
                            } else {
                                return Err(Failed::new("Choose a Triage action."));
                            },
                        )
                    }
                };
                self.change(
                    command,
                    Op::Judge {
                        ids: vec![id.clone()],
                        verdict,
                    },
                    |_, _: Vec<i64>| format!("Updated {id}."),
                )
            }
            Command::List {
                field,
                view,
                team,
                area,
                mine,
                limit,
            } => {
                let mut all = format!("{non} list --limit 0");
                for set in field {
                    with_option(&mut all, "--field", Some(set))
                }
                with_option(&mut all, "--view", view.as_deref());
                with_option(&mut all, "--team", team.as_deref());
                with_option(&mut all, "--area", area.as_deref());
                if *mine {
                    all.push_str(" --mine");
                }
                let op = |limit| {
                    Op::List(ListFilter {
                        fields: field.clone(),
                        view: view.clone(),
                        team: team.clone(),
                        area: area.clone(),
                        mine: *mine,
                        unclaimed: false,
                        limit,
                    })
                };
                let narrowed = !field.is_empty()
                    || view.is_some()
                    || team.is_some()
                    || area.is_some()
                    || *mine;
                self.look_at_some(
                    command,
                    (*limit, all),
                    op,
                    |show, issues: Vec<IssueView>, _| match (issues.is_empty(), narrowed) {
                        (false, _) => show.list(&issues),
                        (true, true) => {
                            format!("No open issues match. List all open issues with {non} list --limit 0")
                        }
                        (true, false) => {
                            format!("No open issues. Create one with {non} create TITLE")
                        }
                    },
                )
            }
            Command::Areas { team } => {
                let op = Op::Areas { team: team.clone() };
                self.look(command, op, |show, areas: Vec<(String, u32)>| {
                    if areas.is_empty() {
                        return format!(
                            "No open issues have an area. List all open issues with {non} list --limit 0"
                        );
                    }
                    format!(
                        "{}\n\nList issues in an area with {non} list --area AREA",
                        show.areas(&areas)
                    )
                })
            }
            Command::Folders
            | Command::Folder { .. }
            | Command::EditFolder { .. }
            | Command::Pages { .. }
            | Command::Page { .. }
            | Command::Suggestion { .. } => self.pages(command),
            Command::Projects { name, before } if !name.is_empty() => {
                let op = Op::ProjectPlan {
                    before: *before,
                    project: name.join(" "),
                };
                self.look(command, op, |show, plan: nonlinear_wire::ProjectPlan| {
                    show.project_plan(&plan)
                })
            }
            Command::Update {
                project,
                health,
                text,
                correct,
                over,
            } => {
                use nonlinear_wire::ProjectHealth;
                let project = project.clone();
                let health = match health {
                    args::Health::OnTrack => ProjectHealth::OnTrack,
                    args::Health::AtRisk => ProjectHealth::AtRisk,
                    args::Health::OffTrack => ProjectHealth::OffTrack,
                };
                let text = text.join(" ");
                let (op, answer) = match correct {
                    Some(revision) => (
                        Op::EditUpdate { project, revision: *revision, health, text },
                        "Update corrected. Continue working.",
                    ),
                    None => (
                        Op::DraftUpdate { project, over: *over, health, text },
                        "Draft saved for the owner to review and publish. Continue working.",
                    ),
                };
                self.change(command, op, |_, _: i64| answer.into())
            }
            Command::Projects { .. } => {
                self.look(command, Op::Projects, |show, projects: Vec<ProjectLine>| {
                    if projects.is_empty() {
                        return "Your teams have no projects. Only the owner can add one.".into();
                    }
                    format!(
                        "{}\n\nAssign an issue to a project with {non} edit ID --project NUMBER\nSee \
                         milestones and the latest update with {non} projects NUMBER",
                        show.projects(&projects)
                    )
                })
            }
            Command::Mine => self.look(command, Op::Mine, |show, issues: Vec<IssueView>| {
                if issues.is_empty() {
                    return format!(
                        "You have no claims or assigned issues. Find work with {non} next"
                    );
                }
                show.list(&issues)
            }),
            Command::View { id } => {
                let op = Op::View { id: id.clone() };
                let mut seen = 0;
                let mut done = self.look(command, op, |show, issue: IssueView| {
                    seen = number_of(&issue.title, &issue.description);
                    show.view(&issue)
                })?;
                done.ok["seen"] = json!(seen);
                Ok(done)
            }
            Command::Rooms => self.look(command, Op::Rooms, |_, rooms| crate::rooms::list(rooms)),
            Command::Read { room, before } => {
                let op = if room == "new" {
                    if before.is_some() {
                        return Err(Failed::new("Specify a room when using --before."));
                    }
                    Op::ReadNew
                } else {
                    let rooms: Vec<_> = self.before(command, Op::Rooms)?;
                    Op::ReadRoom {
                        room: crate::rooms::find(&non, &rooms, room)?,
                        before: crate::rooms::said(before.as_deref())?,
                    }
                };
                self.change(command, op, |_, r: nonlinear_wire::RoomReading| r.text)
            }
            Command::Say {
                room,
                text,
                to,
                answer,
                file,
            } => {
                let rooms: Vec<_> = self.before(command, Op::Rooms)?;
                let mut say = crate::rooms::message(&non, &rooms, room, text, to, answer.as_deref())?;
                if let Some(path) = file {
                    let nonlinear_wire::RoomId::Issue(id) = &say.room else {
                        return Err(Failed::new(
                            "Use --file only in an issue room. Share the issue ID in other rooms.",
                        ));
                    };
                    let saved = self.attach(command, id, (path, false), None)?;
                    let attached: Attached = found(&saved.ok, saved.notice.as_ref())?;
                    say.files.push(ProofFile {
                        id: attached.id,
                        version: Some(attached.version),
                    });
                }
                self.change(command, Op::Say(say), |_, sent| {
                    crate::rooms::saved(&non, &rooms, sent, text, to)
                })
            }
            Command::Comments { id } => {
                let op = Op::Comments { id: id.clone() };
                self.look(command, op, |show, comments: Vec<CommentView>| {
                    if comments.is_empty() {
                        return format!(
                            "{id} has no comments. To add one: {non} comment {id} TEXT"
                        );
                    }
                    show.comments(&comments)
                })
            }
            Command::Search { words, words_only, limit } => self.find(command, words, *words_only, *limit),
            Command::Map { name, all } => self.look(
                command,
                Op::Map { name: name.clone(), all: *all },
                |show, map| show.page_map(&map),
            ),
            Command::Brief { id, part } => {
                let op = Op::Brief {
                    id: id.clone(),
                    part: part.clone(),
                };
                self.look(command, op, |_, brief: String| brief)
            }
            Command::Save { file, to, version } => self.save(command, (*file, *version), to),
            Command::Start { id } => crate::start::start(self, command, id),
            Command::Pr { .. } => crate::pull::open(self, command),
            Command::Merge { number } => crate::merge::merge(self, command, *number),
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
                        "You released {id}. Others can claim it now. Your notes stay on the issue. \
                         Find work with {non} next"
                    )
                })
            }
            Command::Fields { team } => self.look(
                command,
                Op::Fields { team: team.clone() },
                |_, fields: Vec<nonlinear_wire::OwnField>| {
                    if fields.is_empty() {
                        return "No custom fields. Add one in team settings.".into();
                    }
                    fields
                        .into_iter()
                        .map(|f| {
                            format!(
                                "{} ({}) {} {} {}",
                                f.name,
                                f.team.as_deref().unwrap_or("all teams"),
                                match f.kind {
                                    nonlinear_wire::FieldKind::Text => "text",
                                    nonlinear_wire::FieldKind::Number => "number",
                                    nonlinear_wire::FieldKind::Date => "date",
                                    nonlinear_wire::FieldKind::YesNo => "yes or no",
                                    nonlinear_wire::FieldKind::Person => "person",
                                    nonlinear_wire::FieldKind::Link => "link",
                                    nonlinear_wire::FieldKind::OneOf => "one choice",
                                    nonlinear_wire::FieldKind::SomeOf => "several choices",
                                },
                                if f.agents_may_set { "" } else { "owner only" },
                                f.choices
                                    .into_iter()
                                    .map(|c| c.name)
                                    .collect::<Vec<_>>()
                                    .join(", ")
                            )
                        })
                        .collect::<Vec<_>>()
                        .join("\n")
                },
            ),
            Command::Set {
                id, field, value, ..
            } => self.change(
                command,
                Op::SetField {
                    id: id.clone(),
                    field: field.clone(),
                    value: value.clone(),
                },
                |_, _: Vec<i64>| format!("Updated {field} on {id}."),
            ),
            Command::React { id, emoji, comment } => {
                let op = Op::React(nonlinear_wire::React {
                    id: id.clone(),
                    comment: *comment,
                    emoji: emoji.clone(),
                    add: None,
                });
                self.change(command, op, |_, added: bool| {
                    if added {
                        format!("Added {emoji} to {id}.")
                    } else {
                        format!("Removed {emoji} from {id}.")
                    }
                })
            }
            Command::Comment {
                id,
                text,
                edit: Some(number),
                ..
            } => {
                // The edit has to name the words that it replaces.
                let all: Vec<CommentView> = self.before(command, Op::Comments { id: id.clone() })?;
                let old = all.into_iter().find(|one| one.id == *number).ok_or_else(|| {
                    Failed::new(format!(
                        "{id} has no comment {number}. Run `{non} comments {id}` to see the comment numbers."
                    ))
                })?;
                let change = nonlinear_wire::Change {
                    field: nonlinear_wire::Field::Body,
                    from: old.body.into(),
                    to: text.join(" ").into(),
                };
                let edit = nonlinear_wire::Edit {
                    what: nonlinear_wire::What::Comment(*number),
                    changes: vec![change],
                };
                self.change(command, Op::Edit(vec![edit]), |_, _: Vec<i64>| {
                    format!("Edited comment {number} on {id}. History keeps the previous text.")
                })
            }
            Command::Comment { id, text, outside, .. } => {
                let op = Op::Comment {
                    outside: *outside,
                    id: id.clone(),
                    body: text.join(" "),
                };
                self.change(command, op, |_, number: i64| {
                    format!(
                        "Comment {number} added to {id}. Read all comments with {non} comments {id}"
                    )
                })
            }
            Command::Resolve { id, text } => {
                let op = Op::Resolve {
                    id: id.clone(),
                    text: text.join(" "),
                };
                self.change(command, op, |_, (): ()| {
                    format!(
                        "Resolution recorded on {id}. The issue stays open. Any claim you held \
                         still applies. When the work is finished: {non} done {id} TEXT"
                    )
                })
            }
            Command::Done { id, text } => {
                let op = Op::Done {
                    had: None,
                    id: id.clone(),
                    text: text.join(" "),
                };
                self.change(command, op, |_, outcome| finished(&non, id, &outcome))
            }
            Command::Stuck { id, why, clear } => {
                let op = Op::Stuck {
                    id: id.clone(),
                    why: (!clear).then(|| why.join(" ")),
                };
                self.change(command, op, |_, _: Vec<i64>| {
                    if *clear {
                        return format!("{id} is no longer marked as stuck.");
                    }
                    format!(
                        "{id} is marked as stuck with your reason. Any claim you held still applies. \
                         If only the owner can help: {non} ask {id} QUESTION. When work resumes: {non} \
                         stuck {id} --clear"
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
                         go: {non} unclaim {id}"
                    )
                })
            }
            Command::Attach {
                id,
                path,
                name,
                anyway,
            } => self.attach(command, id, (path, *anyway), name.as_deref()),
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
                         All of them: {non} view {id}"
                    ),
                    None => format!(
                        "Your proof is on {id}. To show that one line of \"Done means\" is met: \
                         {non} prove {id} TEXT --line NUMBER"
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
                    had: None,
                    id: id.clone(),
                    pass,
                    text: text.clone(),
                };
                self.change(command, op, |_, outcome| checked(&non, id, &outcome))
            }
            Command::Ask {
                what: Some(Asks::List),
                ..
            } => self.look(command, Op::AskList, |show, asks: Vec<AskView>| {
                open_questions(show, &asks)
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
                what: Some(Asks::Withdraw { ask }),
                ..
            } => self.change(command, Op::AskNotNeeded { ask: *ask }, |_, (): ()| {
                format!("Withdrew question {ask}. No one is waiting for an answer.")
            }),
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
                        "Question {number} is waiting for the owner. Keep working where you can. \
                         Claiming another issue while you wait releases your claim on {id}, if \
                         any. When the owner answers, `non` adds a notice at the end of its \
                         output.\nIf the owner answers you in chat: {non} ask \
                         answered {number} ANSWER"
                    )
                })
            }
            Command::Create { .. } => self.create(command),
            Command::Edit { id, edits } => self.edit(command, id, edits),
            // These need nobody to be signed in, and were done before.
            Command::Run { .. } | Command::Hooks { .. } | Command::Hook { .. } | Command::Mcp => {
                Err(Failed::new("That isn't something to ask Nonlinear for."))
            }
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
                        "Saved as fact {number}. Others can find it with {non} search and in \
                         relevant issue briefs."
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
        self.change(command, op, |show, _: String| {
            let non = &show.non;
            format!(
                "You're on shift as \"{name}\", here:\n{here}\nUse `{non}` in this folder or one \
                 below it. A git worktree or another repository in here is a place of its own: if \
                 you work in one, sign on there. Find work with {non} next"
            )
        })
    }

    fn create(&mut self, command: &Command) -> Result<Done, Failed> {
        let Command::Create {
            field,
            template,
            outside,
            title,
            from,
            team,
            desc,
            description_file,
            kind,
            area,
            platform,
            priority,
            start,
            due,
            estimate,
            labels,
            parent,
            project,
            blocked_by,
            done_means,
            touches,
            anyway,
        } = command
        else {
            return Err(Failed::new("That isn't a new issue."));
        };
        was_read(description_file.as_deref())?;
        let mut labels = labels.clone();
        // One of a group, of which an issue has only one.
        labels.extend(platform.iter().map(|name| format!("Platform › {name}")));
        let issue = NewIssue {
            fields: field.clone(),
            team: team.clone(),
            title: title.join(" "),
            description: desc.clone().unwrap_or_default(),
            kind: kind.clone(),
            area: area.clone(),
            priority: priority.unwrap_or_default(),
            project: *project,
            milestone: None,
            parent: parent.clone(),
            labels,
            done_means: done_means.clone(),
            touches: touches.clone(),
            outside: *outside,
            status: None,
            owners: Vec::new(),
            cycle: None,
            estimate: *estimate,
            starts_on: start.clone(),
            due_on: due.clone(),
            files: Vec::new(),
        };
        if let Some(text) = from {
            let mut issues = Vec::new();
            let mut under = Vec::new();
            let mut shown: Vec<(usize, String)> = Vec::new();
            // Map even skipped lines to the nearest parent that will be filed.
            let mut chosen: Vec<Option<usize>> = Vec::new();
            let (lines, heading) = nonlinear_wire::pasted::read_with_heading(text);
            for line in lines {
                let above = line.under.and_then(|i| chosen[i]);
                if line.ticked {
                    chosen.push(above);
                    continue;
                }
                chosen.push(Some(issues.len()));
                let mut new = issue.clone();
                new.title = line.title;
                new.description = line.text;
                if above.is_some() {
                    new.parent = None;
                    new.labels.clear();
                }
                let depth = above.map_or(0, |i| shown[i].0 + 1);
                shown.push((depth, new.title.clone()));
                issues.push(new);
                under.push(above);
            }
            if issues.is_empty() {
                return Err(Failed::new(
                    "All lines are checked. Include at least one unchecked issue to file.",
                ));
            }
            let op = Op::CreateMany {
                issues,
                under,
                anyway: *anyway,
            };
            return self.change_with(command, op, |show, ids: Vec<String>, filed| {
                let used: BTreeSet<i64> = filed.iter().filter_map(|one| one.template).collect();
                let incomplete = filed.iter().any(|one| one.incomplete_template);
                let mismatch = ids.len() != shown.len();
                let mut text = if mismatch {
                    format!("Nonlinear sent the wrong number of issue IDs. Check `{} list` before filing again.", show.non)
                } else if ids.len() == 1 {
                    "Filed one issue.".into()
                } else {
                    format!("Filed {} issues.", ids.len())
                };
                if *outside {
                    text.push('\n');
                    text.push_str(nonlinear_wire::OUTSIDE);
                }
                if let Some(title) = heading {
                    text.push_str("\nTaken as a heading:\n");
                    text.push_str(&quoted("", &title));
                }
                if mismatch {
                    return text;
                }
                for number in used {
                    text.push_str(&format!("\nUsed template #{number}."));
                }
                if incomplete {
                    text.push_str("\nSome template choices are no longer available. Review the issues.");
                }
                for (id, (depth, title)) in ids.iter().zip(shown) {
                    let indent = "  ".repeat(depth);
                    text.push_str(&format!("\n{indent}{id}\n{}", quoted(&indent, &title)));
                }
                text
            });
        }
        let op = Op::Submit {
            template: template.clone(),
            issue,
            anyway: *anyway,
            blocked_by: blocked_by.clone(),
        };
        let mut result = self.change(command, op, |show, filed: nonlinear_wire::Filed| {
            let non = &show.non;
            let id = filed.id;
            let mut used = filed.template.map(|number| format!("Used template #{number}.\n")).unwrap_or_default();
            if filed.incomplete_template {
                used.push_str("Some template choices are no longer available. Review the issue.\n");
            }
            if filed.in_triage {
                return format!("{used}{id} is in Triage. Continue with your other work.");
            }
            if blocked_by.is_empty() {
                return format!("{used}{id}\nIssue filed and unclaimed. Claim it with {non} claim {id}");
            }
            format!(
                "{used}{id}\nIssue filed. Once the blocking work is done, claim it with {non} claim {id}"
            )
        })?;
        // Keep the command's JSON answer an issue ID.
        if let Some(id) = result.ok.get("id") {
            result.ok = id.clone();
        }
        Ok(result)
    }

    /// The folder where the agent works, and whether it is on shift there. That is where the shift
    /// is, and not where this was typed: whoever goes to another folder for one command still
    /// works in the first.
    pub(crate) fn works_in(&mut self) -> Result<(PathBuf, bool), Failed> {
        let me: Me = self.before(&Command::Whoami, Op::Whoami)?;
        let on_shift = me.session.is_some();
        let (folder, worktree) = match me.session {
            Some(shift) => (shift.folder, shift.worktree),
            None => (self.place.folder.clone(), self.place.worktree.clone()),
        };
        Ok((worktree.unwrap_or(folder), on_shift))
    }

    /// Sends a file, and gives back what it is called, its hash, and where it was if that has to
    /// go into the history. `line` is the same command with more options.
    pub(crate) fn send_file(
        &mut self,
        command: &Command,
        (path, anyway): (&Path, bool),
        name: Option<&str>,
        line: impl Fn(&str) -> String,
    ) -> Result<(String, String, Option<String>), Failed> {
        let all_the_same = || {
            let mut options = String::new();
            with_option(&mut options, "--name", name);
            line(&(options + " --anyway"))
        };
        let (works, on_shift) = self.works_in()?;
        let mut file = from_where::look(path, &works, &home()?, anyway, all_the_same)?;
        if !on_shift {
            // Nobody knows where the agent works, so the history says where the file was.
            file.from = Some(file.path.to_string_lossy().into_owned());
        }
        let own = || path.file_name().map(|name| name.to_string_lossy());
        let name = match name.map(Into::into).or_else(own) {
            Some(name) => name.into_owned(),
            None => {
                return Err(Failed::new("Include the filename at the end of the path."));
            }
        };
        let sent = self.client.send_file(&self.place, &file, WAIT);
        let sent = sent.map_err(|error| failed_for(&self.show.non, error, command))?;
        let Saved { sha, .. } = found(&sent.ok, None)?;
        Ok((name, sha, file.from))
    }

    /// Sends the file first, and then puts it on the issue.
    fn attach(
        &mut self,
        command: &Command,
        id: &str,
        path: (&Path, bool),
        name: Option<&str>,
    ) -> Result<Done, Failed> {
        let non = self.show.non.clone();
        let line = |options: &str| crate::words::attach_line(&non, id, path.0, options);
        let (name, sha, from) = self.send_file(command, path, name, line)?;
        let op = Op::Attach {
            issue: id.into(),
            name,
            sha,
            file: None,
            from,
        };
        self.change(command, op, |show, attached: Attached| {
            let non = &show.non;
            let Attached { id: number, .. } = attached;
            let mut what = match attached.version {
                1 => format!("Attached file number {number} to {id}."),
                version => format!(
                    "Attached version {version} of file number {number} to {id} using the same filename."
                ),
            };
            if let Some(version) = attached.joined_with {
                what.push_str(&format!(" Your edits were joined with version {version}. Read the saved file before editing it again."));
            }
            format!(
                "{what} It is called:\n{}\nTo use it as proof: \
                 {non} prove {id} TEXT --file {number}",
                quoted_from(&attached.name, attached.outside)
            )
        })
    }

    fn save(
        &mut self,
        command: &Command,
        (id, version): (i64, Option<u32>),
        to: &Path,
    ) -> Result<Done, Failed> {
        let Reply { ok, notice, .. } = self.call(command, Op::File { id, version })?;
        let file: AttachedFile = found(&ok, notice.as_ref())?;
        let keep = |from: &mut dyn Read| save::save(from, &file.sha, to);
        let saved = self.client.fetch(&self.place, &file.sha, WAIT, keep);
        if let Err(error) = saved {
            let mut failed = failed_for(&self.show.non, error, command);
            failed.notice = failed.notice.or_else(|| notice.map(Box::new));
            return Err(failed);
        }
        let newer = if file.newest > file.version {
            format!(" Version {} is newer.", file.newest)
        } else {
            String::new()
        };
        let path = to.to_string_lossy();
        let on = file
            .page
            .map_or_else(|| file.issue.clone(), |page| format!("page {page}"));
        let text = format!(
            "File number {id} of {on}, version {}, {}, is saved here:\n{}\nIt was only copied, \
             never opened. Somebody else may have made it, so look before you run anything in it.\
             {newer}",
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
            held: None,
        })
    }

    /// Claims several issues, one after the other, and says of each what came of it.
    fn claim_each(
        &mut self,
        ids: &[String],
        anyway: bool,
        mut say: impl FnMut(To, &str),
    ) -> Claims {
        let command = |id: &String| Command::Claim {
            ids: vec![id.clone()],
            anyway,
        };
        let (mut results, mut notice) = (Vec::new(), None);
        let (mut stand_down, mut failures, mut kept_out) = (false, false, false);
        let mut retired = false;
        let mut taken: Vec<&str> = Vec::new();
        // Those that it went out for, and nobody can tell what came of it.
        let mut unsure: Vec<&str> = Vec::new();
        let mut untried: Vec<&str> = Vec::new();
        let mut left = ids.iter();
        while !self.client.is_out_of_time()
            && let Some(id) = left.next()
        {
            let command = command(id);
            let op = Op::Claim {
                id: id.clone(),
                anyway,
                with: ids.iter().filter(|other| *other != id).cloned().collect(),
            };
            // Each reply says what is still news. Only the last one's notice is shown.
            let reply = self
                .client
                .call_with_notice(&self.place, op, WAIT, left.len() == 0);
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
                    say(To::Output, &text);
                    results.push(json!({ "id": id, "ok": reply.ok }));
                    taken.push(id);
                    notice = reply.notice;
                }
                Err(error) => {
                    let mut failed = failed_for(&self.show.non, error, &command);
                    failed.hint = failed
                        .hint
                        .take()
                        .or_else(|| hint(&self.show.non, &failed, &command));
                    say(To::Errors, &failed.text());
                    results.push(json!({ "id": id, "error": failed.json() }));
                    stand_down |= failed.stand_down.is_some();
                    kept_out |= failed.is_kept_out();
                    retired |= failed.is_retired();
                    failures = true;
                    // If there was no answer, the previous one is still the last.
                    if !gone {
                        notice = failed.notice.map(|notice| *notice);
                    }
                }
            }
            if gone {
                break;
            }
        }
        for id in left {
            let why = Failed::new("This request wasn't attempted because Nonlinear disconnected.");
            results.push(json!({ "id": id, "error": why.json() }));
            untried.push(id);
            failures = true;
        }
        if !unsure.is_empty() || !untried.is_empty() {
            say(To::Errors, &summed_up(&taken, &unsure, &untried));
        }
        let code = match (stand_down, failures) {
            (true, _) => STAND_DOWN,
            (false, true) => FAILED,
            (false, false) => WORKED,
        };
        Claims {
            results,
            code,
            notice,
            kept_out,
            retired,
        }
    }
}

/// What an answer to a look holds.
fn automation_line(rule: nonlinear_wire::Automation) -> String {
    use nonlinear_wire::{Effect, Frequency, When};
    let state = if rule.on { "on" } else { "off" };
    let when = match rule.when {
        When::Clock(clock) => {
            let every = match clock.every {
                Frequency::Day => "Daily",
                Frequency::Week(_) => "Weekly",
                Frequency::MonthDay(_) => "Monthly",
            };
            return quoted(
                "",
                &format!(
                    "{} ({state}) — {every} at {}, file an issue",
                    rule.name, clock.at
                ),
            );
        }
        When::Filed => "When an issue is filed".into(),
        When::EntersTriage => "When an issue enters Triage".into(),
        When::Becomes(_) => "When an issue reaches a selected status".into(),
        When::Changed(nonlinear_wire::Field::Own) => "When a custom field changes".into(),
        When::Changed(field) => format!("When the {} changes", field.called()),
        When::GotStuck => "When work gets stuck".into(),
        When::SentBack => "When work is sent back a second time".into(),
        When::PartsEnded => "When the last sub-issue closes".into(),
    };
    let conditions = if rule.only_if.is_empty() {
        ""
    } else {
        " and the conditions match"
    };
    let actions = rule
        .then
        .into_iter()
        .map(|effect| match effect {
            Effect::Set { field, .. } => format!("set the {}", field.called()),
            Effect::ToTeam(team) => format!("move to {team}"),
            Effect::Comment(_) => "add a comment".into(),
            Effect::Tell(_) => "send an Inbox alert".into(),
            Effect::Accept(_) => "mark requirement met".into(),
            Effect::Trash => "move to Trash".into(),
            Effect::Wake => "unsnooze the issue".into(),
        })
        .collect::<Vec<_>>()
        .join(", ");
    quoted(
        "",
        &format!("{} ({state}) — {when}{conditions}, {actions}", rule.name),
    )
}

pub(crate) fn found<T: DeserializeOwned>(ok: &Value, notice: Option<&Notice>) -> Result<T, Failed> {
    shaped(ok).ok_or_else(|| Failed {
        notice: notice.cloned().map(Box::new),
        ..Failed::new(
            "Nonlinear is newer than this `non`, which can't read what came. Ask the owner to \
             bring both to the same version.",
        )
    })
}

/// The words after an ID, or nothing if there are none.
fn some(words: &[String]) -> Option<String> {
    (!words.is_empty()).then(|| words.join(" "))
}
