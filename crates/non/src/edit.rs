//! `non edit`: what an agent says an issue should be, made into one step for the server.
//!
//! Each change says what was there before. For the title and the description that is what
//! the agent has read, by its number, and never only what is there now: otherwise it would
//! write over words that it doesn't know of.

use std::path::Path;

use nonlinear_wire::{Change, Field, IssueView, Op, Show, name_key, plain, quoted, quoted_from};
use serde_json::{Value, json};

use crate::args::{Clear, Command, Edits, ForTheOwner};
use crate::client::{ClientError, WAIT};
use crate::commands::Ready;
use crate::ending::{Done, Failed};
use crate::words::failed;

/// The number of a title and a description. It is beside the text of an issue, which shows
/// it, so that both always mean the same number.
pub(crate) use nonlinear_wire::number_of;

impl Ready {
    pub(crate) fn edit(
        &mut self,
        command: &Command,
        id: &str,
        edits: &Edits,
    ) -> Result<Done, Failed> {
        makes_sense(edits)?;
        let issue = self.look_up(id)?;
        let changes = match changes(&issue, edits, &self.show) {
            Ok(changes) => changes,
            Err(refused) => {
                // Whoever may not change it at all hears that, and not which number to give.
                let nothing = Op::EditIssue {
                    outside: false,
                    id: issue.id.clone(),
                    changes: Vec::new(),
                    blocked_by: Vec::new(),
                    related: Vec::new(),
                    not_related: Vec::new(),
                    duplicate: Vec::new(),
                    not_duplicate: Vec::new(),
                    not_blocked_by: Vec::new(),
                };
                // No answer is no reason to say anything else.
                let asked = self
                    .client
                    .call_with_notice(&self.place, nothing, WAIT, false);
                let no = asked.err().and_then(ClientError::refusal);
                return Err(no.map_or(refused, |no| failed(no, command)));
            }
        };
        let op = Op::EditIssue {
            outside: edits.outside,
            id: issue.id.clone(),
            changes,
            blocked_by: edits.blocked_by.clone(),
            not_blocked_by: edits.no_blocked_by.clone(),
            related: edits.related.clone(),
            not_related: edits.no_related.clone(),
            duplicate: edits.duplicate.clone(),
            not_duplicate: edits.no_duplicate.clone(),
        };
        let done = self.change(command, op, |show, events: Vec<i64>| {
            let id = &issue.id;
            if events.is_empty() {
                format!("{id} already has those values. Nothing changed.")
            } else {
                format!("Updated {id}. View it with {} view {id}", show.non)
            }
        });
        done.map_err(|mut failed| {
            failed.hint = failed.hint.take().or_else(|| to_leave_it_empty(&failed));
            // Somebody was quicker, in the moment since it was looked up.
            let of_a_text = [json!(Field::Title), json!(Field::Description)];
            if !failed.nothing_done || !of_a_text.contains(&failed.detail["field"]) {
                return failed;
            }
            if let Ok(now) = self.look_up(id) {
                let mut changed = other_texts(&now, &self.show);
                changed.notice = failed.notice;
                return changed;
            }
            failed
        })
    }

    /// Reads the issue. That changes nothing, and if it fails, that is what is said.
    fn look_up(&mut self, id: &str) -> Result<IssueView, Failed> {
        let look = Command::View { id: id.into() };
        self.before(&look, Op::View { id: id.into() })
    }
}

/// Refuses a file that is still only a path. `input::fill` reads it, but not for whoever
/// asks in another way than with a command that is typed.
pub(crate) fn was_read(description_file: Option<&Path>) -> Result<(), Failed> {
    if description_file.is_none() {
        return Ok(());
    }
    Err(Failed::new(
        "Couldn't read the description file. Nothing changed. Pass the text with --desc.",
    ))
}

