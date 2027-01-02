//! What each part of a brief holds. Every piece of free text is quoted line by
//! line, so that none of it can pass for a heading or for something Nonlinear
//! says.

use std::collections::HashSet;

use nonlinear_wire::{
    BRANCH_NAME, FILES, LET_GO, PinnedTo, Show, by_an_agent, lines_by_agents, lines_called,
    name_key, quoted_by, quoted_code,
};
use rusqlite::{Connection, OptionalExtension, params};

use crate::brief::{Entry, Part, Share};
use crate::brief_facts;
use crate::brief_warnings::warnings;
use crate::claims::NEEDS_CHECK;
use crate::clock::ago;
use crate::issues::{Found, OUTSIDE, quoted_from};
use crate::overlaps::overlaps;
use crate::owner_name::owner_name;
use crate::views::{Text, shown};
use crate::{Actor, CoreError, Ctx, IssueView, Ms, Overlap};

/// How many agents nearby are shown.
const NEARBY: usize = 10;
/// How many of an issue's files are named.
const FILES_NAMED: i64 = 10;
/// How many of its pull requests are. Strangers can open many that name it.
const PULLS_NAMED: usize = 5;
/// How many of its canvases are.
const CANVASES_NAMED: usize = 5;
/// How many designs on one of them are.
const DESIGNS_NAMED: usize = 5;
/// How many of the open notes on its code are, and how many lines and letters of each.
const NOTES_NAMED: i64 = 5;
const NOTE_LINES: usize = 20;
const NOTE_LETTERS: usize = 1000;
/// How many handoffs are never left out.
const HANDOFFS_WHOLE: usize = 2;
/// How many accounts of how it was resolved a checker reads.
const RESOLUTIONS: i64 = 3;

/// What the parts are made from.
pub(crate) struct About<'a> {
    pub conn: &'a Connection,
    store: &'a crate::Store,
    pub ctx: &'a Ctx,
    now: Ms,
    gap: Ms,
    pub issue: &'a Found,
    pub view: &'a IssueView,
    /// The name of the agent that reads, in the form that names are compared in.
    me: Option<String>,
}

/// The parts, in the order they are read.
pub(crate) fn parts(
    conn: &Connection,
    ctx: &Ctx,
    store: &crate::Store,
    gap: Ms,
    (issue, view): (&Found, &IssueView),
    only: Option<&str>,
    meaning: Option<&crate::find::Meaning>,
) -> Result<Vec<Part>, CoreError> {
    let me = match ctx.actor {
        Actor::Crew(_) => Some(name_key(&shown(conn, ctx.actor.author()?)?)),
        _ => None,
    };
    let now = store.now();
    let about = About {
        store,
        me,
        conn,
        ctx,
        now,
        gap,
        issue,
        view,
    };
    let overlaps = overlaps(conn, issue, ctx.actor)?;
    let part = |name, heading, empty, entries| Part {
        name,
        heading,
        empty,
        entries,
    };
    let mut parts = vec![
        part(
            "issue",
            "Issue",
            "",
            vec![Entry::whole(about.issue_itself()?)],
        ),
        part("done-means", "Done means", "", about.done_means()),
        part(
            "how",
            "How to work here",
            "No working agreement or rules are listed.",
            brief_facts::how(&about)?,
        ),
        part(
            "decided",
            "Decided",
            "No decisions apply.",
            brief_facts::decided(&about)?,
        ),
        part(
            "learned",
            "Learned",
            "No relevant facts.",
            brief_facts::learned(&about)?,
        ),
        part(
            "pages",
            "Pages",
            "No pages to show.",
            if matches!(only, None | Some("pages")) {
                about.pages(meaning)?
            } else {
                Vec::new()
            },
        ),
        part(
            "handoff",
            "Last handoff",
            "No handoff yet.",
            about.handoffs()?,
        ),
        part("related", "Related", "No linked issues.", about.related()?),
        part(
            "nearby",
            "Nearby",
            "No other agent is working nearby: nobody else in this team has claimed work with \
             the same files, in the same area or in the same project.",
            about.nearby(&overlaps)?,
        ),
        part(
            "warnings",
            "Warnings",
            "Nothing to warn about.",
            warnings(&about, &overlaps)?,
        ),
        part("said", "Room messages", "Nothing new.", about.said()?),
    ];
    if only.is_none() {
        parts.retain(|p| p.name != "pages" || !p.entries.is_empty());
    }
    Ok(parts)
}

/// Free text on quoted lines under its label, marked if it is from outside.
pub(crate) fn field(label: &str, text: &str, outside: bool) -> String {
    format!("{label}:\n{}", quoted_from(text, outside))
}

/// The same for a text that an agent may have written: one that somebody else reads.
pub(crate) fn field_by(label: &str, text: &str, outside: bool, agent: Option<&str>) -> String {
    format!("{label}:\n{}", quoted_by(text, outside, agent))
}

