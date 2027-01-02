//! What can be taken back, and what can't and why. The history goes by it when it shows
//! which lines can be, and so does whoever takes one back.
//!
//! It is a list of what can be. Whatever isn't in it can't, also what comes later and
//! nobody thought of.

use std::collections::HashSet;

use nonlinear_wire::UndoReason;
use rusqlite::{Connection, OptionalExtension, params};

use crate::CoreError;
use crate::accounts::why_it_stays;
use crate::edit_rules::{Kind, changed_by};
use crate::issues::{is_there, issue_name, why_hidden};
use crate::label_join::{is_of_a_join, wears};

/// The way back from an event.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Way {
    /// An edit that goes from what is after to what is before.
    Edit(Kind),
    Canvas,
    /// Undo the warning with the edit that first marked the issue.
    Outside,
    /// Two issues are no longer tied to each other.
    Untie,
    NotRelated,
    /// They are again.
    Tie,
    /// An issue goes back to its team.
    Team,
    /// An account gets back its name.
    Account,
    /// Something comes out of the trash.
    PutBack,
    /// Or goes there again.
    Trash,
    /// A verdict still waiting for the owner goes into the trash with its mark.
    Verdict,
    /// The owner is called again what they were called before.
    Called,
    Bell,
    View,
    Favorites,
    ChatContext,
    SameTool,
    Snooze,
    SaveField,
    Fill,
    Pause,
    CrewTalk,
    GitWork,
    OfferChoice,
    KeepConversations,
    WaitsForMe,
    /// The window looks as it did before.
    Wear,
    /// A saved look or a font has its name from before.
    Renamed,
    /// A page lies where it lay before.
    MovedPage,
    Automation,
    NoteState,
    Initiative,
    CycleDates,
    Template,
    HouseRule,
    Milestone,
    Update,
    Triage,
    /// The result of a vote stands on the page of its issue again, or goes.
    Settled,
    /// A note or a design that was put on an issue.
    Filed,
    Review,
    // Removing a reason must also undo the decision that came with it.
    Reason,
    /// The labels of something that had them changed when two labels were joined, or when
    /// that was taken back. As an edit, unless it is in the trash by now.
    Worn(Kind),
    /// Two labels that were joined are two again, or the other way round. All that changed
    /// goes back by its own events, and this only says so.
    Joined,
    /// Nothing has to be done: it only came with what is taken back.
    None,
    /// There is none.
    Never,
}

impl Way {
    fn is_of_the_trash(self) -> bool {
        matches!(self, Way::PutBack | Way::Trash)
    }
}

const END_CLAIM: &str = "The end of a claim can't be undone, because an agent has already acted on it. Give \
     the issue to somebody instead.";

