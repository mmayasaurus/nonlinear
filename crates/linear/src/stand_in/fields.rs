//! Only the part we read. A colon names an object, a plus a paged list.
//! Keep this separate from the requests so a misspelling can't change both.

pub(super) fn field(parent: &str, name: &str) -> Option<&'static str> {
    let fields = match parent {
        "Query" => "viewer:User organization:Organization teams:+Team emojis:+Emoji users:+User externalUsers:+ExternalUser
            team:Team issue:Issue project:Project document:Document issueLabel:IssueLabel
            workflowStates:+WorkflowState issueLabels:+IssueLabel projects:+Project projectLabels:+ProjectLabel
            projectMilestones:+ProjectMilestone projectStatuses:+ProjectStatus cycles:+Cycle issues:+Issue
            comments:+Comment documents:+Document projectUpdates:+ProjectUpdate initiatives:+Initiative
            initiativeToProjects:+InitiativeProject templates:Template customViews:+CustomView customers:+Customer
            customerNeeds:+CustomerNeed initiativeUpdates:+InitiativeUpdate initiative:Initiative initiativeLabels:+InitiativeLabel",
        "Organization" => "id name urlKey",
        "Team" => "organization:Organization key name displayName issueCount description color icon timezone parent:Team visibility issueEstimationType projects:+Project memberships:+TeamMembership",
        "TeamMembership" => "owner sortOrder team:Team user:User",
        "Emoji" => "name source url creator:User organization:Organization",
        "User" => "name displayName active app isMe avatarUrl description url email guest",
        "ExternalUser" => "name displayName avatarUrl email lastSeen",
        "ActorBot" => "id name type subType userDisplayName",
        "WorkflowState" => "name type description color position team:Team inheritedFrom:WorkflowState",
        "IssueLabel" => "name description color isGroup groupType lastAppliedAt parent:IssueLabel team:Team inheritedFrom:IssueLabel creator:User",
        "ProjectLabel" => "name description color isGroup groupType parent:ProjectLabel team:Team inheritedFrom:ProjectLabel creator:User",
        "ProjectStatus" => "name type description position color indefinite",
        "ProjectMilestone" => "name description targetDate sortOrder status progress project:Project documentContent:DocumentContent",
        "Project" => "history:+Change attachments:+ProjectAttachment members:+User documentContent:DocumentContent lastAppliedTemplate:Template name description content startDate targetDate startDateResolution targetDateResolution
            priority sortOrder color icon url slugId labelIds trashed startedAt completedAt canceledAt
            creator:User lead:User status:ProjectStatus teams:+Team externalLinks:+ExternalLink
            relations:+ProjectRelation inverseRelations:+ProjectRelation health healthUpdatedAt convertedFromIssue:Issue
            autoArchivedAt completedIssueCountHistory completedScopeHistory frequencyResolution inProgressScopeHistory
            issueCountHistory microsoftTeamsChannelId priorityLabel prioritySortOrder progress projectUpdateRemindersPausedUntilAt
            resourceCount scope scopeHistory slackChannelId updateReminderFrequency updateReminderFrequencyInWeeks
            updateRemindersDay updateRemindersHour",
        "ExternalLink" => "label url creator:User project:Project sortOrder",
        "ProjectRelation" => "type project:Project relatedProject:Project anchorType relatedAnchorType projectMilestone:ProjectMilestone relatedProjectMilestone:ProjectMilestone user:User",
        "Cycle" => "name number description startsAt endsAt completedAt team:Team inheritedFrom:Cycle autoArchivedAt
            completedIssueCountHistory completedScopeHistory inProgressScopeHistory isActive isFuture isNext isPast isPrevious issueCountHistory progress scopeHistory",
        "Issue" => "identifier number previousIdentifiers title description url trashed priority estimate sortOrder
            subIssueSortOrder dueDate labelIds reactionData startedAt completedAt canceledAt autoArchivedAt
            autoClosedAt snoozedUntilAt triagedAt team:Team state:WorkflowState project:Project projectMilestone:ProjectMilestone cycle:Cycle parent:Issue
            assignee:User delegate:User creator:User externalUserCreator:ExternalUser botActor:ActorBot relations:+IssueRelation
            inverseRelations:+IssueRelation attachments:+Attachment history:+IssueHistory subscribers:+User comments:+Comment
            addedToCycleAt addedToProjectAt addedToTeamAt branchName customerTicketCount inheritsSharedAccess integrationSourceType
            priorityLabel prioritySortOrder slaBreachesAt slaHighRiskAt slaMediumRiskAt slaStartedAt slaType startedTriageAt
            sourceComment:Comment snoozedBy:User recurringIssueTemplate:Template lastAppliedTemplate:Template asksRequester:User asksExternalUserRequester:ExternalUser documentContent:DocumentContent releases:+Release",
        "IssueRelation" => "type issue:Issue relatedIssue:Issue",
        "Attachment" => "title subtitle url metadata source sourceType bodyData groupBySource issue:Issue creator:User externalUserCreator:ExternalUser",
        "IssueHistory" => "actorId descriptionUpdatedBy:User updatedDescription botActor:ActorBot issue:Issue
            archived autoArchived autoClosed trashed addedLabelIds removedLabelIds attachmentId customerNeedId addedToReleaseIds
            removedFromReleaseIds relationChanges:RelationChange triageResponsibilityAutoAssigned fromTitle toTitle fromPriority
            toPriority fromEstimate toEstimate fromDueDate toDueDate fromStateId toStateId fromTeamId toTeamId fromAssigneeId
            toAssigneeId fromDelegate:User toDelegate:User fromProjectId toProjectId fromCycleId toCycleId fromParentId
            toParentId toConvertedProjectId fromProjectMilestone:ProjectMilestone toProjectMilestone:ProjectMilestone
            fromSlaBreached toSlaBreached fromSlaBreachesAt toSlaBreachesAt fromSlaStartedAt toSlaStartedAt fromSlaType toSlaType",
        "RelationChange" => "identifier type",
        "Comment" => "issueId parentId body quotedText reactionData editedAt resolvedAt url user:User externalUser:ExternalUser onBehalfOf:User
            resolvingUser:User resolvingCommentId botActor:ActorBot documentContentId initiativeId initiativeUpdateId projectId projectUpdateId",
        "Document" => "title content url slugId color icon sortOrder trashed isWorkspaceLevel parentDocument:Document creator:User updatedBy:User
            team:Team issue:Issue project:Project initiative:Initiative cycle:Cycle release:Release documentContentId generalAccess hiddenAt subDocumentSortOrder workspaceAccess subscribers:+User owner:User personalUser:User lastAppliedTemplate:Template sharedWith:Share",
        "ProjectUpdate" => "body reactionData health diff diffMarkdown editedAt url project:Project user:User commentCount isDiffHidden isStale shortSummary slugId",
        "InitiativeUpdate" => "body reactionData health diff diffMarkdown editedAt url initiative:Initiative user:User commentCount isDiffHidden isStale slugId",
        "Initiative" => "links:+ExternalLink history:+Change documentContent:DocumentContent name description content status priority targetDate targetDateResolution labelIds trashed color icon url slugId sortOrder owner:User
            creator:User parentInitiative:Initiative leadTeam:Team health healthUpdatedAt startedAt completedAt frequencyResolution prioritySortOrder
            updateReminderFrequency updateReminderFrequencyInWeeks updateRemindersDay updateRemindersHour visibility",
        "InitiativeProject" => "initiative:Initiative project:Project sortOrder",
        "Template" => "name description content templateData type color icon sortOrder team:Team creator:User hasFormFields lastAppliedAt",
        "CustomView" => "name description color icon modelName shared slugId filterData projectFilterData initiativeFilterData feedItemFilterData filterTimezone team:Team creator:User owner:User viewPreferencesValues:ViewPreferencesValues",
        "ViewPreferencesValues" => "columnOrderBoard columnOrderList closedIssuesOrderedByRecency
            fieldAssignee fieldCustomerCount fieldCustomerRevenue fieldCycle fieldDateArchived fieldDateCreated
            fieldDateMyActivity fieldDateUpdated fieldDueDate fieldEstimate fieldId fieldLabels fieldLinkCount
            fieldMilestone fieldPreviewLinks fieldPriority fieldProject fieldPullRequests fieldRelease fieldSentryIssues
            fieldSla fieldStatus fieldTimeInCurrentStatus fieldUserPresence groupOrderingMode hiddenColumns hiddenGroupsList hiddenRows
            initiativeFieldActivity initiativeFieldDateCompleted initiativeFieldDateCreated initiativeFieldDateUpdated
            initiativeFieldDescription initiativeFieldHealth initiativeFieldId initiativeFieldInitiativeHealth initiativeFieldLabels
            initiativeFieldLeadTeam initiativeFieldOwner initiativeFieldPriority initiativeFieldProjects initiativeFieldStartDate
            initiativeFieldStatus initiativeFieldTargetDate initiativeFieldTeams initiativeGrouping initiativeGroupingLabelGroupId
            initiativeLabelGroupColumns:LabelColumn initiativesViewOrdering issueGrouping issueGroupingLabelGroupId issueNesting
            issueSubGrouping issueSubGroupingLabelGroupId layout openInSplitView
            projectFieldActivity projectFieldCustomerCount projectFieldCustomerRevenue projectFieldDateCompleted
            projectFieldDateCreated projectFieldDateUpdated projectFieldDescription projectFieldDescriptionBoard
            projectFieldHealth projectFieldHealthTimeline projectFieldId projectFieldInitiatives projectFieldIssues
            projectFieldLabels projectFieldLead projectFieldLeadTimeline projectFieldMembers projectFieldMembersBoard
            projectFieldMembersList projectFieldMembersTimeline projectFieldMilestone projectFieldMilestoneTimeline
            projectFieldPredictions projectFieldPredictionsTimeline projectFieldPriority projectFieldRelations
            projectFieldRelationsTimeline projectFieldRoadmaps projectFieldRoadmapsBoard projectFieldRoadmapsList
            projectFieldRoadmapsTimeline projectFieldRolloutStage projectFieldStartDate projectFieldStatus projectFieldStatusTimeline
            projectFieldTargetDate projectFieldTeams projectFieldTeamsBoard projectFieldTeamsList projectFieldTeamsTimeline
            projectGrouping projectGroupingDateResolution projectGroupingLabelGroupId projectLabelGroupColumns:LabelColumn projectLayout
            projectShowEmptyGroups projectShowEmptyGroupsBoard projectShowEmptyGroupsList projectShowEmptyGroupsTimeline
            projectShowEmptySubGroups projectShowEmptySubGroupsBoard projectShowEmptySubGroupsList projectShowEmptySubGroupsTimeline
            projectSubGrouping projectSubGroupingLabelGroupId projectViewOrdering showArchivedItems showCompletedIssues showCompletedProjects
            showEmptyGroups showEmptyGroupsBoard showEmptyGroupsList showEmptySubGroups showEmptySubGroupsBoard showEmptySubGroupsList
            showNestedInitiatives showOnlyLeadTeamProjects showParents showSubInitiativeProjects showSubIssues showSubTeamIssues
            showSubTeamProjects showTeamInitiatives showTriageIssues timelineChronologyShowCycleTeamIds timelineChronologyShowWeekNumbers
            timelineShowProjectsAside timelineZoomScale viewOrdering viewOrderingDirection",
        "LabelColumn" => "id active",
        "Customer" => "name domains externalIds revenue size logoUrl url status:CustomerStatus tier:CustomerTier owner:User approximateNeedCount mainSourceId slackChannelId slugId",
        "CustomerStatus" | "CustomerTier" => "name",
        "CustomerNeed" => "body content priority url customer:Customer creator:User issue:Issue project:Project attachment:Attachment comment:Comment",
        "Release" | "DocumentContent" => "",
        "Share" => "role user:User",
        "InitiativeLabel" => "name description color isGroup groupType parent:InitiativeLabel creator:User retiredBy:User lastAppliedAt",
        "ProjectAttachment" => "title subtitle url metadata source sourceType creator:User",
        "Change" => "entries",
        _ => return None,
    };
    if !matches!(
        parent,
        "Query"
            | "ActorBot"
            | "RelationChange"
            | "Organization"
            | "Share"
            | "ViewPreferencesValues"
            | "LabelColumn"
    ) && matches!(name, "id" | "createdAt" | "updatedAt" | "archivedAt")
    {
        return Some("");
    }
    fields.split_ascii_whitespace().find_map(|entry| {
        let (key, ty) = entry.split_once(':').unwrap_or((entry, ""));
        (key == name).then_some(ty)
    })
}

