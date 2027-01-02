//! What a notice on the Mac says. It stands on a locked screen too, where anybody can read it.
//! So it is what happened with the name of the agent who did it, and the issue with its title,
//! and never more than that.

use nonlinear_server::MacNotice;
use nonlinear_wire::InboxKind;
use nonlinear_wire::{Hidden, as_seen, hidden_in, is_hidden, is_readable_line};
use sha2::{Digest, Sha256};

/// How long a title can be, in characters. The Mac cuts it sooner, and shows more of it to
/// whoever opens the notice.
const TITLE: usize = 120;
/// The same for a name. It stands in one line with what happened.
pub const NAME: usize = 40;

/// How far from the end a text is cut at a space.
const NEAR: usize = 20;

/// A notice as the Mac shows it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Card {
    /// By this the Mac knows it. One that gets the name of another takes its place, so two that
    /// stand for other lines have other names.
    pub name: String,
    /// The lines that it stands for. The Mac keeps them, so that a later start of the app
    /// knows them too.
    pub lines: Vec<i64>,
    pub title: String,
    /// A small line below the title.
    pub above: Option<&'static str>,
    pub text: String,
    /// The page that a click leads to.
    pub address: String,
}

impl Card {
    /// One notice for all of these. `sign` stands for the data folder, and `above` says of a copy for tests that it is one.
    pub fn of(all: &[MacNotice], sign: &str, above: Option<&'static str>) -> Card {
        let lines: Vec<_> = all.iter().map(|one| one.line).collect();
        let first = lines.first().copied().unwrap_or_default();
        let last = lines.last().copied().unwrap_or_default();
        let (title, text) = match all {
            [one] => (happened(one), about(one)),
            _ => (how_many(all), the_others(all)),
        };
        Card {
            name: format!("{sign}-{first}-{last}-{}", number_of(&lines)),
            lines,
            title,
            above,
            text,
            address: where_to(all),
        }
    }
}

/// The number of these lines. It has to be the same in a later version of the app, so it is one
/// of SHA-256. That two different lists of lines share it is as likely as 1 in 4 billion.
fn number_of(lines: &[i64]) -> u32 {
    let mut hash = Sha256::new();
    for line in lines {
        hash.update(line.to_le_bytes());
    }
    let mut number = [0; 4];
    number.copy_from_slice(&hash.finalize()[..4]);
    u32::from_be_bytes(number)
}

fn happened(one: &MacNotice) -> String {
    let who = one.by.as_deref().map(|by| clean(by, NAME));
    let who = who.filter(|who| !who.is_empty());
    let who = who.as_deref().unwrap_or("An agent");
    match one.kind {
        InboxKind::Asked => format!("{who} has a question for you"),
        InboxKind::Reported => format!("{who} passed on your answer"),
        InboxKind::Stuck => format!("{who} is stuck"),
        InboxKind::NeedsYourCheck => "Work needs your review".into(),
        InboxKind::NeedsSomebody => "An issue is unclaimed".into(),
        InboxKind::FromNonlinear => "Nonlinear encountered a problem".into(),
        InboxKind::NewFolder => "Confirm an agent’s identity".into(),
        InboxKind::SentBack => format!("{who} sent work back"),
        InboxKind::Finished => format!("{who} completed an issue"),
        InboxKind::Woke => "A snoozed issue is back".into(),
        InboxKind::Reaction => "An agent reacted".into(),
        InboxKind::NamedYou => format!("{who} sent you a message in Rooms"),
        InboxKind::WentInCircles => "Two agents need your help in Rooms".into(),
        InboxKind::Automation => "Automation".into(),
        InboxKind::Activity => format!("{who} updated an issue"),
        InboxKind::InView => "Issues added to a saved view".into(),
        InboxKind::UpdateDrafted if one.corrected => format!("{who} edited a project update"),
        InboxKind::UpdateDrafted => format!("{who} drafted a project update"),
        InboxKind::PageNote => format!("{who} added a note or reply on a page"),
        InboxKind::OpinionsEnded => "The last round of opinions ended.".into(),
        InboxKind::VoteEnded => "Voting ended. Open the issue to review the results.".into(),
        InboxKind::AccountLow => "AI account usage".into(),
        InboxKind::PageSuggested => format!("{who} suggested changes to a page"),
        InboxKind::CanvasNote => format!("{who} replied on a canvas"),
        InboxKind::Triage => "New in Triage".into(),
        InboxKind::PullMerged => "A pull request was merged".into(),
        // Never told: this version has no words for it.
        InboxKind::Other => "Something happened".into(),
    }
}

fn about(one: &MacNotice) -> String {
    // Anybody can have named that folder, and the file in it says a name. So neither is here.
    if one.kind == InboxKind::NewFolder {
        return "An agent has started in a new folder.".into();
    }
    let title = one.title.as_deref().map(|title| clean(title, TITLE));
    let title = title.filter(|title| !title.is_empty());
    match (id(one), title) {
        (Some(id), Some(title)) => format!("{id}, {title}"),
        (Some(id), None) => id.into(),
        (None, Some(title)) => title,
        (None, None) => "Open Nonlinear for details.".into(),
    }
}

