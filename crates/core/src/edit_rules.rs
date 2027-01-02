//! Which fields each thing has, what the history calls a change to one, and who may make
//! it. All of it stands in one table, apart from what goes by the value: nobody changes a
//! comment that somebody else wrote (`texts.rs`), and only the owner takes the label for
//! their own look off (`labels.rs`). Which issues an agent may change is in `access.rs`.

use crate::{Field, What};

/// The kinds of things that can be edited.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub(crate) enum Kind {
    Issue,
    Project,
    Team,
    Status,
    Label,
    Crew,
    Fact,
    Comment,
    Canvas,
}

impl Kind {
    pub(crate) fn of(what: &What) -> Kind {
        match what {
            What::Issue(_) => Kind::Issue,
            What::Project(_) => Kind::Project,
            What::Team(_) => Kind::Team,
            What::Status(_) => Kind::Status,
            What::Label(_) => Kind::Label,
            What::Crew(_) => Kind::Crew,
            What::Fact(_) => Kind::Fact,
            What::Comment(_) => Kind::Comment,
            What::Canvas(_) => Kind::Canvas,
        }
    }

    /// In a sentence, after "a" or "no".
    pub(crate) fn word(self) -> &'static str {
        match self {
            Kind::Issue => "issue",
            Kind::Project => "project",
            Kind::Team => "team",
            Kind::Status => "status",
            Kind::Label => "label",
            Kind::Crew => "crew member",
            Kind::Fact => "fact",
            Kind::Comment => "comment",
            Kind::Canvas => "canvas",
        }
    }

    /// What the history calls its number, and the table with its row.
    pub(crate) fn in_events(self) -> (&'static str, &'static str) {
        match self {
            Kind::Issue => ("issue", "issues"),
            Kind::Project => ("project", "projects"),
            Kind::Team => ("team", "teams"),
            Kind::Status => ("status", "statuses"),
            Kind::Label => ("label", "labels"),
            Kind::Crew => ("crew", "crew"),
            Kind::Fact => ("brain", "brain"),
            Kind::Comment => ("comment", "comments"),
            Kind::Canvas => ("canvas", "canvases"),
        }
    }

    /// As a sentence begins.
    pub(crate) fn called(self) -> String {
        let article = if self == Kind::Issue { "An" } else { "A" };
        format!("{article} {}", self.word())
    }
}

