//! Changing what is there: what an edit says, and what can be added.
//!
//! An edit names what it expects to find. If something else is there by now, nothing of
//! it is done, and the answer says what is there. So nobody writes over a change that
//! they haven't seen.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::Ms;

/// Changes to one thing.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Edit {
    pub what: What,
    pub changes: Vec<Change>,
}

/// One field: what the asker saw there, and what should be there instead. Both are
/// written as `Field` says.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Change {
    pub field: Field,
    pub from: Value,
    pub to: Value,
}

/// What is edited: an issue by its ID, a team by its prefix, anything else by its
/// number.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum What {
    Issue(String),
    Project(i64),
    Team(String),
    Status(i64),
    Label(i64),
    Crew(i64),
    /// An entry of the shared brain.
    Fact(i64),
    Comment(i64),
    Canvas(i64),
}

/// Makes `Field` with a list of all there are and what each is called, so that none can
/// be missing from either.
macro_rules! fields {
    ($($(#[$about:meta])* $name:ident: $called:literal,)*) => {
        /// What can be changed, and how its value is written. `null` is none.
        ///
        /// The order counts: the changes to one thing are made in it.
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize,
                 Deserialize)]
        #[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
        #[serde(rename_all = "snake_case")]
        pub enum Field {
            $($(#[$about])* $name,)*
        }

        impl Field {
            pub const ALL: &[Field] = &[$(Field::$name,)*];

            /// What a sentence calls it, after "the".
            pub fn called(self) -> &'static str {
                match self {
                    $(Field::$name => $called,)*
                }
            }
        }
    };
}

fields! {
    // ---- Issues ----
    /// A text of one line. Also for a canvas.
    Title: "title",
    /// A text.
    Description: "description",
    /// A text or `null`.
    Type: "type",
    /// A text or `null`.
    Area: "area",
    /// The number of a `StatusView` of its team. It goes to the top of that column,
    /// unless the same edit says its `Order`.
    ///
    /// The history also has `{"status", "finished_at"}` here for one that finishes the
    /// issue, so that taking a change back gives back the time too.
    ///
    /// A claim ends when its issue goes to a finished status, to one where nobody works yet,
    /// or to or from the one that waits for a check. So `from` also says who had the issue
    /// when it was shown: `{"status": 3, "had": null}`, or a `Had` there. A bare number
    /// means that nobody had it. If somebody else has it by now, nothing happens, and `now`
    /// in the refusal is written in the same way.
    Status: "status",
    /// 0 to 4, as in `IssueRow`. Also for a project.
    Priority: "priority",
    /// The number of a `Cycle`, or `null`.
    Cycle: "cycle",
    Cycles: "cycle settings",
    /// A number on the scale of its team, or `null`. While that is off, any number from 0 up.
    Estimate: "estimate",
    /// Of a team, as `Estimates`.
    Estimates: "setting for estimates",
    Reviewers: "reviewers before pull requests",
    /// A day such as `2026-12-31`, or `null`. Also for a project.
    DueOn: "due date",
    /// The number of a `ProjectView`, or `null`.
    Project: "project",
    /// The number of a `Milestone` of its project, or `null`. It comes after the project, so that
    /// one edit can set both.
    Milestone: "milestone",
    /// An issue's ID or `null`.
    Parent: "parent",
    /// The issue's own level, `checks`, `agent` or `owner`. With `null` its team's rules
    /// decide. `IssueView::own_proof_level` has it.
    ProofLevel: "level of proof",
    /// A list of paths.
    Touches: "list of files it changes",
    /// Who is added and who is taken away: `{"add": [...], "remove": [...]}`, each a crew
    /// member's name or `owner`. So two who change different ones don't undo each other.
    /// `from` is what would take that back, or `null`.
    Owners: "list of owners",
    /// Which labels are put on and taken off, as in `Owners`: `{"add": [...], "remove":
    /// [...]}`, each the number of a `LabelView`, or a label in words, such as `Name` or
    /// `Group › Name`. One in words is made if there is none like it. Also for a project.
    ///
    /// Of a group with one label at most, a new one takes the old one off. If `from` isn't
    /// `null`, it has to name that one, or the edit is refused.
    Labels: "list of labels",
    /// The lines in their order, each `{"id", "text"}` with the number of a `DoneMeans`.
    /// A line without `id` is new, and one that isn't named is taken away. One without
    /// `text` keeps its words.
    ///
    /// In `from` each line needs its `"met"` too, which is `null` if it isn't met. Without
    /// it nobody hears that a line was met meanwhile, not even if this takes it away.
    ///
    /// A line that is met and gets other words also needs `"still_met"`: with `true` it
    /// keeps its proof, with `false` it isn't met any more. A line can be made unmet with
    /// `false` at any time.
    ///
    /// `"met": {}` marks a line as met, and `{"proof": "..."}` in it says why. The time and
    /// who it was are those of the change, and one that is met already stays as it is. The
    /// history has all of it there, so that taking a change back gives back the time and
    /// the proof too.
    DoneMeans: "list of \"done means\" lines",
    /// Its place in its column, exactly this number. To put it somewhere use `place`.
    Order: "place in its column",
    /// `true` or `false`: the owner's own flag. One that is there stands in the history as
    /// `{"flagged_at": ...}`, so that it can come back with the time it had.
    Flagged: "flag",
    /// `from` is why it is stuck, and `to` is `null`.
    ///
    /// The history has `{"reason", "at", "by"}` here, so that a change can be taken back.
    NotStuck: "reason why it is stuck",

    // ---- Projects ----
    /// A text of one line. Also for a team, a status, a label and a crew member.
    Name: "name",
    /// A text.
    Goal: "goal",
    /// A text or `null`. Also for a label.
    Color: "color",
    /// A crew member's name or `null`.
    Lead: "lead",
    /// A day or `null`.
    Own: "custom fields",
    StartsOn: "start date",
    /// A text or `null`.
    Health: "health",
    /// A text: how to work here.
    Agreement: "working agreement",
    /// The name of the crew member who gives out its work, or `null`. A new one has no
    /// `ShownName` yet.
    Orchestrator: "orchestrator",
    /// What the orchestrator is called in this project only, or `null`.
    ShownName: "name used in this project",
    /// A portrait for this project only, or `null`.
    OrchestratorFace: "orchestrator's face",
    /// The name of the model for this project, or `null`.
    OrchestratorModel: "orchestrator's model",
    /// The model settings for this project, as in `Tuning`. Use `{}` for none.
    OrchestratorTuning: "orchestrator's model settings",
    /// `planned`, `started`, `paused`, `completed` or `canceled`.
    State: "state",
    /// Which projects this one waits for: `{"add": [...], "remove": [...]}`, with their numbers.
    WaitsFor: "list of projects it depends on",

    // ---- Teams, statuses and labels ----
    /// The level for each type of issue, as in `TeamView`.
    ProofRules: "setting for how much proof is needed",
    /// One line of "Who checks an agent's work", written as
    /// `{"project": 3, "type": "docs", "issues": "owner", "pulls": null}`. `project` is the
    /// number of a `ProjectView`, and `null` is the whole team. `type` is a type of work,
    /// and `null` is every type. `issues` is `other_kind`, `any_other`, `owner` or `nobody`.
    /// `pulls` is the same for pull requests, and `null` there is the same as `issues`.
    ///
    /// `from` and `to` name the same line. With `"issues": null` there is no such line, and
    /// the next one counts: so `to` takes a line away, and `from` adds one. The team's own
    /// line is always there.
    WhoChecks: "setting for who checks",
    /// A list of repositories.
    Repos: "list of repositories",
    RelatedByName: "setting for issues named in text",
    /// `true` or `false`.
    Hidden: "setting for whether it shows",
    /// Its place in the list of its team's statuses. The first is 0.
    Position: "place among the statuses",
    /// The group's name or `null`. As with `PickOne`, a label can come into a group that
    /// allows only one, and then `from` is `{"group", "issues", "projects", "mark"}`.
    Group: "group",
    /// `true` or `false`, for the whole group. Of several labels an issue or a project
    /// keeps the one it got last. If any would lose one, send the refusal's whole
    /// `now` back as `from`: `pick_one`, `issues`, `projects` and `mark`. The mark says which
    /// issues and projects would lose which labels.
    ///
    /// Together with a `Group` that begins with this label, it says what that one allows.
    PickOne: "setting for one label at most",

    // ---- Canvases ----
    /// The design that the owner picked, as a `CanvasPick`, or `null`.
    Picked: "picked design",
    /// Where it is linked, as a list of `CanvasLink`.
    Links: "links",

    /// Of a project: how its screens look, as a `ProjectLook`, or `null`.
    Look: "look",

    // ---- Crew, the shared brain and comments ----
    /// The name of a picture, or `null`.
    Portrait: "portrait",
    /// A text.
    Family: "model family",
    /// A text.
    Strengths: "list of strengths",
    /// A text or `null`.
    Account: "account",
    /// The prefixes of the teams it works in. None at all means every team.
    Teams: "list of teams",
    /// A text.
    Text: "text",
    /// The name of who checked it, a crew member's or `owner`, or `null`.
    CheckedBy: "name of who checked it",
    /// A day or `null`.
    CheckAgainOn: "day to check it again",
    /// A text.
    Body: "text",
}

/// A project to add. Everything else about it is set by an edit.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewProject {
    /// The team's prefix.
    pub team: String,
    pub name: String,
    #[serde(default)]
    pub goal: String,
    pub color: Option<String>,
    /// `planned` if nothing is said.
    pub state: Option<String>,
    /// 0 to 4, as for an issue.
    #[serde(default)]
    pub priority: u8,
    /// A crew member's name.
    pub lead: Option<String>,
    /// Days such as `2026-12-31`.
    pub starts_on: Option<String>,
    pub due_on: Option<String>,
}

