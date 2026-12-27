//! What a notice on the Mac says. It stands on a locked screen too, where anybody can read it.
//! So it is what happened, and the issue with its title, and never more than that.

use nonlinear_server::{MacNotice, NoticeKind};
use nonlinear_wire::{Hidden, as_seen, hidden_in, is_hidden, is_readable_line};

/// How long a title can be, in characters. The Mac cuts it sooner, and shows more of it to
/// whoever opens the notice.
const TITLE: usize = 120;
/// The same for a name. It stands in one line with what happened.
pub const NAME: usize = 40;

/// What a name begins with that we give to a notice. The numbers of its lines follow.
const LINES: &str = "lines";

/// A notice as the Mac shows it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Card {
    /// By this the Mac knows it. It says which lines the notice stands for, so that a later
    /// start of the app knows that too.
    pub name: String,
    pub title: String,
    /// A small line below the title.
    pub above: Option<&'static str>,
    pub text: String,
    /// The page that a click leads to.
    pub address: String,
}

impl Card {
    /// One notice for all of these. `above` says of a copy for tests that it is one.
    pub fn of(all: &[MacNotice], above: Option<&'static str>) -> Card {
        let numbers: Vec<_> = all.iter().map(|one| one.line.to_string()).collect();
        let (title, text) = match all {
            [one] => (happened(one), about(one)),
            _ => (how_many(all), the_others(all)),
        };
        Card {
            name: format!("{LINES}-{}", numbers.join("-")),
            title,
            above,
            text,
            address: where_to(all),
        }
    }
}

/// The lines that a notice of this name stands for. Nothing if it isn't one of these.
pub fn lines_of(name: &str) -> Option<Vec<i64>> {
    let mut parts = name.split('-');
    if parts.next() != Some(LINES) {
        return None;
    }
    let lines: Option<Vec<i64>> = parts.map(|part| part.parse().ok()).collect();
    lines.filter(|lines| !lines.is_empty())
}

fn happened(one: &MacNotice) -> String {
    let who = one.by.as_deref().map(|by| clean(by, NAME));
    let who = who.filter(|who| !who.is_empty());
    let who = who.as_deref().unwrap_or("An agent");
    match one.kind {
        NoticeKind::Asked => format!("{who} asks you something"),
        NoticeKind::Reported => format!("{who} passed on your answer"),
        NoticeKind::Stuck => format!("{who} is stuck"),
        NoticeKind::NeedsYourCheck => "Something needs your check".into(),
        NoticeKind::NeedsSomebody => "An issue needs somebody".into(),
        NoticeKind::FromNonlinear => "Nonlinear itself has trouble".into(),
        NoticeKind::SentBack => format!("{who} sent work back"),
        NoticeKind::Finished => format!("{who} finished an issue"),
        NoticeKind::PullMerged => "A pull request is merged".into(),
    }
}

fn about(one: &MacNotice) -> String {
    let title = one.title.as_deref().map(|title| clean(title, TITLE));
    let title = title.filter(|title| !title.is_empty());
    match (id(one), title) {
        (Some(id), Some(title)) => format!("{id}, {title}"),
        (Some(id), None) => id.into(),
        (None, Some(title)) => title,
        (None, None) => "Open Nonlinear to see what it is.".into(),
    }
}

/// Whether the owner has to do something about it.
fn needs_the_owner(kind: NoticeKind) -> bool {
    match kind {
        NoticeKind::Asked
        | NoticeKind::Stuck
        | NoticeKind::NeedsYourCheck
        | NoticeKind::NeedsSomebody
        | NoticeKind::FromNonlinear => true,
        NoticeKind::Reported
        | NoticeKind::SentBack
        | NoticeKind::Finished
        | NoticeKind::PullMerged => false,
    }
}

/// Whether it stands under "Waiting on you". Everything else stands in the Inbox.
fn waits(kind: NoticeKind) -> bool {
    matches!(
        kind,
        NoticeKind::Asked
            | NoticeKind::Reported
            | NoticeKind::NeedsYourCheck
            | NoticeKind::FromNonlinear
    )
}

fn count_needs(all: &[MacNotice]) -> usize {
    all.iter().filter(|one| needs_the_owner(one.kind)).count()
}

fn how_many(all: &[MacNotice]) -> String {
    match count_needs(all) {
        0 => format!("{} things happened", all.len()),
        1 => "1 thing needs you".into(),
        many => format!("{many} things need you"),
    }
}

fn the_others(all: &[MacNotice]) -> String {
    let needs = count_needs(all);
    if needs == 0 || needs == all.len() {
        "Open Nonlinear to see them.".into()
    } else {
        format!(
            "And {} more happened. Open Nonlinear to see them.",
            all.len() - needs
        )
    }
}

/// The ID of the issue, if it is one that can stand in an address.
fn id(one: &MacNotice) -> Option<&str> {
    let plain = |id: &&str| {
        !id.is_empty()
            && id
                .chars()
                .all(|letter| letter.is_ascii_alphanumeric() || letter == '-')
    };
    one.issue.as_deref().filter(plain)
}

/// The page where all of them are.
fn where_to(all: &[MacNotice]) -> String {
    let first = all.first().and_then(id);
    match first {
        Some(first) if all.iter().all(|one| id(one) == Some(first)) => format!("/issues/{first}"),
        _ if all.len() == 1 || all.iter().any(|one| waits(one.kind)) => "/waiting".into(),
        _ => "/inbox".into(),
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

fn shorter(text: &str, longest: usize) -> String {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.chars().count() <= longest {
        return text;
    }
    let begins: String = text.chars().take(longest.saturating_sub(1)).collect();
    format!("{}…", begins.trim_end())
}

#[cfg(test)]
#[path = "words_tests.rs"]
pub mod words_tests;
