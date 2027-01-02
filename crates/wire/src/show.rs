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
    AskView, AttachmentView, BRANCH_NAME, Checked, ClaimView, CommentView, FILES, FileView,
    FindHit, FindWhy, GoneFile, Handoff, Hit, IssueView, LET_GO, MapLine, Ms, NextItem, NextKind,
    PageLine, PageMap, ProjectLine, ProjectPlan, by_an_agent, lines_by_agents, name_key, number_of,
    quoted_by, quoted_choice, quoted_from,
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
    /// The reader used a tool of `non mcp`, and typed nothing.
    pub by_a_tool: bool,
    /// How this reader starts a command, including a name given on the command line.
    pub non: String,
}

/// Several blocks with an empty line between them.
fn apart(blocks: Vec<String>) -> String {
    blocks.join("\n\n")
}

/// The first IDs of a list, and how many more there are.
fn some_of(issues: &[String]) -> String {
    const FEW: usize = 10;
    let first = issues[..issues.len().min(FEW)].join(", ");
    match issues.len().saturating_sub(FEW) {
        0 => first,
        more => format!("{first} and {more} more"),
    }
}

/// Somebody's text under a label of ours.
fn field(label: &str, text: &str, outside: bool) -> String {
    format!("{label}:\n{}", quoted_from(text, outside))
}

pub fn counted(count: usize, what: &str) -> String {
    let s = if count == 1 { "" } else { "s" };
    format!("{count} {what}{s}")
}

/// What stands where something is missing that an agent may not see. `more`: something else stands before it.
pub fn not_seen(count: usize, more: bool) -> String {
    format!(
        "{count} {}that you can't see",
        if more { "more " } else { "" }
    )
}

/// A size as the Finder counts it, to one decimal at most.
pub fn size(bytes: u64) -> String {
    in_units(bytes, false)
}

/// Free space and limits must never promise more bytes than fit.
pub fn size_down(bytes: u64) -> String {
    in_units(bytes, true)
}

fn in_units(bytes: u64, round_down: bool) -> String {
    if bytes < 1000 {
        return counted(usize::try_from(bytes).unwrap_or(usize::MAX), "byte");
    }
    // Even the largest number of bytes fits when multiplied by ten here.
    let tenths = |unit: u128| {
        let extra = if round_down { 0 } else { unit / 2 };
        (u128::from(bytes) * 10 + extra) / unit
    };
    let mut unit = 1000;
    let mut name = "KB";
    for larger in ["MB", "GB", "TB"] {
        // What rounds to 1000 is one of the next unit up.
        if tenths(unit) < 10_000 {
            break;
        }
        unit *= 1000;
        name = larger;
    }
    let (whole, tenth) = (tenths(unit) / 10, tenths(unit) % 10);
    if tenth == 0 {
        format!("{whole} {name}")
    } else {
        format!("{whole}.{tenth} {name}")
    }
}

impl FindWhy {
    pub fn sentence(self) -> &'static str {
        match self {
            Self::Words => "The same words.",
            Self::SomeWords => "Some of the words.",
            Self::Meaning => "Means nearly the same.",
            Self::Both => "The same words and nearly the same meaning.",
        }
    }
}

impl PageLine {
    /// Resolve a title only within the reader's own list.
    pub fn named<'a>(
        title: &str,
        pages: impl Iterator<Item = &'a Self>,
        non: &str,
    ) -> Result<i64, String> {
        let key = name_key(title);
        let mut matching = pages.filter(|p| name_key(&p.name) == key);
        let page = matching
            .next()
            .ok_or_else(|| format!("Page not found. Run {non} pages and use the page number."))?;
        if matching.next().is_some() {
            return Err(format!(
                "Several pages have that title. Run {non} pages and use the page number."
            ));
        }
        Ok(page.id)
    }
}

impl PageMap {
    pub fn rest(omitted: u32) -> String {
        match omitted {
            0 => String::new(),
            1 => "1 more page. Run non map --all to see it.".into(),
            n => format!("{n} more pages. Run non map --all to see them."),
        }
    }
}

