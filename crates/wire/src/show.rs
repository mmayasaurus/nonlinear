//! What was found, in words, as `non` prints it and as the window copies an issue. It is
//! here so that both say the same: a copy differs only in that it has every comment, and
//! neither names a command nor has the number that only a command asks for. Every piece of text that somebody wrote stands on
//! lines of its own that start with `> `, titles and names of files too, so that
//! none of it can pass for something that Nonlinear says. Only the names of crew
//! members stand in sentences, in quotation marks: the owner gave them, and they
//! are one short line.

use std::cmp::Reverse;

use jiff::tz::TimeZone;

use crate::time::Times;
use crate::{
    AskView, AttachmentView, BRANCH_NAME, ClaimView, CommentView, FILES, FileView, GoneFile,
    Handoff, Hit, IssueView, LET_GO, Ms, NextItem, NextKind, ProjectLine, name_key, number_of,
    quoted, quoted_from,
};

/// How many comments and answers `view` shows.
const NEWEST: usize = 3;

/// Knows what time it is, and who is reading.
pub struct Show {
    times: Times,
    /// The reader's name in the form that names are compared in.
    me: Option<String>,
    /// It is copied to be pasted somewhere. No command of `non` helps there, so none is
    /// named, what a command would give is all there, and what only a command asks for
    /// isn't.
    pasted: bool,
}

/// Several blocks with an empty line between them.
fn apart(blocks: Vec<String>) -> String {
    blocks.join("\n\n")
}

/// Somebody's text under a label of ours.
fn field(label: &str, text: &str, outside: bool) -> String {
    format!("{label}:\n{}", quoted_from(text, outside))
}

pub fn counted(count: usize, what: &str) -> String {
    let s = if count == 1 { "" } else { "s" };
    format!("{count} {what}{s}")
}

/// A size as a person reads it.
pub fn size(bytes: u64) -> String {
    const UNITS: [&str; 3] = ["KB", "MB", "GB"];
    if bytes < 1024 {
        return counted(usize::try_from(bytes).unwrap_or(usize::MAX), "byte");
    }
    let (mut whole, mut unit) = (bytes / 1024, 0);
    while whole >= 1024 && unit + 1 < UNITS.len() {
        whole /= 1024;
        unit += 1;
    }
    format!("{whole} {}", UNITS[unit])
}

impl Show {
    pub fn new(me: Option<&str>) -> Show {
        Show {
            times: Times::here(),
            me: me.map(name_key),
            pasted: false,
        }
    }

    /// For somebody who copies an issue at this time, in this Mac's time zone, to paste it
    /// somewhere.
    pub fn to_paste_at(now: Ms) -> Show {
        Show {
            times: Times::new(now, TimeZone::system()),
            me: None,
            pasted: true,
        }
    }

    /// A sentence of ours, and behind it the command that gives more. Whoever pastes the
    /// text has no use for the command.
    fn with_more(&self, sentence: &str, command: &str) -> String {
        if self.pasted {
            format!("{sentence}.")
        } else {
            format!("{sentence}: {command}")
        }
    }

    pub fn at(&self, ms: i64) -> String {
        self.times.at(ms)
    }

    fn is_me(&self, name: &str) -> bool {
        self.me.as_ref() == Some(&name_key(name))
    }

    /// Whoever did something, inside a sentence.
    fn who(&self, name: &str) -> String {
        if self.is_me(name) {
            "you".into()
        } else if name == "owner" {
            "the owner".into()
        } else if name == "system" {
            "Nonlinear".into()
        } else {
            format!("\"{name}\"")
        }
    }

    fn by(&self, name: &str, at: i64) -> String {
        format!("by {}, {}", self.who(name), self.at(at))
    }

    // ---- Several issues ----

    pub fn list(&self, issues: &[IssueView]) -> String {
        let one = |issue: &IssueView| {
            format!(
                "{}\n{}",
                self.state(issue),
                quoted_from(&issue.title, issue.outside)
            )
        };
        apart(issues.iter().map(one).collect())
    }

