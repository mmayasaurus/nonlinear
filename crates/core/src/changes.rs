//! Saying that something changed, and what.
//!
//! Only names are told, never contents: whoever hears that `ABC-12` changed asks
//! for its row. So one that missed something never drifts. It asks again from the
//! last event it saw.

use std::collections::{BTreeMap, BTreeSet};
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, Mutex, PoisonError};

use rusqlite::{Connection, params};

use crate::overlaps::with_the_same_files;
use crate::store::newest_event;
use crate::{Changes, CoreError, Newest, Part, SaidId, Store};

/// How many issues are named at once. With more it is quicker to load all of them.
const NAMED: usize = 500;

// ---- That something changed ----

type Tell = dyn Fn(i64) + Send + Sync;

/// Whoever wants to be told, and what they have been told of.
pub(crate) struct News {
    /// The newest event that is saved. Only changed by whoever has the writer.
    newest: AtomicI64,
    tells: Mutex<Vec<Arc<Tell>>>,
}

impl News {
    pub(crate) fn since(newest: i64) -> News {
        News {
            newest: AtomicI64::new(newest),
            tells: Mutex::default(),
        }
    }

    /// Notes what is the newest event now that a change is saved, and gives it back
    /// if there was none before that is as new.
    pub(crate) fn saved(&self, newest: i64) -> Option<i64> {
        (self.newest.swap(newest, Ordering::SeqCst) < newest).then_some(newest)
    }

    /// Tells everybody, if there is something to tell. Only once the writer is free.
    pub(crate) fn tell(&self, newest: Option<i64>) {
        let Some(newest) = newest else {
            return;
        };
        // Copied, so that whoever is told can ask to be told of more.
        let tells = self.tells.lock().unwrap_or_else(PoisonError::into_inner);
        let all = tells.clone();
        drop(tells);
        for tell in all {
            // What was saved is saved. A mistake in one who only listens must not make
            // it look as if it wasn't, nor keep it from the others.
            let _ = catch_unwind(AssertUnwindSafe(|| tell(newest)));
        }
    }
}

impl Store {
    /// Calls `tell` with the number of the newest event after each change, once it is
    /// saved. Each `tell` that was given is called. Signs of life change nothing, and
    /// neither does what was refused.
    ///
    /// Whoever made the change waits until `tell` returns, so it has to be quick. They
    /// may also hold a lock of their own until then, so it must not wait for any. It
    /// may read, and write too, which is told in turn. When several change something
    /// at once, the numbers can come in any order. If it needs the store, give it a
    /// `Weak` one: with an `Arc` the store would hold on to itself, and never close.
    pub fn when_changed(&self, tell: Box<dyn Fn(i64) + Send + Sync>) {
        let mut tells = self
            .news
            .tells
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        tells.push(tell.into());
    }
}

// ---- What changed ----

/// The rows that an event changes besides that of its own issue. Each goes by a number
/// that the event has: that of its issue, if nothing else is said.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Others {
    None,
    /// The parent's, which counts what is below it, and those of the issues that
    /// this one blocks.
    Tied,
    /// The parent that it had and the one that it has, by their own numbers.
    Parents,
    /// Those that somebody works on and that touch the same files.
    SameFiles,
    /// All that somebody works on: nobody can tell any more which of them it touched the
    /// files of.
    AtWork,
    /// All that have a live claim, to work or to check: the clock jumped for all of them alike.
    Claimed,
    /// All that have its ID in them: what is below it, those that it blocks, and those that
    /// somebody works on, where it may stand among the ones with the same files. And its
    /// parent, because a move that is taken back can finish it or open it.
    Naming,
    /// Those with the name of a crew member in them, by the crew member's number: what they
    /// have, own or filed.
    Named,
    /// Those of a team that wait to be checked, by the team's number.
    ToCheck,
    /// Those in the column of a status, by the status's number.
    Column,
    /// Its parent, its children and both ends of every relation shown on its page.
    Around,
    /// Those that have a label, by the label's number.
    Wearing,
    /// Those that have a pull request in a repository, by the repository's number.
    OfRepo,
    /// Issues whose field may have been renamed, hidden or restored.
    OfField,
    /// Those in a milestone, by its number.
    OfMilestone,
    /// All of a team and those that show something of one of them, by the team's number.
    OfTeam,
    /// Nobody can tell any more, because what they went by is gone.
    Unknown,
}