/// Refuses what can't be meant, before anybody is asked.
fn makes_sense(edits: &Edits) -> Result<(), Failed> {
    let Edits {
        outside,
        title,
        desc,
        description_file,
        seen,
        priority,
        labels,
        no_labels,
        start,
        due,
        estimate,
        area,
        project,
        milestone,
        parent,
        blocked_by,
        no_blocked_by,
        related,
        no_related,
        duplicate,
        no_duplicate,
        touches,
        no_touches,
        clear,
        owners,
    } = edits;
    was_read(description_file.as_deref())?;
    let has_text = title.is_some() || desc.is_some();
    if *outside && !has_text {
        return Err(Failed::new(
            "Use --outside with --title, --desc or --description-file. Nothing was changed.",
        ));
    }
    let lists = [
        labels,
        no_labels,
        blocked_by,
        no_blocked_by,
        related,
        no_related,
        duplicate,
        no_duplicate,
        touches,
    ];
    let says_something = has_text
        || priority.is_some()
        || start.is_some()
        || due.is_some()
        || estimate.is_some()
        || area.is_some()
        || project.is_some()
        || milestone.is_some()
        || parent.is_some()
        || lists.into_iter().any(|list| !list.is_empty())
        || !no_touches.is_empty()
        || !clear.is_empty()
        || !for_the_owner(owners).is_empty();
    if !says_something {
        let why = if seen.is_some() {
            "Use --seen with --title, --desc or --description-file."
        } else {
            "Specify what to change."
        };
        return Err(Failed::new(format!(
            "{why} Nothing was done. What can be changed, with an example: non edit --help"
        )));
    }
    let set_and_cleared = [
        (Clear::Area, area.is_some(), "area"),
        (Clear::Start, start.is_some(), "start"),
        (Clear::Due, due.is_some(), "due"),
        (Clear::Estimate, estimate.is_some(), "estimate"),
        (Clear::Parent, parent.is_some(), "parent"),
        (Clear::Project, project.is_some(), "project"),
        (Clear::Milestone, milestone.is_some(), "milestone"),
    ];
    for (what, is_set, name) in set_and_cleared {
        if is_set && clear.contains(&what) {
            return Err(twice(&format!("--{name}"), &format!("--clear {name}"), "."));
        }
    }
    let pairs: [(_, _, _, Same); 5] = [
        ("label", labels, no_labels, same_name),
        ("blocked-by", blocked_by, no_blocked_by, same_name),
        ("related", related, no_related, same_name),
        ("duplicate", duplicate, no_duplicate, same_name),
        ("touches", touches, no_touches, same_path),
    ];
    for (name, on, off, same) in pairs {
        let is_off = |one: &&String| off.iter().any(|other| same(other, one));
        if let Some(both) = on.iter().find(is_off) {
            let below = format!(" for this value:\n{}", quoted("", both));
            return Err(twice(&format!("--{name}"), &format!("--no-{name}"), &below));
        }
    }
    Ok(())
}

/// Whether two texts mean the same thing.
type Same = fn(&str, &str) -> bool;

fn same_name(one: &str, other: &str) -> bool {
    name_key(one) == name_key(other)
}

/// As the server compares them: `./src/` is `src`, and capitals count.
fn same_path(one: &str, other: &str) -> bool {
    plain(Path::new(one.trim())) == plain(Path::new(other.trim()))
}

fn twice(one: &str, other: &str, below: &str) -> Failed {
    Failed::new(format!(
        "{one} and {other} conflict. Nothing was done. Choose one{below}"
    ))
}

/// What only the owner changes, as far as somebody tried it. The server says so, and what
/// to do instead, so that this stands in one place.
fn for_the_owner(tried: &ForTheOwner) -> Vec<Change> {
    let ForTheOwner {
        kind,
        status,
        owner,
        done_means,
        proof,
    } = tried;
    let fields = [
        (Field::Type, kind),
        (Field::Status, status),
        (Field::Owners, owner),
        (Field::DoneMeans, done_means),
        (Field::ProofLevel, proof),
    ];
    let tried = fields.into_iter().filter(|(_, to)| to.is_some());
    let change = |(field, to)| change(field, Value::Null, json!(to));
    tried.map(change).collect()
}

fn change(field: Field, from: Value, to: Value) -> Change {
    Change { field, from, to }
}