impl Show {
    pub fn new(me: Option<&str>) -> Show {
        Show {
            times: Times::here(),
            me: me.map(name_key),
            pasted: false,
            by_a_tool: false,
            non: "non".into(),
        }
    }

    /// For somebody who copies an issue at this time, in this Mac's time zone, to paste it
    /// somewhere.
    pub fn to_paste_at(now: Ms) -> Show {
        Show {
            times: Times::new(now, TimeZone::system()),
            me: None,
            pasted: true,
            by_a_tool: false,
            non: "non".into(),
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

    pub fn is_me(&self, name: &str) -> bool {
        self.me.as_ref() == Some(&name_key(name))
    }

    /// Whoever did something, inside a sentence.
    pub fn who(&self, name: &str) -> String {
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

    /// An author, if that is another agent than the one that reads.
    pub fn another<'n>(&self, name: &'n str) -> Option<&'n str> {
        let is_agent = name != "owner" && name != "system";
        (is_agent && !self.is_me(name)).then_some(name)
    }

    /// Somebody's text under a label of ours, marked if another agent wrote it.
    fn said(&self, label: &str, text: &str, outside: bool, by: &str) -> String {
        format!("{label}:\n{}", quoted_by(text, outside, self.another(by)))
    }

    fn author(&self, name: &str, person: bool, at: i64) -> String {
        if person {
            format!("by {name}, {}", self.at(at))
        } else {
            self.by(name, at)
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
                    " A question{} was answered. Read the answer with {} view {}",
                    item.asked_by
                        .as_ref()
                        .map(|name| format!(" {} asked", self.who(name)))
                        .unwrap_or_default(),
                    self.non,
                    issue.id
                ),
                NextKind::Check => " Work is finished. A claim now reserves the review.".into(),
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
                    "{} is in progress and affects the same files",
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
            let health = match project.health {
                Some(health) => format!(", {}", health.called().to_lowercase()),
                None => String::new(),
            };
            let label = format!(
                "Project {} · {} · {}{health} · {}",
                project.id,
                project.team,
                project.state,
                counted(open, "open issue")
            );
            field(&label, &project.name, project.outside)
        };
        apart(projects.iter().map(one).collect())
    }

