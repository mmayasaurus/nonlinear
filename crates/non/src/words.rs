//! What `non` says of what came of a command, and which command helps.

use nonlinear_wire::{
    AskView, ClaimReply, HeldIssue, Me, NameCounts, Outcome, Role, for_a_shell, quoted, quoted_from,
};
use serde_json::Value;

use crate::args::Command;
use crate::client::ClientError;
use crate::commands::changes;
use crate::ending::Failed;
use crate::identity::{Named, Source};
use crate::new_folder::InFile;
use nonlinear_wire::Show;

/// Exactly this is what agents know.
pub(crate) const NOT_RUNNING: &str =
    "Nonlinear isn't running. Carry on with your work and try again later.";

pub(crate) const NO_ANSWER: &str =
    "Nonlinear doesn't answer. Carry on with your work and try again later.";

pub(crate) const FOLDER_CHANGED: &str = "Nonlinear's data folder changed. If a backup was \
                                         restored, check the current data before continuing.";

pub(crate) const WHO: &str = "Nonlinear couldn't identify your agent.";

pub(crate) fn nobody() -> Failed {
    Failed::new(format!(
        "{WHO}\nSet your name using one of these sources, in order of precedence:\n\
         - the option --agent NAME\n\
         - the environment variable NONLINEAR_AGENT\n\
         - the environment variable FLEET_AGENT\n\
         - a file called .fleet-agent, with your name in it, in this folder or one above it. In \
         a new folder it counts once the owner has said yes\n\
         Your name is the one that the owner gave you. Never use somebody else's."
    ))
}

/// The same for somebody who used a tool of `non mcp`. Nobody can type an option there or
/// set a variable, so it names what can be done from there.
pub(crate) fn nobody_by_a_tool() -> Failed {
    Failed::new(format!(
        "{WHO}\nTools don’t accept a name directly. Use one of these options:\n\
         - `folder`: the full path to a folder with your name in .fleet-agent there or in a parent \
         folder\n\
         - the command instead of the tool, typed in the folder you work in, with the option \
         --agent NAME\n\
         - the owner, who can start the tools with your name in the settings of your program: \
         non mcp --agent NAME\n\
         Your name is the one that the owner gave you. Never use somebody else's."
    ))
}