/// What an event of this kind changes for whoever shows it. Its own issue, if it has
/// one, always counts as changed. Nothing if the kind isn't known.
fn changed_by(kind: &str) -> Option<(&'static [Part], Others)> {
    Some(match kind {
        // Pages have files too, and list those of their project.
        "attachment.add" => (&[Part::Pages], Others::None),
        "link.add" | "import.page" | "claim.override" | "comment.add" | "handoff.add"
        | "issue.area" | "issue.description" | "issue.done_means" | "issue.starts_on"
        | "issue.due_on" | "issue.estimate" | "issue.flag" | "issue.next_for" | "issue.order"
        | "issue.owners" | "issue.priority" | "issue.not_related" | "issue.relate"
        | "issue.title" | "issue.unrelate" | "pull.verdict" | "proof.add" => (&[], Others::None),
        "issue.wait_pull" | "issue.release_pull" => (&[], Others::AtWork),
        "pull.change" | "pull.new" => (&[Part::Inbox], Others::AtWork),
        "check.fail" | "check.pass" | "check.wait" => (&[Part::Inbox], Others::None),
        // What a line of the inbox says, and whether only the owner can accept the work: a
        // label can say that too.
        "comment.body" | "issue.label" | "issue.proof_level" | "issue.stuck" | "issue.type" => {
            (&[Part::Inbox], Others::None)
        }
        // Its canvases go with it, and their screens wear the styles of the project.
        "issue.project" => (&[Part::Inbox, Part::Canvases], Others::None),
        "automation.tell" | "automation.stop" | "automation.run" | "automation.undo" => {
            (&[Part::Teams, Part::Inbox], Others::None)
        }
        "automation.skip" | "automation.unskip" | "automation.save" | "template.save" => {
            (&[Part::Teams], Others::None)
        }
        "automation.trash" | "automation.put_back" => {
            (&[Part::Teams, Part::Trash, Part::Inbox], Others::None)
        }
        "template.trash" | "template.put_back" => (&[Part::Teams, Part::Trash], Others::None),
        "cycle.end" => (&[Part::Teams, Part::Inbox], Others::None),
        // Each row of the team has its estimate only while the team shows them.
        "team.reviewers" | "team.estimates" => (&[Part::Teams], Others::OfTeam),
        "opinion.ask" | "opinion.say" | "opinion.writer" => (&[], Others::None),
        "opinion.end" | "opinion.summary" => (&[Part::Inbox], Others::None),
        "issue.review" | "vote.ask" | "vote.say" | "vote.settle" => (&[], Others::None),
        "vote.end" => (&[Part::Inbox], Others::None),
        "issue.cycle" | "team.cycles" | "cycle.dates" | "team.triage" => {
            (&[Part::Teams], Others::None)
        }
        "house_rule.save" => (&[Part::Rules], Others::None),
        "house_rule.trash" | "house_rule.put_back" => (&[Part::Rules, Part::Trash], Others::None),
        "issue.milestone" => (&[], Others::None),
        "milestone.save" | "project.waits_for" | "update.publish" => {
            (&[Part::Projects], Others::None)
        }
        "update.draft" | "update.discard" | "update.edit" => {
            (&[Part::Projects, Part::Inbox], Others::None)
        }
        "milestone.trash" | "milestone.put_back" => {
            (&[Part::Projects, Part::Trash], Others::OfMilestone)
        }
        "code.save" | "canvas.heard" | "code.heard" => (&[], Others::None),
        "issue.outside" => (&[], Others::Tied),
        "issue.create" => (&[Part::Inbox], Others::Tied),
        // Finished, or it waits for a check, or doesn't any more.
        "issue.status" => (&[Part::Inbox], Others::Tied),
        // The name is on the mark of each of its pull requests.
        "repo.name" | "repo.default_branch" => (&[], Others::OfRepo),
        "team.merging" => (&[Part::Teams], Others::OfTeam),
        "repo.approve" | "repo.merge_approval" | "repo.trust" | "repo.work" | "repo.folder" => {
            (&[Part::Teams], Others::OfRepo)
        }
        "claim.started" | "pull.link" => (&[Part::Teams, Part::Crew], Others::AtWork),
        "issue.parent" => (&[], Others::Parents),
        // Nobody has it any more, or somebody checks it now.
        "claim.end" | "claim.start" => (&[Part::Inbox], Others::SameFiles),
        "issue.touches" => (&[], Others::AtWork),
        "board.renumber" => (&[], Others::Column),
        // A question says which issue it is about.
        "issue.team" => (
            // A cycle can lose its last issue by it, or get one again.
            &[
                Part::Asks,
                Part::Canvases,
                Part::Inbox,
                Part::Teams,
                Part::Trash,
                Part::Views,
            ],
            Others::Naming,
        ),
        "status.trash" | "status.put_back" => (&[Part::Teams, Part::Trash], Others::None),
        "status.add"
        | "status.type"
        | "status.hidden"
        | "status.position"
        | "status.rename"
        | "team.add"
        | "team.name"
        | "team.related_by_name"
        | "team.repos" => (&[Part::Teams], Others::None),
        // Whether the owner has to accept what is done goes by these.
        "team.proof_rules" | "team.who_checks" => (&[Part::Teams, Part::Inbox], Others::ToCheck),
        "label.color" | "label.create" | "label.group" | "label.name" | "label.pick_one" => {
            (&[Part::Labels], Others::None)
        }
        // Each issue and project that it changed has a line of its own.
        "label.join" | "label.unjoin" => (&[Part::Labels], Others::None),
        "initiative.trash" | "initiative.put_back" => {
            (&[Part::Projects, Part::Trash], Others::None)
        }
        "project.name" => (&[Part::Projects, Part::Inbox], Others::None),
        "initiative.save"
        | "project.add"
        | "project.agreement"
        | "project.color"
        | "project.due_on"
        | "project.goal"
        | "project.health"
        | "project.labels"
        | "project.lead"
        | "project.look"
        | "project.orchestrator"
        | "project.orchestrator_face"
        | "project.orchestrator_model"
        | "project.orchestrator_tuning"
        | "project.priority"
        | "project.shown_name"
        | "project.starts_on"
        | "project.state" => (&[Part::Projects], Others::None),
        // With somebody new there is a new name.
        "crew.add" => (&[Part::Crew, Part::Names], Others::None),
        "account.add" | "account.remove" | "account.rename" | "crew.account" | "crew.family"
        | "crew.key" | "crew.portrait" | "crew.strengths" | "hooks.add" | "hooks.take_away"
        | "session.clear" | "session.continue" | "session.end" | "session.lapse"
        | "session.run" | "session.run_end" | "session.start" | "session.take_over" => {
            (&[Part::Crew], Others::None)
        }
        // Nothing waits for an agent that doesn't work in the issue's team.
        "crew.teams" => (&[Part::Crew], Others::Named),
        // The name is also on what they lead, wrote and asked.
        "crew.rename" => (
            &[
                Part::Teams,
                Part::Projects,
                Part::Crew,
                Part::Names,
                Part::Brain,
                Part::Asks,
                Part::Inbox,
                Part::Trash,
            ],
            Others::Named,
        ),
        // The owner's own line there.
        "crew.talk" | "claim.rest" | "run.limit" => (&[Part::Crew, Part::Rooms], Others::None),
        "owner.name" | "owner.pause" | "owner.stop" => (&[Part::Crew], Others::None),
        "owner.waits_for_me" => (&[Part::Asks], Others::None),
        "brain.add" | "brain.check_again_on" | "brain.checked_by" | "brain.text" => {
            (&[Part::Brain], Others::None)
        }
        "brain.put_back" | "brain.trash" => (&[Part::Brain, Part::Trash], Others::None),
        // What waits for the owner is counted with the inbox.
        "ask.answer" | "ask.new" | "ask.reopen" | "ask.report" | "ask.withdraw" | "folder.name" => {
            (&[Part::Asks, Part::Inbox], Others::None)
        }
        "ask.over" | "ask.told" => (&[Part::Asks], Others::None),
        "bell.set" => (&[Part::Prefs, Part::Inbox], Others::None),
        "bell.arrived" | "inbox.read" => (&[Part::Inbox], Others::None),
        "backup.not_copied" | "backup.second_folder" => (&[Part::Backups], Others::None),
        "folders.ask" | "pref.set" => (&[Part::Prefs], Others::None),
        "tokens.count" => (&[Part::Usage], Others::None),
        "docs_folder.add"
        | "docs_folder.change"
        | "docs_folder.permission"
        | "docs_folder.kept"
        | "docs_folder.written"
        | "page.new"
        | "page.version"
        | "page.check"
        | "page.wrong"
        | "page.settle" => (&[Part::Pages], Others::None),
        "page.change"
        | "page.move"
        | "page.suggest"
        | "page.suggest_why"
        | "page.suggest_answer" => (&[Part::Pages, Part::Inbox], Others::None),
        "page.trash" | "page.put_back" => (&[Part::Pages, Part::Trash, Part::Inbox], Others::None),
        "docs_folder.trash" | "docs_folder.put_back" => (&[Part::Pages, Part::Trash], Others::None),
        "draft.set" => (&[Part::Drafts], Others::None),
        // Nothing of these is shown.
        "house_rule.told" | "triage.told" | "review.told" | "opinion.told" | "vote.told"
        | "claim.ask_handoff" | "claim.told" | "requests.forget" | "session.watch" => {
            (&[], Others::None)
        }
        // The Mac slept, or its clock was set. For whoever works on or checks something the
        // time stood still meanwhile: what was spent on it isn't what the clock says, and the
        // claim ends later.
        "clock.gap" => (&[], Others::Claimed),
        // The questions on it don't show without it either.
        "issue.put_back" | "issue.trash" => {
            (&[Part::Trash, Part::Asks, Part::Inbox], Others::Around)
        }
        // What a comment says isn't told while it is in the trash.
        "comment.put_back" | "comment.trash" => (&[Part::Trash, Part::Inbox], Others::None),
        "link.put_back" | "link.trash" | "trash.finished" => (&[Part::Trash], Others::None),
        "attachment.put_back" | "attachment.trash" => (&[Part::Trash, Part::Pages], Others::None),
        "import.batch" | "trash.empty" => (&Part::ALL, Others::Unknown),
        "label.put_back" | "label.trash" => (
            &[Part::Trash, Part::Labels, Part::Projects],
            Others::Wearing,
        ),
        // A team shows who checks the work of each of its projects that isn't in the trash.
        "project.put_back" | "project.trash" => (
            &[
                Part::Prefs,
                Part::Chats,
                Part::Trash,
                Part::Projects,
                Part::Brain,
                Part::Teams,
                Part::Snooze,
                Part::Inbox,
            ],
            Others::None,
        ),
        // Whoever is limited to it can work nowhere.
        "team.put_back" | "team.trash" => (&Part::ALL, Others::OfTeam),
        "crew.bring_back" | "crew.retire" => (
            &[
                Part::Crew,
                Part::Inbox,
                Part::Names,
                Part::Prefs,
                Part::Chats,
                // Somebody retired decides on no suggestions for a page any more.
                Part::Pages,
            ],
            Others::Named,
        ),
        // ---- Chats with AI models. The words of an answer come another way as they are
        // written: only its end is an event. ----
        "company_key.change" | "company_key.limit" | "company_key.pick" | "chat.again"
        | "chat.refresh" | "chat.refreshed" | "chat.keep" | "chat.answer" | "chat.model"
        | "chat.name" | "chat.new" | "chat.say" | "chat.tune" | "chat.offer_choice"
        | "chat.took_offer" | "mac_engine.change" | "mac_model.add" | "mac_model.away"
        | "mac_model.back" | "mac_model.change" | "mac_model.open" | "tuning.usual" => {
            (&[Part::Chats], Others::None)
        }
        "chat.branch" | "chat.brought" | "chat.chapter" => {
            (&[Part::Chats, Part::Prefs], Others::None)
        }
        "issue.reaction" => (&[Part::Inbox], Others::None),
        "own_field.save" | "own_field.trash" | "own_field.put_back" => {
            (&[Part::Fields, Part::Trash], Others::OfField)
        }
        "issue.own" => (&[], Others::None),
        "issue.snooze" | "issue.snooze_time" | "issue.woke" => {
            (&[Part::Inbox, Part::Asks, Part::Snooze], Others::None)
        }
        "owner.favorites" | "owner.sidebar" => (&[Part::Views], Others::None),
        "owner.chat_context" => (&[Part::Prefs, Part::Chats], Others::None),
        "owner.tools" => (&[Part::Prefs], Others::None),
        "view.save" | "view.trash" | "view.put_back" => {
            (&[Part::Views, Part::Trash, Part::Inbox], Others::None)
        }
        "message.put_back" | "message.trash" => {
            (&[Part::Trash, Part::Rooms, Part::Inbox], Others::None)
        }
        // A move or a new screen version also changes where a note is found.
        "canvas.change" => (&[Part::Canvases, Part::Notes], Others::None),
        "canvas.new" | "canvas.issue" | "canvas.link" | "canvas.pick" => {
            (&[Part::Canvases], Others::None)
        }
        // A line of the Inbox about a reply there has its name.
        "canvas.title" => (&[Part::Canvases, Part::Inbox], Others::None),
        // A reply can be to a suggestion, which shows with its page.
        "note.add" | "note.answer" => (&[Part::Notes, Part::Inbox, Part::Pages], Others::None),
        "canvas.filed" => (&[Part::Canvases, Part::Notes], Others::None),
        "note.issue" | "note.line" | "note.give" | "note.pin" | "note.place" | "note.state"
        | "note.settle" | "note.seen" => (&[Part::Notes], Others::None),
        "note.trash" | "note.put_back" => (
            &[Part::Trash, Part::Canvases, Part::Notes, Part::Inbox],
            Others::None,
        ),
        "canvas.trash" | "canvas.put_back" => (
            &[Part::Trash, Part::Canvases, Part::Notes, Part::Inbox],
            Others::None,
        ),
        "room.say" => (&[Part::Rooms, Part::Inbox], Others::None),
        "room.read" | "room.list" | "room.hide" | "room.told" => (&[Part::Rooms], Others::None),
        "chat.put_back" | "chat.trash" => (&[Part::Trash, Part::Chats], Others::None),
        "look.wear" => (&[Part::Prefs], Others::None),
        "font.add" | "font.name" | "look.add" | "look.name" => (&[Part::Looks], Others::None),
        "font.put_back" | "font.trash" | "look.put_back" | "look.trash" => {
            (&[Part::Trash, Part::Looks], Others::None)
        }
        _ => return None,
    })
}

