//! The store saves each page and its marker together.

use crate::Error;
use nonlinear_core::LINEAR;
use serde_json::Value;
use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Kind {
    Team,
    TeamMembership,
    Emoji,
    State,
    Label,
    User,
    ExternalUser,
    Project,
    ProjectLink,
    ProjectRelation,
    InitiativeUpdate,
    ProjectStatus,
    ProjectLabel,
    Milestone,
    Cycle,
    Issue,
    Relation,
    Comment,
    Link,
    /// An upload found in a text. Counted separately in the copy's report.
    File,
    History,
    Document,
    ProjectUpdate,
    Initiative,
    InitiativeLabel,
    InitiativeProject,
    Template,
    View,
    Customer,
    CustomerNeed,
}

impl Kind {
    pub(crate) fn originals_only(self) -> bool {
        // A new kind needs a place in the local count, or an explicit decision
        // to keep only its original records.
        match self {
            Kind::File
            | Kind::Team
            | Kind::State
            | Kind::Label
            | Kind::ProjectLabel
            | Kind::User
            | Kind::ExternalUser
            | Kind::Issue
            | Kind::Project
            | Kind::Comment
            | Kind::History
            | Kind::Relation
            | Kind::Link => false,
            Kind::TeamMembership
            | Kind::Emoji
            | Kind::ProjectLink
            | Kind::ProjectRelation
            | Kind::InitiativeUpdate
            | Kind::ProjectStatus
            | Kind::Milestone
            | Kind::Cycle
            | Kind::Document
            | Kind::ProjectUpdate
            | Kind::Initiative
            | Kind::InitiativeLabel
            | Kind::InitiativeProject
            | Kind::Template
            | Kind::View
            | Kind::Customer
            | Kind::CustomerNeed => true,
        }
    }

    pub(crate) const ALL: &[Kind] = &[
        Kind::TeamMembership,
        Kind::Emoji,
        Kind::Team,
        Kind::State,
        Kind::Label,
        Kind::User,
        Kind::ExternalUser,
        Kind::Project,
        Kind::ProjectLink,
        Kind::ProjectRelation,
        Kind::InitiativeUpdate,
        Kind::ProjectStatus,
        Kind::ProjectLabel,
        Kind::Milestone,
        Kind::Cycle,
        Kind::Issue,
        Kind::Relation,
        Kind::Comment,
        Kind::Link,
        Kind::File,
        Kind::History,
        Kind::Document,
        Kind::ProjectUpdate,
        Kind::Initiative,
        Kind::InitiativeLabel,
        Kind::InitiativeProject,
        Kind::Template,
        Kind::View,
        Kind::Customer,
        Kind::CustomerNeed,
    ];
}

impl std::fmt::Display for Kind {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::ProjectLink => "project links",
            Self::ProjectRelation => "project relations",
            Self::InitiativeUpdate => "initiative updates",
            Self::TeamMembership => "team members",
            Self::Emoji => "custom emoji",
            Self::Team => "teams",
            Self::State => "states",
            Self::Label => "labels",
            Self::User => "people",
            Self::ExternalUser => "external users",
            Self::Project => "projects",
            Self::ProjectStatus => "project statuses",
            Self::ProjectLabel => "project labels",
            Self::Milestone => "milestones",
            Self::Cycle => "cycles",
            Self::Issue => "issues",
            Self::Relation => "relations",
            Self::Comment => "comments",
            Self::File => "files",
            Self::Link => "links",
            Self::History => "history",
            Self::Document => "documents",
            Self::ProjectUpdate => "project updates",
            Self::InitiativeLabel => "initiative labels",
            Self::Initiative => "initiatives",
            Self::InitiativeProject => "initiative projects",
            Self::Template => "templates",
            Self::View => "views",
            Self::Customer => "customers",
            Self::CustomerNeed => "customer needs",
        })
    }
}