    pub fn next(&self, items: &[NextItem]) -> String {
        let one = |(number, item): (usize, &NextItem)| {
            let issue = &item.issue;
            let why = match item.why {
                NextKind::Answered => format!(
                    " A question on it was answered since. To read the answer: non view {}",
                    issue.id
                ),
                NextKind::Check => " Somebody finished it. Claiming it means checking it.".into(),
                NextKind::Work => String::new(),
            };
            let mut lines = vec![
                format!("{number}. {}{why}", self.state(issue)),
                quoted_from(&issue.title, issue.outside),
            ];
            if let Some(area) = &issue.area {
                lines.push(field("Area", area, issue.outside));
            }
            for overlap in &item.overlaps {
                let label = format!(
                    "{} is being worked on at the moment, and it changes the same files",
                    overlap.issue
                );
                lines.push(field(&label, &overlap.files.join("\n"), overlap.outside));
            }
            lines.join("\n")
        };
        apart((1..).zip(items).map(one).collect())
    }

    pub fn areas(&self, areas: &[(String, u32)]) -> String {
        let one = |(area, count): &(String, u32)| {
            let count = counted(usize::try_from(*count).unwrap_or(usize::MAX), "open issue");
            field(&format!("{count} in the area"), area, false)
        };
        apart(areas.iter().map(one).collect())
    }

    pub fn projects(&self, projects: &[ProjectLine]) -> String {
        let one = |project: &ProjectLine| {
            let open = usize::try_from(project.open).unwrap_or(usize::MAX);
            let label = format!(
                "Project {} of {}, {}, {}. It is called",
                project.id,
                project.team,
                project.state,
                counted(open, "open issue")
            );
            field(&label, &project.name, false)
        };
        apart(projects.iter().map(one).collect())
    }

    /// Where an issue stands, in one line of ours.
    fn state(&self, issue: &IssueView) -> String {
        let priority = match issue.priority {
            1 => " Urgent.",
            2 => " High priority.",
            3 => " Medium priority.",
            4 => " Low priority.",
            _ => "",
        };
        let mut line = format!("{}: {}.{priority}", issue.id, issue.status);
        let finished = issue.finished_at.is_some();
        match &issue.claim {
            Some(claim) => line.push_str(&format!(" {}", self.claim(claim))),
            None if finished => {}
            None => line.push_str(" Nobody has it."),
        }
        if issue.claim.is_none() && issue.owners.iter().any(|owner| self.is_me(owner)) {
            line.push_str(" You own it.");
        }
        if !issue.blocked_by.is_empty() && !finished {
            line.push_str(&format!(
                " It is blocked until this is finished: {}.",
                issue.blocked_by.join(", ")
            ));
        }
        if issue.waiting {
            line.push_str(" It waits for the owner's answer to a question.");
        }
        if issue.stuck.is_some() {
            line.push_str(" It is stuck.");
        }
        if issue.needs_owner {
            line.push_str(" It is in review and needs somebody to look after it.");
        }
        line
    }

    fn claim(&self, claim: &ClaimView) -> String {
        let (since, heard) = (self.at(claim.since), self.at(claim.last_heard));
        let check = claim.kind == "check";
        let mut line = if self.is_me(&claim.crew) {
            let what = if check { "have it to check" } else { "have it" };
            format!("You {what}, since {since}.")
        } else {
            let what = if check { "is checking it" } else { "has it" };
            let who = self.who(&claim.crew);
            format!("{who} {what}, since {since}, last heard from {heard}.")
        };
        if claim.running_quiet {
            line.push_str(" Its program runs, but nothing else has moved for a long time.");
        }
        line
    }

    // ---- One issue ----