/// Everything about the issue itself, each from what is there to what it should be.
fn changes(issue: &IssueView, edits: &Edits, show: &Show) -> Result<Vec<Change>, Failed> {
    // First, so that it is what somebody hears of who tries that.
    let mut changes = for_the_owner(&edits.owners);
    let mut say = |field, from, to: Option<Value>| {
        changes.extend(to.map(|to| change(field, from, to)));
    };
    let cleared = |what| edits.clear.contains(&what).then_some(Value::Null);

    let title = edits.title.as_ref().filter(|to| to.trim() != issue.title);
    let desc = edits.desc.as_ref().filter(|to| **to != issue.description);
    if title.is_some() || desc.is_some() {
        match edits.seen {
            None => return Err(not_said_what_was_read(&issue.id, &show.non)),
            Some(seen) if seen != number_of(&issue.title, &issue.description) => {
                return Err(other_texts(issue, show));
            }
            Some(_) => {}
        }
    }
    // Also one that is so already: then the server looks whether it still is.
    say(
        Field::Title,
        json!(issue.title),
        edits.title.as_ref().map(|to| json!(to)),
    );
    say(
        Field::Description,
        json!(issue.description),
        edits.desc.as_ref().map(|to| json!(to)),
    );
    say(
        Field::Priority,
        json!(issue.priority),
        edits.priority.map(|to| json!(to)),
    );
    say(
        Field::Area,
        json!(issue.area),
        edits
            .area
            .as_ref()
            .map(|to| json!(to))
            .or(cleared(Clear::Area)),
    );
    say(
        Field::Estimate,
        json!(issue.estimate),
        edits
            .estimate
            .map(|to| json!(to))
            .or(cleared(Clear::Estimate)),
    );
    say(
        Field::StartsOn,
        json!(issue.starts_on),
        edits
            .start
            .as_ref()
            .map(|to| json!(to))
            .or(cleared(Clear::Start)),
    );
    say(
        Field::DueOn,
        json!(issue.due_on),
        edits
            .due
            .as_ref()
            .map(|to| json!(to))
            .or(cleared(Clear::Due)),
    );
    say(
        Field::Project,
        json!(issue.project),
        edits
            .project
            .map(|to| json!(to))
            .or(cleared(Clear::Project)),
    );
    say(
        Field::Milestone,
        json!(issue.milestone.as_ref().map(|one| one.id)),
        edits
            .milestone
            .map(|to| json!(to))
            .or(cleared(Clear::Milestone)),
    );
    say(
        Field::Parent,
        json!(issue.parent),
        edits
            .parent
            .as_ref()
            .map(|to| json!(to))
            .or(cleared(Clear::Parent)),
    );
    let some = |one: &[String], other: &[String]| !one.is_empty() || !other.is_empty();
    // The server only looks at those that would come off without being named, to make room in
    // their group. So two who change different labels don't undo each other.
    say(
        Field::Labels,
        json!({ "add": issue.labels, "remove": [] }),
        some(&edits.labels, &edits.no_labels)
            .then(|| json!({ "add": edits.labels, "remove": edits.no_labels })),
    );
    say(
        Field::Touches,
        json!(issue.touches),
        some(&edits.touches, &edits.no_touches).then(|| {
            let there = issue.touches.iter().chain(&edits.touches);
            let goes = |path: &&String| edits.no_touches.iter().any(|no| same_path(no, path));
            let stays: Vec<&String> = there.filter(|path| !goes(path)).collect();
            json!(stays)
        }),
    );
    Ok(changes)
}

/// The server says that a value can be `null`, which nobody can type here.
fn to_leave_it_empty(failed: &Failed) -> Option<String> {
    let fields = [
        (Field::StartsOn, "start"),
        (Field::DueOn, "due"),
        (Field::Estimate, "estimate"),
        (Field::Project, "project"),
        (Field::Milestone, "milestone"),
    ];
    let (_, name) = fields
        .into_iter()
        .find(|(field, _)| failed.detail["invalid_field"] == json!(field))?;
    Some(format!("To leave it empty: --clear {name}"))
}

fn not_said_what_was_read(id: &str, non: &str) -> Failed {
    Failed::new(format!(
        "Others can change the title or description of {id}. Nothing changed. Run {non} view {id}, \
         read both and pass their number with --seen."
    ))
}

/// The refusal for somebody who hasn't read what is there now. It has all of it, so that
/// they can go on from there.
fn other_texts(issue: &IssueView, show: &Show) -> Failed {
    let IssueView {
        id,
        title,
        description,
        outside,
        ..
    } = issue;
    let seen = number_of(title, description);
    let description_now = if description.trim().is_empty() {
        "It has no description.".into()
    } else {
        format!("The description:\n{}", show.description(issue))
    };
    Failed {
        message: format!(
            "The title or description of {id} changed since you read it. Your edits weren't \
             applied. The current number is {seen}.\nThe title:\n{}\n{description_now}\nApply your \
             edits to the current text and retry with --seen {seen}",
            quoted_from(title, *outside)
        ),
        detail: json!({ "what": id, "title": title, "description": description, "seen": seen,
            "created_by": issue.created_by, "described_by": issue.described_by, "outside": outside }),
        ..Failed::default()
    }
}

#[cfg(test)]
#[path = "edit_tests.rs"]
mod edit_tests;
