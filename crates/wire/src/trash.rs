//! The trash: what is in it, what goes along, and what stands in the way.

use std::collections::BTreeMap;
use std::fmt;

use serde::{Deserialize, Serialize};

use crate::{AiProgram, CrewName, Had, HeldIssue, Ms};

/// What can go into the trash.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum TrashKind {
    Canvas,
    Note,
    Issue,
    Comment,
    File,
    Link,
    /// Its issues go along.
    Project,
    Label,
    Template,
    Automation,
    Initiative,
    /// A rule that agents have to follow.
    HouseRule,
    /// A milestone of a project. Its issues stay, and are in it again once it is back.
    Milestone,
    /// An entry of the shared brain.
    Fact,
    /// It is retired then. It never stands in the list of the trash and can't be removed for
    /// good, because its name stays on everything that it did.
    Crew,
    /// Everything in it goes along.
    Team,
    View,
    OwnField,
    /// A chat with an AI model, with what was said in it and the files that went along.
    Chat,
    /// A message outside an issue. Issue rooms use Comment.
    Message,
    Page,
    DocsFolder,
    /// A look that was saved under a name.
    Look,
    /// A font of the owner's own, with its files.
    Font,
    Status,
}

impl TrashKind {
    pub const ALL: [TrashKind; 25] = [
        TrashKind::Canvas,
        TrashKind::Note,
        TrashKind::Issue,
        TrashKind::Comment,
        TrashKind::File,
        TrashKind::Link,
        TrashKind::Project,
        TrashKind::Label,
        TrashKind::Template,
        TrashKind::Automation,
        TrashKind::Initiative,
        TrashKind::HouseRule,
        TrashKind::Milestone,
        TrashKind::Fact,
        TrashKind::Crew,
        TrashKind::Team,
        TrashKind::View,
        TrashKind::OwnField,
        TrashKind::Chat,
        TrashKind::Message,
        TrashKind::Page,
        TrashKind::DocsFolder,
        TrashKind::Look,
        TrashKind::Font,
        TrashKind::Status,
    ];
}

/// One thing that is in the trash, or that could go there: an issue by its ID, a team by its
/// prefix, anything else by its number.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct TrashId {
    pub kind: TrashKind,
    pub id: String,
}

/// One thing that is to go into the trash.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ToTrash {
    pub kind: TrashKind,
    /// As in `TrashId`.
    pub id: String,
    /// For an issue that somebody works on: who the owner was shown, from
    /// `BeforeTrash::held`, by the name and when that claim began. The claim ends, if it is
    /// still that very one. Without it, or if somebody else has the issue by now, or the same
    /// agent with a later claim, nothing goes into the trash.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub held_by: Option<Had>,
    // For a team, a project or retirement, the claims in `BeforeTrash::held` by issue ID.
    // If another claim would end, the owner has to see it first.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub had: BTreeMap<String, Had>,
}

impl From<TrashId> for ToTrash {
    fn from(TrashId { kind, id }: TrashId) -> ToTrash {
        ToTrash {
            kind,
            id,
            held_by: None,
            had: BTreeMap::new(),
        }
    }
}

/// This project goes only when all the listed teams are removed together.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct SharedProject {
    pub id: i64,
    /// A title from outside.
    pub title: String,
    /// Team prefixes, in alphabetical order.
    pub teams: Vec<String>,
}

/// One thing in the trash as the list showed it, for removing it for good. If it was put back
/// and went there again since then, there can be more on it than anybody has seen.
///
/// The number of a line in the history is never given out twice. A time can come again, if the
/// clock was wrong.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct ShownInTrash {
    pub kind: TrashKind,
    pub id: String,
    /// `TrashItem::event`
    pub event: i64,
    /// Return the list as shown, before choosing which teams to remove.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub shared_projects: Vec<SharedProject>,
}

/// Files in a chat's own folder that go with it when the trash is emptied.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ChatFolder {
    pub files: u32,
    pub bytes: u64,
}