    pub fn view(&self, issue: &IssueView) -> String {
        let id = &issue.id;
        let mut parts = vec![self.top(issue)];
        if !issue.description.trim().is_empty() {
            parts.push(format!(
                "## Description\n{}",
                quoted_from(&issue.description, issue.outside)
            ));
        }
        parts.push(self.done_means(issue));
        if !issue.attachments.is_empty() {
            let files = issue.attachments.iter().map(|file| self.file(file));
            let files: Vec<String> = files.collect();
            let mut part = format!("## Files\n{}", files.join("\n"));
            if !self.pasted {
                part.push_str("\nTo look at one, copy it first: non save FILE-NUMBER --to PATH");
            }
            parts.push(part);
        }
        parts.extend(self.questions(issue));
        let mut handoffs = issue.handoffs.iter().filter(|one| one.says_something());
        if let Some(handoff) = handoffs.next() {
            let mut part = format!("## Last handoff\n{}", self.handoff(handoff, issue.outside));
            if handoffs.next().is_some() {
                let command = format!("non brief {id} --part handoff");
                part.push_str(&format!(
                    "\n{}",
                    self.with_more("There are older ones too", &command)
                ));
            }
            parts.push(part);
        }
        if !issue.links.is_empty() {
            let links: Vec<String> = issue
                .links
                .iter()
                .map(|link| {
                    let tie = match link.kind.as_str() {
                        "parent" => "It is a part of",
                        "child" => "A part of it is",
                        "blocked_by" => "It is blocked by",
                        "blocks" => "It blocks",
                        "duplicate_of" => "It is a duplicate of",
                        "duplicated_by" => "A duplicate of it is",
                        _ => "It is related to",
                    };
                    let label = format!("{tie} {}, whose status is {}", link.issue, link.status);
                    field(&label, &link.title, link.outside)
                })
                .collect();
            parts.push(format!("## Other issues\n{}", links.join("\n")));
        }
        parts.push(self.newest_comments(issue));
        apart(parts)
    }

    fn top(&self, issue: &IssueView) -> String {
        let outside = issue.outside;
        let mut lines = vec![
            self.state(issue),
            quoted_from(&issue.title, outside),
            format!(
                "Filed {}. Last changed {}.",
                self.by(&issue.created_by, issue.created_at),
                self.at(issue.updated_at)
            ),
        ];
        // An edit of the two has to say it. Whoever pastes a copy somewhere edits nothing.
        if !self.pasted {
            lines.push(format!(
                "The number of its title and description: {}",
                number_of(&issue.title, &issue.description)
            ));
        }
        if let Some(at) = issue.finished_at {
            lines.push(format!("Finished {}.", self.at(at)));
        }
        if let Some(why) = &issue.stuck {
            let by = issue.stuck_by.as_deref().unwrap_or("somebody");
            let since = issue.stuck_at.map(|at| format!(", {}", self.at(at)));
            let label = format!(
                "Why it is stuck, as {} said{}",
                self.who(by),
                since.unwrap_or_default()
            );
            lines.push(field(&label, why, false));
        }
        for (label, text) in [("Type", &issue.kind), ("Area", &issue.area)] {
            if let Some(text) = text {
                lines.push(field(label, text, outside));
            }
        }
        if !issue.labels.is_empty() {
            lines.push(field("Labels", &issue.labels.join("\n"), outside));
        }
        if let Some(project) = issue.project {
            lines.push(format!("It belongs to project {project}."));
        }
        if let Some(due) = &issue.due_on {
            lines.push(field("Due", due, false));
        }
        if !issue.owners.is_empty() {
            let owners: Vec<String> = issue.owners.iter().map(|name| self.who(name)).collect();
            lines.push(format!("It is owned by {}.", owners.join(", ")));
        }
        if !issue.touches.is_empty() {
            lines.push(field(FILES, &issue.touches.join("\n"), outside));
        }
        // It is made from the title.
        lines.push(field(BRANCH_NAME, &issue.branch_name, outside));
        lines.join("\n")
    }

    fn done_means(&self, issue: &IssueView) -> String {
        let who = issue.who_checks().map(|who| format!(" {who}"));
        let who = who.unwrap_or_default();
        if issue.done_means.is_empty() {
            return format!("## Done means\nNo lines are written.{who}");
        }
        let met = issue
            .done_means
            .iter()
            .filter(|line| line.met_at.is_some())
            .count();
        let mut lines = vec![format!(
            "## Done means\n{met} of {} met.{who}",
            issue.done_means.len()
        )];
        for (number, line) in (1..).zip(&issue.done_means) {
            let file = line.attachment.is_some() || line.gone_file.is_some();
            let shown = line.proof.is_some() || file;
            let state = match (line.met_at, &line.by) {
                (Some(at), Some(by)) if !shown => {
                    format!("Met, marked without proof {}", self.by(by, at))
                }
                (Some(at), Some(by)) => format!("Met, as shown {}", self.by(by, at)),
                (Some(at), None) => format!("Met, {}", self.at(at)),
                (None, _) => "Not met".into(),
            };
            let label = format!("{number}. {state}. It says");
            lines.push(field(&label, &line.text, issue.outside));
            if let Some(proof) = &line.proof {
                lines.push(field("What shows it", proof, false));
            }
            if let Some(file) = &line.attachment {
                lines.push(self.shown_file(file));
            }
            lines.extend(line.gone_file.as_ref().map(GoneFile::to_string));
        }
        lines.join("\n")
    }