    /// A project with its milestones, what it depends on and its latest update.
    pub fn project_plan(&self, plan: &ProjectPlan) -> String {
        let one = &plan.planned;
        let project = &one.project;
        let named = |id: &i64| {
            let other = plan.others.iter().find(|other| other.project.id == *id);
            other.map(|other| {
                format!(
                    "{} (project {id}, {})",
                    other.project.name, other.project.state
                )
            })
        };
        let mut lines = vec![format!(
            "Project {} · {} · {} · Issues: {} of {} done, {} in progress:\n{}",
            project.id,
            project.team,
            project.state,
            one.done,
            one.all,
            one.begun,
            quoted_from(&project.name, one.outside)
        )];
        if !project.goal.trim().is_empty() {
            lines.push(field("Goal", &project.goal, one.outside));
        }
        if let Some(lead) = &project.lead {
            lines.push(format!("Lead: {}", self.who(lead)));
        }
        let days = [("Starts", &project.starts_on), ("Ends", &project.due_on)];
        for (label, day) in days {
            if let Some(day) = day {
                lines.push(format!("{label}: {day}"));
            }
        }
        let mut waits: Vec<String> = one.waits_for.iter().filter_map(named).collect();
        if one.waits_for_unseen > 0 {
            waits.push(not_seen(one.waits_for_unseen as usize, !waits.is_empty()));
        }
        if !waits.is_empty() {
            let outside = plan
                .others
                .iter()
                .any(|other| other.outside && one.waits_for.contains(&other.project.id));
            lines.push(field("Depends on", &waits.join("\n"), outside));
        }
        let mut blocks = vec![lines.join("\n")];
        let current = one.milestones.iter().find(|m| m.all == 0 || m.done < m.all);
        for milestone in &one.milestones {
            let now = match current {
                Some(current) if current.id == milestone.id => ", current",
                _ => "",
            };
            let due = match &milestone.due_on {
                Some(day) => format!(", due by {day}"),
                None => String::new(),
            };
            let label = format!(
                "Milestone {}{now} · Issues: {} of {} done{due}",
                milestone.id, milestone.done, milestone.all
            );
            let mut text = milestone.name.clone();
            if !milestone.note.is_empty() {
                text = format!("{text}\n{}", milestone.note);
            }
            blocks.push(field(&label, &text, false));
        }
        if plan.updates.updates.is_empty() {
            let none = if one.said.is_none() {
                "No updates yet."
            } else {
                "No earlier updates."
            };
            blocks.push(none.into());
        }
        for update in &plan.updates.updates {
            let edited = if update.previous.is_empty() {
                ""
            } else {
                " · Edited"
            };
            // Only its author can correct it from here.
            let correct = if self.is_me(&update.drafted_by) {
                format!(" · To correct it, use `--correct {}`", update.revision)
            } else {
                String::new()
            };
            blocks.push(format!(
                "Update {}{edited}: {}, by {}, {}{correct}\n{}",
                update.id,
                update.health.called(),
                self.who(&update.drafted_by),
                self.at(update.at),
                quoted_from(&update.text, false)
            ));
            for earlier in &update.previous {
                blocks.push(field(
                    &format!("Earlier version · {}", earlier.health.called()),
                    &earlier.text,
                    false,
                ));
            }
            let more = (update.versions as usize).saturating_sub(update.previous.len());
            if more > 0 {
                blocks.push(format!(
                    "The owner can see {} on the project’s Updates tab.",
                    counted(more, "older version")
                ));
            }
        }
        if !plan.updates.updates.is_empty() {
            blocks.push("The owner can edit every update on the project’s Updates tab.".into());
        }
        if plan.updates.more
            && let Some(last) = plan.updates.updates.last()
        {
            blocks.push(format!("For earlier updates, use `--before {}`", last.id));
        }
        blocks.push("Set `--health` to `on-track`, `at-risk`, or `off-track`.".into());
        let facts = &plan.since;
        let since = if one.said.is_none() {
            "the project began"
        } else {
            "the latest update"
        };
        let mut counts = Vec::new();
        for (what, issues) in [
            ("Done", &facts.done),
            ("Added", &facts.added),
            ("Canceled", &facts.canceled),
            ("Sent back", &facts.sent_back),
            ("Stuck now", &facts.stuck),
            ("Waiting for the owner now", &facts.waits_for_owner),
        ] {
            if !issues.is_empty() {
                counts.push(format!("{what}: {} ({})", issues.len(), some_of(issues)));
            }
        }
        if facts.unseen > 0 {
            let more = not_seen(facts.unseen as usize, !counts.is_empty());
            counts.push(format!("Issues: {more}"));
        }
        blocks.push(if counts.is_empty() {
            format!("No issues to report since {since}.")
        } else {
            format!("Counted since {since}:\n{}", counts.join("\n"))
        });
        if let Some(draft) = &plan.draft {
            blocks.push(format!(
                "Draft by {} for the owner to review: {} · To revise this draft, use `--over {}`\n{}",
                self.who(&draft.drafted_by),
                draft.health.called(),
                draft.id,
                quoted_from(&draft.text, false)
            ));
        }
        apart(blocks)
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
        let status = if issue.status_outside {
            crate::status_word(&issue.status_kind)
        } else {
            &issue.status
        };
        let mut line = format!("{}: {status}.{priority}", issue.id);
        if let Some(number) = issue.cycle_number {
            line.push_str(&format!(" Cycle {number}."));
        }
        if let Some(size) = &issue.size {
            line.push_str(&format!(" Estimate {size}."));
        }
        if let Some((voted, of)) = issue.voted {
            let agents = if of == 1 { "agent has" } else { "agents have" };
            line.push_str(&format!(
                " Vote on the estimate: {voted} of {of} {agents} responded."
            ));
        }
        let finished = issue.finished_at.is_some();
        match &issue.claim {
            Some(claim) => line.push_str(&format!(" {}", self.claim(claim))),
            None if finished => {}
            None => line.push_str(" Unclaimed."),
        }
        if let (None, false, Some(next)) = (&issue.claim, finished, &issue.next_for) {
            let who = self.who(&next.crew);
            line.push_str(&format!(" The owner reserved it for {who}."));
        }
        if issue.claim.is_none() && issue.owners.iter().any(|owner| self.is_me(owner)) {
            line.push_str(" You own it.");
        }
        if !issue.blocked_by.is_empty() && !finished {
            line.push_str(&format!(
                " Blocked until all listed issues are finished: {}.",
                issue.blocked_by.join(", ")
            ));
        }
        if issue.waiting {
            line.push_str(" Waiting for the owner to answer a question.");
        }
        if issue.stuck.is_some() {
            line.push_str(" It is stuck.");
        }
        if issue.needs_owner {
            line.push_str(" This issue is in review and has no active claim.");
        }
        if issue.status_outside {
            line.push('\n');
            line.push_str(&field("Status", &issue.status, true));
        }
        line
    }