pub struct Page {
    pub kind: Kind,
    /// None for a workspace list. Otherwise the team or parent ID,
    /// `inverse:<id>` for incoming relations, or `label:<id>` for a missing label.
    /// The Team page uses the sorted selection as a JSON array of IDs.
    pub of: Option<String>,
    pub records: Vec<(String, Value)>,
    pub cursor: Option<String>,
    pub done: bool,
}

#[derive(Clone, Default, PartialEq, Eq)]
pub struct Mark {
    pub cursor: Option<String>,
    pub done: bool,
}

pub trait Raw: RawRead {
    /// Upsert by (kind, id) and save the marker in the same change.
    /// A relation may arrive from either end. Keep only one copy.
    fn keep(&self, page: &Page) -> Result<(), Error>;
    /// An empty owner means the whole selection. Use the same teams on resuming.
    fn marks(&self) -> Result<BTreeMap<(Kind, String), Mark>, Error>;
}

pub trait RawRead {
    /// In number order, then by ID for ties and records without a number.
    fn records(&self, kind: Kind) -> Result<Vec<(String, Value)>, Error>;
    fn get(&self, kind: Kind, id: &str) -> Result<Option<Value>, Error>;

    /// Ascending by ID, excluding the last ID of the preceding page.
    fn after(&self, kind: Kind, id: &str, limit: usize) -> Result<Vec<(String, Value)>, Error>;
    fn by_id(&self, kind: Kind, ids: &[&str]) -> Result<Vec<(String, Value)>, Error> {
        ids.iter()
            .map(|&id| Ok((id.into(), self.get(kind, id)?.ok_or(Error::Changed)?)))
            .collect()
    }
}

/// The copy's own store and the owner who asked for the copy.
pub struct Pages<'a> {
    pub store: &'a nonlinear_core::Store,
    pub ctx: &'a nonlinear_core::Ctx,
}

impl Raw for Pages<'_> {
    fn keep(&self, page: &Page) -> Result<(), Error> {
        let raw = nonlinear_core::RawPage {
            source: LINEAR.into(),
            kind: page.kind.to_string(),
            of: page.of.clone(),
            cursor: page.cursor.clone(),
            done: page.done,
            records: page.records.clone(),
        };
        // The request starts a fetch. Each page is a separate change.
        let ctx = nonlinear_core::Ctx {
            request_id: None,
            ..self.ctx.clone()
        };
        self.store
            .keep_raw(&ctx, &raw)
            .map(|_| ())
            .map_err(|_| Error::Save)
    }

    fn marks(&self) -> Result<BTreeMap<(Kind, String), Mark>, Error> {
        let mut marks = BTreeMap::new();
        for saved in self.store.raw_marks(LINEAR).map_err(|_| Error::Save)? {
            let kind = Kind::ALL
                .iter()
                .find(|kind| kind.to_string() == saved.kind)
                .ok_or(Error::Save)?;
            marks.insert(
                (*kind, saved.of),
                Mark {
                    cursor: saved.cursor,
                    done: saved.done,
                },
            );
        }
        Ok(marks)
    }
}

impl RawRead for Pages<'_> {
    fn after(&self, kind: Kind, id: &str, limit: usize) -> Result<Vec<(String, Value)>, Error> {
        self.store
            .raw_after(LINEAR, &kind.to_string(), id, limit)
            .map_err(|_| Error::Save)
    }
    fn by_id(&self, kind: Kind, ids: &[&str]) -> Result<Vec<(String, Value)>, Error> {
        self.store
            .raw_by_id(LINEAR, &kind.to_string(), ids)
            .map_err(|_| Error::Save)
    }
    fn get(&self, kind: Kind, id: &str) -> Result<Option<Value>, Error> {
        self.store
            .raw_record(LINEAR, &kind.to_string(), id)
            .map_err(|_| Error::Save)
    }
    fn records(&self, kind: Kind) -> Result<Vec<(String, Value)>, Error> {
        self.store
            .raw(LINEAR, &kind.to_string())
            .map_err(|_| Error::Save)
    }
}
