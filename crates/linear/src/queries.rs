//! The complete set of requests. Nothing a caller supplies can be a document.

macro_rules! queries {
    ($($name:ident),+ $(,)?) => {
        #[derive(Clone, Copy, PartialEq, Eq)]
        pub(crate) enum Query { $($name),+ }

        impl Query {
            pub(crate) fn text(self) -> &'static str {
                match self {
                    $(Self::$name => include_str!(concat!("queries/", stringify!($name), ".graphql"))),+
                }
            }
        }
    };
}

queries!(
    KeyOwner,
    Who,
    CountStates,
    CountCycles,
    CountLabels,
    CountTeamMemberships,
    CountSharedComments,
    CountInitiativeUpdates,
    CountUsers,
    CountEmojis,
    CountExternalUsers,
    CountProjectStatuses,
    CountProjectLabels,
    CountMilestones,
    CountDocuments,
    CountUpdates,
    CountInitiativeLabels,
    CountInitiatives,
    CountInitiativeProjects,
    CountViews,
    CountCustomers,
    CountNeeds,
    CountRelations,
    CountInverse,
    CountLinks,
    CountHistory,
    CountProjectLinks,
    CountProjectRelations,
    CountProjectInverse,
    CountTemplates,
    CountTeam,
    CountLabel,
    CountComments,
    CountIssues,
    CountProjects,
    Emojis,
    TeamMemberships,
    InitiativeLabels,
    IssueReleases,
    ProjectMembers,
    ProjectAttachments,
    ProjectHistory,
    InitiativeLinks,
    InitiativeHistory,
    Label,
    SharedComments,
    InitiativeUpdates,
    IssueSubscribers,
    DocumentSubscribers,
    ProjectLinks,
    ProjectRelations,
    ProjectInverse,
    States,
    Labels,
    Users,
    ExternalUsers,
    Projects,
    ProjectStatuses,
    ProjectLabels,
    Milestones,
    Cycles,
    Issues,
    Histories,
    Relations,
    Inverse,
    Links,
    History,
    ProjectTeams,
    Comments,
    Documents,
    Updates,
    Initiatives,
    InitiativeProjects,
    Templates,
    Views,
    Customers,
    Needs,
);

impl Query {
    pub(crate) fn size(self) -> usize {
        match self {
            Self::CountIssues => 60,
            Self::CountProjects => 180,
            Self::CountTeam | Self::CountTemplates | Self::CountLabel => 0,
            Self::Issues => 44,
            Self::Histories => 32,
            Self::Projects => 40,
            Self::Initiatives => 80,
            Self::IssueReleases
            | Self::ProjectMembers
            | Self::ProjectAttachments
            | Self::ProjectHistory
            | Self::InitiativeLinks
            | Self::InitiativeHistory
            | Self::IssueSubscribers
            | Self::DocumentSubscribers
            | Self::ProjectLinks
            | Self::ProjectRelations
            | Self::ProjectInverse
            | Self::Relations
            | Self::Inverse
            | Self::Links
            | Self::History
            | Self::ProjectTeams => 100,
            Self::Templates | Self::Label => 0,
            _ => 250,
        }
    }
}
