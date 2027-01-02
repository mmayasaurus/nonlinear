//! What the owner is told: what waits for them, and what happened while they were away.
//!
//! What needs an answer or a check stands under "Waiting on you", and never in the Inbox
//! too. So nothing is counted twice.

use serde::{Deserialize, Serialize};

use crate::{AskView, IssueView, Ms};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum BellTarget {
    Issue(String),
    Project(i64),
    View(i64),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Bell {
    Default,
    Everything,
    NeedsMe,
    Nothing,
    View { begins: bool, finished: bool },
}

/// What a line is about.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum InboxKind {
    /// An agent asked the owner something.
    Asked,
    /// An agent passed on what the owner said in chat.
    Reported,
    /// An agent said why an issue is stuck.
    Stuck,
    /// An agent's work is finished, and only the owner can accept it.
    NeedsYourCheck,
    /// Whoever had an issue has it no more, and it isn't finished.
    NeedsSomebody,
    /// Nonlinear itself has trouble.
    FromNonlinear,
    /// Nonlinear asks the owner whether the name in the file of a new folder counts. Neither that
    /// name nor the folder is ever in a notice on the Mac.
    NewFolder,
    /// An agent checked the work and found that it isn't done.
    SentBack,
    /// An agent finished an issue.
    Finished,
    /// A pull request was merged into the repository's main branch.
    Woke,
    Reaction,
    PullMerged,
    NamedYou,
    WentInCircles,
    Triage,
    Automation,
    /// An agent wrote an update for a project, which waits as a draft, or corrected one that is out.
    UpdateDrafted,
    /// An agent wrote to the owner in a thread on a page.
    PageNote,
    /// A vote on an estimate is over, and the owner didn't end it.
    VoteEnded,
    /// The last round of opinions the owner requested is over.
    OpinionsEnded,
    Activity,
    InView,
    /// An agent suggested changes to a page. One line for each page and author, as long as one waits.
    PageSuggested,
    PullComments,
    PullFailed,
    /// An agent wrote to the owner in a note on a canvas, or can't make a screen it was asked for.
    CanvasNote,
    /// Something that this version doesn't know, because a later one wrote it. Who did it,
    /// where and when is known all the same, and it stands in the Inbox like the rest.
    Other,
}

impl InboxKind {
    /// All that this version knows.
    pub const ALL: [InboxKind; 26] = [
        InboxKind::Asked,
        InboxKind::Reported,
        InboxKind::Stuck,
        InboxKind::NeedsYourCheck,
        InboxKind::NeedsSomebody,
        InboxKind::FromNonlinear,
        InboxKind::NewFolder,
        InboxKind::SentBack,
        InboxKind::Finished,
        InboxKind::Woke,
        InboxKind::Reaction,
        InboxKind::PullMerged,
        InboxKind::NamedYou,
        InboxKind::WentInCircles,
        InboxKind::Triage,
        InboxKind::Automation,
        InboxKind::UpdateDrafted,
        InboxKind::PageNote,
        InboxKind::VoteEnded,
        InboxKind::OpinionsEnded,
        InboxKind::Activity,
        InboxKind::InView,
        InboxKind::PageSuggested,
        InboxKind::PullComments,
        InboxKind::PullFailed,
        InboxKind::CanvasNote,
    ];