/// The calls whose changes can be taken back, and for all others why they can't.
const CALLS: &[(&str, Result<(), &str>)] = &[
    ("canvas_new", Err(NEW)),
    ("canvas_draw", Ok(())),
    ("canvas_undo", Ok(())),
    ("canvas_release", Ok(())),
    (
        "give_note",
        Err("You can’t undo a request once it’s sent. Resolve the note instead."),
    ),
    (
        "ask_instead",
        Err("You can’t undo a request once it’s sent. Stop waiting for the screen instead."),
    ),
    ("canvas_screen", Ok(())),
    ("screen_back", Ok(())),
    ("canvas_back", Ok(())),
    ("change_part", Ok(())),
    ("canvas_picture", Ok(())),
    ("add_to_issue", Ok(())),
    (
        "ask_screens",
        Err(
            "You can’t undo a request once it’s sent. Remove the empty screens from the canvas \
             instead.",
        ),
    ),
    (
        "ask_opinions",
        Err("You can’t undo a request once it’s sent. Resolve its notes instead."),
    ),
    ("add_note", Err(NEW)),
    (
        "answer_note",
        Err("You can’t undo a reply. Add another reply to correct it."),
    ),
    ("settle_note", Ok(())),
    (
        "place_note",
        Err("Choose another spot for the note on the canvas or other lines in the Code tab."),
    ),
    ("import", Err(IMPORTED)),
    ("keep_raw", Err(IMPORTED)),
    ("add_link", Ok(())),
    ("add_label", Ok(())),
    ("add_team_like", Ok(())),
    ("check", Ok(())),
    ("call_owner", Ok(())),
    ("follow", Ok(())),
    ("view_bell", Ok(())),
    ("save_view", Ok(())),
    ("set_favorites", Ok(())),
    ("set_chat_context", Ok(())),
    ("same_tool", Ok(())),
    ("snooze", Ok(())),
    ("save_field", Ok(())),
    ("judge", Ok(())),
    ("save_automation", Ok(())),
    ("automation_run", Ok(())),
    ("skip_automation", Ok(())),
    (
        "undo_automation",
        Err("Review the affected issues before repeating this change."),
    ),
    ("save_initiative", Ok(())),
    (
        "ask_for_vote",
        Err("An agent may have heard of this vote already. End the vote instead."),
    ),
    (
        "vote",
        Err("You can’t undo a vote. Vote again before it ends."),
    ),
    (
        "end_vote",
        Err("The estimates were shown when this vote ended. Start another vote instead."),
    ),
    ("review", Ok(())),
    (
        "ask_about_idea",
        Err("Agents may have received the request. End the round instead."),
    ),
    (
        "request_opinions",
        Err("Agents may have received the request. End the round instead."),
    ),
    (
        "opinion",
        Err("You can change your answer until the round ends."),
    ),
    (
        "end_opinions",
        Err("The round has ended. Ask again instead."),
    ),
    (
        "choose_summary_writer",
        Err("Choose another agent before the summary arrives."),
    ),
    ("settle_vote", Ok(())),
    ("cycle_dates", Ok(())),
    ("save_template", Ok(())),
    ("save_house_rule", Ok(())),
    ("save_milestone", Ok(())),
    ("discard_update", Ok(())),
    ("draft_update", Ok(())),
    ("edit_update", Ok(())),
    (
        "publish_update",
        Err("Someone may have read this update. Edit it on the project’s Updates tab."),
    ),
    ("set_triage_rule", Ok(())),
    ("merge_rules", Ok(())),
    ("work_repo", Ok(())),
    ("trust_author", Ok(())),
    ("may_merge", Ok(())),
    ("link_pull", Ok(())),
    ("work_folder", Ok(())),
    ("goes_first", Ok(())),
    (
        "started",
        Err("The work folder is on disk. End the claim to stop working there."),
    ),
    ("set_crew_talk", Ok(())),
    ("stop_all", Err("Choose Resume work in Crew instead.")),
    ("resume_all", Err("Choose Stop everything in Crew instead.")),
    ("pause", Ok(())),
    ("ask_pause", Ok(())),
    ("undo_since", Ok(())),
    ("go_on", Ok(())),
    ("set_waits_for_me", Ok(())),
    ("join_labels", Ok(())),
    // Only by the owner who has just filed it, see `why_not_in_history`.
    ("create_issue", Ok(())),
    ("create_many", Ok(())),
    ("build_opinion", Ok(())),
    ("take_offer", Ok(())),
    ("leave_offer", Ok(())),
    ("edit", Ok(())),
    ("move_to_team", Ok(())),
    ("move_crew", Ok(())),
    ("place", Ok(())),
    ("put_back", Ok(())),
    ("relate", Ok(())),
    ("rename_account", Ok(())),
    ("rename_crew", Ok(())),
    ("set_status", Ok(())),
    ("stuck", Ok(())),
    ("trash", Ok(())),
    ("undo", Ok(())),
    ("unrelate", Ok(())),
    ("rename_font", Ok(())),
    ("rename_look", Ok(())),
    ("move_page", Ok(())),
    ("set_look", Ok(())),
    ("not_related", Ok(())),
    // ---- An agent went on from there ----
    (
        "answer",
        Err(
            "An answer can't be undone, because an agent has already acted on it. Leave a comment \
             if something else is right.",
        ),
    ),
    (
        "ask",
        Err("A question can't be undone, because an agent waits for its answer."),
    ),
    (
        "claim",
        Err(
            "A claim can't be undone, because an agent has already acted on it. End the claim \
             instead.",
        ),
    ),
    (
        "done",
        Err(
            "Marking an issue done can't be undone, because an agent has already acted on it. \
             Give the issue another status instead.",
        ),
    ),
    ("end_claim", Err(END_CLAIM)),
    (
        "handoff",
        Err("A handoff can't be undone, because an agent has already acted on it."),
    ),
    // ---- What the owner has seen ----
    (
        "mark_read",
        Err("You can’t undo marking an item as read. You can still find it in Inbox."),
    ),
    (
        "prove",
        Err(
            "Proof can't be undone, because an agent has already acted on it. \
             Change what \"done\" means instead.",
        ),
    ),
    (
        "reject_report",
        Err("This can't be undone, because an agent has already acted on it. Answer its question."),
    ),
    (
        "report_answer",
        Err(
            "An answer can't be undone, because an agent has already acted on it. If you never \
             said that, reject it.",
        ),
    ),
    (
        "unclaim",
        Err(
            "The end of a claim can't be undone, because an agent has already acted on it. Give \
             the issue to somebody instead.",
        ),
    ),
    (
        "saw_pulls",
        Err(
            "This can't be undone, because it came from GitHub. Give the issue another status \
             instead.",
        ),
    ),
    // ---- What is new ----
    (
        "add_crew",
        Err("You can’t undo adding a crew member. Retire them instead."),
    ),
    ("add_label_to_team", Err(NEW)),
    ("add_account", Err(ACCOUNT)),
    ("add_project", Ok(())),
    ("add_status", Ok(())),
    ("add_team", Ok(())),
    ("add_font", Err(NEW)),
    ("save_look", Err(NEW)),
    ("attach", Ok(())),
    (
        "attach_text",
        Err("Open an earlier version of the file and choose Restore as new version."),
    ),
    ("attach_printed", Ok(())),
    ("attach_to_page", Ok(())),
    ("react", Err("Select the same reaction again to remove it.")),
    ("set_field", Ok(())),
    ("comment", Ok(())),
    (
        "say",
        Err("Someone may have read this message. Send a correction in the room."),
    ),
    ("read_room", Err(OWN)),
    ("read_new", Err(OWN)),
    ("seen_room", Err(OWN)),
    ("list_room", Err(SETTING)),
    ("learn", Err(NEW)),
    ("decide_from", Err(NEW)),
    ("add_docs_folder", Err(NEW)),
    (
        "change_docs_folder",
        Err("Open folder settings to change access again."),
    ),
    (
        "write_docs_text",
        Err("Open Changes by Nonlinear in the folder to restore a version."),
    ),
    (
        "finish_docs_text",
        Err("Open Changes by Nonlinear in the folder to restore a version."),
    ),
    ("new_page", Ok(())),
    ("duplicate_page", Ok(())),
    (
        "write_page",
        Err("Open Versions to restore an earlier version of this page."),
    ),
    (
        "answer_suggestions",
        Err("Open the page’s past suggestions to undo this answer."),
    ),
    ("change_page", Err("Open the page to change it again.")),
    ("check_page", Err("Open the page to check it again.")),
    (
        "page_wrong",
        Err("Check the page again to clear this note."),
    ),
    ("resolve", Err(NEW)),
    // ---- Chats with AI models ----
    ("save_company_key", Err(SETTING)),
    (
        "company_key_state",
        Err("Undo can't restore access. Update the key in Settings."),
    ),
    ("all_keys_limit", Err(SETTING)),
    ("pick_key_model", Err(SETTING)),
    ("chat_new", Err(NEW)),
    (
        "chat_lead",
        Err("To change the orchestrator’s chat, open the project’s plan."),
    ),
    (
        "bring_in",
        Err("Choose “Move new copies to Trash” in the import result."),
    ),
    ("keep_conversations", Ok(())),
    ("move_old_conversations", Ok(())),
    ("mac_llama", Err(SETTING)),
    (
        "chat_say",
        Err(
            "You can't undo sending a chat message, because a model may have read it. \
             To remove the chat, move it to Trash.",
        ),
    ),
    (
        "chat_again",
        Err(
            "You can't undo regenerating a reply, because a model may have begun to answer. Stop \
             the answer if it shouldn't come.",
        ),
    ),
    ("chat_branch", Err(NEW)),
    ("chat_chapter", Err(OF_A_CHAT)),
    ("chat_rename", Err(OF_A_CHAT)),
    ("chat_set_model", Err(OF_A_CHAT)),
    ("chat_tune", Err(OF_A_CHAT)),
    ("set_tuning_usual", Err(SETTING)),
    // ---- The owner's own models. What opens one needs the Mac's own yes each time, so
    // nothing of it comes back by an undo. ----
    (
        "mac_engine_at",
        Err("Undo can't change where to find the program. Choose its old location again."),
    ),
    (
        "mac_model_add",
        Err("You can't undo adding a model. Put it away instead."),
    ),
    (
        "mac_model_change",
        Err("A change to a model can't be undone. Set the model as it was instead."),
    ),
    ("refresh_action", Err(OF_A_CHAT)),
    ("refresh_accept", Err(OWN)),
    ("chat_lookup", Err(OWN)),
    ("chat_said", Err(OWN)),
    ("chats_were_cut_off", Err(OWN)),
    // ---- What is gone ----
    ("empty_trash", Err("Permanent removal can't be undone.")),
    // What is said of it goes by what has become of it since.
    ("remove_account", Err(GONE_ACCOUNT)),
    // ---- Settings ----
    (
        "answer_name_folder",
        Err("This can't be undone. Give the folder the other answer instead."),
    ),
    ("ask_about_folders", Err(SETTING)),
    ("count_tokens", Err(SETTING)),
    ("set_pref", Err(SETTING)),
    (
        "code_save",
        Err("Open Earlier versions in the Code tab to put this file back."),
    ),
    (
        "set_draft",
        Err("A draft can't be undone. Edit the draft instead."),
    ),
    ("set_second_backup_folder", Err(SETTING)),
    // ---- What agents and Nonlinear do for themselves ----
    ("after_going_back", Err(OWN)),
    ("ask_for_handoffs", Err(OWN)),
    ("asked_from", Err(OWN)),
    ("backup.failed", Err(OWN)),
    ("backup.made", Err(OWN)),
    ("backup.told", Err(OWN)),
    ("bring_states", Err(OWN)),
    ("cut_off", Err(OWN)),
    ("finish_emptying", Err(OWN)),
    ("forget_old_replies", Err(OWN)),
    ("go_back", Err(OWN)),
    ("keep_state", Err(OWN)),
    ("note_hooks", Err(HOOKS)),
    ("note_watched", Err(OWN)),
    ("name_in_folder", Err(OWN)),
    ("replace_keys", Err(OWN)),
    ("run_cleared", Err(OWN)),
    ("run_ended", Err(OWN)),
    ("run_heard", Err(OWN)),
    ("run_limit", Err(OWN)),
    ("run_started", Err(OWN)),
    ("run_wrapped", Err(OWN)),
    ("session_run", Err(OWN)),
    ("sign_off", Err(OWN)),
    ("sign_on", Err(OWN)),
    ("system_notice", Err(OWN)),
    ("take_away_leftover", Err(OWN)),
    ("told", Err(OWN)),
    ("trouble", Err(OWN)),
];