/// How many things of each kind go along with something, or have a label.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Holds {
    pub open_issues: u32,
    pub finished_issues: u32,
    pub projects: u32,
    /// A shared project stays with this team instead of going along.
    pub project_leads: Vec<(i64, String)>,
    pub labels: u32,
    pub files: u32,
    /// Of one file. For everything else it is 0.
    pub versions: u32,
    pub comments: u32,
    /// Decisions, rules and what agents learned.
    pub facts: u32,
    /// Of one chat: what was said in it. For everything else it is 0.
    pub messages: u32,
    #[serde(default)]
    pub canvases: u32,
    #[serde(default)]
    pub notes: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub folder: Option<ChatFolder>,
    #[serde(default)]
    pub pages: u32,
    #[serde(default)]
    pub milestones: u32,
    #[serde(default)]
    pub updates: u32,
}

/// Something in the trash. What only went along with it isn't a row of its own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct TrashItem {
    pub kind: TrashKind,
    pub id: String,
    /// An issue's title, a name, or how a text begins.
    pub title: String,
    /// Who put it there, as in `HistoryLine::by`, and when.
    pub by: String,
    pub at: Ms,
    /// The number of the line in the history that says so, for `ShownInTrash`.
    pub event: i64,
    pub holds: Holds,
    /// On teams only. Count each project once if all its teams are chosen.
    pub shared_projects: Vec<SharedProject>,
    /// The ID of the issue that a comment or a file is on.
    pub on: Option<String>,
    /// The issue or page that must come back with this comment or subpage.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "types", ts(optional))]
    pub restore_with: Option<TrashId>,
    /// Who wrote a comment or a fact.
    pub author: Option<String>,
    /// What kind of fact it is: `decision`, `learned` or `rule`.
    pub fact: Option<String>,
    /// The name of a fact's project. Without one it is in the shared brain of all of them.
    pub project: Option<String>,
    /// The title may be from somebody outside.
    pub outside: bool,
    /// For a chat: the AI programs that keep a copy of their own of it, each on this Mac and
    /// with its company. More than one, if another model went on with it. Those copies stay,
    /// also when the chat is removed for good here. Nonlinear takes away only what it made.
    pub copy_with: Vec<AiProgram>,
}

/// The trash, the newest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Trash {
    pub items: Vec<TrashItem>,
    /// Until when the backups that are there now still have what is removed for good today,
    /// including messages and files in chats. `null` if no backup was found. No event tells
    /// that this is another day by now. A file that another chat or attachment still uses
    /// stays. Copies a program keeps outside Nonlinear are not counted.
    ///
    /// The words go with the last backup that has them. What was in a file is set aside in
    /// the backup folder then, for a day, and that day is counted in here. It goes with the
    /// next backup after that. In a second backup folder whose disk isn't connected, all of
    /// it stays until it is.
    ///
    /// Not counted: a backup that somebody keeps in a backup folder under a name of their
    /// own. It never goes by itself, and neither do the files that it names. And while
    /// `files_may_stay_longer` says something, files stay past this day.
    pub in_backups_until: Option<Ms>,
    /// A backup folder couldn't be read. The last day is unknown, even if another
    /// folder gave a day for `in_backups_until`.
    pub backup_folder_unreadable: bool,
    /// How many other copies of the database there are by now, from before a start or an
    /// upgrade. They have those words too, and nobody can say until when: they go by how many
    /// there are and not by the day. A file that one of them names stays in the backup
    /// folders for as long as that copy is there, whatever `in_backups_until` says. The first
    /// ones are in `before-start` in the data folder, beside a text that says what they are
    /// for. The others are beside the database, and are called `before-upgrade-1.db` and so
    /// on.
    pub other_copies: u32,
    /// Something was removed for good, and traces of it can still be in Nonlinear's files,
    /// because something else was reading them, or because a file stays. It is tried again by
    /// itself. The name of a folder in which an agent is still at work doesn't count: see
    /// `Emptied::finished`. While there is one, the folder of another agent that has left
    /// since doesn't count either.
    pub unfinished: bool,
    /// The files of it that are still there, although nothing that is left has them.
    pub files_that_stay: FilesThatStay,
    /// Why files may stay in the backups past `in_backups_until`: each is what stood in the
    /// way when a backup last looked at one of the two backup folders, by its name there, and
    /// what to do about it. Or, if nothing stood in the way, which files stayed all the same:
    /// those that are on the Mac only by name, those that couldn't be moved, and those that
    /// aren't what their names say. It goes after "Files may stay longer:". Empty if nothing
    /// of that is so, and after a start until the first backup has looked. A name in it can
    /// be the owner's own words.
    pub files_may_stay_longer: Vec<String>,
}