    /// As it is stored, and as it is written here. `Other` is never stored: the line keeps
    /// the name that it came with.
    pub fn name(self) -> &'static str {
        match self {
            InboxKind::Asked => "asked",
            InboxKind::Reported => "reported",
            InboxKind::Stuck => "stuck",
            InboxKind::NeedsYourCheck => "needs_your_check",
            InboxKind::NeedsSomebody => "needs_somebody",
            InboxKind::FromNonlinear => "from_nonlinear",
            InboxKind::NewFolder => "new_folder",
            InboxKind::SentBack => "sent_back",
            InboxKind::Finished => "finished",
            InboxKind::Woke => "woke",
            InboxKind::Reaction => "reaction",
            InboxKind::NamedYou => "named_you",
            InboxKind::WentInCircles => "went_in_circles",
            InboxKind::Triage => "triage",
            InboxKind::Automation => "automation",
            InboxKind::Activity => "activity",
            InboxKind::InView => "in_view",
            InboxKind::UpdateDrafted => "update_drafted",
            InboxKind::PageNote => "page_note",
            InboxKind::VoteEnded => "vote_ended",
            InboxKind::OpinionsEnded => "opinions_ended",
            InboxKind::PageSuggested => "page_suggested",
            InboxKind::CanvasNote => "canvas_note",
            InboxKind::PullMerged => "pull_merged",
            InboxKind::PullComments => "pull_comments",
            InboxKind::PullFailed => "pull_failed",
            InboxKind::Other => "other",
        }
    }

    /// The kind that is stored with this name.
    pub fn named(name: &str) -> InboxKind {
        let mut known = InboxKind::ALL.into_iter();
        known
            .find(|kind| kind.name() == name)
            .unwrap_or(InboxKind::Other)
    }

    /// Whether it stands under "Waiting on you". Then it is never in the Inbox.
    pub fn waits(self) -> bool {
        match self {
            InboxKind::Asked
            | InboxKind::Reported
            | InboxKind::NeedsYourCheck
            | InboxKind::FromNonlinear
            | InboxKind::NewFolder => true,
            InboxKind::Stuck
            | InboxKind::NeedsSomebody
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
            | InboxKind::PageSuggested
            | InboxKind::CanvasNote
            | InboxKind::Triage
            | InboxKind::PullComments
            | InboxKind::PullFailed
            | InboxKind::PullMerged
            | InboxKind::NamedYou
            | InboxKind::WentInCircles
            | InboxKind::Other => false,
        }
    }

    /// Whether it makes a notice on the Mac as long as the owner hasn't chosen otherwise.
    /// One that this version doesn't know never does: there are no words for it.
    pub fn notifies_at_first(self) -> bool {
        match self {
            InboxKind::Asked
            | InboxKind::Stuck
            | InboxKind::NeedsYourCheck
            | InboxKind::FromNonlinear
            | InboxKind::NewFolder => true,
            InboxKind::Reported
            | InboxKind::NeedsSomebody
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
            | InboxKind::PageSuggested
            | InboxKind::CanvasNote
            | InboxKind::Triage
            | InboxKind::PullComments
            | InboxKind::PullFailed
            | InboxKind::PullMerged
            | InboxKind::NamedYou
            | InboxKind::WentInCircles
            | InboxKind::Other => false,
        }
    }
}

/// The current name and location of a thread, even after moving the page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageNoteLink {
    pub id: i64,
    pub project: Option<i64>,
    pub name: String,
    pub note: i64,
    /// It isn't a note but a suggestion, whose thread the owner has written in.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<bool>"))]
    pub suggestion: bool,
}

/// A note on a canvas that the line is about, with the name of today.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CanvasNoteLink {
    pub canvas: i64,
    pub title: String,
    pub note: i64,
}

/// A page with suggestions of the agent that the line is about.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageSuggestedLink {
    pub id: i64,
    pub project: Option<i64>,
    pub name: String,
    /// How many of them wait.
    pub waiting: u32,
}

