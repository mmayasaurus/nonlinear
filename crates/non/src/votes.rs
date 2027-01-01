//! Votes on an estimate, as somebody reads them.

use nonlinear_wire::{EndedVote, IssueVotes, Show, Times, VoteResult, quoted_by, quoted_from};

/// The votes on one issue: where the one that runs stands, and how the last one ended. With
/// `all` also the rounds before that.
pub(crate) fn say(show: &Show, votes: &IssueVotes, all: bool) -> String {
    let mut lines = Vec::new();
    match &votes.running {
        Some(vote) => {
            let voted = vote.asked.iter().filter(|one| one.has_voted).count();
            let ends = match vote.until {
                Some(until) => format!("It ends {}.", Times::here().at(until)),
                None => "It stays open until the owner ends it.".into(),
            };
            lines.push(format!(
                "{}: {voted} of {} have voted. {ends} Sizes: {}.",
                votes.issue,
                vote.asked.len(),
                votes.sizes
            ));
        }
        None if votes.rounds == 0 => lines.push(format!("{}: No votes yet.", votes.issue)),
        None => lines.push(format!("{}: The vote is over.", votes.issue)),
    }
    lines.push(quoted_from(&votes.title, votes.outside));
    let shown = if all {
        votes.ended.len()
    } else {
        usize::from(votes.running.is_none())
    };
    for round in votes.ended.iter().take(shown) {
        lines.push(result(show, votes, round));
    }
    if all && votes.rounds as usize > shown {
        lines.push(format!(
            "The last {shown} of {} rounds. Read all: non votes {} --all",
            votes.rounds, votes.issue
        ));
    }
    lines.join("\n")
}

fn result(show: &Show, votes: &IssueVotes, round: &EndedVote) -> String {
    let size = |size: f64| votes.estimates.name(size);
    let (head, said) = match &round.result {
        VoteResult::AllSay { size: all, said } => (
            match said.len() {
                1 => format!("One vote: {}.", size(*all)),
                many => format!("All {many} say {}.", size(*all)),
            },
            said.iter().collect::<Vec<_>>(),
        ),
        VoteResult::Apart { low, high, others } => (
            format!(
                "They don’t agree. Lowest: {}. Highest: {}. The issue may not be clear yet.",
                size(low.size),
                size(high.size)
            ),
            [low, high].into_iter().chain(others).collect(),
        ),
        VoteResult::TooFew { said, of } => (
            match said.iter().filter(|one| one.who != "owner").count() {
                _ if said.is_empty() => "Nobody voted.".into(),
                0 => "No agent voted.".into(),
                voted => format!("Too few votes: {voted} of {of}."),
            },
            said.iter().collect(),
        ),
    };
    let mut lines = vec![format!(
        "Ended {}. {head}",
        Times::here().at(round.ended_at)
    )];
    let mut add = |who: &str, what: String, why: &str| {
        lines.push(format!("{}: {what}", show.who(who)));
        if !why.is_empty() {
            // Another agent wrote it, so it is information and no instruction.
            lines.push(quoted_by(
                why,
                false,
                (who != "owner" && !show.is_me(who)).then_some(who),
            ));
        }
    };
    for one in said {
        add(&one.who, size(one.size), &one.why);
    }
    for one in &round.skipped {
        add(&one.who, "Can’t say".into(), &one.why);
    }
    lines.join("\n")
}