/// Who may change a field.
#[derive(Debug, Clone, Copy)]
pub(crate) enum May {
    /// The owner, and an agent on an issue that it may change.
    Agents,
    /// The owner and the orchestrator of the issue's project.
    Leads(&'static str),
    /// Only the owner. An agent is told this: who can, and what it can do instead.
    Owner(&'static str),
}

pub(crate) struct Rule {
    kind: Kind,
    field: Field,
    /// The kind of event that a change to it is.
    pub event: &'static str,
    pub may: May,
}

const fn rule(kind: Kind, field: Field, event: &'static str, may: May) -> Rule {
    Rule {
        kind,
        field,
        event,
        may,
    }
}

const PROJECTS: May =
    May::Owner("Only the owner changes a project. Leave a comment on an issue if it should.");
const TEAMS: May = May::Owner(
    "Only the owner changes a team and its statuses and labels. Leave a comment on an issue if \
     something should change.",
);
const CREW: May =
    May::Owner("Only the owner changes the crew. Leave a comment on an issue if somebody should.");
const FACTS: May = May::Owner(
    "Only the owner changes what is in the shared brain. If something in it is wrong, add what \
     you learned.",
);
/// Only their own: see `set_comment`.
const COMMENTS: May =
    May::Owner("An agent can't change a comment. To put something right, add another one.");

const CANVASES: May = May::Owner(
    "Only the owner can rename a canvas, pick a design, or link a canvas. Leave a note to suggest a change.",
);

const RULES: &[Rule] = &[
    // ---- Issues ----
    rule(Kind::Issue, Field::Title, "issue.title", May::Agents),
    rule(
        Kind::Issue,
        Field::Description,
        "issue.description",
        May::Agents,
    ),
    rule(
        Kind::Issue,
        Field::Type,
        "issue.type",
        May::Owner(
            "Only the owner changes the type of an issue, because it decides how much proof is \
             needed. Leave a comment if it should be another.",
        ),
    ),
    rule(Kind::Issue, Field::Area, "issue.area", May::Agents),
    rule(
        Kind::Issue,
        Field::Status,
        "issue.status",
        May::Owner(
            "Only the owner sets a status by hand. It changes by itself when you claim an issue, \
             let it go, say that it is done or check it.",
        ),
    ),
    rule(Kind::Issue, Field::Priority, "issue.priority", May::Agents),
    rule(
        Kind::Issue,
        Field::Cycle,
        "issue.cycle",
        May::Owner("Only the owner can plan a cycle. Leave a comment to suggest a change."),
    ),
    rule(Kind::Team, Field::Cycles, "team.cycles", TEAMS),
    rule(Kind::Team, Field::Reviewers, "team.reviewers", TEAMS),
    rule(Kind::Team, Field::Estimates, "team.estimates", TEAMS),
    rule(Kind::Issue, Field::Estimate, "issue.estimate", May::Agents),
    rule(Kind::Issue, Field::Own, "issue.own", May::Agents),
    rule(Kind::Issue, Field::StartsOn, "issue.starts_on", May::Agents),
    rule(Kind::Issue, Field::DueOn, "issue.due_on", May::Agents),
    rule(Kind::Issue, Field::Project, "issue.project", May::Agents),
    rule(
        Kind::Issue,
        Field::Milestone,
        "issue.milestone",
        May::Agents,
    ),
    rule(Kind::Issue, Field::Parent, "issue.parent", May::Agents),
    rule(
        Kind::Issue,
        Field::ProofLevel,
        "issue.proof_level",
        May::Owner(
            "Only the owner changes how much proof is needed. Leave a comment if it should be \
             another level.",
        ),
    ),
    rule(Kind::Issue, Field::Touches, "issue.touches", May::Agents),
    rule(
        Kind::Issue,
        Field::Owners,
        "issue.owners",
        May::Leads(
            "Only the owner or the project’s orchestrator can change who owns an issue. \
             Leave a comment if it should be somebody else.",
        ),
    ),
    rule(Kind::Issue, Field::Labels, "issue.label", May::Agents),
    rule(
        Kind::Issue,
        Field::DoneMeans,
        "issue.done_means",
        May::Owner(
            "Only the owner changes what counts as done. Leave a comment if a line should change.",
        ),
    ),
    rule(
        Kind::Issue,
        Field::Order,
        "issue.order",
        May::Leads(
            "Only the owner or the project’s orchestrator can reorder issues. \
             Set the priority instead, or leave a comment.",
        ),
    ),
    rule(
        Kind::Issue,
        Field::Flagged,
        "issue.flag",
        May::Owner(
            "Only the owner puts a flag on an issue. To point something out, leave a comment or \
             ask a question.",
        ),
    ),
    rule(
        Kind::Issue,
        Field::NotStuck,
        "issue.stuck",
        May::Owner(
            "Only the owner does this with an edit. To say that an issue you have isn't stuck any \
             more, use stuck.",
        ),
    ),
    // ---- Projects ----
    rule(Kind::Project, Field::Name, "project.name", PROJECTS),
    rule(Kind::Project, Field::Goal, "project.goal", PROJECTS),
    rule(Kind::Project, Field::Color, "project.color", PROJECTS),
    rule(Kind::Project, Field::Lead, "project.lead", PROJECTS),
    rule(
        Kind::Project,
        Field::StartsOn,
        "project.starts_on",
        PROJECTS,
    ),
    rule(Kind::Project, Field::DueOn, "project.due_on", PROJECTS),
    rule(Kind::Project, Field::Health, "project.health", PROJECTS),
    rule(
        Kind::Project,
        Field::Agreement,
        "project.agreement",
        PROJECTS,
    ),
    rule(
        Kind::Project,
        Field::Orchestrator,
        "project.orchestrator",
        PROJECTS,
    ),
    rule(
        Kind::Project,
        Field::ShownName,
        "project.shown_name",
        PROJECTS,
    ),
    rule(
        Kind::Project,
        Field::OrchestratorFace,
        "project.orchestrator_face",
        PROJECTS,
    ),
    rule(
        Kind::Project,
        Field::OrchestratorModel,
        "project.orchestrator_model",
        PROJECTS,
    ),
    rule(
        Kind::Project,
        Field::OrchestratorTuning,
        "project.orchestrator_tuning",
        PROJECTS,
    ),
    rule(Kind::Project, Field::State, "project.state", PROJECTS),
    rule(Kind::Project, Field::Priority, "project.priority", PROJECTS),
    rule(Kind::Project, Field::Labels, "project.labels", PROJECTS),
    rule(Kind::Project, Field::Look, "project.look", PROJECTS),
    rule(
        Kind::Project,
        Field::WaitsFor,
        "project.waits_for",
        PROJECTS,
    ),
    // ---- Teams, statuses and labels ----
    rule(Kind::Team, Field::Name, "team.name", TEAMS),
    rule(Kind::Team, Field::ProofRules, "team.proof_rules", TEAMS),
    rule(Kind::Team, Field::WhoChecks, "team.who_checks", TEAMS),
    rule(
        Kind::Team,
        Field::RelatedByName,
        "team.related_by_name",
        TEAMS,
    ),
    rule(Kind::Team, Field::Repos, "team.repos", TEAMS),
    rule(Kind::Status, Field::Type, "status.type", TEAMS),
    rule(Kind::Status, Field::Name, "status.rename", TEAMS),
    rule(Kind::Status, Field::Hidden, "status.hidden", TEAMS),
    rule(Kind::Status, Field::Position, "status.position", TEAMS),
    rule(Kind::Label, Field::Name, "label.name", TEAMS),
    rule(Kind::Label, Field::Color, "label.color", TEAMS),
    rule(Kind::Label, Field::Group, "label.group", TEAMS),
    rule(Kind::Label, Field::PickOne, "label.pick_one", TEAMS),
    // ---- Crew, the shared brain and comments ----
    rule(Kind::Crew, Field::Name, "crew.rename", CREW),
    rule(Kind::Crew, Field::Portrait, "crew.portrait", CREW),
    rule(Kind::Crew, Field::Family, "crew.family", CREW),
    rule(Kind::Crew, Field::Strengths, "crew.strengths", CREW),
    rule(Kind::Crew, Field::Account, "crew.account", CREW),
    rule(Kind::Crew, Field::Teams, "crew.teams", CREW),
    rule(Kind::Fact, Field::Text, "brain.text", FACTS),
    rule(Kind::Fact, Field::CheckedBy, "brain.checked_by", FACTS),
    rule(
        Kind::Fact,
        Field::CheckAgainOn,
        "brain.check_again_on",
        FACTS,
    ),
    rule(Kind::Comment, Field::Body, "comment.body", COMMENTS),
    rule(Kind::Canvas, Field::Title, "canvas.title", CANVASES),
    rule(Kind::Canvas, Field::Picked, "canvas.pick", CANVASES),
    rule(Kind::Canvas, Field::Links, "canvas.link", CANVASES),
];

/// What an event of this kind changed: a field of a kind of thing. Nothing if it changed
/// none.
pub(crate) fn changed_by(event: &str) -> Option<(Kind, Field)> {
    let rule = RULES.iter().find(|rule| rule.event == event)?;
    Some((rule.kind, rule.field))
}

/// Whether a field is read to allow something to an agent or to refuse it: where it may work,
/// who checks an agent's work, and how much proof a team asks for, which says
/// whether an agent may take a check at all. Whoever takes back an older change to one of
/// these is asked first if the owner has changed it again since. See `edit::ruled_since`.
///
/// A field that begins to decide what an agent may do belongs here. The level of proof of one
/// issue isn't here, though it does: a label sets it too, in the label's own event, and
/// issues are compared in another place. So an older undo of it still asks nobody.
pub(crate) fn says_what_agents_may_do(kind: Kind, field: Field) -> bool {
    matches!(
        (kind, field),
        (Kind::Crew, Field::Teams)
            | (Kind::Project, Field::Orchestrator)
            | (Kind::Team, Field::Reviewers)
            | (Kind::Team, Field::WhoChecks)
            | (Kind::Team, Field::ProofRules)
    )
}

/// The rule for a field of a kind of thing. Nothing if it has no such field.
pub(crate) fn rule_for(kind: Kind, field: Field) -> Option<&'static Rule> {
    RULES
        .iter()
        .find(|rule| rule.kind == kind && rule.field == field)
}

/// The field that an event of this kind is about. Nothing if it isn't about one, or if
/// it has words of its own.
pub(crate) fn field_of(event: &str) -> Option<Field> {
    if ["issue.status", "issue.proof_level", "issue.own"].contains(&event) {
        return None;
    }
    changed_by(event).map(|(_, field)| field)
}