const CLOSED: &str = "Closing a notice can't be undone.";
const NEW: &str = "You can't undo creating an item. Move it to Trash instead.";
const ACCOUNT: &str =
    "You can’t undo adding an account. Remove it in Settings > AI accounts instead.";
const GONE_ACCOUNT: &str = "Removing an account can't be undone.";
const HOOKS: &str = "You can’t undo changes to another program’s settings here. Go to \
                     Settings > AI accounts > Activity from each program.";
pub(crate) const IMPORTED: &str =
    "An import can't be undone. Check the original and make another copy.";
const SETTING: &str = "Undo doesn't apply to settings. Choose the previous value again.";
const OF_A_CHAT: &str = "History doesn't store chat text, including previous names and settings. \
                         Restore the previous value manually.";
const OWN: &str = "This can't be undone, because it wasn't a change to anything of yours.";
const UNKNOWN: &str = "This can't be undone.";
const REMOVED: &str = "This can't be undone, because what it was about was permanently removed.";
const CHECKED: &str = "A check can't be undone, because an agent has already acted on it. Give the \
                       issue \
             another status instead.";
const UNDONE: &str = "This was already undone. Nothing changed.";
const CAME_ALONG: &str = "This was part of another change. Undo that change to undo both.";

/// What `events` have for a row that was emptied from the trash.
pub(crate) const GONE: &str = r#"{"removed":true}"#;

/// For a query that reads an event long after it was written, such as a notice that nobody has heard
/// yet: its row may have been emptied since, with the number of what it was about. Without this, one
/// such row fails the whole query, and with it everything else that somebody was to hear.
pub(crate) fn still_says(event: &str) -> String {
    format!("{event}.after <> '{GONE}'")
}