/// What an event of this kind changes besides, for what the screens read beside the rows.
/// It stands apart from the list above, which several branches change at the same time.
fn also_changed_by(kind: &str) -> &'static [Part] {
    match kind {
        // Whoever came on shift by itself counts as being there only while it has something.
        "claim.end" | "claim.start" => &[Part::Crew, Part::Rooms],
        "claim.told" | "issue.status" | "issue.title" => &[Part::Rooms],
        // A canvas of that issue and its notes say where the words come from.
        "issue.outside" => &[Part::Canvases, Part::Notes, Part::Inbox],
        "comment.add" => &[Part::Rooms, Part::Inbox],
        "comment.body" | "comment.trash" | "comment.put_back" => &[Part::Rooms],
        "handoff.add" => &[Part::Rooms, Part::Inbox],
        // A decision says on which issue its question was asked, by the ID of today, and not
        // while that issue is in the trash.
        "issue.put_back" | "issue.team" | "issue.trash" => &[Part::Brain, Part::Snooze],
        "team.trash" | "team.put_back" | "project.trash" | "project.put_back" | "crew.rename" => {
            &[Part::Pages]
        }
        _ => &[],
    }
}

/// Each kind of event since one, with its issue and the numbers that `Others` go by. Then
/// the ID that an issue had until it went to another team, the name of a draft, whether
/// a new team could have taken labels along, and whether something of an issue was taken back.
const SINCE: &str = "
    SELECT DISTINCT kind, issue_id,
        CASE kind
            WHEN 'crew.rename' THEN after ->> 'crew'
            WHEN 'crew.teams' THEN after ->> 'crew'
            WHEN 'crew.retire' THEN after ->> 'crew'
            WHEN 'crew.bring_back' THEN after ->> 'crew'
            WHEN 'board.renumber' THEN after ->> 'status'
            WHEN 'issue.parent' THEN after ->> 'parent'
            WHEN 'team.who_checks' THEN after ->> 'team'
            WHEN 'team.proof_rules' THEN after ->> 'team'
            WHEN 'team.reviewers' THEN after ->> 'team'
            WHEN 'team.estimates' THEN after ->> 'team'
            WHEN 'team.trash' THEN after ->> 'team'
            WHEN 'team.put_back' THEN after ->> 'team'
            WHEN 'own_field.save' THEN after ->> 'own_field'
            WHEN 'own_field.trash' THEN after ->> 'own_field'
            WHEN 'own_field.put_back' THEN after ->> 'own_field'
            WHEN 'milestone.trash' THEN after ->> 'milestone'
            WHEN 'milestone.put_back' THEN after ->> 'milestone'
            WHEN 'label.trash' THEN after ->> 'label'
            WHEN 'label.put_back' THEN after ->> 'label'
            -- It is about no issue, and all that have a live claim go by it.
            WHEN 'clock.gap' THEN 0
            WHEN 'repo.name' THEN after ->> 'repo'
            WHEN 'repo.default_branch' THEN after ->> 'repo'
            WHEN 'team.merging' THEN after ->> 'team'
            WHEN 'repo.work' THEN after ->> 'repo'
            WHEN 'repo.approve' THEN after ->> 'repo'
            WHEN 'repo.merge_approval' THEN after ->> 'repo'
            WHEN 'repo.trust' THEN after ->> 'repo'
            WHEN 'repo.folder' THEN after ->> 'repo'
            ELSE issue_id
        END,
        iif(kind = 'issue.parent', before ->> 'parent', NULL),
        iif(kind = 'issue.team', before ->> 'issue', NULL),
        iif(kind = 'draft.set', after ->> 'pref', NULL),
        op IS 'add_team_like',
        undoes IS NOT NULL AND issue_id IS NOT NULL,
        CAST(CASE kind
            WHEN 'comment.body' THEN after ->> 'comment'
            WHEN 'attachment.add' THEN after ->> 'attachment'
            WHEN 'room.told' THEN after ->> 'names'
            WHEN 'room.read' THEN after ->> 'said'
        END AS TEXT)
    FROM events WHERE id > ?1
    -- Keeping a work folder changes nothing shown in the window.
    AND NOT (kind = 'note' AND op IS 'keep_state')";