/// One thing that happened. It has no words of its own: `by` and `text` are read from what
/// it is about, each time. A line about something in the trash isn't given at all.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct InboxLine {
    /// The bell that brought this line, with the name of today.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub reason: Option<String>,
    /// Where to answer a message. An issue room follows its issue when it moves.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub room: Option<crate::RoomId>,
    /// The project that it is about, for an update.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub project: Option<i64>,
    // The published update that an agent corrected. Without it the line is about a draft.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub update: Option<i64>,
    pub id: i64,
    /// When it happened, or happened last.
    pub at: Ms,
    pub kind: InboxKind,
    /// The issue's ID of today. A notice of Nonlinear itself has none, and one of a kind
    /// that this version doesn't know can have none.
    pub issue: Option<String>,
    /// The question's number, for what is about one.
    pub ask: Option<i64>,
    /// Who did it, by the name of today. Nobody if it was Nonlinear itself.
    pub by: Option<String>,
    /// What was said about it: why it is stuck, what the check found, what was done, why
    /// the agent let go, or the question. A long text only begins here. Nothing if that
    /// was a comment that is in the trash. For a kind that this version doesn't know it is
    /// the comment that the line names, if it names one.
    pub text: Option<String>,
    /// Somebody outside may have written some of `text`.
    pub outside: bool,
    /// The number of the pull request.
    pub pull: Option<u32>,
    /// Of finished work: it was done once `by` had checked it, and somebody else may have
    /// done the work.
    pub checked: bool,
    /// How often it happened within ten minutes. Those are one line, as long as that line
    /// is unread and what it says still waits. After that it is a new line.
    pub count: u32,
    pub read_at: Option<Ms>,
    /// Since when it doesn't wait any more. Only for what waits for the owner.
    pub done_at: Option<Ms>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub page_note: Option<PageNoteLink>,
    // The saved view to open for a new match.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub view: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub page_suggested: Option<PageSuggestedLink>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub review: Option<(i64, Vec<String>)>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub canvas_note: Option<CanvasNoteLink>,
}

/// Which lines to give.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum InboxFilter {
    /// What happened, and needs no answer and no check. Suggestions have a list of their own.
    Happened,
    /// What agents suggest for pages, as long as it waits.
    Suggested,
    /// Those too that stand under "Waiting on you".
    Everything,
}

/// How many things need the owner. The sidebar, the icon and the menu bar all show these,
/// and nobody works them out again.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Numbers {
    /// Issues waiting in Triage, excluding active snoozes.
    pub triage: u32,
    /// What waits for an answer or a check: open questions, notices of Nonlinear itself,
    /// and issues that only the owner can accept. An answer that an agent passed on isn't
    /// in it.
    pub waiting: u32,
    /// The lines of the Inbox that weren't read, with those about suggestions. Nothing that waits is
    /// among them.
    pub unread: u32,
}

/// Some lines of the Inbox, the newest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct InboxPage {
    pub lines: Vec<InboxLine>,
    pub numbers: Numbers,
    /// The last event that is in here. Give it back as `page_at` to say what was read.
    pub at: i64,
    /// All visible lines for this filter. Only sent with the first page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub total: Option<u32>,
}

/// Everything under "Waiting on you".
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Waiting {
    /// The open questions and notices, the answers that agents passed on lately, and what
    /// was answered or closed lately. The oldest first. For how long "lately" is, the core
    /// has one place (`ANSWERED_STAYS` and `PASSED_ON_STAYS`), and no page works it out.
    pub asks: Vec<AskView>,
    /// The issues that need the owner's check.
    pub checks: Vec<IssueView>,
    pub numbers: Numbers,
    /// The last event that is in here.
    pub at: i64,
}

/// Which lines the owner has read.
///
/// `page_at` is the `at` of the page that showed them (`InboxPage.at`), which is the number
/// of an event and never the number of a line. A line that came after that, or that says
/// something new since then, stays unread: the owner hasn't seen it. If several pages
/// were loaded, give the smallest `at` among them, because a line of an earlier page may
/// have changed before a later one was loaded.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum ReadLines {
    /// The lines with these numbers, 1,000 at most, as that page showed them.
    These { lines: Vec<i64>, page_at: i64 },
    /// Every line of the Inbox, as it was then ("Mark all as read"). What has come back
    /// from the trash since then stays unread.
    All { page_at: i64 },
}

/// Something that is worth a notice on the Mac.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct WorthNotice {
    /// An issue, project or saved view already allowed this notice.
    pub chosen: bool,
    pub ask: Option<i64>,
    /// The number of its line.
    pub line: i64,
    pub at: Ms,
    pub kind: InboxKind,
    /// Who did it, by the name of today. Nobody if it was Nonlinear itself.
    pub by: Option<String>,
    pub issue: Option<String>,
    /// The issue's title.
    pub title: Option<String>,
    /// Somebody outside wrote the title.
    pub outside: bool,
    // An agent corrected an update that is out.
    pub corrected: bool,
}