/// A label to add. In a group that is there it goes by the group's rule, and a new
/// group allows one label at most.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct NewLabel {
    /// The team's prefix. `null` is for every team.
    pub team: Option<String>,
    pub group: Option<String>,
    pub name: String,
    pub color: Option<String>,
}

/// What came of moving issues to another team.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct MovedToTeam {
    /// The numbers of the events that can be taken back. Whoever takes back one of them takes
    /// back all of them.
    pub events: Vec<i64>,
    /// Without those that were there already.
    pub issues: Vec<Moved>,
}

/// An issue that was moved to another team.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Moved {
    /// The ID it had. It still finds the issue.
    pub from: String,
    /// The one that it has now.
    pub to: String,
    /// The name of its project, which stayed behind because it is the old team's.
    pub left_project: Option<String>,
    /// The labels that stayed behind because the new team has none like them, such as
    /// `Size › Big`.
    pub left_labels: Vec<String>,
    /// The name of its status there, if the team hides it. It gets the first one of its kind
    /// that shows, so this is only so if none of them does. Then no board has the issue.
    pub hidden_status: Option<String>,
}

/// What joining one label into another does, counted before it is done. Whoever asks for the
/// join after that sends back the `mark`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Joining {
    /// How many issues and projects get the other label, those in the trash too. One that has
    /// both already isn't counted.
    pub issues: u64,
    pub projects: u64,
    /// How many of them lose a third label by it: one of the other label's group, where that
    /// allows one at most.
    pub lose_issues: u64,
    pub lose_projects: u64,
    /// A short mark of what would lose which label. It is another one as soon as that is
    /// another list, also if it is as long. `OwnerOp::JoinLabels::seen` takes it: a yes says
    /// what it is a yes to.
    pub mark: String,
}

/// Who had an issue when its card was drawn: what `IssueRow::claim` said then. Whoever moves an
/// issue to where its claim ends says this with it. If somebody else has it by now, or the
/// same agent with a later claim, nothing happens, and the refusal says who has it.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct Had {
    /// The crew member's name.
    pub crew: String,
    /// When that claim began.
    pub since: Ms,
}