/// Whether the owner has to do something about it.
fn needs_the_owner(kind: InboxKind) -> bool {
    match kind {
        InboxKind::Asked
        | InboxKind::Stuck
        | InboxKind::NeedsYourCheck
        | InboxKind::NeedsSomebody
        | InboxKind::FromNonlinear
        | InboxKind::NewFolder => true,
        InboxKind::Reported
        | InboxKind::SentBack
        | InboxKind::Finished
        | InboxKind::Woke
        | InboxKind::Reaction
        | InboxKind::Automation
        | InboxKind::Activity
        | InboxKind::InView
        | InboxKind::UpdateDrafted
        | InboxKind::PageNote
        | InboxKind::VoteEnded
        | InboxKind::OpinionsEnded
        | InboxKind::AccountLow
        | InboxKind::PageSuggested
        | InboxKind::CanvasNote
        | InboxKind::Triage
        | InboxKind::PullMerged
        | InboxKind::NamedYou
        | InboxKind::WentInCircles
        | InboxKind::Other => false,
    }
}

fn count_needs(all: &[MacNotice]) -> usize {
    all.iter().filter(|one| needs_the_owner(one.kind)).count()
}

fn how_many(all: &[MacNotice]) -> String {
    match count_needs(all) {
        0 => format!("{} updates", all.len()),
        1 => "1 item needs your attention".into(),
        many => format!("{many} items need your attention"),
    }
}

fn the_others(all: &[MacNotice]) -> String {
    let needs = count_needs(all);
    if needs == 0 || needs == all.len() {
        "Open Nonlinear for details.".into()
    } else {
        format!(
            "Plus {} more. Open Nonlinear for details.",
            all.len() - needs
        )
    }
}

/// The ID of the issue, if it is one that can stand in an address. A new folder is about none.
fn id(one: &MacNotice) -> Option<&str> {
    let plain = |id: &&str| {
        !id.is_empty()
            && id
                .chars()
                .all(|letter| letter.is_ascii_alphanumeric() || letter == '-')
    };
    let issue = one.issue.as_deref().filter(plain);
    issue.filter(|_| one.kind != InboxKind::NewFolder)
}

const ACCOUNTS: &str = "/settings/accounts";
const ACCOUNT: &str = "/settings/accounts?account=";

pub(crate) fn opens_account(address: &str) -> bool {
    address == ACCOUNTS
        || address.strip_prefix(ACCOUNT).is_some_and(|key| {
            !key.is_empty()
                && key
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'/' | b'_' | b'-'))
        })
}

/// Keep each relayed answer on its own question. Other groups share either
/// Waiting on you or Inbox, even if their issues differ.
pub fn destination(one: &MacNotice) -> String {
    if one.kind == InboxKind::AccountLow {
        let address = format!("{ACCOUNT}{}", one.account.as_deref().unwrap_or_default());
        return if opens_account(&address) {
            address
        } else {
            ACCOUNTS.into()
        };
    }
    if one.kind == InboxKind::Reported
        && let Some(ask) = one.ask
    {
        return format!("/waiting?open=ask-{ask}");
    }
    if one.kind.waits() {
        "/waiting"
    } else {
        "/inbox"
    }
    .into()
}

/// The page where all of them are.
fn where_to(all: &[MacNotice]) -> String {
    if let Some(one) = all.first()
        && one.kind == InboxKind::Reported
    {
        return destination(one);
    }
    let first = all.first().and_then(id);
    match first {
        Some(first) if all.iter().all(|one| id(one) == Some(first)) => format!("/issue/{first}"),
        _ => all
            .first()
            .map(destination)
            .unwrap_or_else(|| "/inbox".into()),
    }
}

/// Makes a line of what somebody else wrote: with nothing in it that can't be seen, that breaks
/// the line or that turns the writing, and at most so many characters long.
pub fn clean(text: &str, longest: usize) -> String {
    let seen = hidden_in(text)
        .into_iter()
        .filter_map(|(c, why)| match why {
            Some(Hidden::Control) => Some(' '),
            None if matches!(c, '\u{2028}' | '\u{2029}') => Some(' '),
            None if !is_hidden(c) => Some(c),
            _ => None,
        });
    let seen = shorter(&seen.collect::<String>(), longest);
    // What was left out may have put two joiners side by side. Then all of them go.
    if is_readable_line(&seen) {
        seen
    } else {
        shorter(&as_seen(&seen), longest)
    }
}

/// Cuts at the last space, if there is one among the last letters. Some signs are made of several
/// characters, such as a family or a flag, and half of one is another sign.
fn shorter(text: &str, longest: usize) -> String {
    let letters: Vec<char> = text
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .collect();
    if letters.len() <= longest {
        return letters.into_iter().collect();
    }
    let most = longest.saturating_sub(1);
    // The one behind them may be the space.
    let near = most.saturating_sub(NEAR)..=most;
    let space = near.rev().find(|&at| letters[at] == ' ');
    let begins: String = letters[..space.unwrap_or(most)].iter().collect();
    format!("{}…", begins.trim_end())
}

#[cfg(test)]
#[path = "words_tests.rs"]
pub mod words_tests;