pub(super) fn input(parent: &str, key: &str) -> Option<&'static str> {
    Some(match (parent, key) {
        ("Issue" | "WorkflowState" | "Cycle", "team") => "Team",
        ("IssueLabel" | "Document", "team") => "OptionalTeam",
        ("OptionalTeam" | "Initiative" | "InitiativeUpdate", "null") => "Boolean",
        (
            "Team" | "OptionalTeam" | "TeamSet" | "Initiative" | "Cycle" | "Release" | "Document"
            | "User",
            "id",
        ) => "Id",
        ("Id", "eq") => "ID",
        ("Id", "in") => "[ID!]",
        ("Project", "accessibleTeams") | ("Initiative", "teams") | ("Pipeline", "teams") => {
            "TeamSet"
        }
        ("TeamSet", "some") => "Team",
        ("Document" | "CustomerNeed" | "Comment", "issue") => "Issue",
        (
            "ProjectMilestone" | "ProjectUpdate" | "Document" | "CustomerNeed" | "Comment",
            "project",
        ) => "Project",
        ("Document" | "Comment" | "InitiativeUpdate", "initiative") => "Initiative",
        ("Document", "isWorkspaceLevel") => "Bool",
        ("Bool", "eq") => "Boolean",
        ("Document", "cycle") => "Cycle",
        ("Document", "release") => "Release",
        ("Release", "pipeline") => "Pipeline",
        ("Comment", "documentContent") => "Content",
        ("Content", "project") => "Project",
        ("Content", "initiative") => "Initiative",
        ("Content", "projectMilestone") => "ProjectMilestone",
        ("Content", "document") => "Document",
        ("Comment", "projectUpdate") => "ProjectUpdate",
        ("Comment", "initiativeUpdate") => "InitiativeUpdate",
        ("Document", "or") => "[Document]",
        ("Comment", "or") => "[Comment]",
        ("IssueLabel", "or") => "[IssueLabel]",
        ("CustomerNeed", "or") => "[CustomerNeed]",
        _ => return None,
    })
}
