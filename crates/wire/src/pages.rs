//! Project pages. Markdown is the only editable representation.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewPage {
    pub name: String,
    pub project: Option<i64>,
    pub parent: Option<i64>,
    pub text: String,
    #[serde(default)]
    pub private: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct WritePage {
    pub page: i64,
    pub from: Option<String>,
    pub start: Option<String>,
    pub text: String,
    pub section: Option<String>,
    #[serde(default)]
    pub append: bool,
    pub take_out: bool,
    pub beside: bool,
    pub cuts: bool,
    /// Keeps the changes beside the page for somebody to decide. Whoever can only suggest needn't say so.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub suggest: Option<bool>,
    /// Why, in one line, if the changes become suggestions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub why: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Wrote {
    Done {
        at: i64,
        version: Option<u32>,
        sha: String,
        text: Option<String>,
        beside: Vec<i64>,
        cuts: Option<[Vec<u32>; 2]>,
    },
    Moved {
        version: u32,
        places: Vec<PageConflict>,
        // Writers of the current text at each place.
        writers: Vec<Vec<String>>,
    },
    LeavesOut {
        pieces: Vec<String>,
        // One writer for each omitted passage, in the same order.
        writers: Vec<String>,
        of_the_owner: u32,
        share: u8,
        /// The text waits beside the page under this number, unless its writer goes on.
        #[serde(default)]
        suggestion: i64,
    },
    WhichStart,
    /// The page is as it was. None if the text changes nothing.
    Suggested {
        ids: Vec<i64>,
        /// Nobody said why yet.
        no_why: bool,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageConflict {
    pub line: u32,
    pub was: Option<String>,
    pub now: Option<String>,
    pub text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageBeside {
    pub id: i64,
    pub place: PageConflict,
    pub author: String,
    pub at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Checked {
    No,
    Until(Option<String>),
    Due(String),
    ChangedSince { by: String },
    Wrong { words: String, by: String, at: i64 },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageLine {
    pub id: i64,
    pub project: Option<i64>,
    pub parent: Option<i64>,
    pub name: String,
    pub owner: Option<String>,
    pub checked: Checked,
    pub writer: String,
    pub at: i64,
    pub private: bool,
    pub only_owner_writes: bool,
    /// Agents can suggest changes, and only the owner writes.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<bool>"))]
    pub suggests: bool,
    /// Only the agents that the owner chose see it, each with rights of its own: because of this page or
    /// of one that it lies in. The other fields say the most that one of them can do. Only the owner is told.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<bool>"))]
    pub only_some: bool,
}

/// What one agent can do with a page that only some see.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum PageAccess {
    Read,
    Suggest,
    Write,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct PageFor {
    pub agent: String,
    pub access: PageAccess,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageView {
    pub line: PageLine,
    pub at: i64,
    pub version: u32,
    pub sha: String,
    pub text: String,
    pub pieces: u32,
    // Distinct authors of the pieces in this version.
    pub writers: Vec<String>,
    pub beside: Vec<PageBeside>,
    pub links: Vec<i64>,
    // The original titles keep pointing at the same pages after a rename.
    pub targets: Vec<(String, i64)>,
    pub checked_at: Option<i64>,
    pub readers: Vec<PageReader>,
    /// Its files. The text names the ones it shows as `/file/12`.
    pub files: Vec<crate::FileView>,
    /// So many suggestions wait beside it. None of their words are in `text`.
    #[serde(default)]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<u32>"))]
    pub suggestions: u32,
    /// The agents that the owner lets decide on suggestions here. Only the owner is told.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<String>>"))]
    pub deciders: Vec<String>,
    /// Who can open it, if only some can, by what it says itself and everything that it lies in. Only
    /// the owner is told.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "types", ts(optional, as = "Option<Vec<PageFor>>"))]
    pub only: Vec<PageFor>,
    /// What the page itself says of access, to send back with a change of that. Only the owner is told.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub access: Option<String>,
}

/// What the map says of a page beside its line.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageOnMap {
    pub id: i64,
    /// Its first sentence. Empty if there is none.
    pub begins: String,
    /// How many pages and issues link to it.
    pub links: u32,
}

/// A code block named `issues` in a page, and what it lists now.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct IssuesBlock {
    /// Those waiting for the owner first, then work in progress, by urgency within each group.
    /// The first 50 unless the window asks for more or more need the owner.
    pub rows: Vec<crate::IssueRow>,
    /// All matches, including earlier parts.
    pub total: u32,
    /// How many at the top need the owner.
    pub waiting: u32,
    /// So many more fit.
    pub more: u32,
    /// Its lines that say nothing here, or name something that isn't there any more.
    pub unknown: Vec<String>,
    pub team: Option<String>,
    /// The number of a saved view.
    pub view: Option<i64>,
    /// The conditions, as a saved view has them.
    pub filter: Vec<serde_json::Value>,
}

/// The code blocks named `issues` in a Markdown text: what is in each, and where it ends.
pub fn issues_blocks(text: &str) -> Vec<(String, usize)> {
    let mut found = Vec::new();
    let mut open: Option<(String, bool, String)> = None;
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        at += line.len();
        // A quote can have one, too.
        let bare = line.trim().trim_start_matches(['>', ' ']);
        let fence = |sign: char| bare.chars().take_while(|c| *c == sign).count();
        if let Some((sign, is_issues, body)) = &mut open {
            let closes =
                bare.starts_with(sign.as_str()) && bare.trim_matches(['`', '~']).is_empty();
            if !closes {
                body.push_str(bare);
                body.push('\n');
                continue;
            }
            if *is_issues {
                found.push((std::mem::take(body), at));
            }
            open = None;
        } else if let Some(sign) = ['`', '~'].into_iter().find(|sign| fence(*sign) >= 3) {
            let length = fence(sign);
            let is_issues = bare[length..].trim() == "issues";
            open = Some((sign.to_string().repeat(length), is_issues, String::new()));
        }
    }
    found
}

/// A file of a page, for a page of its own.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageFile {
    pub file: crate::FileView,
    pub page: i64,
    pub name: String,
    pub project: Option<i64>,
}

/// An agent that has read the page a moment ago, and the issue that it is working on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageReader {
    pub name: String,
    pub issue: Option<String>,
}

/// An issue whose words link to a page, as `[[Title]]`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageNamedIn {
    pub issue: String,
    pub title: String,
    pub status_kind: String,
}