pub(crate) fn newest(conn: &Connection) -> Result<Newest, CoreError> {
    let sql = "SELECT id, at, kind FROM events WHERE id = (SELECT max(id) FROM events)";
    let mut statement = conn.prepare(sql)?;
    let mut rows = statement.query([])?;
    Ok(match rows.next()? {
        Some(row) => Newest {
            event: row.get(0)?,
            at: row.get(1)?,
            what: row.get(2)?,
        },
        None => Newest {
            event: 0,
            at: 0,
            what: String::new(),
        },
    })
}

impl Store {
    /// The newest event, including draft saves, with its time and kind.
    /// Event 0 if nothing has happened yet.
    pub fn newest(&self) -> Result<Newest, CoreError> {
        self.read(newest)
    }

    /// After a restart the last event a window saw might be a draft, absent from history.
    pub fn has_event(&self, seen: &Newest) -> Result<bool, CoreError> {
        self.read(|conn| {
            let sql = "SELECT EXISTS(SELECT 1 FROM events WHERE id = ?1 AND at = ?2 AND kind = ?3)";
            Ok(conn.query_row(sql, (seen.event, seen.at, &seen.what), |r| r.get(0))?)
        })
    }

    /// Which issues and which other parts changed after this event. It names whatever
    /// may look different now, so sometimes one that doesn't.
    ///
    /// What changes by the clock alone isn't in here: when an agent was last heard
    /// from, when its claim would end, that its program only runs, that the session of
    /// somebody on shift ran out, and that an issue was finished long ago.
    pub fn changes_since(&self, at: i64) -> Result<Changes, CoreError> {
        self.read(|conn| {
            let newest = newest_event(conn)?;
            let everything = Changes {
                at: newest,
                issues: Vec::new(),
                parts: Part::ALL.to_vec(),
                drafts: Vec::new(),
                said: None,
                too_many: true,
            };
            // A number from other data, such as what was there before a backup was
            // restored. What it stood for isn't known here.
            if at > newest {
                return Ok(everything);
            }
            let mut parts = BTreeSet::new();
            let mut issues = BTreeSet::new();
            let mut old_ids = BTreeSet::new();
            let mut drafts = BTreeSet::new();
            let mut said = Some(BTreeSet::new());
            let mut others: BTreeMap<Others, Vec<i64>> = BTreeMap::new();
            let mut statement = conn.prepare(SINCE)?;
            let mut rows = statement.query([at])?;
            while let Some(row) = rows.next()? {
                let (kind, issue): (String, Option<i64>) = (row.get(0)?, row.get(1)?);
                let (changed, which) = match changed_by(&kind) {
                    None | Some((_, Others::Unknown)) => return Ok(everything),
                    Some(known) => known,
                };
                parts.extend(changed);
                parts.extend(also_changed_by(&kind));
                if row.get::<_, bool>(6)? {
                    parts.insert(Part::Labels);
                }
                // A line of the inbox can say again what it said before. `mark_read` leaves such
                // a line alone until the page has been read anew.
                if row.get::<_, bool>(7)? {
                    parts.insert(Part::Inbox);
                }
                if let Some(all) = &mut said {
                    match said_before(conn, &kind, issue, row.get(8)?)? {
                        Some(these) => all.extend(these),
                        None => said = None,
                    }
                }
                issues.extend(issue);
                let by = others.entry(which).or_default();
                by.extend(row.get::<_, Option<i64>>(2)?);
                by.extend(row.get::<_, Option<i64>>(3)?);
                // Whoever has it under that one has to take it off.
                old_ids.extend(row.get::<_, Option<String>>(4)?);
                drafts.extend(row.get::<_, Option<String>>(5)?);
            }
            // More than are worth naming: `parts` says that they changed, and that is all.
            if drafts.len() > NAMED {
                drafts.clear();
            }
            if finished_by_the_retired(conn, &issues)? {
                parts.insert(Part::Crew);
            }
            // Before anything more is looked up for them.
            if issues.len() <= NAMED {
                for (which, by) in others {
                    issues.extend(which.go_by(conn, by)?);
                }
            }
            // A first mention has no link yet for an open window to follow.
            if !issues.is_empty() && issues.len() <= NAMED {
                let sources: Vec<_> = issues.iter().copied().collect();
                issues.extend(numbers(
                    conn,
                    "SELECT DISTINCT to_issue FROM json_each(?1) these
                    CROSS JOIN named ON from_issue = these.value",
                    &sources,
                )?);
            }
            let too_many = issues.len() + old_ids.len() > NAMED;
            if too_many {
                issues.clear();
                old_ids.clear();
            }
            let mut issues = ids(conn, &issues)?;
            old_ids.retain(|id| !issues.contains(id));
            issues.extend(old_ids);
            Ok(Changes {
                at: newest,
                issues,
                parts: parts.into_iter().collect(),
                drafts: drafts.into_iter().collect(),
                said: said
                    .filter(|all| all.len() <= NAMED)
                    .map(|all| all.into_iter().collect()),
                too_many,
            })
        })
    }
}