/// The way back from an event of this kind, if the call that made it can be taken back.
pub(crate) fn way(kind: &str) -> Way {
    if kind != "issue.own"
        && let Some((of, _)) = changed_by(kind)
    {
        return Way::Edit(of);
    }
    match kind {
        "canvas.change" => Way::Canvas,
        "issue.relate" | "issue.wait_pull" => Way::Untie,
        "issue.not_related" => Way::NotRelated,
        "issue.unrelate" | "issue.release_pull" => Way::Tie,
        "issue.team" => Way::Team,
        "account.rename" => Way::Account,
        "owner.name" => Way::Called,
        "bell.set" => Way::Bell,
        "view.save" => Way::View,
        "owner.favorites" | "owner.sidebar" => Way::Favorites,
        "owner.chat_context" => Way::ChatContext,
        "owner.tools" => Way::SameTool,
        "issue.snooze" | "issue.snooze_time" => Way::Snooze,
        "own_field.save" => Way::SaveField,
        "issue.own" => Way::Fill,
        "automation.save" => Way::Automation,
        "automation.run" | "automation.tell" | "automation.stop" => Way::None,
        "initiative.trash" | "automation.trash" => Way::PutBack,
        "initiative.put_back" | "automation.put_back" => Way::Trash,
        "initiative.save" => Way::Initiative,
        "cycle.dates" => Way::CycleDates,
        "cycle.end" => Way::None,
        "house_rule.save" => Way::HouseRule,
        "house_rule.trash" => Way::PutBack,
        "house_rule.put_back" => Way::Trash,
        "template.save" => Way::Template,
        "template.trash" => Way::PutBack,
        "template.put_back" => Way::Trash,
        "milestone.save" => Way::Milestone,
        "update.draft" | "update.discard" | "update.edit" => Way::Update,
        "milestone.trash" => Way::PutBack,
        "milestone.put_back" => Way::Trash,
        "team.triage" => Way::Triage,
        "issue.review" => Way::Review,
        "vote.settle" => Way::Settled,
        "canvas.filed" => Way::Filed,
        "crew.talk" => Way::CrewTalk,
        "owner.pause" => Way::Pause,
        "team.merging"
        | "repo.work"
        | "repo.folder"
        | "repo.merge_approval"
        | "repo.trust"
        | "pull.link" => Way::GitWork,
        "chat.offer_choice" => Way::OfferChoice,
        "chat.keep" => Way::KeepConversations,
        "owner.waits_for_me" => Way::WaitsForMe,
        "look.wear" => Way::Wear,
        "font.name" | "look.name" => Way::Renamed,
        "page.move" => Way::MovedPage,
        "label.join" | "label.unjoin" => Way::Joined,
        // Taking back that an issue was filed puts it into the trash, as long as nothing has
        // happened to it.
        "issue.create" => Way::Trash,
        "docs_folder.trash" | "page.trash" | "message.trash" | "view.trash" | "own_field.trash"
        | "font.trash" | "look.trash" | "canvas.trash" | "note.trash" | "link.trash"
        | "attachment.trash" | "brain.trash" | "chat.trash" | "comment.trash" | "crew.retire"
        | "status.trash" | "issue.trash" | "label.trash" | "project.trash" | "team.trash" => {
            Way::PutBack
        }
        "font.put_back"
        | "look.put_back"
        | "canvas.put_back"
        | "note.put_back"
        | "link.put_back"
        | "attachment.put_back"
        | "brain.put_back"
        | "view.put_back"
        | "own_field.put_back"
        | "message.put_back"
        | "docs_folder.put_back"
        | "page.put_back"
        | "chat.put_back"
        | "comment.put_back"
        | "crew.bring_back"
        | "issue.put_back"
        | "status.put_back"
        | "label.put_back"
        | "project.put_back"
        | "team.put_back" => Way::Trash,
        "issue.outside" => Way::Outside,
        // The claim that a drag ended, and what its session did then. A label that was made
        // on the way stays, and a column that was numbered anew has the same order. A file
        // that a new issue was filed with goes where the issue goes. What the owner began to
        // write for an issue went with it to another team, and goes back with it: the move
        // itself does that.
        "attachment.add" | "board.renumber" | "canvas.issue" | "claim.end" | "draft.set"
        | "label.create" | "note.issue" | "note.line" | "session.end" | "chat.took_offer" => {
            Way::None
        }
        // The old history has no destination to check before restoring a yes.
        "repo.approve" => Way::Never,
        _ => Way::Never,
    }
}

pub(crate) fn is_of_the_trash(ways: &[(i64, Way)]) -> bool {
    ways.iter().any(|(_, way)| way.is_of_the_trash())
}

/// Whether anything that this call does can go back.
pub(crate) fn goes_back(op: &str) -> bool {
    op == "say" || CALLS.iter().any(|(name, way)| *name == op && way.is_ok())
}

#[derive(Debug, Clone, Copy)]
enum Refusal {
    Removed,
    Account,
    Other(&'static str),
}

impl Refusal {
    fn message(self) -> &'static str {
        match self {
            Self::Removed => REMOVED,
            Self::Account => GONE_ACCOUNT,
            Self::Other(why) => why,
        }
    }
}

/// What can be done about the events of one call.
#[derive(Debug, Clone)]
pub(crate) struct Verdict {
    /// Each event and the way back from it, the first one first.
    pub ways: Vec<(i64, Way)>,
    /// Distinct issues in the whole step, including those on other pages.
    pub issues: usize,
    pub undone_by: Option<String>,
    /// Something about somebody of the crew is among them.
    pub of_the_crew: bool,
    pub check_in_trash: Option<String>,
    /// A direct request can still work when the history points elsewhere.
    not_offered: Option<&'static str>,
    refused: Option<Refusal>,
}