    fn claim(&self, claim: &ClaimView) -> String {
        let (since, heard) = (self.at(claim.since), self.at(claim.last_heard));
        let check = claim.kind == "check";
        let mut line = if self.is_me(&claim.crew) {
            let what = if check {
                "held the review claim"
            } else {
                "held the claim"
            };
            format!("You've {what} since {since}.")
        } else {
            let what = if check {
                "held the review claim"
            } else {
                "held the claim"
            };
            let who = self.who(&claim.crew);
            format!("{who} has {what} since {since}. Last heard from {heard}.")
        };
        if claim.running_quiet {
            line.push_str(
                " The program is running, but there's been no other activity for a long \
                           time.",
            );
        }
        line
    }

    // ---- One issue ----

    pub fn description(&self, issue: &IssueView) -> String {
        let by = issue.described_by.as_ref().unwrap_or(&issue.created_by);
        quoted_by(&issue.description, issue.outside, self.another(by))
    }

    pub fn view(&self, issue: &IssueView) -> String {
        let id = &issue.id;
        let mut parts = vec![self.top(issue)];
        if !issue.description.trim().is_empty() {
            parts.push(format!("## Description\n{}", self.description(issue)));
        }
        if let Some(fields) = &issue.fields {
            for filled in fields.values() {
                parts.push(self.said(&filled.name, &filled.text, issue.outside, &filled.by));
            }
        }
        parts.push(self.done_means(issue));
        if !issue.attachments.is_empty() {
            let files = issue.attachments.iter().map(|file| self.file(file));
            let files: Vec<String> = files.collect();
            let mut part = format!("## Files\n{}", files.join("\n"));
            if !self.pasted {
                part.push_str(&format!(
                    "\nTo look at one, copy it first: {} save FILE-NUMBER --to PATH",
                    self.non
                ));
            }
            parts.push(part);
        }
        parts.extend(self.questions(issue));
        let mut handoffs = issue.handoffs.iter().filter(|one| one.says_something());
        if let Some(handoff) = handoffs.next() {
            let mut part = format!("## Last handoff\n{}", self.handoff(handoff, issue.outside));
            if handoffs.next().is_some() {
                let command = format!("{} brief {id} --part handoff", self.non);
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
                    if link.status_outside {
                        let label = format!(
                            "{tie} {}, whose status is {}",
                            link.issue,
                            crate::status_word(&link.status_kind)
                        );
                        return format!(
                            "{}\n{}",
                            field(&label, &link.title, link.outside),
                            field("Status", &link.status, true)
                        );
                    }
                    let label = format!("{tie} {}, whose status is {}", link.issue, link.status);
                    field(&label, &link.title, link.outside)
                })
                .collect();
            parts.push(format!("## Other issues\n{}", links.join("\n")));
        }
        if issue.named_in_total > 0 {
            let first: Vec<_> = issue
                .named_in
                .iter()
                .take(2)
                .map(|line| line.id.as_str())
                .collect();
            let mut line = format!("Named in {}", first.join(", "));
            if issue.named_in_total > 2 {
                line.push_str(&format!(" and {} more", issue.named_in_total - 2));
            }
            parts.push(line);
        }
        if !issue.pulls.is_empty() {
            let pulls: Vec<String> = issue
                .pulls
                .iter()
                .map(|pull| {
                    let title = field(&pull.label(), &pull.title, true);
                    let branch = field("Its branch", &pull.branch, true);
                    let mut line = format!("{title}\n{branch}\nGitHub: {}", pull.url);
                    let standing = pull.standing(self.times.now);
                    if !standing.is_empty() {
                        line.push_str(&format!("\n{standing}"));
                    }
                    line
                })
                .collect();
            parts.push(format!("## Pull requests\n{}", pulls.join("\n")));
        }
        if let Some(marks) = &issue.reactions {
            for mark in marks {
                let on = mark
                    .comment
                    .map_or_else(|| "issue".to_owned(), |id| format!("comment {id}"));
                parts.push(format!("{} on {on} by {}", mark.emoji, mark.by));
            }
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
                self.author(&issue.created_by, issue.creator_is_person, issue.created_at),
                self.at(issue.updated_at)
            ),
        ];
        // An edit of the two has to say it. Whoever pastes a copy somewhere edits nothing.
        if !self.pasted {
            lines.push(format!(
                "Title and description number: {}",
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
            // Nobody can say of an unknown one whether it is an agent.
            let by = issue.stuck_by.as_deref().unwrap_or("system");
            lines.push(self.said(&label, why, false, by));
        }
        for (label, text) in [("Type", &issue.kind), ("Area", &issue.area)] {
            if let Some(text) = text {
                lines.push(field(label, text, outside));
            }
        }
        if !issue.labels.is_empty() {
            lines.push(field(
                "Labels",
                &issue.labels.join("\n"),
                issue.labels_outside.contains(&true),
            ));
        }
        if let Some(project) = issue.project {
            lines.push(format!("It belongs to project {project}."));
        }
        if let Some(milestone) = &issue.milestone {
            lines.push(field(
                &format!("Milestone {}", milestone.id),
                &milestone.name,
                false,
            ));
        }
        if let Some(start) = &issue.starts_on {
            lines.push(field("Starts", start, false));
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
            return format!("## Done means\nNo requirements listed.{who}");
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
        // Once for all of them, which have the line for outside each.
        let by = issue.done_means.iter().map(|line| {
            let by = line.written_by.as_ref().unwrap_or(&issue.created_by);
            self.another(by).filter(|_| !issue.outside)
        });
        lines.extend(lines_by_agents(by));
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
                let by = line.by.as_deref().unwrap_or("owner");
                lines.push(self.said("Proof", proof, false, by));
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
                self.author(&newest.author, newest.author_is_person, newest.at)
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
                let command = format!("{} brief {} --part decided", self.non, issue.id);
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
                "Notice {} from Nonlinear to the owner, {}",
                ask.id,
                self.at(ask.asked_at)
            ),
        };
        let asker = ask.crew.as_deref().unwrap_or("system");
        // Once for all that belongs to the question.
        let mut lines = vec![self.said(&label, &ask.question, false, asker)];
        for choice in &ask.choices {
            lines.push(quoted_choice(choice));
        }
        for (label, text) in [
            (format!("What {} would choose", self.who(asker)), &ask.pick),
            ("Why".into(), &ask.reason),
            ("What happens meanwhile".into(), &ask.meanwhile),
        ] {
            if let Some(text) = text {
                lines.push(field(&label, text, false));
            }
        }
        if let (Some(by), Some(at)) = (&ask.withdrawn_by, ask.answered_at) {
            let by = self.by(by, at);
            lines.push(format!(
                "Closed {by}, without an answer because the question was no longer needed."
            ));
            return lines.join("\n");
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
                let by = ask.reported_by.as_deref().unwrap_or("owner");
                lines.push(self.said(&label, answer, false, by));
            }
            _ if ask.reopened_at.is_some() => {
                lines.push("Question reopened. The owner disputed the reported answer.".into())
            }
            _ => {}
        }
        lines.join("\n")
    }

    fn handoff(&self, handoff: &Handoff, outside: bool) -> String {
        let mut line = format!("Left {}.", self.by(&handoff.by, handoff.at));
        if handoff.automatic {
            line.push_str(" Nonlinear wrote this when the claim ended.");
        }
        let mut lines = vec![line];
        // Once for all of it.
        lines.extend(self.another(&handoff.by).map(by_an_agent));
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
                "\nThese are the newest {NEWEST} of {count}. All of them: {} comments {}",
                self.non, issue.id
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
        let by = self.author(&comment.author, comment.author_is_person, comment.at);
        let what = match comment.kind.as_str() {
            "resolution" => "How it was resolved",
            "proof" => "Proof",
            _ => "Comment",
        };
        // `non comment --edit` and `non react --comment` ask for the number.
        let what = match (self.pasted, what) {
            (true, _) => what.to_owned(),
            (false, "Comment") => format!("Comment {}", comment.id),
            (false, _) => format!("{what} (comment {})", comment.id),
        };
        let mut label = match &comment.check_mark {
            Some(mark) => format!("{what} {by}, {mark}"),
            None => format!("{what} {by}"),
        };
        if let Some(at) = comment.edited_at {
            label.push_str(&format!(", edited {}", self.at(at)));
        }
        let mut lines = Vec::new();
        if comment.body.trim().is_empty() {
            lines.push(format!("{label}."));
        } else {
            let (body, outside) = (&comment.body, comment.outside);
            lines.push(self.said(&label, body, outside, &comment.author));
        }
        if let Some(file) = &comment.attachment {
            lines.push(self.shown_file(file));
        }
        lines.extend(comment.gone_file.as_ref().map(GoneFile::to_string));
        lines.join("\n")
    }

    // ---- Search ----

    pub fn checked(&self, state: &Checked) -> String {
        match state {
            Checked::No => "Not checked yet.".into(),
            Checked::Until(None) => "Checked.".into(),
            Checked::Until(Some(day)) => format!("Checked until {day}."),
            Checked::Due(day) => format!("Due for review since {day}."),
            Checked::ChangedSince { by } => {
                format!("Changed since the last check by {}.", self.who(by))
            }
            Checked::Wrong { words, by, .. } => format!(
                "Needs review, reported by {}.\n{}",
                self.who(by),
                quoted_by(words, false, self.another(by)),
            ),
        }
    }

    /// Credit every writer of the displayed passage, even after another save.
    pub fn excerpt(&self, text: &str, outside: bool, writers: &[String]) -> String {
        let mut lines = Vec::new();
        for name in writers {
            if outside && name.ends_with(" (from outside)") {
                lines.push(format!("Written by {name}."));
            } else if let Some(agent) = self.another(name) {
                lines.push(crate::by_an_agent(agent));
            } else {
                lines.push(format!("Written by {}.", self.who(name)));
            }
        }
        if !text.is_empty() {
            lines.push(quoted_from(text, outside));
        }
        lines.join("\n")
    }

    /// The same text is measured by the store and printed by the command.
    pub fn map_line(&self, line: &MapLine) -> String {
        let page = &line.page;
        let id = page.id;
        let state = match &page.checked {
            Checked::Wrong { .. } => "Needs review.".into(),
            other => self.checked(other),
        };
        let links = match line.links {
            1 => "1 page links here.".into(),
            n => format!("{n} pages link here."),
        };
        let more = match line.more {
            0 => String::new(),
            n => format!(" {n} more inside. See non map {id}."),
        };
        let indent = "  ".repeat(line.depth as usize);
        let words = if line.begins.is_empty() {
            let name = self.excerpt(&page.name, line.outside, &line.authors);
            format!("{name}\n(no text yet)")
        } else {
            let name = quoted_from(&page.name, line.outside);
            let begins = self.excerpt(&line.begins, line.outside, &line.authors);
            format!("{name}\n{begins}")
        };
        format!("{indent}Page {id}. {state} {links}{more}\n{words}")
    }

    pub fn page_map(&self, map: &PageMap) -> String {
        if map.lines.is_empty() && map.omitted == 0 {
            return "There are no pages to show.".into();
        }
        let mut lines: Vec<_> = map.lines.iter().map(|line| self.map_line(line)).collect();
        if map.omitted > 0 {
            lines.push(PageMap::rest(map.omitted));
        }
        lines.join("\n")
    }

    pub fn find_hit(&self, found: &FindHit) -> String {
        let mut lines = vec![self.hit(&found.hit, Some(found))];
        if !found.heading.is_empty() {
            let label = if found.hit.kind == "file" {
                "File"
            } else {
                "Under"
            };
            lines.push(field(label, &found.heading.join(" / "), found.hit.outside));
        }
        lines.push(found.why.sentence().into());
        if let Some(checked) = &found.checked {
            lines.push(self.checked(checked));
        }
        lines.join("\n")
    }

    pub fn hits(&self, hits: &[Hit]) -> String {
        apart(hits.iter().map(|hit| self.hit(hit, None)).collect())
    }

    fn hit(&self, hit: &Hit, found: Option<&FindHit>) -> String {
        let (id, by) = (
            &hit.id,
            if hit.by_person {
                hit.by.clone()
            } else {
                self.who(&hit.by)
            },
        );
        let label = match hit.kind.as_str() {
            "folder_note" => "Note in a shared folder".into(),
            "code_note" | "page_note" => {
                let number = found.map(|f| format!(" {}", f.at.id)).unwrap_or_default();
                if hit.kind == "page_note" {
                    format!("Note{number} on page {id}, by {by}. The page is called")
                } else {
                    format!("Note{number} on code for {id}, by {by}. The issue is called")
                }
            }
            "chat" => format!("Chat {id}, by {by}"),
            "page" => {
                let mut lines = format!("Page {id}:\n{}", quoted_from(&hit.title, hit.outside));
                if !hit.snippet.is_empty() || found.is_some_and(|f| !f.heading.is_empty()) {
                    lines.push_str(&format!(
                        "\n{}",
                        self.excerpt(&hit.snippet, hit.outside, &hit.authors)
                    ));
                }
                return lines;
            }
            "issue" => format!("{id}, filed by {by}"),
            "comment" => format!("A comment on {id}, by {by}. The issue is called"),
            "file" => {
                let number = hit.file.map(|number| format!(" number {number}"));
                let number = number.unwrap_or_default();
                if hit.place == "page_file" {
                    format!("File{number} on page {id}, added by {by}. The page is called")
                } else {
                    format!("File{number} on {id}, added by {by}. The issue is called")
                }
            }
            "decision" if hit.reported => format!(
                "Decision {id}, as {by} reported it. The owner hasn't confirmed it. It begins"
            ),
            "decision" => format!("Decision {id}, by {by}. It begins"),
            "rule" => format!("Rule {id}, by {by}. It begins"),
            _ => format!("Fact {id}, learned by {by}. It begins"),
        };
        // Of an issue, a comment and a file that is only the issue's title. A fact begins
        // there.
        let is_file = hit.kind == "file";
        let is_title = is_file
            || matches!(
                hit.kind.as_str(),
                "issue" | "comment" | "code_note" | "page_note"
            );
        let by = if is_title { "owner" } else { &hit.by };
        let mut lines = self.said(&label, &hit.title, hit.outside, by);
        let question = hit.kind == "decision" && hit.authors.iter().any(|author| author != &hit.by);
        if !hit.snippet.trim().is_empty() && (is_file || question || hit.snippet != hit.title) {
            let another = hit.authors.iter().find_map(|by| self.another(by));
            // The name of a file has no author's mark anywhere.
            let by = another.filter(|_| !is_file).unwrap_or("owner");
            if is_file && found.is_some_and(|f| !f.heading.is_empty()) {
                let text = quoted_from(&hit.snippet, hit.outside);
                return format!("{lines}\n{}\n{text}", crate::FROM_A_FILE);
            }
            let label = if is_file {
                "The file is called"
            } else if question && hit.authors.len() == 1 {
                "Found in the question"
            } else {
                "Found in"
            };
            let found = self.said(label, &hit.snippet, hit.outside, by);
            lines = format!("{lines}\n{found}");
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