/// An agent's name in quotation marks, or the owner.
pub(crate) fn who(name: &str) -> String {
    if name == "owner" {
        "the owner".into()
    } else {
        format!("\"{name}\"")
    }
}

pub(crate) fn author(name: &str, person: bool) -> String {
    if person { name.to_owned() } else { who(name) }
}

/// The styles of a pick are those of its day. Without one, today's are all there is.
fn how_to_read(canvas: i64, n: u32, version: Option<u32>, is_today: bool) -> Vec<String> {
    let version = version.map_or_else(String::new, |v| format!(" --version {v}"));
    let html =
        format!("Save the design’s HTML with non canvas html {canvas} '#{n}'{version} --to FILE.");
    let look = is_today.then(|| {
        format!("For the project’s current colors and fonts, run non canvas look {canvas}.")
    });
    std::iter::once(html).chain(look).collect()
}

impl About<'_> {
    fn pages(&self, meaning: Option<&crate::find::Meaning>) -> Result<Vec<Entry>, CoreError> {
        let settings = crate::find::settings(self.conn)?;
        if settings.brief_pages == "none" {
            return Ok(Vec::new());
        }
        let limit = match settings.brief_count {
            0 => usize::MAX,
            n => n,
        };
        let show = Show::new(self.me.as_deref());
        let mut entries = Vec::new();
        let mut seen = HashSet::new();
        let links = crate::pages::linked_pages(self.conn, self.issue.id)?;
        let ids: Vec<_> = links.into_iter().map(|(_, _, id)| id).collect();
        if !ids.is_empty() {
            crate::pages::visit_pages(
                self.conn,
                self.ctx,
                self.now,
                Some(&ids),
                |page, version, body, outside, _, writers, _| {
                    if entries.len() < limit && seen.insert(page.id) {
                        let state = show.checked(&page.checked);
                        let title = quoted_from(&page.name, outside);
                        let mut text =
                            format!("Page {}. Linked to this issue. {state}\n{title}", page.id);
                        let passages = crate::find::passages(
                            crate::find::Kind::Page,
                            page.id,
                            version,
                            &page.name,
                            body,
                            settings.words,
                        );
                        if let Some(first) = passages.first() {
                            let begins = if settings.brief_text {
                                crate::search::cut(first.text.trim_end(), 320)
                            } else {
                                String::new()
                            };
                            let start = first.at.from as usize;
                            let end = start + begins.trim_end_matches('…').len();
                            let by = crate::find::sources::page_writers(
                                self.conn,
                                body,
                                writers,
                                start..end,
                                &first.heading_offsets,
                            )?;
                            if !by.is_empty() || !begins.is_empty() {
                                text.push_str(&format!(
                                    "\n{}",
                                    show.excerpt(&begins, outside, &by)
                                ));
                            }
                            if !first.heading.is_empty() {
                                let heading = field("Under", &first.heading.join(" / "), outside);
                                text.push_str(&format!("\n{heading}"));
                            }
                        }
                        entries.push(Entry::shared(Share::Page, text));
                    }
                    Ok(())
                },
            )?;
        }
        if settings.enabled && settings.brief_pages == "fit" && entries.len() < limit {
            let hits = crate::find::brief_pages(
                self.conn,
                self.ctx,
                self.store,
                &self.view.title,
                if settings.meaning { meaning } else { None },
            )?;
            for found in hits {
                if seen.insert(found.at.id) {
                    entries.push(Entry::shared(Share::Page, show.find_hit(&found)));
                    if entries.len() == limit {
                        break;
                    }
                }
            }
        }
        Ok(entries)
    }

    /// An author, if that is another agent than the one that reads. What the owner says
    /// counts, and nobody has to be told of their own words.
    pub(crate) fn another<'n>(&self, name: &'n str) -> Option<&'n str> {
        let is_agent = name != "owner" && name != "system";
        (is_agent && self.me.as_ref() != Some(&name_key(name))).then_some(name)
    }

    fn is_outside(&self, text: Text) -> bool {
        text.is_outside(self.view.outside)
    }

    fn said(&self) -> Result<Vec<Entry>, CoreError> {
        if let Actor::Crew(c) = self.ctx.actor
            && !crate::access::in_team_or_holds(self.conn, c, self.issue)?
        {
            return Ok(Vec::new());
        }
        let mut open = self.conn.prepare(
            "SELECT comment_id FROM room_names WHERE room_id IS NULL AND issue_id=?1
            AND read_at IS NULL AND who IN ('holder','comment') AND crew_id IS NULL",
        )?;
        let pending = open
            .query_map([self.issue.id], |r| r.get::<_, i64>(0))?
            .collect::<Result<std::collections::BTreeSet<_>, _>>()?;
        let since = self.view.handoffs.first().map(|h| h.at).unwrap_or_default();
        let mut recent = 0;
        let mut left = 132usize;
        let mut omitted = 0;
        let mut entries = Vec::new();
        for c in self.view.comments.iter().rev() {
            let owner = c.author == "owner" && c.at >= since && c.kind == "comment";
            if owner {
                recent += 1;
            }
            if !(owner && recent <= 2 || pending.contains(&c.id)) {
                continue;
            }
            let line = field_by(
                &format!("From {}, c{}", author(&c.author, c.author_is_person), c.id),
                &c.body,
                c.outside,
                self.another(&c.author),
            );
            let count = line.split_whitespace().count();
            if count > left || line.len() > 4000 {
                omitted += 1;
                continue;
            }
            left -= count;
            entries.push(Entry::shared(Share::Said, line));
        }
        entries.reverse();
        if omitted > 0 {
            entries.push(Entry::shared(
                Share::Said,
                format!("{omitted} more. Run non comments {}.", self.issue.name),
            ));
        }
        Ok(entries)
    }

    fn issue_itself(&self) -> Result<String, CoreError> {
        let view = self.view;
        let outside = self.is_outside(Text::Own);
        let mut lines = vec![format!("ID: {}", view.id)];
        // Without this, an agent's description reads like the owner's.
        lines.push(format!(
            "Filed by {}, {}.",
            author(&view.created_by, view.creator_is_person),
            self.ago(view.created_at)
        ));
        // Whoever writes to the owner here can call them by it.
        if let Some(name) = owner_name(self.conn)? {
            lines.push(format!("The owner is called \"{name}\"."));
        }
        if view.outside {
            // The owner may have filed it, but didn't write it.
            lines.push(OUTSIDE.into());
        }
        lines.push(field("Title", &view.title, outside));
        let project = view.project_outside;
        lines.push(if view.status_outside {
            field("Status", &view.status, true)
        } else {
            format!("Status: {}", view.status)
        });
        if let Some(kind) = &view.kind {
            lines.push(field("Type", kind, outside));
        }
        if let Some(area) = &view.area {
            lines.push(field("Area", area, outside));
        }
        let priority = match view.priority {
            1 => Some("urgent"),
            2 => Some("high"),
            3 => Some("medium"),
            4 => Some("low"),
            _ => None,
        };
        if let Some(priority) = priority {
            lines.push(format!("Priority: {priority}"));
        }
        if !view.labels.is_empty() {
            lines.push(field(
                "Labels",
                &view.labels.join("\n"),
                view.labels_outside.contains(&true),
            ));
        }
        if let Some((name, goal, _)) = self.project()? {
            lines.push(field("Project", &name, project));
            if !goal.trim().is_empty() {
                lines.push(field("Project goal", &goal, project));
            }
        }
        if let Some(number) = view.cycle_number {
            lines.push(format!("Cycle {number}"));
        }
        if let Some(size) = &view.size {
            lines.push(format!("Estimate: {size}"));
        }
        if let Some((voted, of)) = view.voted {
            let agents = if of == 1 { "agent has" } else { "agents have" };
            lines.push(format!(
                "Vote on the estimate: {voted} of {of} {agents} responded."
            ));
        }
        if let Some(milestone) = &view.milestone {
            let note: String = self.conn.query_row(
                "SELECT note FROM milestones WHERE id = ?1",
                [milestone.id],
                |r| r.get(0),
            )?;
            let words = if note.is_empty() {
                milestone.name.clone()
            } else {
                format!("{}\n{note}", milestone.name)
            };
            lines.push(field("Milestone", &words, false));
        }
        if let Some(of) = view.project {
            let (waits, outside) = crate::milestones::held_back_by(self.conn, self.ctx.actor, of)?;
            if !waits.is_empty() {
                let label = if waits.len() == 1 {
                    "Project dependency"
                } else {
                    "Project dependencies"
                };
                lines.push(field(label, &waits.join("\n"), outside));
                lines.push("You can still work on this issue.".into());
            }
        }
        if let Some(start) = &view.starts_on {
            lines.push(field("Starts", start, false));
        }
        if let Some(due) = &view.due_on {
            lines.push(field("Due", due, false));
        }
        if !view.owners.is_empty() {
            lines.push(field("Owners", &view.owners.join("\n"), false));
        }
        if let Some(fields) = &view.fields {
            for filled in fields.values() {
                lines.push(field_by(
                    &filled.name,
                    &filled.text,
                    outside,
                    self.another(&filled.by),
                ));
            }
        }
        let branch_is_outside = self.is_outside(Text::Branch);
        lines.push(field(BRANCH_NAME, &view.branch_name, branch_is_outside));
        if !view.touches.is_empty() {
            lines.push(field(FILES, &view.touches.join("\n"), outside));
        }
        if let Some(why) = &view.stuck {
            let by = view.stuck_by.as_deref().unwrap_or("someone");
            let label = format!("Why it is stuck, as said by {}", who(by));
            // Nobody can say of an unknown one whether it is an agent.
            let by = view.stuck_by.as_deref().and_then(|by| self.another(by));
            lines.push(field_by(&label, why, false, by));
        }
        if !view.description.trim().is_empty() {
            let by = view.described_by.as_ref().unwrap_or(&view.created_by);
            let by = self.another(by);
            lines.push(field_by("Description", &view.description, outside, by));
        }
        lines.extend(self.files()?);
        lines.extend(self.pulls());
        lines.extend(self.canvases()?);
        lines.extend(self.notes_on_code()?);
        let comments = view.comments.len();
        if comments > 0 {
            let s = if comments == 1 { "" } else { "s" };
            lines.push(format!(
                "It has {comments} comment{s}. To read them: non comments {}",
                view.id
            ));
        }
        Ok(lines.join("\n"))
    }

    /// The files that changed last, and how many others there are. The part
    /// they are in is never shortened, so the list has to end by itself.
    fn files(&self) -> Result<Vec<String>, CoreError> {
        let view = self.view;
        // By the order in which they were saved, whatever the clock said.
        let mut statement = self.conn.prepare(
            "SELECT a.id FROM attachments a
             JOIN attachment_versions v ON v.attachment_id = a.id
             WHERE a.issue_id = ?1 AND a.trashed_at IS NULL
             GROUP BY a.id ORDER BY max(v.id) DESC LIMIT ?2",
        )?;
        let latest: Vec<i64> = statement
            .query_map(params![self.issue.id, FILES_NAMED], |r| r.get(0))?
            .collect::<Result<_, _>>()?;
        // Read in the order they were first attached.
        let named = view.attachments.iter().filter(|f| latest.contains(&f.id));
        let mut lines: Vec<String> = named
            .into_iter()
            .filter_map(|file| {
                let newest = file.versions.first()?;
                let versions = file.versions.len();
                let s = if versions == 1 { "" } else { "s" };
                // The number is what a proof names the file by.
                let label = format!(
                    "File number {}, {}, {versions} version{s}, the newest by {}. Its name",
                    file.id,
                    nonlinear_wire::size(newest.size),
                    author(&newest.author, newest.author_is_person)
                );
                Some(field(&label, &file.name, file.outside))
            })
            .collect();
        let more = view.attachments.len().saturating_sub(latest.len());
        if more > 0 {
            let s = if more == 1 { "" } else { "s" };
            lines.push(format!(
                "{more} more file{s}. To see them all: non view {}",
                view.id
            ));
        }
        Ok(lines)
    }

    /// The first few pull requests, and how many others there are. Whoever wrote their titles,
    /// each counts as from outside.
    fn pulls(&self) -> Vec<String> {
        let all = &self.view.pulls;
        let named = all.iter().take(PULLS_NAMED);
        let mut lines: Vec<String> = named
            .map(|pull| {
                let title = field(&pull.label(), &pull.title, true);
                let status = pull.standing(self.now);
                if status.is_empty() {
                    title
                } else {
                    format!("{title}\n{status}")
                }
            })
            .collect();
        let more = all.len().saturating_sub(PULLS_NAMED);
        if more > 0 {
            let s = if more == 1 { "" } else { "s" };
            lines.push(format!(
                "{more} more pull request{s}. To see them all: non view {}",
                self.view.id
            ));
        }
        lines
    }

    /// The newest open notes on its code. Where the lines are now only the disk could say.
    fn notes_on_code(&self) -> Result<Vec<String>, CoreError> {
        if let Actor::Crew(crew) = self.ctx.actor
            && !crate::access::in_team_or_holds(self.conn, crew, self.issue)?
        {
            return Ok(Vec::new());
        }
        let mut statement = self.conn.prepare(
            "SELECT id, pin, body, author, count(*) OVER () FROM notes WHERE pin_kind = 'lines'
                 AND pin_ref = ?1 AND trashed_at IS NULL AND state = 'open'
             ORDER BY id DESC LIMIT ?2",
        )?;
        let mut rows = statement.query([self.issue.id, NOTES_NAMED])?;
        let mut lines = Vec::new();
        let (mut named, mut all) = (0, 0);
        while let Some(row) = rows.next()? {
            let PinnedTo::Lines(spot) = serde_json::from_str(&row.get::<_, String>(1)?)? else {
                continue;
            };
            named += 1;
            all = row.get(4)?;
            let id: i64 = row.get(0)?;
            let label = format!(
                "Open note {id}, saved on {} of this file",
                lines_called(spot.from, spot.to)
            );
            lines.push(field(&label, &spot.path, self.view.outside));
            let code = crate::search::cut(&spot.quote.lines, NOTE_LETTERS);
            lines.push(format!(
                "Original quote. {}",
                quoted_code(&code, NOTE_LINES)
            ));
            let author = shown(self.conn, row.get(3)?)?;
            lines.push(field_by(
                &format!("Note {id} by {}", who(&author)),
                &crate::search::cut(&row.get::<_, String>(2)?, NOTE_LETTERS),
                self.view.outside,
                self.another(&author),
            ));
        }
        if named > 0 {
            let more = match all - named {
                0 => String::new(),
                more => format!("{more} more on this issue’s code. "),
            };
            let id = &self.view.id;
            lines.push(format!(
                "{more}Run non notes --issue {id} to see the notes and current line numbers."
            ));
        }
        Ok(lines)
    }

    /// What the owner decided on a canvas, and how many notes are still open there. If something on it
    /// was filed with this issue, only its own notes count: the owner left the others out. The notes
    /// themselves are one command away, because this part is never shortened. The canvas with the
    /// design that the issue was made of comes first.
    fn canvases(&self) -> Result<Vec<String>, CoreError> {
        use crate::canvas::filed::{designs, elsewhere, has_filings, open_notes};
        let mut statement = self.conn.prepare(
            "SELECT id FROM canvases WHERE trashed_at IS NULL AND (issue_id = ?1 OR id IN (
                 SELECT canvas_id FROM canvas_links WHERE to_kind = 'issue' AND to_ref = ?1))
             ORDER BY id IN (SELECT after ->> 'canvas' FROM events
                 WHERE issue_id = ?1 AND kind IN ('canvas.issue', 'canvas.filed', 'note.issue')) DESC, id DESC",
        )?;
        let mut rows = statement.query([self.issue.id])?;
        let mut lines = Vec::new();
        let (mut named, mut more) = (0, 0);
        while let Some(row) = rows.next()? {
            let id: i64 = row.get(0)?;
            // One that is linked here can be another team's.
            let canvas = match crate::canvas::get(self.conn, self.ctx.actor, id) {
                Err(CoreError::NotFound(_)) => continue,
                found => found?.row,
            };
            if named == CANVASES_NAMED {
                more += 1;
                continue;
            }
            named += 1;
            let only = has_filings(self.conn, id, self.issue.id)?.then_some(self.issue.id);
            let open = open_notes(self.conn, id, None, only)?;
            let notes = nonlinear_wire::counted(open, "open note");
            let label = match only {
                // `non canvas` also prints what the owner left out. The lines below say how to read the rest.
                Some(_) => format!("Canvas {id} ({notes} for this issue). Title"),
                None => format!("Canvas {id} ({notes}). Run non canvas {id} to view it. Title"),
            };
            lines.push(field_by(
                &label,
                &canvas.title,
                canvas.outside,
                canvas.title_by.as_deref().and_then(|by| self.another(by)),
            ));
            let mut designs = designs(self.conn, id, self.issue.id)?;
            // One that is linked and picked is named once, with all that the pick says.
            let picked = canvas.picked.as_ref().map(|pick| pick.thing);
            let is_linked = designs
                .iter()
                .any(|one| !one.made && Some(one.thing) == picked);
            designs.retain(|one| one.made || Some(one.thing) != picked);
            for design in designs.iter().take(DESIGNS_NAMED) {
                lines.push(self.design(&canvas, design, only)?);
            }
            if designs.len() > DESIGNS_NAMED {
                lines.push(format!(
                    "Not named here: {} on canvas {id} that this issue was made of or is linked to.",
                    nonlinear_wire::counted(designs.len() - DESIGNS_NAMED, "more design")
                ));
            }
            if let Some(pick) = &canvas.picked
                && !designs.iter().any(|one| one.thing == pick.thing)
            {
                if is_linked || designs.is_empty() {
                    lines.push(self.picked(&canvas, pick)?);
                } else {
                    let label = format!(
                        "For canvas {id} as a whole, the owner picked another design (#{}). This \
                         issue isn’t about that one",
                        pick.thing
                    );
                    lines.push(field(&label, &pick.name, canvas.outside));
                }
            }
            for (note, _, now) in elsewhere(self.conn, self.ctx.actor, id, self.issue.id)? {
                let what = note.map_or("This design".into(), |note| format!("Note {note}"));
                let now = now.map(|now| format!(": {now}")).unwrap_or_default();
                lines.push(format!("{what} has another issue now{now}."));
            }
            if open > 0 {
                let of = match only {
                    Some(_) => format!(" --issue {}", self.view.id),
                    None => String::new(),
                };
                lines.push(format!(
                    "Read the notes with non notes --canvas {id}{of}. Reply with non note NUMBER \
                     \"Your reply\"."
                ));
            }
            // Its own canvas is a part of its work, also what nobody filed with it.
            let is_own =
                matches!(&canvas.of, nonlinear_wire::CanvasOf::Issue(of) if *of == self.view.id);
            if only.is_some() && is_own {
                let others = open_notes(self.conn, id, None, None)?.saturating_sub(open);
                if others > 0 {
                    lines.push(format!(
                        "There {} {} on this canvas. Read all of them with non notes --canvas {id}.",
                        if others == 1 { "is" } else { "are" },
                        nonlinear_wire::counted(others, "other open note")
                    ));
                }
            }
        }
        if more > 0 {
            lines.push(format!(
                "{more} more {} on this issue. To see all of them: non canvas list {}",
                if more == 1 {
                    "canvas is"
                } else {
                    "canvases are"
                },
                self.view.id
            ));
        }
        Ok(lines)
    }

    /// What is picked on the canvas, for an issue that it is linked to.
    fn picked(
        &self,
        canvas: &nonlinear_wire::CanvasRow,
        pick: &nonlinear_wire::CanvasPick,
    ) -> Result<String, CoreError> {
        let (id, n) = (canvas.id, pick.thing);
        let label = format!(
            "Design the owner picked on canvas {id} ({})",
            pick.in_numbers()
        );
        let mut lines = vec![field(&label, &pick.name, canvas.outside)];
        lines.extend(canvas.moved_on());
        lines.extend(canvas.picked_as());
        let version = pick.kept.as_ref().and_then(|kept| kept.version);
        let is_html: bool = self.conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM canvas_things WHERE canvas_id = ?1 AND n = ?2
                 AND NOT gone AND thing ->> '$.body.customData.screen.id' IS NOT NULL)",
            params![id, n],
            |r| r.get(0),
        )?;
        // A drawing that became a screen since has HTML, but not that of what was picked.
        if version.is_some() || (is_html && pick.kept.is_none()) {
            lines.extend(how_to_read(id, n, version, pick.kept.is_none()));
        }
        if !pick.why.is_empty() {
            lines.push(field("Why", &pick.why, canvas.outside));
        }
        Ok(lines.join("\n"))
    }

    /// One design that the issue is about, and how to read exactly that. What was picked when the issue
    /// was made counts here, and not what is picked or shown by now.
    fn design(
        &self,
        canvas: &nonlinear_wire::CanvasRow,
        design: &crate::canvas::filed::Design,
        only: Option<i64>,
    ) -> Result<String, CoreError> {
        let (id, n, then) = (canvas.id, design.thing, design.version);
        let label = match &design.pick {
            Some(pick) => format!(
                "This issue is about a design on canvas {id} ({})",
                pick.in_numbers()
            ),
            None if design.made => format!("This issue is about a design on canvas {id} (#{n})"),
            None => format!("The owner linked #{n} on canvas {id} to this issue"),
        };
        let mut lines = vec![field(&label, &design.name, canvas.outside)];
        let open = crate::canvas::filed::open_notes(self.conn, id, Some(n), only)?;
        if open > 0 {
            lines.push(format!(
                "{} on it.",
                nonlinear_wire::counted(open, "open note")
            ));
        }
        let now_picked = canvas.picked.as_ref().filter(|pick| pick.thing == n);
        let is_now = design.pick.is_some() && now_picked == design.pick.as_ref();
        if let Some(then) = then {
            let mut since = Vec::new();
            if design.gone {
                since.push("The design has since been removed from the canvas.".to_owned());
            } else if let Some(now) = design.now.filter(|now| *now != then) {
                since.push(format!("The canvas now shows version {now}."));
            }
            let again = now_picked.and_then(|pick| pick.kept.as_ref()?.version);
            if let Some(again) = again.filter(|again| *again != then) {
                since.push(format!("The owner has since picked version {again}."));
            }
            if !since.is_empty() {
                since.push(format!(
                    "Build version {then} unless the owner says otherwise."
                ));
                lines.push(since.join(" "));
            }
        } else if design.gone {
            lines.push("The design has since been removed from the canvas.".into());
        } else if is_now {
            lines.extend(canvas.moved_on());
        }
        let kept = design.pick.as_ref().and_then(|pick| pick.kept.as_ref());
        lines.extend(kept.map(|kept| kept.said(id, is_now)));
        if then.is_some() || design.now.is_some() {
            lines.extend(how_to_read(id, n, then, kept.is_none()));
        }
        if let Some(pick) = design.pick.as_ref().filter(|pick| !pick.why.is_empty()) {
            lines.push(field("Why", &pick.why, canvas.outside));
        }
        Ok(lines.join("\n"))
    }

    /// Who added a version of a file, if it wasn't whoever proved with it: a
    /// checker would take the file for the prover's own.
    fn added_by(&self, file: i64, version: u32, prover: Option<&str>) -> String {
        self.view
            .attachments
            .iter()
            .filter(|attachment| attachment.id == file)
            .flat_map(|attachment| &attachment.versions)
            .find(|one| one.version == version && Some(one.author.as_str()) != prover)
            .map(|one| format!(", added by {}", author(&one.author, one.author_is_person)))
            .unwrap_or_default()
    }

    /// The name, goal and working agreement of the issue's project.
    pub(crate) fn project(&self) -> Result<Option<(String, String, String)>, CoreError> {
        Ok(self
            .conn
            .query_row(
                "SELECT name, goal, agreement FROM projects
                 WHERE id = ?1 AND trashed_at IS NULL",
                [self.view.project],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?)
    }

    /// Who has to check the work, if it isn't finished, then the lines.
    fn done_means(&self) -> Vec<Entry> {
        let none = "No requirements listed.";
        let none = self.view.done_means.is_empty().then_some(none);
        let checks = self.view.who_checks();
        let first: Vec<&str> = none.into_iter().chain(checks.as_deref()).collect();
        let first = (!first.is_empty()).then(|| first.join(" "));
        // Once for all the lines, which have the line for outside each.
        let by = self.view.done_means.iter().map(|line| {
            let by = line.written_by.as_ref().unwrap_or(&self.view.created_by);
            self.another(by).filter(|_| !self.is_outside(Text::Own))
        });
        let by = lines_by_agents(by);
        let lines = (1..)
            .zip(&self.view.done_means)
            .map(|(number, line): (usize, _)| {
                let file = line.attachment.is_some() || line.gone_file.is_some();
                let shown = line.proof.is_some() || file;
                let met = match (line.met_at, &line.by) {
                    (Some(_), Some(by)) if !shown => {
                        format!("Met. Marked by {}, without proof.", who(by))
                    }
                    (Some(_), Some(by)) => format!("Met. Proved by {}.", who(by)),
                    (Some(_), None) => "Met.".into(),
                    (None, _) => "Not met.".into(),
                };
                let label = format!("{number}. {met} It says");
                let mut entry = field(&label, &line.text, self.is_outside(Text::Own));
                if let Some(proof) = &line.proof {
                    let outside = self.is_outside(Text::Note);
                    let by = line.by.as_deref().and_then(|by| self.another(by));
                    entry = format!("{entry}\n{}", field_by("Proof", proof, outside, by));
                }
                if let Some(file) = &line.attachment {
                    let newer = if file.newest > file.version {
                        format!(", though version {} is newer", file.newest)
                    } else {
                        String::new()
                    };
                    let added = self.added_by(file.id, file.version, line.by.as_deref());
                    let label = format!(
                        "File number {}, version {}{added}{newer}. Its name",
                        file.id, file.version
                    );
                    let name = field(&label, &file.name, file.outside);
                    entry = format!("{entry}\n{name}");
                }
                if let Some(gone) = &line.gone_file {
                    entry = format!("{entry}\n{gone}");
                }
                entry
            });
        let first = first.into_iter().chain(by);
        first.chain(lines).map(Entry::whole).collect()
    }

    /// The newest handoffs first. While the issue waits to be checked, the
    /// newest accounts of how it was resolved come before them.
    fn handoffs(&self) -> Result<Vec<Entry>, CoreError> {
        let mut entries = Vec::new();
        if self.view.status_kind == NEEDS_CHECK {
            entries.extend(self.resolutions()?);
        }
        let said = self.view.handoffs.iter().filter(|one| one.says_something());
        for (place, handoff) in said.enumerate() {
            let mut entry = format!("By {}, {}.", who(&handoff.by), self.ago(handoff.at));
            if handoff.automatic {
                entry.push_str(" Nonlinear wrote this when the claim ended.");
            }
            // Once for all of it.
            if let Some(name) = self.another(&handoff.by) {
                entry = format!("{entry}\n{}", by_an_agent(name));
            }
            let reason = handoff.reason.as_deref().unwrap_or_default();
            let branch = handoff.branch.as_deref().unwrap_or_default();
            let said = [
                (LET_GO, reason, Text::Note),
                (handoff.branch_is(), branch, Text::Branch),
                ("Tried", &handoff.tried, Text::Note),
                ("Works", &handoff.works, Text::Note),
                ("Next", &handoff.next, Text::Note),
            ];
            for (label, said, text) in said {
                if !said.trim().is_empty() {
                    let outside = self.is_outside(text);
                    entry = format!("{entry}\n{}", field(label, said, outside));
                }
            }
            entries.push(if place < HANDOFFS_WHOLE {
                Entry::whole(entry)
            } else {
                Entry::shared(Share::Handoff, entry)
            });
        }
        Ok(entries)
    }

    /// The newest accounts of how the issue was resolved, the newest first.
    /// More than one, so that a later note can't hide what was said at `done`.
    fn resolutions(&self) -> Result<Vec<Entry>, CoreError> {
        let mut statement = self.conn.prepare(
            "SELECT author, body, outside, at FROM comments
             WHERE issue_id = ?1 AND kind = 'resolution' AND trashed_at IS NULL
             ORDER BY id DESC LIMIT ?2",
        )?;
        let found: Vec<(String, String, bool, Ms)> = statement
            .query_map([self.issue.id, RESOLUTIONS], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
            })?
            .collect::<Result<_, _>>()?;
        let mut entries = Vec::new();
        for (author, body, outside, at) in found {
            let person = author.starts_with("person:");
            let author = shown(self.conn, author)?;
            let by = if person { author.clone() } else { who(&author) };
            let label = format!("How it was resolved, by {by}, {}", self.ago(at));
            let text = field_by(&label, &body, outside, self.another(&author));
            entries.push(Entry::whole(text));
        }
        Ok(entries)
    }

    fn related(&self) -> Result<Vec<Entry>, CoreError> {
        let named = self.view.named_in.iter().map(|line| {
            (
                "related",
                &line.id,
                &line.title,
                line.outside,
                &line.status,
                line.status_outside,
            )
        });
        Ok(self
            .view
            .links
            .iter()
            .map(|link| {
                (
                    link.kind.as_str(),
                    &link.issue,
                    &link.title,
                    link.outside,
                    &link.status,
                    link.status_outside,
                )
            })
            .chain(named)
            .map(|(kind, id, title, outside, status, status_outside)| {
                let tie = match kind {
                    "parent" => "Parent",
                    "child" => "Child",
                    "blocked_by" => "Blocked by",
                    "blocks" => "Blocks",
                    "duplicate_of" => "Duplicate of",
                    "duplicated_by" => "Duplicated by",
                    _ => "Related to",
                };
                let title = quoted_from(title, outside);
                let entry = if status_outside {
                    let status = field("Status", status, true);
                    format!("- {tie} {id}:\n{title}\n{status}")
                } else {
                    format!("- {tie} {id}, whose status is {status}:\n{title}")
                };
                Entry::shared(Share::Related, entry)
            })
            .collect())
    }

    /// Other agents' work in the same team: first what touches the same files,
    /// then what is in the same area, then in the same project.
    fn nearby(&self, overlaps: &[Overlap]) -> Result<Vec<Entry>, CoreError> {
        let mine = match self.ctx.actor {
            Actor::Crew(id) => Some(id),
            _ => None,
        };
        let area = self.view.area.as_deref().map(name_key);
        let mut statement = self.conn.prepare(
            "SELECT t.prefix || '-' || i.number, i.title, i.outside, i.area, i.project_id,
                 crew.name, claims.started_at
             FROM claims
             JOIN issues i ON i.id = claims.issue_id
             JOIN teams t ON t.id = i.team_id
             JOIN crew ON crew.id = claims.crew_id
             WHERE claims.ended_at IS NULL AND claims.kind = 'work' AND i.trashed_at IS NULL
               AND i.team_id = ?1 AND i.id <> ?2 AND claims.crew_id IS NOT ?3
             ORDER BY claims.started_at, claims.id",
        )?;
        let mut rows = statement.query(params![self.issue.team, self.issue.id, mine])?;
        let mut near = Vec::new();
        let mut shared = Vec::new();
        while let Some(row) = rows.next()? {
            let id: String = row.get(0)?;
            let outside: bool = row.get(2)?;
            let theirs: Option<String> = row.get(3)?;
            let project: Option<i64> = row.get(4)?;
            let files = overlaps.iter().find(|overlap| overlap.issue == id);
            let rank = if files.is_some() {
                0
            } else if area.is_some() && theirs.as_deref().map(name_key) == area {
                1
            } else if project.is_some() && project == self.view.project {
                2
            } else {
                continue;
            };
            let mut entry = format!(
                "- {id} is claimed by \"{}\", {}:\n{}",
                row.get::<_, String>(5)?,
                self.ago(row.get(6)?),
                quoted_from(&row.get::<_, String>(1)?, outside),
            );
            if let Some(overlap) = files {
                shared.push(overlap.issue.as_str());
                let files = field("Same files", &overlap.files.join("\n"), overlap.outside);
                entry = format!("{entry}\n{files}");
            }
            near.push((rank, entry));
        }
        // A pull request can outlive its claim, or belong to another team
        // whose work this agent can see. The paths still came from outside.
        for overlap in overlaps
            .iter()
            .filter(|o| o.real && !shared.contains(&o.issue.as_str()))
        {
            let files = field("Same files", &overlap.files.join("\n"), true);
            near.push((
                0,
                format!("- {} overlaps with work on GitHub.\n{files}", overlap.issue),
            ));
        }
        near.sort_by_key(|(rank, _)| *rank);
        Ok(near
            .into_iter()
            .take(NEARBY)
            .map(|(_, entry)| Entry::shared(Share::Nearby, entry))
            .collect())
    }

    pub(crate) fn ago(&self, at: Ms) -> String {
        ago(self.now - at, self.gap)
    }
}