/// Says that the crew has nobody by a name, and where that name was found.
pub(crate) fn unknown(named: &Named) -> String {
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

/// Why a name that a file gives doesn't count in its folder, and what the agent can do. Nothing
/// that the file says stands in a sentence of ours.
pub(crate) fn not_there(says: NameCounts, file: &InFile) -> String {
    let (why, then) = match says {
        NameCounts::No => (
            "the owner said that it doesn't count in that folder",
            "They can change that in Nonlinear. If the owner gave you another name, use that one.",
        ),
        NameCounts::NotNow => (
            "the owner hasn't said yet whether it counts in that folder",
            "Nonlinear can't ask them just now. Carry on with your work, and don't give that name \
             in another way. If the owner gave you another name, use that one. You can read all \
             the same. Try again in a few minutes.",
        ),
        NameCounts::Asked | NameCounts::Yes => (
            "the owner hasn't said yet whether it counts in that folder",
            "The owner is being asked. Carry on with your work, and don't give that name in \
             another way. If the owner gave you another name, use that one. You can read all the \
             same. Once they have said yes, it counts by itself.",
        ),
    };
    format!(
        "A file gives you a name, and {why}:\n{}\nIt is in this file:\n{}\n{then}",
        quoted("", &file.name),
        quoted("", &file.path().to_string_lossy())
    )
}

/// All that a look says about it after a no. That is for good, and each look would say it.
pub(crate) const READS_AFTER_A_NO: &str =
    "A file here gives you a name, and the owner said that it doesn't count. So this only reads.\n";

/// The same for a session that has just started, or that has waited for the answer. Its hooks
/// ask again by themselves.
pub(crate) fn not_there_yet(says: NameCounts, file: &InFile) -> String {
    let more = match says {
        NameCounts::No => "",
        _ => "\nYou will read here what they said.",
    };
    format!("{}{more}", not_there(says, file))
}

/// What comes before the words about a start if the session has waited for a yes.
pub(crate) fn there_at_last(file: &InFile) -> String {
    format!(
        "The owner said yes to this name:\n{}",
        quoted("", &file.name)
    )
}

/// What an agent reads that the owner has retired. It has to stop, whatever it asked for.
pub(crate) fn retired(name: &str) -> Failed {
    Failed {
        stand_down: Some(nonlinear_wire::RETIRED.into()),
        message: nonlinear_wire::retired(name),
        ..Failed::default()
    }
}

pub(crate) const SPELLING: &str =
    "Check how it is spelled, or ask the owner to add it to the crew.";

/// Keep a full path from the app's instructions, before quoting it for the shell.
pub(crate) fn non_word() -> String {
    let path = crate::hooks::this_non();
    let here = std::path::Path::new(&path);
    if std::env::args_os().next().is_some_and(|word| word != "non")
        && (here.ends_with("Contents/MacOS/non") || here.ends_with(".local/bin/non"))
    {
        path
    } else {
        "non".into()
    }
}

/// Repeat a name that the next command can't get from its surroundings.
pub(crate) fn non_for(agent: Option<&str>) -> String {
    let non = for_a_shell(&non_word());
    match agent {
        Some(name) => format!("{non} --agent={}", for_a_shell(name)),
        None => non,
    }
}

/// A copied command must go to the same board, even outside the practice window.
pub(crate) fn command_for(named: Option<&Named>, practice: bool) -> String {
    let explicit = named.filter(|n| n.source == Source::Option);
    let mut non = non_for(explicit.map(|n| n.name.as_str()));
    if practice {
        non.push_str(" --practice");
    }
    non
}

/// Adds an option to a command that somebody may copy.
pub(crate) fn with_option(command: &mut String, name: &str, value: Option<&str>) {
    if let Some(value) = value {
        if value.starts_with('-') {
            command.push_str(&format!(" {name}={}", for_a_shell(value)));
        } else {
            command.push_str(&format!(" {name} {}", for_a_shell(value)));
        }
    }
}

/// Options must come before the -- that protects a file name beginning with a dash.
pub(crate) fn attach_line(non: &str, id: &str, path: &std::path::Path, options: &str) -> String {
    let path = path.to_string_lossy();
    let file = for_a_shell(&path);
    if path.starts_with('-') {
        format!("{non} attach {id}{options} -- {file}")
    } else {
        format!("{non} attach {id} {file}{options}")
    }
}

pub(crate) fn whoami(show: &Show, me: Me) -> String {
    let non = &show.non;
    let owner = me
        .owner_name
        .map(|name| format!("The owner is called:\n{}", quoted("", &name)));
    let Some(name) = me.name.filter(|_| me.role == Role::Crew) else {
        let ways = if show.by_a_tool {
            nobody_by_a_tool()
        } else {
            nobody()
        };
        let mut lines = vec![
            "Read-only access. You didn't supply a name or the crew doesn't include that name."
                .into(),
            ways.message,
        ];
        lines.extend(owner);
        return lines.join("\n");
    };
    let mut lines = vec![format!("You are \"{name}\".")];
    if let Some(family) = me.family {
        lines.push(format!("Your model family:\n{}", quoted("", &family)));
    }
    lines.push(match (me.teams.as_slice(), me.teams_in_trash.as_slice()) {
        ([], []) => "You can work in every team.".into(),
        ([], gone) => format!(
            "All your teams are in Trash ({}). Ask the owner to assign you to an active team \
             before working.",
            gone.join(", ")
        ),
        (teams, _) => format!("You can work in: {}.", teams.join(", ")),
    });
    lines.extend(owner);
    lines.push(match me.session {
        None => format!("You aren't on shift. To start: {non} sign-on"),
        Some(shift) => {
            let here = shift.worktree.as_ref().unwrap_or(&shift.folder);
            format!(
                "You've been on shift since {} in this folder:\n{}\nWhat you have: {non} mine",
                show.at(shift.since),
                quoted("", &here.to_string_lossy())
            )
        }
    });
    lines.join("\n")
}

/// How many issues a hook names, and how much of each title. The programs hand an
/// agent only so much of what a hook says.
const NAMED: usize = 8;
const TITLE: usize = 200;

/// Issues that an agent has, each with its title below it.
fn named(non: &str, issues: &[HeldIssue]) -> String {
    let mut lines: Vec<String> = Vec::new();
    for issue in issues.iter().take(NAMED) {
        let check = if issue.check { ", to check it" } else { "" };
        let title = match issue.title.char_indices().nth(TITLE) {
            Some((end, _)) => format!("{}…", &issue.title[..end]),
            None => issue.title.clone(),
        };
        lines.push(format!(
            "{}{check}:\n{}",
            issue.id,
            quoted_from(&title, issue.outside)
        ));
    }
    if issues.len() > NAMED {
        lines.push(format!("And {} more: {non} mine", issues.len() - NAMED));
    }
    lines.join("\n")
}

/// What an agent gets to read when its program starts. It is information, and no order:
/// the owner may want something else of it.
pub(crate) fn started(non: &str, name: &str, issues: &[HeldIssue]) -> String {
    let who = format!(
        "This folder's work is tracked in Nonlinear. You're on shift there as \"{name}\", and it \
         notices by itself that you're at work."
    );
    if issues.is_empty() {
        return format!("{who} You have no issue. What you could take: {non} next");
    }
    format!(
        "{who} You have:\n{}\nTo read one: {non} brief ID",
        named(non, issues)
    )
}

/// What an agent gets to read when it is about to stop while it has issues.
pub(crate) fn asked_for_a_handoff(non: &str, issues: &[HeldIssue]) -> String {
    let id = issues
        .first()
        .map(|issue| issue.id.as_str())
        .unwrap_or_default();
    format!(
        "You're stopping, and nobody would know yet where these stand:\n{}\nIf you don't come \
         back to one, somebody else goes on from its handoff. To leave one: {non} handoff {id} \
         --tried TEXT --works TEXT --next TEXT\nIt stays yours, and this is asked once for each.",
        named(non, issues)
    )
}

/// A hold is a successful answer, including when there is nothing to do.
pub(crate) fn held_for_owner(
    show: &Show,
    items: &[nonlinear_wire::NextItem],
    held: &nonlinear_wire::HeldForOwner,
    in_an_area: bool,
) -> String {
    let non = &show.non;
    let mut text = held
        .paused
        .clone()
        .unwrap_or_else(|| nonlinear_wire::waiting_for_owner(held.waiting));
    if let Some(first) = items.first() {
        let id = &first.issue.id;
        let why = match first.why {
            nonlinear_wire::NextKind::Check => "needs a check",
            nonlinear_wire::NextKind::Answered => "has an answer",
            nonlinear_wire::NextKind::Work => "can continue",
        };
        if held.waiting > 0 {
            text.push_str(" Until they have looked:");
        }
        text.push_str(&format!(" {id} {why}."));
        text.push_str(&format!(
            " To take it: {non} claim {id}\n\n{}",
            show.next(items)
        ));
    }
    for row in &held.still_open {
        text.push_str(&format!(
            "\nYou still have {}. To continue: {non} brief {}",
            row.id, row.id
        ));
    }
    if held.paused.is_some() {
        return text;
    }
    text.push_str("\nTake no new work. Work that has begun goes on. ");
    if in_an_area && items.is_empty() {
        text.push_str(&nothing_next(non, true));
    } else {
        text.push_str("If nothing here needs you, stop until the owner lifts the hold.");
    }
    text
}

pub(crate) fn nothing_next(non: &str, in_an_area: bool) -> String {
    let first = if in_an_area {
        format!("No work to claim in that area right now. Run {non} next to check all areas.")
    } else {
        "No work to claim right now.".into()
    };
    format!(
        "{first}\nOnly unclaimed work and reviews you can take on your teams appear here. \
         New work excludes Triage, Backlog, owner-only work, paused projects and issues that \
         are blocked, stuck or waiting for an answer. See all open issues with {non} list --limit 0"
    )
}

/// What came of a claim.
pub(crate) fn claimed(show: &Show, id: &str, reply: &ClaimReply) -> String {
    let non = &show.non;
    let check = reply.kind == "check";
    let mut lines = vec![match (reply.already_yours, check) {
        (true, false) => format!("{id} is already yours. To read it: {non} brief {id}"),
        (true, true) => format!("You already claimed the review of {id}."),
        (false, false) => format!("{id} is yours. To read it: {non} brief {id}"),
        (false, true) => format!("You claimed the review of {id}. Nobody else can claim it now."),
    }];
    if reply.pass_waits {
        lines.push(
            "This run also did the work. A passing review still needs the owner's \
                   approval."
                .into(),
        );
    }
    if check {
        lines.push(format!(
            "Review the issue’s requirements and proof: {non} view {id}\nThen say what \
             you found: {non} check {id} --pass TEXT, or {non} check {id} --fail TEXT"
        ));
    }
    for overlap in &reply.overlaps {
        lines.push(format!(
            "Take care: {} is in progress and affects the same files:\n{}",
            overlap.issue,
            quoted_from(&overlap.files.join("\n"), overlap.outside)
        ));
    }
    if let Some(handoff) = reply.handoffs.iter().find(|one| one.says_something()) {
        lines.push(format!(
            "There is a handoff on it from {}: {non} brief {id} --part handoff",
            show.at(handoff.at)
        ));
    }
    if let Some(project) = &reply.paused_project {
        let project = quoted_from(project, reply.paused_project_outside);
        let advice = if reply.already_yours {
            "Ask the owner whether to go on."
        } else {
            "Go on only if you were told to take this issue."
        };
        lines.push(format!(
            "The owner has paused this project.\n{project}\n{advice}"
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
pub(crate) fn summed_up(taken: &[&str], unsure: &[&str], untried: &[&str]) -> String {
    let mut said = Vec::new();
    match (taken, unsure) {
        // Only if that is known.
        ([], []) => said.push("You didn't claim any issues.".into()),
        ([], _) => {}
        (taken, _) => said.push(format!("You claimed {}.", taken.join(", "))),
    }
    if !unsure.is_empty() {
        let unsure = unsure.join(", ");
        said.push(format!("Claim status unknown for {unsure}."));
    }
    if !untried.is_empty() {
        said.push(format!("Not attempted: {}.", untried.join(", ")));
    }
    said.join(" ")
}

/// The questions first, because only they can be of use to an agent.
pub(crate) fn open_questions(show: &Show, asks: &[AskView]) -> String {
    let non = &show.non;
    let (questions, notices): (Vec<&AskView>, Vec<&AskView>) =
        asks.iter().partition(|ask| ask.crew.is_some());
    let shown = |asks: &[&AskView]| {
        let asks: Vec<String> = asks.iter().map(|ask| show.question(ask)).collect();
        asks.join("\n\n")
    };
    let mut said = if questions.is_empty() {
        "No questions are waiting for the owner.".into()
    } else {
        format!(
            "{}\n\nIf the owner answered one in chat, pass that on: {non} ask answered NUMBER ANSWER",
            shown(&questions)
        )
    };
    if !notices.is_empty() {
        said.push_str(&format!(
            "\n\nThe rest is from Nonlinear itself and for the owner. An agent has nothing to do \
             about it.\n\n{}",
            shown(&notices)
        ));
    }
    said
}

pub(crate) fn finished(non: &str, id: &str, outcome: &Outcome) -> String {
    let next = format!("Find work with {non} next");
    match outcome {
        Outcome::WaitsForMerge { pull } => format!(
            "Pull request {pull} isn’t merged yet. Check {id} again after the merge. Until then, any open claim stays in place."
        ),
        Outcome::Done => format!("{id} is done. No review required. {next}"),
        Outcome::NeedsCheck { level } => {
            let who = if level == "owner" {
                "the owner reviews it. Only the owner can do this"
            } else {
                "another agent reviews it"
            };
            format!(
                "Your work on {id} is done. Your claim has ended. The issue stays open until \
                 {who}. To add more proof: {non} prove {id} TEXT\n{next}"
            )
        }
        Outcome::SentBack => format!("{id} is back in To do. {next}"),
    }
}

pub(crate) fn checked(non: &str, id: &str, outcome: &Outcome) -> String {
    let next = format!("Find work with {non} next");
    match outcome {
        Outcome::WaitsForMerge { .. } => finished(non, id, outcome),
        Outcome::Done => format!("{id} passed review and is done. {next}"),
        Outcome::NeedsCheck { .. } => {
            format!(
                "Review recorded on {id}. The same run did the work, so the owner must approve it. \
                 {next}"
            )
        }
        Outcome::SentBack => format!(
            "{id} failed review and is open again. The next person to claim it can read your feedback. \
             {next}"
        ),
    }
}

/// The issues that the other run has, as the server names them.
fn its_issues(failed: &Failed) -> Vec<&str> {
    match failed.detail["issues"].as_array() {
        Some(ids) => ids.iter().filter_map(Value::as_str).collect(),
        None => Vec::new(),
    }
}

fn same_place(failed: &Failed) -> bool {
    failed.detail["same_place"] == true
}

/// What taking over lets go of, and how to go on with it.
fn let_go(non: &str, failed: &Failed) -> String {
    match its_issues(failed)[..] {
        [] => String::new(),
        [id] => {
            format!("\nThat lets go of {id}. To go on with it, claim it again: {non} claim {id}")
        }
        [first, ..] => format!(
            "\nThat lets go of what it has: {}. To go on with one of them, claim it again: {non} \
             claim {first}",
            its_issues(failed).join(", ")
        ),
    }
}

/// What `non run` says where a command without a name has the place. Whoever starts a
/// program by hand, or a script that does, can't take over: its own command names no run
/// either, and would go on with that shift. But it can end it.
pub(crate) fn before_the_start(non: &str, failed: &Failed) -> String {
    let lets_go = match its_issues(failed)[..] {
        [] => String::new(),
        _ => format!(", which lets go of {}", its_issues(failed).join(", ")),
    };
    format!(
        "If that was done for the program that you are starting, end that shift in that \
         folder{lets_go}: {non} sign-off\nThen start the program again, and let it claim."
    )
}

/// Which command to type after a refusal, where the server only says what to do.
pub(crate) fn hint(non: &str, failed: &Failed, command: &Command) -> Option<String> {
    if failed.detail["sign_on_required"] == true {
        return Some(format!("To sign on: {non} sign-on"));
    }
    let others = format!("What else there is: {non} next");
    let hint = match (failed.stand_down.as_deref()?, command) {
        ("name_in_use", Command::SignOff) if !same_place(failed) => return None,
        // There is nothing else for it to do.
        (nonlinear_wire::RETIRED | "waits_for_me" | "paused", _) => return None,
        // What costs nothing first. An agent that is only in another folder shouldn't
        // take over from anybody.
        ("name_in_use", _) if failed.detail["started_this"] == true => {
            format!("To take over from here: {non} sign-on --take-over") + &let_go(non, failed)
        }
        // Only a program whose commands name their run reads this. One that names none
        // would have gone on with that shift.
        ("name_in_use", _) if same_place(failed) && failed.detail["no_run"] == true => {
            format!("To end that shift from here: {non} sign-on --take-over") + &let_go(non, failed)
        }
        ("name_in_use", _) if same_place(failed) => {
            format!(
                "To use another name of yours: --agent NAME\nIf that is you, and your conversation \
             was cleared or started again since, or if that other run has stopped for good, you \
             can end it from here: {non} sign-on --take-over"
            ) + &let_go(non, failed)
        }
        ("name_in_use", _) => {
            format!(
                "If that is you in another folder, go back there. Or type `{non} sign-off` there, \
             which lets go of what you have, and `{non} sign-on` here.\nTo use another name of \
             yours: --agent NAME\nIf that other shift has stopped for good, you can end it from \
             here: {non} sign-on --take-over"
            ) + &let_go(non, failed)
        }
        ("blocked", Command::Claim { ids, .. }) => {
            let id = ids.first()?;
            format!("{others}\nTo claim it all the same: {non} claim {id} --anyway")
        }
        ("likely_duplicate", _) => format!(
            "To do that, repeat the command with --anyway. If it is the \
                                    same, add what you know to the one that is there: \
                                    {non} comment ID TEXT"
        ),
        ("claim_ended", Command::Edit { id, .. })
            if failed.detail["can_claim"] != true
                && failed.detail["in_the_trash"] == false
                && failed.detail["finished"] == false =>
        {
            format!("To say what should change: {non} comment {id} TEXT\n{others}")
        }
        ("claim_ended", _)
            if failed.detail["by_owner"] == true || failed.detail["can_claim"] != true =>
        {
            others
        }
        ("claim_ended", _) => match id_of(command) {
            Some(id) => format!("To claim it: {non} claim {id}\n{others}"),
            None => others,
        },
        _ => others,
    };
    Some(hint)
}

/// The issue that a command is about, if it is about one.
pub(crate) fn id_of(command: &Command) -> Option<&str> {
    match command {
        Command::Start { id }
        | Command::Review { id, .. }
        | Command::Unclaim { id, .. }
        | Command::Set { id, .. }
        | Command::React { id, .. }
        | Command::Comment { id, .. }
        | Command::Resolve { id, .. }
        | Command::Done { id, .. }
        | Command::Stuck { id, .. }
        | Command::Handoff { id, .. }
        | Command::Attach { id, .. }
        | Command::Prove { id, .. }
        | Command::Check { id, .. }
        | Command::Edit { id, .. } => Some(id),
        Command::Claim { ids, .. } => ids.first().map(String::as_str),
        _ => None,
    }
}

/// That a report which was refused is nowhere, if that is known. It can be long, and whoever
/// wrote it may not have it any more once it has gone on.
pub(crate) fn not_saved(non: &str, error: &ClientError, command: &Command) -> Option<String> {
    let (ClientError::Refused(body), Command::Done { id, text }) = (error, command) else {
        return None;
    };
    if !body.nothing_done || text.iter().all(|word| word.trim().is_empty()) {
        return None;
    }
    // Whoever lost the issue can still comment on it, but not in the trash.
    let can_comment = matches!(body.stand_down.as_deref(), Some("claimed" | "claim_ended"))
        && body.detail["in_the_trash"] != true;
    Some(match can_comment {
        true => format!(
            "Your report wasn't saved. To put it on the issue as a comment: {non} comment {id} TEXT"
        ),
        false => "Your report wasn't saved, so keep it.".into(),
    })
}

/// Says why there is no answer, and what that means for what was asked for.
pub(crate) fn failed(error: ClientError, command: &Command) -> Failed {
    failed_for("non", error, command)
}

pub(crate) fn failed_for(non: &str, error: ClientError, command: &Command) -> Failed {
    let unsure = || {
        let look = match (id_of(command), command) {
            (Some(id), _) => format!("{non} view {id}"),
            (None, Command::SignOn { .. } | Command::SignOff) => format!("{non} whoami"),
            (None, Command::Ask { .. }) => format!("{non} ask list"),
            (_, Command::Pause { .. } | Command::Resume { .. }) => {
                return "The outcome is unknown. Check Crew in the app before trying again."
                    .to_owned();
            }
            _ => format!("{non} search WORDS, using words from your original request"),
        };
        format!("The outcome is unknown. Before retrying, check the result using {look}")
    };
    let changes = changes(command);
    match error {
        ClientError::NotRunning => Failed::new(NOT_RUNNING),
        ClientError::FolderChanged => Failed::new(FOLDER_CHANGED),
        ClientError::Lost { running: false } if !changes => Failed::new(NOT_RUNNING),
        ClientError::Lost { running: false } => Failed::new(format!("{NOT_RUNNING}\n{}", unsure())),
        ClientError::Lost { running: true } | ClientError::Late(_) => {
            let what = match error {
                ClientError::Late(patience) => {
                    let seconds = patience.as_secs_f64().round();
                    let s = if seconds == 1.0 { "" } else { "s" };
                    format!("Nonlinear hasn't answered for {seconds} second{s}.")
                }
                _ => "The connection to Nonlinear closed before each reply.".into(),
            };
            let then = if changes {
                unsure()
            } else {
                "This was a read-only request. Nothing changed. Try again in a moment.".into()
            };
            Failed::new(format!("{what}\n{then}"))
        }
        ClientError::Words(why) => Failed::new(why),
        ClientError::Unclear { why, .. } if changes => Failed::new(format!("{why}\n{}", unsure())),
        ClientError::Unclear { why, .. } => Failed::new(why),
        ClientError::Later(error) => {
            let answered = matches!(*error, ClientError::Refused(_));
            let mut failed = failed_for(non, *error, command);
            if changes && failed.stand_down.as_deref() == Some(nonlinear_wire::RETIRED) {
                failed.message.push_str(
                    "\nIt isn't known whether the earlier request went through. Ask the owner to check.",
                );
            } else if changes {
                if answered {
                    failed
                        .message
                        .insert_str(0, "This answer is only about the last try.\n");
                }
                failed.message.push_str(&format!(
                    "\nIt was sent before that, though, and no answer came. {}",
                    unsure()
                ));
            }
            failed
        }
        ClientError::Refused(mut body) => {
            // For sign-off elsewhere, still_on_shift puts the command in the refusal itself.
            // Leave the name before it and the quoted folder below it alone.
            if non != "non"
                && matches!(command, Command::SignOff)
                && body.stand_down.as_deref() == Some("name_in_use")
                && body.detail["same_place"] == false
                && let Some((line, folder)) = body.message.split_once('\n')
                && let Some((before, after)) = line.rsplit_once("`non sign-on --take-over`")
            {
                body.message = format!("{before}`{non} sign-on --take-over`{after}\n{folder}");
            }
            Failed {
                stand_down: body.stand_down.map(Into::into),
                nothing_done: body.nothing_done,
                message: body.message,
                detail: body.detail,
                notice: body.notice.map(Box::new),
                hint: None,
            }
        }
    }
}

#[cfg(test)]
#[path = "words_tests.rs"]
mod words_tests;
