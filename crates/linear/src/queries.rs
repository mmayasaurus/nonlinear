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
    Who,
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
            Self::Issues => 50,
            Self::Histories => 35,
            Self::Projects
            | Self::Relations
            | Self::Inverse
            | Self::Links
            | Self::History
            | Self::ProjectTeams => 100,
            Self::Templates => 0,
            _ => 250,
        }
    }
}