impl Verdict {
    /// Why this event can't be taken back. Nothing if it can.
    pub(crate) fn why_not(&self, event: i64) -> Option<&'static str> {
        self.refused
            .map(Refusal::message)
            .or_else(|| self.came_along(event).then_some(CAME_ALONG))
    }

    fn came_along(&self, event: i64) -> bool {
        !self
            .ways
            .iter()
            .any(|(id, way)| *id == event && *way != Way::None)
    }

    pub(crate) fn of(conn: &Connection, step: i64) -> Result<Verdict, CoreError> {
        // They were all made in one change, so they stand one after the other.
        let mut statement = conn.prepare_cached(
            "SELECT id, kind, op, step IS ?1, before = ?2,
                 iif(json_valid(before), before -> 'with' IS NOT NULL, 0)
                 OR iif(kind='issue.cycle' AND json_valid(after), after ->> 'carried' IS NOT NULL, 0), issue_id,
                 actor = 'owner',
                 iif(kind = 'ask.answer' AND json_valid(after),
                     ifnull((SELECT crew_id IS NULL FROM asks WHERE id = events.after ->> 'ask'),
                            0), 0),
                 iif(json_valid(before), before ->> 'account', NULL),
                 iif(kind = 'check.pass' AND json_valid(after), after ->> 'waits' IS 1, 0),
                 iif(kind='attachment.add' AND json_valid(after), after ->> 'version' IS 1, 0)
             FROM events WHERE id >= ?1 ORDER BY id",
        )?;
        let mut rows = statement.query((step, GONE))?;
        let mut ways = Vec::new();
        let mut check_in_trash = None;
        let mut issues = HashSet::new();
        let mut list = false;
        let mut put_back = false;
        let mut automated_trash = false;
        let mut team_trash = false;
        // An opinion plan edits an existing issue and files new ones in the same step.
        let mut plan_parts = HashSet::new();
        // Where the status of an issue changed, and which issues went into the trash or came
        // back by themselves.
        let (mut moved, mut binned) = (Vec::new(), HashSet::new());
        let (mut refused, mut of_the_crew, mut filed) = (None, false, false);
        let mut added_comment = None;
        // Of each event, whether it changed the labels of something.
        let (mut worn, mut joined) = (Vec::new(), false);
        while let Some(row) = rows.next()? {
            if !row.get::<_, bool>(3)? {
                break;
            }
            let (kind, op): (String, Option<String>) = (row.get(1)?, row.get(2)?);
            let (id, issue): (i64, Option<i64>) = (row.get(0)?, row.get(6)?);
            let origin = if matches!(op.as_deref(), Some("undo" | "undo_since"))
                && (kind.starts_with("issue.")
                    || matches!(kind.as_str(), "comment.trash" | "comment.put_back"))
            {
                original_action(conn, id)?
            } else {
                None
            };
            let source = origin.as_ref().map(|(_, op)| op.as_str()).or(op.as_deref());
            // A run can be undone from Automations before the owner takes
            // back the original edit. Leave that run out the second time.
            if source == Some("automation_run")
                && (id != step || origin.is_some())
                && run_taken_back(conn, origin.as_ref().map_or(id, |(id, _)| *id))?
            {
                continue;
            }
            if source == Some("build_opinion")
                && matches!(
                    kind.as_str(),
                    "issue.create" | "issue.trash" | "issue.put_back"
                )
            {
                plan_parts.extend(issue);
            }
            worn.push(wears(&kind));
            joined |= is_of_a_join(&kind);
            let call = CALLS.iter().find(|(name, _)| op.as_deref() == Some(*name));
            of_the_crew |= kind.starts_with("crew.");
            let along = row.get::<_, bool>(5)?;
            // A deciding verdict moved the issue on and still stands.
            let way = match (op.as_deref(), kind.as_str()) {
                // Undo restores unsaved words along with the discarded draft.
                (Some("discard_update"), "update.draft") => Way::None,
                // The sub-issue goes to Trash with its initial status.
                (Some("build_opinion"), "issue.status") => Way::None,
                (Some("undo" | "undo_since"), "check.wait") => Way::Verdict,
                // A batch can mix a check with edits to other issues.
                (_, "comment.trash" | "comment.put_back") if source == Some("check") => {
                    Way::Verdict
                }
                (_, "comment.add" | "comment.trash" | "comment.put_back")
                    if matches!(source, Some("judge" | "automation_run" | "add_to_issue")) =>
                {
                    Way::Reason
                }
                // Changing the threshold recalculates Waiting, also on Undo and Redo.
                (_, "ask.new" | "ask.answer")
                    if matches!(ways.first(), Some((_, Way::CrewTalk)))
                        && (kind == "ask.new" || row.get(8)?) =>
                {
                    Way::None
                }
                // Nonlinear's own notice that no reviewer is left follows the review each time.
                (_, "ask.new" | "ask.answer")
                    if matches!(ways.first(), Some((_, Way::Review)))
                        && (kind == "ask.new" || row.get(8)?) =>
                {
                    Way::None
                }
                // That notice goes with its issue. The next review brings it back if it's needed.
                (Some("trash"), "ask.answer") if row.get(8)? => Way::None,
                // Restoring a team can turn off access to Mac folders. Keep its notice.
                (Some("put_back" | "undo" | "undo_since"), "ask.new") => Way::None,
                (Some("settle_note" | "undo" | "undo_since"), "note.state") => Way::NoteState,
                (
                    Some("skip_automation" | "undo" | "undo_since"),
                    "automation.skip" | "automation.unskip",
                ) => Way::Automation,
                (Some("check"), "comment.add") => Way::None,
                (Some("check"), "check.pass") if row.get(10)? => Way::Verdict,
                _ if along => Way::None,
                (Some("comment" | "say" | "attach_printed"), "comment.add")
                | (Some("add_team" | "add_team_like"), "team.add")
                | (Some("add_project"), "project.add")
                | (Some("add_link"), "link.add")
                | (Some("add_status"), "status.add")
                | (Some("new_page"), "page.new") => Way::Trash,
                // Only the root of a copy goes to Trash. Its children follow it.
                (Some("duplicate_page"), "page.new") if id == step => Way::Trash,
                (Some("duplicate_page"), "page.new" | "page.move") => Way::None,
                (Some("attach" | "attach_to_page" | "attach_printed"), "attachment.add")
                    if row.get(11)? =>
                {
                    Way::Trash
                }
                // The first picture goes to Trash with the canvas. Redo brings both back.
                // What was said about it stays in the thread. The screen waits again.
                (Some("canvas_release"), "note.answer") => Way::None,
                (Some("canvas_picture"), "canvas.new") => Way::Trash,
                (Some("canvas_picture"), "canvas.change")
                    if matches!(ways.first(), Some((_, Way::Trash))) =>
                {
                    Way::None
                }
                _ => way(&kind),
            };
            if source == Some("add_to_issue")
                && matches!(&*kind, "comment.add" | "comment.put_back")
            {
                added_comment = Some(id);
            }
            refused = refused.or(if row.get(4)? {
                Some(Refusal::Removed)
            } else {
                match call {
                    None => Some(Refusal::Other(UNKNOWN)),
                    // Nobody asked it, so nobody went on from the answer.
                    Some((_, Err(_))) if row.get(8)? => Some(Refusal::Other(CLOSED)),
                    Some(("cycle_dates", _)) if kind == "cycle.end" => {
                        Some(Refusal::Other("Starting a cycle early can’t be undone."))
                    }
                    Some(("remove_account", _)) => Some(Refusal::Account),
                    Some(("take_offer", _)) if kind == "claim.end" => {
                        Some(Refusal::Other(END_CLAIM))
                    }
                    Some(("settle_note", _)) if kind == "note.settle" => Some(Refusal::Other(
                        "The note’s previous status wasn’t recorded. Open the note to resolve or reopen it.",
                    )),
                    Some(("say", _)) if kind == "comment.add" => None,
                    Some(("attach_printed", _)) if kind == "attachment.add" && way != Way::Trash => {
                        Some(Refusal::Other("This added a comment and a new file version. Move the comment to Trash, then open Versions to restore an earlier version."))
                    }
                    Some(("attach" | "attach_to_page", _)) if kind == "attachment.add" && way != Way::Trash => {
                        Some(Refusal::Other("This added a new file version. Open Versions to restore an earlier version."))
                    }
                    Some((_, Err(why))) => Some(Refusal::Other(why)),
                    Some(("check", _)) if way == Way::Never => Some(Refusal::Other(CHECKED)),
                    Some(_) if way == Way::Never => Some(Refusal::Other(UNKNOWN)),
                    Some(_) => None,
                }
            });
            if matches!(way, Way::Verdict | Way::Review)
                && let Some(issue) = issue
                && !is_there(conn, issue)?
            {
                check_in_trash = Some(why_hidden(conn, issue, &issue_name(conn, issue)?)?);
            }
            issues.extend(issue);
            if kind == "issue.create" {
                // A list answers only with IDs. Its one Undo lives in the history.
                list = matches!(
                    op.as_deref(),
                    Some("create_many" | "take_offer" | "build_opinion")
                );
                filed = !list;
                // What somebody else filed isn't the owner's to take back like this.
                if !row.get::<_, bool>(7)? {
                    refused = refused.or(Some(Refusal::Other(NEW)));
                }
            }
            match kind.as_str() {
                "team.trash" | "team.put_back" => team_trash = true,
                "issue.status" => moved.push((id, issue)),
                // An unchanged warning is written last. If it came first, it stands alone.
                "issue.outside" if along && id == step => {
                    refused = refused.or(Some(Refusal::Other(
                        "The issue was already marked as having outside text. This only confirmed \
                         the warning, so there is no separate change to take back.",
                    )));
                }
                "account.remove" if matches!(refused, Some(Refusal::Account)) => {
                    refused = Some(Refusal::Other(why_it_stays(conn, row.get(9)?)?));
                }
                "mac_model.away" => {
                    refused = Some(Refusal::Other(
                        "This model was hidden. Show it again in Settings > Local models.",
                    ));
                }
                "mac_model.back" => {
                    refused = Some(Refusal::Other(
                        "This model is shown again. Hide it in Settings > Local models.",
                    ));
                }
                // Both lines of the step show the same reason.
                "mac_model.open" => {
                    refused = Some(Refusal::Other(if op.as_deref() == Some("mac_model_add") {
                        "Undo can't remove a new model or change what it may open. Put it away instead."
                    } else {
                        "Undo can't change what a model may open. Change the model's settings instead."
                    }));
                }
                "issue.trash" | "issue.put_back" if along => {
                    // A project takes its issues with it. The moves made when
                    // their claims ended still belong to the same undo.
                    binned.insert(issue);
                }
                "issue.trash" | "issue.put_back" => {
                    automated_trash |= source == Some("automation_run");
                    put_back |= kind == "issue.put_back" && op.as_deref() == Some("undo");
                    binned.insert(issue);
                }
                _ => {}
            }
            ways.push((id, way));
        }
        // An issue that lost its claim to the trash gets its status back.
        // An automation can put an issue in the trash after an unrelated edit.
        // That edit still has to go back after the issue comes out.
        // Taking back an agent’s work can mix creations with independent
        // edits. Keep those edits when that batch is itself taken back.
        if is_of_the_trash(&ways)
            && !automated_trash
            && plan_parts.is_empty()
            && !conn
                .prepare_cached(
                    "WITH RECURSIVE prior(step) AS (
                SELECT ?1 UNION SELECT e.undoes FROM events e JOIN prior ON prior.step=e.id
                WHERE e.undoes IS NOT NULL)
             SELECT 1 FROM prior JOIN events e ON e.id=prior.step WHERE e.op='undo_since'",
                )?
                .exists([step])?
        {
            moved.retain(|(_, issue)| team_trash || binned.contains(issue));
            for ((id, way), worn) in ways.iter_mut().zip(worn) {
                // Where two labels were joined, the one that went into the trash had nothing
                // on it any more. What had it goes back by itself.
                if let (true, Some(kind)) = (joined, worn) {
                    *way = Way::Worn(kind);
                // Keep the setting and the resulting moves in the same undo.
                } else if !matches!(*way, Way::Joined | Way::KeepConversations)
                    && !way.is_of_the_trash()
                    && !moved.iter().any(|(moved, _)| moved == id)
                {
                    *way = Way::None;
                }
            }
        }
        // Even a step since removed for good may have been taken back first.
        let (latest, undone_by) = match refused {
            None | Some(Refusal::Removed) => undone_by(conn, step)?,
            Some(_) => (step, None),
        };
        // A restored filing can be taken back again only while nothing else has happened to it.
        let mut filing = list.then_some(step);
        if put_back
            && refused.is_none()
            && undone_by.is_none()
            && let Some(first) = original_step(conn, step)?
            && conn.query_row(
                "SELECT op IN ('create_issue', 'create_many', 'build_opinion') OR (op='take_offer' AND kind='issue.create')
                 FROM events WHERE id = ?1",
                [first],
                |r| r.get::<_, bool>(0),
            )?
        {
            filing = Some(first);
        }
        let remove_one = "To remove this issue, move it to Trash.";
        let not_offered = if filed {
            Some(remove_one)
        } else if refused.is_none()
            && undone_by.is_none()
            && let Some(first) = filing
            && crate::trash::changed_since_filing(
                conn,
                if plan_parts.is_empty() {
                    &issues
                } else {
                    &plan_parts
                },
                Some(first),
            )?
        {
            Some(if issues.len() == 1 {
                remove_one
            } else {
                "To remove these issues, move them to Trash."
            })
        } else if refused.is_none()
            && undone_by.is_none()
            && let Some(comment) = added_comment
            && crate::trash::comment_since(conn, comment)?.is_some()
        {
            Some("Its comment was edited or answered since, so it stays on the issue.")
        } else if joined && latest != step {
            // A repeated join can affect different issues. Only its latest count describes Undo.
            Some("Use the newest entry for this merge.")
        } else {
            None
        };
        Ok(Verdict {
            ways,
            issues: issues.len(),
            of_the_crew,
            check_in_trash,
            not_offered,
            refused: refused.or(undone_by.is_some().then_some(Refusal::Other(UNDONE))),
            undone_by,
        })
    }
}