/// How many files of what was removed for good are still there, by what keeps them. One that
/// can't be removed, because somebody has locked it, isn't among them: a notice tells of that.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct FilesThatStay {
    /// Somebody has sent the same file again and hasn't attached it yet. If nobody does, it
    /// goes by itself, a day or two later.
    pub sent_again: u32,
    /// It may belong to a newer copy of the owner's data: it was written anew since it was
    /// removed, and this database doesn't know by whom. That is so after an older database was
    /// put back, or if the data folder was copied by something that doesn't keep times. It
    /// never goes by itself.
    pub maybe_of_a_newer_copy: u32,
}

/// What somebody should know before something goes into the trash.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct BeforeTrash {
    pub kind: TrashKind,
    pub id: String,
    pub title: String,
    /// What goes along, or for a label who has it.
    pub holds: Holds,
    /// Who works there. For a crew member these are the issues that go back to "To do". An
    /// issue can go all the same, if the owner says yes to that: the claim ends, and the agent
    /// is told at its next step. `ToTrash::held_by` takes who that is. In a project or a team they
    /// stand in the way: it can't go to the trash while there are some.
    ///
    /// If such an issue is removed for good while the agent is still at work in a folder that
    /// is called like it, the name of that folder goes once the agent has signed off.
    pub held: Vec<HeldIssue>,
    /// The names of agents that could work nowhere any more, because they are limited to
    /// this team, or to it and others that are in the trash.
    pub nowhere: Vec<String>,
    /// What the owner decided when an agent asked on one of the issues that go. It stays in
    /// the shared brain, also when they are removed for good, because others go by it. It has
    /// the words of the question too.
    pub decisions: Vec<DecisionStays>,
    /// For such a decision itself: the ID of the issue on which the question is. The answer
    /// stays there.
    pub answer_on: Option<String>,
    /// As `TrashItem::copy_with`.
    pub copy_with: Vec<AiProgram>,
}

/// A decision that is still there when the issue that it was made on is gone.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct DecisionStays {
    /// Its number in the shared brain, as `TrashId::id` takes it.
    pub id: i64,
    /// How it begins.
    pub text: String,
}

/// What became of emptying the trash.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Emptied {
    /// How many of the things that were chosen are gone.
    pub removed: u32,
    /// Nothing is left in the database or among the attached files. What stays is listed
    /// in `Trash::unfinished` and `Trash::files_that_stay`.
    ///
    /// When emptying chats this is also false if a chat folder stays, even from an earlier
    /// emptying. Neither list shows these folders. Nonlinear tries again at the next start
    /// and whenever the owner empties chats from the trash.
    ///
    /// Backups and older copies of the database still have them: see `Trash`. And some words
    /// belong to what is still there, so they stay with that:
    /// - An answer stays with its question, if only the decision goes that it made. An answer
    ///   that the owner has rejected goes.
    /// - A decision stays in the shared brain, if only the issue goes on which the question was.
    /// - The names of a team's statuses stay in the history and the handoffs of an issue that
    ///   went to another team.
    /// - Whatever somebody wrote by hand about it somewhere else.
    ///
    /// The name of a folder that is called like the issue, and in which an agent is still at
    /// work, goes by itself once that agent has signed off.
    pub finished: bool,
    /// How many copies of the removed files stay in the folder `copies` in the data folder,
    /// because somebody has changed them. Each is somebody's own work by now.
    pub changed_copies: u32,
}

/// Somebody who isn't in the crew any more.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct RetiredView {
    pub id: i64,
    pub name: String,
    pub family: String,
    pub portrait: Option<String>,
    pub since: Ms,
    /// How many issues it finished in the last 30 days.
    pub finished: u32,
}

/// What `OwnerOp::PutBack` answers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CameBack {
    /// The numbers of the events that can be taken back.
    pub events: Vec<i64>,
    /// Those who are back in the crew and have no AI account. The owner has to choose one: until
    /// then their programs start on the usual sign-in.
    pub needs_account: Vec<CrewName>,
}

/// A file that a proof or a comment came with and that isn't there to look at.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct GoneFile {
    pub id: i64,
    /// It was removed for good. If not, it is in the trash.
    pub removed: bool,
}

/// What stands where the file would.
impl fmt::Display for GoneFile {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        let now = match self.removed {
            false => "is now in Trash",
            true => "was permanently removed",
        };
        write!(f, "It came with file number {}, which {now}.", self.id)
    }
}