/// An older version beside the page as it is now.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageCompare {
    pub version: u32,
    /// The checksum of the present text in it. Putting the older one back goes by this, so
    /// that nothing newer is written over unseen.
    pub sha: String,
    pub stretches: Vec<PageStretch>,
}

/// Whole lines of both texts that belong together. A table or a list is never cut.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageStretch {
    pub was: Option<String>,
    pub now: Option<String>,
    pub places: Vec<StretchPlace>,
}

/// A piece that differs. Lines count from 0 in the text of the stretch, and are 0 on a side
/// that has nothing.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct StretchPlace {
    pub was: Option<String>,
    pub was_line: u32,
    pub now: Option<String>,
    pub now_line: u32,
    /// Who wrote what stands there now. Nobody knows who took something out.
    pub by: Option<String>,
}

/// How far somebody has read a page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct PageReading {
    /// They had all of this version in front of them.
    pub version: u32,
    pub at: crate::Ms,
    /// What changed since then and was in front of them too, by `PlaceSince::key`.
    pub seen: Vec<String>,
}

/// What others changed on a page since somebody read it. Never any of it stands in the page.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageSince {
    /// The page as it is now.
    pub version: u32,
    pub sha: String,
    /// None as long as nobody knows that they ever had it in front of them.
    pub read: Option<PageReading>,
    /// From top to bottom, without those in `read.seen`.
    pub places: Vec<PlaceSince>,
}

/// One passage that somebody else changed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PlaceSince {
    /// What it was and what it is, so the same place with other words is another one.
    pub key: String,
    /// Everybody else who wrote in it since, the last one first.
    pub by: Vec<String>,
    pub at: crate::Ms,
    /// The reader wrote it, and now it is gone.
    pub took_out: bool,
    /// The reader wrote in the very words that somebody else had changed. Nobody can take those back
    /// without theirs, so nothing does.
    pub overwritten: bool,
    pub marks: Vec<PageMark>,
}

/// One piece of a text, such as a paragraph or a row of a table.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageMark {
    /// Counted from 0. For a piece that is gone it is the line that stands there now.
    pub line: u32,
    pub was: Option<String>,
    pub now: Option<String>,
}