/// The events after this one that can be taken back, for whoever has just made them in one
/// call. Whoever takes back one of them takes back all of them.
pub(crate) fn events_of_step(conn: &Connection, after: i64) -> Result<Vec<i64>, CoreError> {
    let sql = "SELECT min(id) FROM events WHERE id > ?1";
    let first: Option<i64> = conn.query_row(sql, [after], |r| r.get(0))?;
    let Some(first) = first else {
        return Ok(Vec::new());
    };
    let made = Verdict::of(conn, first)?.ways;
    let made = made.into_iter().filter(|(_, way)| *way != Way::None);
    Ok(made.map(|(id, _)| id).collect())
}

/// The step of an event. Nothing if there is no such event, and nothing in that if nobody
/// asked for it.
pub(crate) fn step_of(conn: &Connection, event: i64) -> Result<Option<Option<i64>>, CoreError> {
    let sql = "SELECT step FROM events WHERE id = ?1";
    Ok(conn.query_row(sql, [event], |r| r.get(0)).optional()?)
}

/// The history sends the owner to the trash so they can see what goes with the issue.
/// The Undo shown just after filing still works by the event the owner got back.
pub(crate) fn why_not_in_history(
    verdict: Option<&Verdict>,
    event: i64,
) -> Option<(&str, Option<UndoReason>)> {
    let Some(verdict) = verdict else {
        return Some((OWN, None));
    };
    if let Some(refusal) = verdict.refused {
        let reason = matches!(refusal, Refusal::Removed).then_some(UndoReason::Removed);
        return Some((refusal.message(), reason));
    }
    // Before "take that one back": the other line has no Undo here either.
    if let Some(why) = verdict.not_offered {
        return Some((why, None));
    }
    if verdict.came_along(event) {
        return Some((CAME_ALONG, Some(UndoReason::CameAlong)));
    }
    verdict
        .check_in_trash
        .as_deref()
        .map(|why| (why, Some(UndoReason::CheckInTrash)))
}