    /// A file that something mentions.
    fn shown_file(&self, file: &AttachmentView) -> String {
        let newer = if file.newest > file.version {
            format!(", and version {} is newer", file.newest)
        } else {
            String::new()
        };
        let label = format!(
            "With file number {}, version {}{newer}. It is called",
            file.id, file.version
        );
        field(&label, &file.name, file.outside)
    }

    fn file(&self, file: &FileView) -> String {
        let newest = file.versions.first().map(|newest| {
            format!(
                ", {}, version {}, added {}",
                size(newest.size),
                newest.version,
                self.by(&newest.author, newest.at)
            )
        });
        let older = match file.versions.len() {
            0 | 1 => String::new(),
            count => format!(" {} there too.", older(count - 1)),
        };
        let label = format!(
            "File number {}{}.{older} It is called",
            file.id,
            newest.unwrap_or_default()
        );
        field(&label, &file.name, file.outside)
    }

    /// The open questions, then the newest answers. A notice sends agents here to
    /// read what was answered.
    fn questions(&self, issue: &IssueView) -> Vec<String> {
        let mut parts = Vec::new();
        let (open, mut answered): (Vec<&AskView>, Vec<&AskView>) =
            issue.asks.iter().partition(|ask| ask.answered_at.is_none());
        // By the answer, or an old question that was just answered would be missing.
        answered.sort_by_key(|ask| Reverse((ask.answered_at, ask.id)));
        if !open.is_empty() {
            let open: Vec<String> = open.iter().map(|ask| self.question(ask)).collect();
            parts.push(format!("## Open questions\n{}", open.join("\n")));
        }
        if !answered.is_empty() {
            let mut part = String::from("## Answered questions, the newest answer first");
            for ask in answered.iter().take(NEWEST) {
                part.push_str(&format!("\n{}", self.question(ask)));
            }
            let more = match answered.len().saturating_sub(NEWEST) {
                0 => None,
                1 => Some("There is 1 more".into()),
                more => Some(format!("There are {more} more")),
            };
            if let Some(more) = more {
                let command = format!("non brief {} --part decided", issue.id);
                part.push_str(&format!("\n{}", self.with_more(&more, &command)));
            }
            parts.push(part);
        }
        parts
    }

    /// A question with everything that belongs to it, and its answer if it has one.
    pub fn question(&self, ask: &AskView) -> String {
        let on = match &ask.issue {
            Some(issue) => format!(" on {issue}"),
            None => String::new(),
        };
        let label = match &ask.crew {
            Some(crew) => format!(
                "Question {}{on}, asked {}",
                ask.id,
                self.by(crew, ask.asked_at)
            ),
            None => format!(
                "Notice {} from Nonlinear itself to the owner, {}",
                ask.id,
                self.at(ask.asked_at)
            ),
        };
        let mut lines = vec![field(&label, &ask.question, false)];
        for choice in &ask.choices {
            lines.push(quoted("- ", choice));
        }
        let asker = ask.crew.as_deref().unwrap_or("Nonlinear");
        for (label, text) in [
            (format!("What {} would choose", self.who(asker)), &ask.pick),
            ("Why".into(), &ask.reason),
            ("What happens meanwhile".into(), &ask.meanwhile),
        ] {
            if let Some(text) = text {
                lines.push(field(&label, text, false));
            }
        }
        match (&ask.answer, ask.answered_at) {
            (Some(answer), Some(at)) => {
                let label = match &ask.reported_by {
                    // Never as if the owner had written it here.
                    Some(by) => format!(
                        "Answered in chat, as reported {}. The owner hasn't confirmed it",
                        self.by(by, at)
                    ),
                    None => format!("Answered by the owner, {}", self.at(at)),
                };
                lines.push(field(&label, answer, false));
            }
            _ if ask.reopened_at.is_some() => lines.push(
                "It is open again: the owner says that the answer it had isn't what they said."
                    .into(),
            ),
            _ => {}
        }
        lines.join("\n")
    }