/// The messages that were there before an event of this kind and look different since: what
/// `Changes::said` names. `what`: what the event itself says of them. Nothing if it doesn't.
fn said_before(
    conn: &Connection,
    kind: &str,
    issue: Option<i64>,
    what: Option<String>,
) -> Result<Option<Vec<SaidId>>, CoreError> {
    let sql = match kind {
        "room.read" => {
            return Ok(what.and_then(|what| serde_json::from_str(&what).ok()));
        }
        "comment.body" => "SELECT CAST(?1 AS INTEGER), NULL",
        "attachment.add" => {
            "SELECT id, NULL FROM comments
             WHERE issue_id = (SELECT issue_id FROM attachments WHERE id = ?1)
                 AND attachment_id = ?1"
        }
        // What was told counts towards the agent's limit for an hour, so whatever
        // else other agents said to it may have to wait longer now.
        "room.told" => {
            "WITH told AS (SELECT id, crew_id FROM room_names
                 WHERE id IN (SELECT value FROM json_each(?1)))
             SELECT comment_id, message_id FROM room_names WHERE id IN (SELECT id FROM told)
             UNION
             SELECT comment_id, message_id FROM room_names
             WHERE told_at IS NULL AND read_at IS NULL AND by_crew IS NOT NULL
                 AND (crew_id IN (SELECT crew_id FROM told)
                     OR (crew_id IS NULL AND issue_id IN (SELECT issue_id FROM claims
                         WHERE crew_id IN (SELECT crew_id FROM told) AND ended_at IS NULL)))"
        }
        // A file says that it comes from outside if its issue does.
        "issue.outside" => {
            "SELECT id, NULL FROM comments WHERE issue_id = ?1 AND attachment_id IS NOT NULL"
        }
        // Whoever has the issue is the one who is told.
        "claim.start" | "claim.end" | "claim.told" => {
            "SELECT comment_id, message_id FROM room_names
             WHERE room_id IS NULL AND issue_id = ?1 AND read_at IS NULL"
        }
        // Whether and when anybody at all is told.
        "crew.talk" | "claim.rest" | "run.limit" => return Ok(None),
        _ => return Ok(Some(Vec::new())),
    };
    let what = match kind {
        "claim.start" | "claim.end" | "claim.told" | "issue.outside" => {
            issue.map(|issue| issue.to_string())
        }
        _ => what,
    };
    let Some(what) = what else {
        return Ok(None);
    };
    let mut statement = conn.prepare_cached(sql)?;
    let found = statement
        .query_map([what], |row| {
            Ok(match row.get(0)? {
                Some(comment) => Some(SaidId::Comment(comment)),
                None => row.get::<_, Option<i64>>(1)?.map(SaidId::Message),
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Some(found.into_iter().flatten().collect()))
}

impl Others {
    /// The issues that go by these numbers.
    fn go_by(self, conn: &Connection, by: Vec<i64>) -> Result<Vec<i64>, CoreError> {
        let sql = match self {
            Others::None | Others::Unknown => return Ok(Vec::new()),
            Others::OfField => {
                "SELECT issue_id FROM issue_fields
                 WHERE field_id IN (SELECT value FROM json_each(?1)) AND value IS NOT NULL"
            }
            Others::OfMilestone => {
                "SELECT id FROM issues WHERE milestone_id IN (SELECT value FROM json_each(?1))"
            }
            Others::Parents => return Ok(by),
            Others::SameFiles => return with_the_same_files(conn, &by),
            Others::Tied => {
                "SELECT issues.parent_id FROM json_each(?1) these
                 CROSS JOIN issues ON issues.id = these.value WHERE issues.parent_id IS NOT NULL
                 UNION
                 SELECT relations.to_id FROM json_each(?1) these
                 CROSS JOIN relations
                     ON relations.from_id = these.value AND relations.kind = 'blocks'"
            }
            Others::Naming => {
                "SELECT issues.parent_id FROM json_each(?1) these
                 CROSS JOIN issues ON issues.id = these.value WHERE issues.parent_id IS NOT NULL
                 UNION
                 SELECT issues.id FROM json_each(?1) these
                 CROSS JOIN issues ON issues.parent_id = these.value
                 UNION
                 SELECT relations.to_id FROM json_each(?1) these
                 CROSS JOIN relations
                     ON relations.from_id = these.value AND relations.kind = 'blocks'
                 UNION
                 SELECT issue_id FROM claims WHERE ended_at IS NULL AND kind = 'work'"
            }
            // A claim that hasn't ended belongs to a session that hasn't either.
            Others::Named => {
                "SELECT claims.issue_id FROM json_each(?1) these
                 CROSS JOIN sessions
                     ON sessions.crew_id = these.value AND sessions.ended_at IS NULL
                 CROSS JOIN claims ON claims.session_id = sessions.id AND claims.ended_at IS NULL
                 UNION
                 SELECT issue_id FROM issue_owners
                 WHERE crew_id IN (SELECT value FROM json_each(?1))
                 UNION
                 SELECT id FROM issues WHERE next_for IN (SELECT value FROM json_each(?1))
                 UNION
                 SELECT issue_id FROM reactions WHERE taken_back_at IS NULL
                   AND author IN (SELECT 'crew:' || value FROM json_each(?1))
                 UNION
                 SELECT issue_id FROM issue_fields WHERE value IS NOT NULL
                   AND author IN (SELECT 'crew:' || value FROM json_each(?1))
                 UNION
                 SELECT v.issue_id FROM issue_fields v JOIN own_fields f ON f.id=v.field_id
                 WHERE json_type(v.value)='integer' AND json_extract(f.kind, '$') = 'person'
                   AND v.value IN (SELECT CAST(value AS TEXT) FROM json_each(?1))
                 UNION
                 SELECT id FROM issues
                 WHERE created_by IN (SELECT 'crew:' || value FROM json_each(?1))"
            }
            Others::AtWork => {
                "SELECT issue_id FROM claims
                 WHERE ended_at IS NULL AND kind = 'work' AND json_array_length(?1) > 0
                 UNION SELECT ip.issue_id FROM issue_pulls ip JOIN pull_requests p ON p.id=ip.pull_id
                 WHERE ip.kind IN ('part','finishes') AND p.state IN ('open','draft') AND p.changed_files IS NOT NULL
                 AND json_array_length(?1)>0"
            }
            Others::Claimed => {
                "SELECT issue_id FROM claims
                 WHERE ended_at IS NULL AND json_array_length(?1) > 0"
            }
            Others::ToCheck => {
                "SELECT issues.id FROM json_each(?1) these
                 CROSS JOIN statuses
                     ON statuses.team_id = these.value AND statuses.kind = 'needs_check'
                 CROSS JOIN issues ON issues.status_id = statuses.id"
            }
            Others::Around => {
                "SELECT issues.parent_id FROM json_each(?1) these
                 CROSS JOIN issues ON issues.id = these.value WHERE issues.parent_id IS NOT NULL
                 UNION
                 SELECT issues.id FROM json_each(?1) these
                 CROSS JOIN issues ON issues.parent_id = these.value
                 UNION
                 SELECT relations.to_id FROM json_each(?1) these
                 CROSS JOIN relations ON relations.from_id = these.value
                 UNION
                 SELECT relations.from_id FROM json_each(?1) these
                 CROSS JOIN relations ON relations.to_id = these.value
                 UNION
                 SELECT other.issue_id FROM json_each(?1) these
                 CROSS JOIN issue_pulls ip ON ip.issue_id = these.value
                 CROSS JOIN issue_pulls other ON other.pull_id = ip.pull_id"
            }
            Others::Wearing => {
                "SELECT issue_id FROM issue_labels
                 WHERE label_id IN (SELECT value FROM json_each(?1))"
            }
            Others::OfRepo => {
                "SELECT issue_pulls.issue_id FROM json_each(?1) these
                 CROSS JOIN pull_requests ON pull_requests.repo_id = these.value
                 CROSS JOIN issue_pulls ON issue_pulls.pull_id = pull_requests.id"
            }
            Others::OfTeam => {
                "WITH its(id, parent) AS MATERIALIZED (
                     SELECT id, parent_id FROM issues
                     WHERE team_id IN (SELECT value FROM json_each(?1)))
                 SELECT id FROM its
                 UNION
                 SELECT parent FROM its WHERE parent IS NOT NULL
                 UNION
                 SELECT issues.id FROM its CROSS JOIN issues ON issues.parent_id = its.id
                 UNION
                 SELECT relations.to_id FROM its
                 CROSS JOIN relations
                     ON relations.from_id = its.id AND relations.kind = 'blocks'"
            }
            Others::Column => {
                "SELECT issues.id FROM json_each(?1) these
                 CROSS JOIN issues ON issues.status_id = these.value"
            }
        };
        if by.is_empty() {
            return Ok(Vec::new());
        }
        numbers(conn, sql, &by)
    }
}

/// Whether somebody who is retired finished one of these. Next to their names stands how many
/// that are.
fn finished_by_the_retired(conn: &Connection, issues: &BTreeSet<i64>) -> Result<bool, CoreError> {
    let sql = "SELECT 1 FROM json_each(?1) these
               CROSS JOIN claims ON claims.issue_id = these.value
                   AND claims.kind = 'work' AND claims.end_reason IN ('finished', 'merged')
               JOIN crew ON crew.id = claims.crew_id AND crew.trashed_at IS NOT NULL";
    Ok(conn
        .prepare(sql)?
        .exists([serde_json::to_string(issues)?])?)
}

/// The numbers that a query gives for a list of numbers.
fn numbers(conn: &Connection, sql: &str, these: &[i64]) -> Result<Vec<i64>, CoreError> {
    let these = serde_json::to_string(these)?;
    let mut statement = conn.prepare(sql)?;
    let found = statement
        .query_map([these], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(found)
}

/// The IDs of issues, by team and number, those in the trash too.
fn ids(conn: &Connection, issues: &BTreeSet<i64>) -> Result<Vec<String>, CoreError> {
    let mut statement = conn.prepare(
        "SELECT teams.prefix || '-' || issues.number FROM json_each(?1) these
         CROSS JOIN issues ON issues.id = these.value
         JOIN teams ON teams.id = issues.team_id
         ORDER BY teams.prefix, issues.number",
    )?;
    let ids = statement
        .query_map(params![serde_json::to_string(issues)?], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(ids)
}