/// What can be done about an event, or why nothing can.
pub(crate) fn verdict_on(
    conn: &Connection,
    event: i64,
) -> Result<Result<Verdict, &'static str>, CoreError> {
    if event < 0
        && conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM imported_history WHERE id = -?1)",
            [event],
            |r| r.get::<_, bool>(0),
        )?
    {
        return Ok(Err(IMPORTED));
    }
    let step = step_of(conn, event)?.ok_or_else(|| {
        CoreError::NotFound(format!("There is no line number {event} in the history."))
    })?;
    let Some(step) = step else {
        return Ok(Err(OWN));
    };
    let verdict = Verdict::of(conn, step)?;
    Ok(match verdict.why_not(event) {
        Some(why) => Err(why),
        None => Ok(verdict),
    })
}

/// The latest step and who took this one back, if that still holds. Following later steps makes
/// this stop even if a damaged database says a step took itself back.
fn undone_by(conn: &Connection, step: i64) -> Result<(i64, Option<String>), CoreError> {
    let mut statement = conn.prepare_cached(
        "SELECT step, actor FROM events WHERE undoes = ?1 AND step > ?1 ORDER BY step DESC LIMIT 1",
    )?;
    let (mut at, mut by) = (step, None);
    while let Some((next, actor)) = statement
        .query_row([at], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?
    {
        at = next;
        by = if by.is_none() { Some(actor) } else { None };
    }
    Ok((at, by))
}

/// The last event that belongs to this change: its own, or that of the redo that made it hold
/// again. What others did to the same thing is later than that.
pub(crate) fn last_of(conn: &Connection, event: i64) -> Result<i64, CoreError> {
    let Some(step) = step_of(conn, event)?.flatten() else {
        return Ok(event);
    };
    let latest = undone_by(conn, step)?.0;
    let sql = "SELECT max(id) FROM events WHERE step = ?1";
    let last: Option<i64> = conn.query_row(sql, [latest], |r| r.get(0))?;
    Ok(last.unwrap_or(event).max(event))
}

pub(crate) fn run_taken_back(conn: &Connection, event: i64) -> Result<bool, CoreError> {
    Ok(conn
        .prepare_cached(
            "SELECT coalesce((SELECT first_event<=?1 AND undone IS NOT NULL
                FROM automation_runs WHERE event>=?1 ORDER BY event LIMIT 1),0)",
        )?
        .query_row([event], |r| r.get(0))?)
}