    fn handoff(&self, handoff: &Handoff, outside: bool) -> String {
        let mut line = format!("Left {}.", self.by(&handoff.by, handoff.at));
        if handoff.automatic {
            line.push_str(" Nonlinear wrote it when the claim ended.");
        }
        let mut lines = vec![line];
        let branch = handoff.branch_is();
        for (label, text) in [
            (LET_GO, handoff.reason.as_deref().unwrap_or_default()),
            ("Tried", &handoff.tried),
            ("Works", &handoff.works),
            ("Next", &handoff.next),
            (branch, handoff.branch.as_deref().unwrap_or_default()),
        ] {
            if !text.trim().is_empty() {
                // An automatic branch is named after the title.
                lines.push(field(label, text, outside && label == branch));
            }
        }
        lines.join("\n")
    }

    fn newest_comments(&self, issue: &IssueView) -> String {
        let count = issue.comments.len();
        if count == 0 {
            return "## Comments\nThere are none.".into();
        }
        // A copy has them all: nothing there leads to the rest.
        let hidden = if self.pasted {
            0
        } else {
            count.saturating_sub(NEWEST)
        };
        let mut part = String::from("## Comments");
        if hidden > 0 {
            part.push_str(&format!(
                "\nThese are the newest {NEWEST} of {count}. All of them: non comments {}",
                issue.id
            ));
        }
        for comment in &issue.comments[hidden..] {
            part.push_str(&format!("\n{}", self.comment(comment)));
        }
        part
    }

    pub fn comments(&self, comments: &[CommentView]) -> String {
        apart(comments.iter().map(|c| self.comment(c)).collect())
    }

    fn comment(&self, comment: &CommentView) -> String {
        let by = self.by(&comment.author, comment.at);
        let what = match comment.kind.as_str() {
            "resolution" => "How it was resolved",
            "proof" => "Proof",
            _ => "Comment",
        };
        let label = format!("{what} {by}");
        let mut lines = Vec::new();
        if comment.body.trim().is_empty() {
            lines.push(format!("{label}."));
        } else {
            lines.push(field(&label, &comment.body, comment.outside));
        }
        if let Some(file) = &comment.attachment {
            lines.push(self.shown_file(file));
        }
        lines.extend(comment.gone_file.as_ref().map(GoneFile::to_string));
        lines.join("\n")
    }

    // ---- Search ----

    pub fn hits(&self, hits: &[Hit]) -> String {
        apart(hits.iter().map(|hit| self.hit(hit)).collect())
    }

    fn hit(&self, hit: &Hit) -> String {
        let (id, by) = (&hit.id, self.who(&hit.by));
        let label = match hit.kind.as_str() {
            "issue" => format!("{id}, filed by {by}"),
            "comment" => format!("A comment on {id}, by {by}. The issue is called"),
            "file" => {
                let number = hit.file.map(|number| format!(" number {number}"));
                let number = number.unwrap_or_default();
                format!("File{number} on {id}, added by {by}. The issue is called")
            }
            "decision" if hit.reported => format!(
                "Decision {id}, as {by} reported it. The owner hasn't confirmed it. It begins"
            ),
            "decision" => format!("Decision {id}, by {by}. It begins"),
            "rule" => format!("Rule {id}, by {by}. It begins"),
            _ => format!("Fact {id}, learned by {by}. It begins"),
        };
        let mut lines = field(&label, &hit.title, hit.outside);
        if !hit.snippet.trim().is_empty() && hit.snippet != hit.title {
            let label = if hit.kind == "file" {
                "The file is called"
            } else {
                "Found in"
            };
            lines = format!("{lines}\n{}", field(label, &hit.snippet, hit.outside));
        }
        lines
    }
}

fn older(count: usize) -> String {
    match count {
        1 => "An older version is".into(),
        count => format!("{count} older versions are"),
    }
}

#[cfg(test)]
#[path = "show_tests.rs"]
mod show_tests;