/// A file on an issue of a project, for Docs.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ProjectFile {
    pub id: i64,
    pub name: String,
    pub issue: String,
    pub project: i64,
    pub author: String,
    pub author_is_person: bool,
    pub at: i64,
    pub versions: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum PageHow {
    Written,
    Joined,
    NotTaken,
    PutBack,
    Renamed {
        from: String,
        name: String,
    },
    /// The version's author suggested it, and `by` accepted it.
    Accepted {
        by: String,
        suggestion: i64,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageVersion {
    pub version: u32,
    pub author: String,
    pub at: i64,
    pub how: PageHow,
    pub places: u32,
    pub left_out: u32,
    pub checked_by: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum Settle {
    Take,
    Both,
    Leave,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum PageAction {
    Rename {
        from: String,
        name: String,
    },
    Owner(Option<String>),
    Access {
        private: bool,
        only_owner_writes: bool,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        #[cfg_attr(feature = "types", ts(optional, as = "Option<bool>"))]
        suggests: bool,
        /// `PageView.access` as it was when this was chosen.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "types", ts(optional))]
        from: Option<String>,
    },
    /// Only these agents see it, each with its own rights. `Access` ends that. `from` is as in `Access`:
    /// if somebody has chosen something else since, nobody gets more by this than they have now.
    AccessFor {
        agents: Vec<PageFor>,
        from: String,
    },
    /// The agents that may decide on suggestions here. Nobody at first.
    Deciders(Vec<String>),
    PutBack {
        version: u32,
        from: String,
    },
    TakeBack {
        version: u32,
    },
    /// Puts these places of a `PageSince` back as they were. `since` is the version that was read,
    /// and `from` the checksum of the page that showed them.
    TakeBackSince {
        since: u32,
        places: Vec<String>,
        from: String,
    },
    Settle {
        id: i64,
        how: Settle,
        from: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum SuggestionsOf {
    Page(i64),
    /// Only this one, by its number.
    One(i64),
}

/// What a page has waiting beside it, and what was decided.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PageSuggestions {
    pub page: i64,
    pub name: String,
    /// The page as it is now. An answer names this version.
    pub version: u32,
    /// The page with all that waits and still fits, only to be looked at.
    pub text: String,
    /// What differs from the page in `text`. Places of two suggestions never overlap there.
    pub marks: Vec<SuggestedMark>,
    pub waiting: Vec<SuggestionView>,
    /// The newest first, as many as were asked for.
    pub past: Vec<SuggestionView>,
    pub past_total: u32,
}

/// One piece of a text, such as a paragraph or a row of a table.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SuggestedMark {
    pub suggestion: i64,
    /// Counted from 0. For a piece that goes it is the line that stands there then.
    pub line: u32,
    pub was: Option<String>,
    pub now: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SuggestionView {
    pub id: i64,
    /// Which words of it these are. It is another number after each edit.
    pub revision: u32,
    pub author: String,
    pub at: crate::Ms,
    /// Why. Empty if nobody said.
    pub why: String,
    /// Each passage with what would stand there. All of them are decided together.
    pub places: Vec<SuggestedPlace>,
    /// The passages changed since. `now` is what the page has there, and `text` the suggestion.
    /// As long as there is one, it can't be accepted.
    pub changed: Vec<PageConflict>,
    /// More than half of the page. Both texts, section by section.
    pub sections: Vec<PageStretch>,
    /// It is a write that would have left out too much. It goes if its writer goes on.
    pub refused: bool,
    /// Who else changed its words.
    pub helped: Vec<String>,
    pub replies: Vec<crate::NoteReply>,
    pub decided: Option<SuggestionDecided>,
    /// Whether whoever asks may accept, change or decline it, or take the decision back.
    pub may_decide: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SuggestedPlace {
    pub was: String,
    pub now: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SuggestionDecided {
    pub how: SuggestionEnd,
    pub by: String,
    pub at: crate::Ms,
    pub why: Option<String>,
    /// The version that came of it. None if the page said the same already.
    pub version: Option<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum SuggestionEnd {
    Accepted,
    Declined,
    Withdrawn,
}

/// An answer to suggestions of one page.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct AnswerSuggestions {
    pub ids: Vec<i64>,
    pub answer: SuggestionAnswer,
    pub why: Option<String>,
    /// The version of the page that was read. Only its author's "withdraw" and "undo" do without.
    pub version: Option<u32>,
    /// The `revision` of each of `ids` that was read, in their order. Without one where `version`
    /// is without one.
    #[serde(default)]
    pub revisions: Vec<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum SuggestionAnswer {
    Accept,
    Decline,
    /// Its author takes it back.
    Withdraw,
    /// Opens it again, and takes what was accepted out of the page.
    Undo,
    /// Other words, one text for each of its `places`, or of `changed` if there are any. It waits on.
    Edit(Vec<String>),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SuggestionsAnswered {
    pub done: Vec<i64>,
    /// These wait on, and why.
    pub skipped: Vec<SuggestionSkipped>,
    /// The page as it is now.
    pub version: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SuggestionSkipped {
    pub id: i64,
    pub reason: SuggestionStays,
    /// What the page has there now, and the suggestion, where somebody has to look again.
    pub places: Vec<PageConflict>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum SuggestionStays {
    /// The passage changed since.
    Changed,
    /// The page has another version than whoever answered had read.
    Stale,
    /// Somebody gave it other words since.
    Edited,
    /// Whoever answered wrote it or helped with it, or may not decide.
    NotYours,
    /// Somebody else was first.
    Answered,
}