/// A batch can undo several steps. Follow the same issue and, for a comment,
/// the same comment through the batch instead of using its first step.
fn original_action(conn: &Connection, event: i64) -> Result<Option<(i64, String)>, CoreError> {
    Ok(conn.prepare_cached(
        "WITH RECURSIVE back(step, issue) AS (
             SELECT undoes, issue_id FROM events WHERE id=?1
             UNION SELECT e.undoes, issue FROM back JOIN events e
                   ON e.issue_id=back.issue AND e.step=back.step WHERE e.undoes IS NOT NULL)
         SELECT e.id, e.op FROM back JOIN events e ON e.issue_id=back.issue AND e.step=back.step
         JOIN events it ON it.id=?1
         WHERE (e.op IN ('automation_run', 'build_opinion') OR (e.op IN ('check','judge','add_to_issue') AND e.kind='comment.add'))
           AND CASE
             WHEN it.kind IN ('comment.trash','comment.put_back') THEN e.kind='comment.add'
               AND e.after->>'comment'=coalesce(it.before->>'comment',it.after->>'comment')
             WHEN it.kind IN ('issue.trash','issue.put_back') THEN e.kind='issue.trash' OR (e.op='build_opinion' AND e.kind='issue.create')
             WHEN it.kind IN ('issue.snooze','issue.snooze_time') THEN e.kind=it.kind AND e.after=it.after
             WHEN it.kind='issue.status' THEN e.kind=it.kind AND e.after->>'column'=it.after->>'column'
             WHEN it.kind='issue.team' THEN e.kind=it.kind AND e.after->>'team'=it.after->>'team'
             WHEN it.kind='issue.own' THEN e.kind=it.kind AND e.after->>'own_field'=it.after->>'own_field'
               AND e.after->'value'=it.after->'value'
             ELSE e.kind=it.kind AND e.after->'fields'=it.after->'fields'
           END",
    )?.query_row([event], |r| Ok((r.get(0)?, r.get(1)?))).optional()?)
}

/// Follow an undo back to the decision it belongs to. UNION stops even on a loop.
pub(crate) fn original_step(conn: &Connection, event: i64) -> Result<Option<i64>, CoreError> {
    let sql = "WITH RECURSIVE up(step, undoes) AS (
                   SELECT step, undoes FROM events WHERE id = ?1
                   UNION SELECT it.step, it.undoes FROM up
                   JOIN events it ON it.id = up.undoes)
               SELECT min(step) FROM up";
    Ok(conn.prepare_cached(sql)?.query_row([event], |r| r.get(0))?)
}

/// Whether the decision that a step is about held right after the step `at`. The step can have
/// made it, taken it back or done it again: all of those are about the same decision, and the
/// last one of them says whether it holds. One that was made later didn't hold then.
///
/// `undone_by` can't say that. It only knows what came of one step, and somebody can take back
/// a decision by its own line although another step has done it again.
pub(crate) fn held_after(conn: &Connection, step: i64, at: i64) -> Result<bool, CoreError> {
    let Some(first) = original_step(conn, step)? else {
        return Ok(false);
    };
    Ok(last_about(conn, first, at, None)?.is_some_and(|(_, holds)| holds))
}

// The list and a single undo follow the same chain, starting at different steps.
macro_rules! about_it {
    ($first:literal) => {
        concat!(
            "WITH RECURSIVE about_it(step, holds) AS (
                   SELECT ",
            $first,
            ", 1
                   UNION SELECT it.step, NOT holds FROM about_it
                   JOIN events it ON it.undoes = about_it.step) "
        )
    };
}
pub(crate) use about_it;

/// The last step about a decision and whether it left that decision in force.
pub(crate) fn last_about(
    conn: &Connection,
    first: i64,
    at: i64,
    // A pending undo has the last word even before it writes its first event.
    taking_back: Option<i64>,
) -> Result<Option<(i64, bool)>, CoreError> {
    let sql = concat!(
        about_it!("?1"),
        "SELECT step, iif(step = ?3, NOT holds, holds) FROM about_it
               WHERE step <= ?2 ORDER BY step IS ?3 DESC, step DESC LIMIT 1"
    );
    let mut statement = conn.prepare_cached(sql)?;
    Ok(statement
        .query_row(params![first, at, taking_back], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .optional()?)
}

#[cfg(test)]
#[path = "undo_rules_tests.rs"]
mod tests;
