//! What a project is made of beside its issues: its milestones, what it waits for, and what was
//! said about how it is going.

use serde::{Deserialize, Serialize};

use crate::{Ms, ProjectView};

/// How sure a day is. The day itself is always the last one of the time that is meant.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum DueBy {
    #[default]
    Day,
    Month,
    Quarter,
    Half,
    Year,
}

/// A milestone as somebody writes it.
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(deny_unknown_fields)]
pub struct MilestoneForm {
    /// Zero for a new one.
    pub id: i64,
    pub project: i64,
    pub name: String,
    pub note: String,
    /// Such as `2027-02-28`, the last day of the time that `due_by` says.
    pub due_on: Option<String>,
    pub due_by: DueBy,
}

/// The same with how far it is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Milestone {
    pub id: i64,
    pub project: i64,
    pub name: String,
    pub note: String,
    pub due_on: Option<String>,
    pub due_by: DueBy,
    /// Its issues, without canceled ones and duplicates.
    pub all: u32,
    /// Those that somebody has begun, and that aren't done.
    pub begun: u32,
    pub done: u32,
    /// The day on which its last issue was done, once all of them are.
    pub finished_on: Option<String>,
}

/// What a list to choose from needs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct MilestoneName {
    pub id: i64,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct SavedMilestone {
    pub id: i64,
    pub events: Vec<i64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum ProjectHealth {
    OnTrack,
    AtRisk,
    OffTrack,
}

impl ProjectHealth {
    /// As people read it.
    pub fn called(self) -> &'static str {
        match self {
            ProjectHealth::OnTrack => "On track",
            ProjectHealth::AtRisk => "At risk",
            ProjectHealth::OffTrack => "Off track",
        }
    }
}

/// How it is going, and who said so.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct HealthSaid {
    pub health: ProjectHealth,
    /// `owner`, or a crew member's name of today.
    pub by: String,
    pub at: Ms,
}

/// What somebody chose and wrote for an update that isn't saved yet.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct UpdateWords {
    pub health: ProjectHealth,
    pub text: String,
}

/// An earlier version of an update that is out.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct UpdateVersion {
    // The event that replaced it. `UpdateVersions` goes on from there.
    pub id: i64,
    pub health: ProjectHealth,
    pub text: String,
}

/// What was counted between two updates, each with its issues by their IDs of today.
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct UpdateFacts {
    pub from: Ms,
    pub to: Ms,
    pub done: Vec<String>,
    pub added: Vec<String>,
    pub canceled: Vec<String>,
    pub sent_back: Vec<String>,
    /// This and the next say how it was at the end, and not what happened on the way.
    pub stuck: Vec<String>,
    pub waits_for_owner: Vec<String>,
    /// So many issues were counted, too, that whoever asks may not see. Always zero for the owner.
    pub unseen: u32,
}

/// A milestone whose day had gone by when an update was published.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct LateMilestone {
    pub id: i64,
    pub name: String,
    pub due_on: String,
    pub due_by: DueBy,
    pub all: u32,
    pub done: u32,
}

/// An update that is out.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ProjectUpdate {
    pub id: i64,
    pub health: ProjectHealth,
    pub text: String,
    pub facts: UpdateFacts,
    pub late: Vec<LateMilestone>,
    pub drafted_by: String,
    pub published_by: String,
    pub at: Ms,
    // Event that wrote the words shown now.
    pub revision: i64,
    // The newest earlier versions, newest first. `UpdateVersions` gives the others.
    pub previous: Vec<UpdateVersion>,
    // All earlier versions.
    pub versions: u32,
}

/// Some of those that are out, the newest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct UpdatesPage {
    pub updates: Vec<ProjectUpdate>,
    /// There are older ones.
    pub more: bool,
}

/// One that waits for the owner.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct UpdateDraft {
    /// The number of these words. It is another one each time somebody writes them anew.
    pub id: i64,
    pub health: ProjectHealth,
    pub text: String,
    pub drafted_by: String,
    pub at: Ms,
    /// The issues that were done since it was written.
    pub done_since: Vec<String>,
    // The same across edits and agent renames.
    pub number: i64,
}

/// A project with all that is counted of it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct PlannedProject {
    pub project: ProjectView,
    /// Its name and goal came from outside.
    pub outside: bool,
    /// In their order.
    pub milestones: Vec<Milestone>,
    pub all: u32,
    pub begun: u32,
    pub done: u32,
    /// That of its last update.
    pub said: Option<HealthSaid>,
    /// The numbers of the projects that this one waits for. Not those in the trash.
    pub waits_for: Vec<i64>,
    /// So many more that whoever asks may not see. Always zero for the owner.
    pub waits_for_unseen: u32,
}

/// The overview of a project.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ProjectPlan {
    pub planned: PlannedProject,
    /// The other projects of its team, and those of another team that it waits for or that wait for it.
    pub others: Vec<PlannedProject>,
    /// The newest that are out.
    pub updates: UpdatesPage,
    pub draft: Option<UpdateDraft>,
    /// What was counted since the last one.
    pub since: UpdateFacts,
    // The owner can review each author's draft separately.
    pub other_drafts: Vec<UpdateDraft>,
}

/// How a project stood at the end of a day.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct CoursePoint {
    pub day: String,
    pub all: u32,
    /// Nothing before the last import: what had begun by then isn't known.
    pub begun: Option<u32>,
    pub done: u32,
    /// The issues that came into the project since the point before this one, by their IDs of today.
    pub came: Vec<String>,
    /// Those that were done since then.
    pub went: Vec<String>,
    /// The project wasn't running all of that time.
    pub rested: bool,
}

/// The course of a project: the day of its first issue, the end of each whole week, and today.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct ProjectCourse {
    /// The oldest first.
    pub points: Vec<CoursePoint>,
    pub begun_known_from: Option<String>,
    /// So many issues were emptied from the trash, and are in no point.
    pub emptied: u32,
    // Whole active weeks since the first issue, including weeks before the chart.
    pub whole_weeks: u32,
}

/// Which of the issues on a day.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
#[serde(rename_all = "snake_case")]
pub enum CourseWhich {
    All,
    Begun,
    Done,
    /// Neither begun nor done.
    NotBegun,
    /// Not done, begun or not.
    Open,
}
