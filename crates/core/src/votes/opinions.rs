//! An opinion uses the same invitation, run check, sealed answer and closing
//! transaction as an estimate. Only a closed round can supply text to a reader.
//! A second round is a new ballot so an old answer or reminder cannot race it.
use super::*;
use crate::issues::{Found, issue_name};
use crate::sizes::{LONG, PATH, at_most_if_any};
use nonlinear_wire::{
    Opinion, OpinionGiven, OpinionOptions, OpinionPage, OpinionReply, OpinionRound, OpinionSummary,
    OpinionsPage,
};

const AVAILABLE: &str = "votes v JOIN issues i ON i.id=v.issue_id JOIN teams t ON t.id=i.team_id
    WHERE v.opinions IS NOT NULL AND i.trashed_at IS NULL AND t.trashed_at IS NULL";

impl Store {
    /// Filing the idea and asking are one step. An invalid recipient leaves no issue behind.
    pub fn ask_about_idea(
        &self,
        ctx: &Ctx,
        ask: &nonlinear_wire::OpinionIdea,
    ) -> Result<String, CoreError> {
        owners(ctx, "Only the owner can ask for opinions.")?;
        self.write(ctx, "ask_about_idea", ask, |tx| {
            if ask.idea.trim().is_empty() {
                return Err(invalid("Write the idea first."));
            }
            let team = crate::teams::team_id(tx.conn, &ask.team)?;
            let status = crate::triage::for_outside(tx.conn, team)?
                .ok_or_else(|| invalid("Go to Team settings > Issue fields > Statuses and show Triage."))?;
            use nonlinear_wire::{ChatPlace, OpinionSource};
            let outside = match &ask.options.source {
                None => false,
                Some(OpinionSource::Page { id, .. }) => {
                    crate::imported::from_outside(tx.conn, "page", *id)?
                }
                Some(OpinionSource::Chat { chat, .. }) => {
                    match crate::chats::kept(tx.conn, *chat) {
                        Ok(original) => matches!(original.row.place, ChatPlace::Brought {}),
                        // A missing source cannot vouch for the words in a draft.
                        Err(CoreError::NotFound(_)) => true,
                        Err(error) => return Err(error),
                    }
                }
                Some(OpinionSource::Room { room, post }) => {
                    crate::rooms::post_outside(tx.conn, ctx.actor, room, *post)?
                }
            };
            let idea = nonlinear_wire::NewIssue {
                team: Some(ask.team.clone()),
                project: Some(ask.project),
                status: Some(status.id),
                title: ask
                    .idea
                    .trim()
                    .lines()
                    .next()
                    .unwrap_or_default()
                    .replace('\t', " ")
                    .chars()
                    .take(nonlinear_wire::pasted::TITLE_LIMIT)
                    .collect(),
                description: ask.idea.clone(),
                outside,
                ..Default::default()
            };
            let ids = crate::issues::from_notes(tx, &[idea])?;
            let issue = find_issue(tx.conn, &ids[0])?;
            if crate::claims::status_kind(tx.conn, issue.id)? != "triage" {
                return Err(invalid(
                    "Couldn’t create the issue in Triage. Check Team settings > Issue fields > Statuses.",
                ));
            }
            request(tx, &issue, &ask.who, ask.until, &ask.options)?;
            Ok(issue.name)
        })
    }

    /// The preview creates no work. Only this owner call writes the edited plan.
    pub fn build_opinion(
        &self,
        ctx: &Ctx,
        plan: &nonlinear_wire::OpinionPlan,
    ) -> Result<Vec<i64>, CoreError> {
        use crate::edit::{Purpose, edit_in};
        use nonlinear_wire::{Change, Edit, Field, NewIssue, What};
        owners(ctx, "Only the owner can save this plan.")?;
        self.write(ctx, "build_opinion", plan, |tx| {
            let issue = find_issue(tx.conn, &plan.id)?;
            let previous: Option<(String, Option<i64>)> = tx.conn.query_row(
                "SELECT i.description, v.settled_by FROM votes v JOIN issues i ON i.id=v.issue_id
                 WHERE v.id=?1 AND v.issue_id=?2 AND v.opinions IS NOT NULL AND v.ended_at IS NOT NULL
                   AND NOT EXISTS(SELECT 1 FROM votes n WHERE n.issue_id=i.id AND n.id>v.id AND n.opinions IS NOT NULL)
                   AND EXISTS(SELECT 1 FROM vote_said WHERE vote_id=coalesce(v.first_round,v.id))",
                [plan.round, issue.id], |r| Ok((r.get(0)?, r.get(1)?))
            ).optional()?;
            let Some((description, taken)) = previous else {
                return Err(invalid("Check the latest opinions before saving a plan."));
            };
            if built(tx.conn, taken)? {
                return Err(invalid("A plan has already been saved. Check the issue before requesting more opinions."));
            }
            if plan.from != description {
                return Err(invalid("The issue description changed. Review it, then reopen the plan."));
            }
            let mut changes = Vec::new();
            if plan.description != plan.from {
                changes.push(Change { field: Field::Description, from: json!(plan.from), to: json!(plan.description) });
            }
            if !plan.done_means.is_empty() {
                let from: Vec<_> = plan.existing.iter().map(|id| json!({"id":id})).collect();
                let mut to = from.clone();
                to.extend(plan.done_means.iter().map(|text| json!({"text":text})));
                changes.push(Change { field: Field::DoneMeans, from: json!(from), to: json!(to) });
            }
            let since = newest_event(tx.conn)?;
            if !changes.is_empty() {
                edit_in(tx, &[Edit { what: What::Issue(issue.name.clone()), changes }], Purpose::Change)?;
            }
            if !plan.parts.is_empty() {
                let status = crate::teams::for_plan(tx.conn, issue.team)?.id;
                let parts: Vec<_> = plan.parts.iter().map(|title| NewIssue {
                    title: title.clone(), parent: Some(issue.name.clone()), status: Some(status),
                    ..Default::default()
                }).collect();
                crate::issues::from_notes(tx, &parts)?;
            }
            let events = events_of_step(tx.conn, since)?;
            let Some(first) = events.first() else {
                return Err(invalid("Nothing changed. Edit the plan before saving it."));
            };
            tx.conn.execute("UPDATE votes SET settled_by=?1 WHERE id=?2", [*first, plan.round])?;
            Ok(events)
        })
    }

    pub fn request_opinions(
        &self,
        ctx: &Ctx,
        id: &str,
        who: &[String],
        until: Option<Ms>,
        options: &OpinionOptions,
    ) -> Result<i64, CoreError> {
        owners(ctx, "Only the owner can ask for opinions.")?;
        self.write(ctx, "request_opinions", &(id, who, until, options), |tx| {
            let issue = find_issue(tx.conn, id)?;
            request(tx, &issue, who, until, options)
        })
    }

    pub fn opinions(
        &self,
        actor: Actor,
        id: &str,
        limit: Option<u32>,
        offset: Option<u32>,
    ) -> Result<OpinionsPage, CoreError> {
        self.read(|conn| {
            let issue = find_issue(conn, id)?;
            if !crate::access::can_see_team(conn, actor, issue.team)? {
                return Err(CoreError::Forbidden(
                    "This issue belongs to another team.".into(),
                ));
            }
            let offset = offset.unwrap_or_default();
            let limit = limit.unwrap_or(ROUNDS).max(1);
            // Count each request once, even after a second ballot replaces the first.
            let total: u32 = conn.query_row(
                "SELECT count(*) FROM votes WHERE issue_id=?1 AND opinions IS NOT NULL AND first_round IS NULL",
                [issue.id], |r| r.get(0),
            )?;
            let mut query = conn.prepare_cached(
                "SELECT v.id,v.opinions,v.until,v.ended_at,v.first_round,c.name,v.summary,v.settled_by,v.summary_by
                FROM votes v LEFT JOIN crew c ON c.id=v.summary_by
                WHERE v.issue_id=?1 AND v.opinions IS NOT NULL
                  AND NOT EXISTS(SELECT 1 FROM votes n WHERE n.first_round=v.id)
                ORDER BY v.id DESC LIMIT ?2 OFFSET ?3",
            )?;
            let mut rows = query.query(params![issue.id, limit, offset])?;
            let mut rounds = Vec::new();
            while let Some(r) = rows.next()? {
                let round = r.get(0)?;
                let ended: Option<Ms> = r.get(3)?;
                let first: Option<i64> = r.get(4)?;
                let mut options: OpinionOptions = serde_json::from_str(&r.get::<_, String>(1)?)?;
                let page = page_for(conn, actor, &options)?;
                if actor != Actor::Owner {
                    options.source = None;
                }
                let summary: Option<String> = r.get(6)?;
                let writer_unavailable = match (summary.is_none(), r.get::<_, Option<i64>>(8)?) {
                    (true, Some(crew)) => !eligible(conn, round, crew)?,
                    _ => false,
                };
                rounds.push(OpinionRound {
                    page,
                    built: built(conn, r.get(7)?)?,
                    round,
                    options,
                    asked: asked(conn, round, actor == Actor::Owner && ended.is_none())?,
                    until: r.get(2)?,
                    ended,
                    second: first.is_some(),
                    opinions: answers(conn, round, first)?,
                    writer: if writer_unavailable { None } else { r.get(5)? },
                    writer_unavailable,
                    summary: summary
                        .map(|s| serde_json::from_str(&s))
                        .transpose()?,
                });
            }
            let source = if actor == Actor::Owner && offset == 0 && total > 0 {
                let source: Option<String> = conn.query_row(
                    "SELECT opinions->'source' FROM votes WHERE issue_id=?1 AND opinions IS NOT NULL
                     AND opinions->>'source' IS NOT NULL ORDER BY id DESC LIMIT 1",
                    [issue.id], |r| r.get(0),
                ).optional()?;
                source.map(|s| serde_json::from_str(&s)).transpose()?
            } else {
                None
            };
            let end = offset.saturating_add(limit);
            Ok(OpinionsPage { rounds, total, next: (end < total).then_some(end), source })
        })
    }

    pub fn opinion(
        &self,
        ctx: &Ctx,
        id: &str,
        round: i64,
        reply: &OpinionReply,
    ) -> Result<(), CoreError> {
        let Actor::Crew(crew) = ctx.actor else {
            return Err(CoreError::Forbidden(
                "Only an agent can give an opinion or write the summary.".into(),
            ));
        };
        self.write(ctx, "opinion", &(id, round, reply), |tx| {
            let issue = find_issue(tx.conn, id)?;
            let current = available(tx.conn, round)?;
            if current != issue.id || !crate::claims::may_work_in(tx.conn, crew, issue.team)? {
                return Err(invalid(
                    "The issue or its team has changed. Read the request again.",
                ));
            }
            match reply {
                OpinionReply::Answer(answer) => {
                    let open: bool = tx.conn.query_row(
                        "SELECT ended_at IS NULL AND (until IS NULL OR until > ?2)
                         FROM votes WHERE id = ?1",
                        [round, tx.now],
                        |r| r.get(0),
                    )?;
                    if !open {
                        return Err(invalid("This round is over. Read the opinions again."));
                    }
                    check_answer(tx.conn, &issue, answer)?;
                    let again = record(tx, &issue, round, None, &serde_json::to_string(answer)?)?;
                    tx.event(
                        "opinion.say",
                        Some(issue.id),
                        Value::Null,
                        json!({"vote":round,"again":again}),
                    )?;
                    if !waiting_for_any(tx.conn, round)? {
                        finish(tx, round, issue.id, true)?;
                    }
                }
                OpinionReply::Summary(summary) => summarize(tx, round, issue.id, crew, summary)?,
            }
            Ok(())
        })
    }

    pub fn end_opinions(&self, ctx: &Ctx, round: i64) -> Result<(), CoreError> {
        owners(ctx, "Only the owner can end a round.")?;
        self.write(ctx, "end_opinions", &round, |tx| {
            let issue = available(tx.conn, round)?;
            if tx.conn.query_row(
                "SELECT ended_at IS NOT NULL FROM votes WHERE id=?1",
                [round],
                |r| r.get::<_, bool>(0),
            )? {
                return Err(invalid("This round has ended. Read the opinions again."));
            }
            finish(tx, round, issue, false)
        })
    }

    pub fn choose_summary_writer(
        &self,
        ctx: &Ctx,
        round: i64,
        name: &str,
    ) -> Result<(), CoreError> {
        owners(ctx, "Only the owner can choose who writes the summary.")?;
        self.write(ctx, "choose_summary_writer", &(round, name), |tx| {
            let issue = available(tx.conn, round)?;
            let writer = person(tx.conn, &json!(name))?
                .can_be_chosen()?
                .crew
                .ok_or_else(|| invalid("Choose an agent to write the summary."))?;
            if !eligible(tx.conn, round, writer)? {
                return Err(invalid(
                    "After the last round ends, choose an agent on this team who didn’t give an opinion.",
                ));
            }
            assign(tx, round, issue, writer)
        })
    }
}

/// Follow Undo and Redo on the whole step, including a plan that only filed sub-issues.
fn built(conn: &Connection, taken: Option<i64>) -> Result<bool, CoreError> {
    match taken {
        Some(step) => crate::undo_rules::held_after(conn, step, newest_event(conn)?),
        None => Ok(false),
    }
}

fn request(
    tx: &Tx,
    issue: &Found,
    who: &[String],
    until: Option<Ms>,
    options: &OpinionOptions,
) -> Result<i64, CoreError> {
    // Older windows send the issue description even when the owner didn't change it. An empty
    // question asks nothing either: agents read the description then.
    let mut options = options.clone();
    if let Some(question) = &options.question
        && (question.trim().is_empty()
            || tx
                .conn
                .prepare_cached("SELECT 1 FROM issues WHERE id=?1 AND description=?2")?
                .exists(params![issue.id, question])?)
    {
        options.question = None;
    }
    at_most_if_any(LONG, options.question.as_deref(), "The question", SHORTER)?;
    let crew = recipients(tx, who, until)?;
    if crew.len() != who.len() {
        return Err(invalid("Choose each agent only once."));
    }
    if tx
        .conn
        .prepare_cached(
            "SELECT 1 FROM votes WHERE issue_id=?1 AND ended_at IS NULL AND opinions IS NOT NULL",
        )?
        .exists([issue.id])?
    {
        return Err(invalid(
            "You’re already waiting for opinions. End that round before asking again.",
        ));
    }
    begin(
        tx,
        issue,
        &crew,
        until,
        &serde_json::to_string(&options)?,
        None,
    )
}

fn begin(
    tx: &Tx,
    issue: &Found,
    crew: &[i64],
    until: Option<Ms>,
    options: &str,
    first: Option<i64>,
) -> Result<i64, CoreError> {
    let vote = start(tx, issue, crew, until, Some(options), first)?;
    tx.event(
        "opinion.ask",
        Some(issue.id),
        Value::Null,
        json!({"vote":vote,"asked":crew,"until":until,"first":first}),
    )?;
    Ok(vote)
}

fn available(conn: &Connection, round: i64) -> Result<i64, CoreError> {
    conn.prepare_cached(&format!("SELECT i.id FROM {AVAILABLE} AND v.id=?1"))?
        .query_row([round], |r| r.get(0))
        .optional()?
        .ok_or_else(|| {
            CoreError::NotFound("This request isn’t available. Check the issue and Trash.".into())
        })
}

fn check_answer(conn: &Connection, issue: &Found, answer: &Opinion) -> Result<(), CoreError> {
    estimates::can_be_chosen(conn, issue.team, answer.size)?;
    at_most(LONG, &answer.why, "The reason", SHORTER)?;
    at_most(LONG, &answer.risk, "The biggest risk", SHORTER)?;
    for step in &answer.steps {
        at_most(LINE, step, "Each step", SHORTER)?;
    }
    for source in &answer.read {
        at_most(PATH, source, "Each file or page reference", SHORTER)?;
    }
    if answer.why.trim().is_empty()
        || answer.risk.trim().is_empty()
        || answer.steps.is_empty()
        || answer
            .steps
            .iter()
            .chain(&answer.read)
            .any(|s| s.trim().is_empty())
    {
        return Err(invalid(
            "Explain your reasoning, list the steps and describe the biggest risk. Include links to what you read, or use an empty list if you read nothing.",
        ));
    }
    Ok(())
}

/// Merge by crew number, never by display name. Someone who didn't return in
/// round two keeps their first answer, even if they are no longer on the team.
fn answers(
    conn: &Connection,
    round: i64,
    first: Option<i64>,
) -> Result<Vec<OpinionGiven>, CoreError> {
    let mut all = Vec::<OpinionGiven>::new();
    for vote in first.into_iter().chain([round]) {
        for (author, _, text) in said(conn, vote)? {
            let crew = author
                .strip_prefix("crew:")
                .and_then(|s| s.parse::<i64>().ok())
                .ok_or_else(|| invalid("Couldn’t identify the author of an opinion."))?;
            let answer = serde_json::from_str(&text)?;
            if let Some(old) = all.iter_mut().find(|one| one.crew == crew) {
                old.original = Some(std::mem::replace(&mut old.answer, answer));
            } else {
                all.push(OpinionGiven {
                    crew,
                    name: shown(conn, author)?,
                    answer,
                    original: None,
                });
            }
        }
    }
    Ok(all)
}

fn waiting_for_any(conn: &Connection, round: i64) -> Result<bool, CoreError> {
    Ok(conn
        .prepare_cached(&format!(
            "SELECT 1 FROM ({ASKED}) WHERE vote_id=?1 AND can AND NOT has"
        ))?
        .exists([round])?)
}

pub(super) fn end_due(tx: &Tx) -> Result<(), CoreError> {
    let sql = format!(
        "SELECT v.id,i.id FROM {AVAILABLE} AND v.ended_at IS NULL
           AND (v.until<=?1 OR NOT EXISTS(SELECT 1 FROM ({ASKED})
                WHERE vote_id=v.id AND can AND NOT has))"
    );
    let rounds = tx
        .conn
        .prepare_cached(&sql)?
        .query_map([tx.now], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))?
        .collect::<Result<Vec<_>, _>>()?;
    for (vote, issue) in rounds {
        finish(tx, vote, issue, true)?;
    }
    Ok(())
}

pub(super) fn finish(
    tx: &Tx,
    vote: i64,
    issue: i64,
    continue_rounds: bool,
) -> Result<(), CoreError> {
    close(tx, vote)?;
    let (voted, of) = counted(tx.conn, vote)?;
    tx.event(
        "opinion.end",
        Some(issue),
        Value::Null,
        json!({"vote":vote,"voted":voted,"of":of}),
    )?;
    let (options, until, first, project): (String, Option<Ms>, Option<i64>, Option<i64>) =
        tx.conn.query_row(
            "SELECT v.opinions,v.until,v.first_round,i.project_id
         FROM votes v JOIN issues i ON i.id=v.issue_id WHERE v.id=?1",
            [vote],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )?;
    // The deadline covers both rounds. A restored backup never starts another one.
    if continue_rounds
        && first.is_none()
        && until.is_none_or(|t| t > tx.now)
        && serde_json::from_str::<OpinionOptions>(&options)?.second
    {
        let crew = tx
            .conn
            .prepare_cached(&format!(
                "SELECT crew_id FROM ({ASKED}) WHERE vote_id=?1 AND can AND has ORDER BY place"
            ))?
            .query_map([vote], |r| r.get(0))?
            .collect::<Result<Vec<i64>, _>>()?;
        if crew.len() > 1 {
            let found = find_issue(tx.conn, &issue_name(tx.conn, issue)?)?;
            begin(tx, &found, &crew, until, &options, Some(vote))?;
            return Ok(());
        }
    }
    inbox::tell_anyway(tx, InboxKind::OpinionsEnded, About::issue(issue))?;
    if let Some(project) = project
        && let Some(role) = crate::orchestrator::active(tx.conn, project)?
        && eligible(tx.conn, vote, role.crew)?
    {
        assign(tx, vote, issue, role.crew)?;
    }
    Ok(())
}

fn eligible(conn: &Connection, vote: i64, crew: i64) -> Result<bool, CoreError> {
    let team = conn.prepare_cached(&format!(
        "SELECT i.team_id FROM {AVAILABLE} AND v.id=?1 AND v.ended_at IS NOT NULL AND v.summary IS NULL
           AND NOT EXISTS(SELECT 1 FROM votes n WHERE n.first_round=v.id)
           AND EXISTS(SELECT 1 FROM crew WHERE id=?2 AND trashed_at IS NULL)
           AND EXISTS(SELECT 1 FROM vote_said s WHERE s.vote_id=coalesce(v.first_round,v.id))
           AND NOT EXISTS(SELECT 1 FROM vote_said s WHERE s.vote_id IN (v.id,v.first_round)
                          AND s.who='crew:'||?2)"
    ))?.query_row([vote, crew], |r| r.get(0)).optional()?;
    match team {
        Some(team) => crate::claims::may_work_in(conn, crew, team),
        None => Ok(false),
    }
}

fn assign(tx: &Tx, vote: i64, issue: i64, crew: i64) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE votes SET summary_by=?2,summary_told=NULL WHERE id=?1",
        [vote, crew],
    )?;
    tx.event(
        "opinion.writer",
        Some(issue),
        Value::Null,
        json!({"vote":vote,"crew":crew}),
    )
}

fn summarize(
    tx: &Tx,
    vote: i64,
    issue: i64,
    crew: i64,
    summary: &OpinionSummary,
) -> Result<(), CoreError> {
    let (writer, first): (Option<i64>, Option<i64>) = tx.conn.query_row(
        "SELECT summary_by,first_round FROM votes WHERE id=?1",
        [vote],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if writer != Some(crew) || !eligible(tx.conn, vote, crew)? {
        return Err(CoreError::Forbidden(
            "Only the chosen agent can summarize the closed round.".into(),
        ));
    }
    let authors: std::collections::HashSet<_> = answers(tx.conn, vote, first)?
        .into_iter()
        .map(|one| one.crew)
        .collect();
    if summary.questions.len() > 3 || (summary.agree.is_empty() && summary.differ.is_empty()) {
        return Err(invalid(
            "Say where the agents agree or differ. Ask at most three questions for the owner.",
        ));
    }
    for line in summary
        .agree
        .iter()
        .chain(&summary.differ)
        .chain(&summary.questions)
    {
        at_most(LINE, &line.text, "Each line of the summary", SHORTER)?;
        let mut cited = std::collections::HashSet::new();
        if line.by.iter().any(|id| !cited.insert(id)) {
            return Err(invalid("Name each agent only once on a summary line."));
        }
        if line.text.trim().is_empty()
            || line.by.is_empty()
            || line.by.iter().any(|n| !authors.contains(n))
        {
            return Err(invalid(
                "Each line needs text and the crew numbers of the agents whose opinions it cites.",
            ));
        }
    }
    tx.conn.execute(
        "UPDATE votes SET summary=?2 WHERE id=?1",
        params![vote, serde_json::to_string(summary)?],
    )?;
    tx.event(
        "opinion.summary",
        Some(issue),
        Value::Null,
        json!({"vote":vote}),
    )?;
    inbox::tell(tx, InboxKind::Activity, About::issue(issue))
}

fn page_for(
    conn: &Connection,
    actor: Actor,
    options: &OpinionOptions,
) -> Result<Option<OpinionPage>, CoreError> {
    if options.docs
        && actor != Actor::Owner
        && let Some(nonlinear_wire::OpinionSource::Page { id, .. }) = options.source
    {
        return Ok(Some(if crate::pages::can_read(conn, actor, id)? {
            OpinionPage::Read(id)
        } else {
            OpinionPage::Unavailable
        }));
    }
    Ok(None)
}

pub(super) fn notice(
    conn: &Connection,
    crew: i64,
    ids: &mut Vec<i64>,
    line: &mut String,
) -> Result<(), CoreError> {
    let sql = format!(
        "SELECT v.id,t.prefix||'-'||i.number,t.id,v.ended_at IS NOT NULL,v.first_round IS NOT NULL,v.opinions
        FROM {AVAILABLE}
          AND v.id IN (SELECT vote_id FROM vote_asked WHERE crew_id=?1 AND told_at IS NULL
                       UNION SELECT id FROM votes WHERE summary_by=?1 AND summary_told IS NULL AND summary IS NULL)
          AND ((v.ended_at IS NULL AND EXISTS(SELECT 1 FROM ({ASKED})
               WHERE vote_id=v.id AND crew_id=?1 AND told_at IS NULL AND can AND NOT has))
        OR (v.summary_by=?1 AND v.summary IS NULL AND v.summary_told IS NULL)) ORDER BY v.id"
    );
    let mut q = conn.prepare_cached(&sql)?;
    let mut rows = q.query([crew])?;
    while let Some(r) = rows.next()? {
        let (vote, id, team, summary, second): (i64, String, i64, bool, bool) =
            (r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?);
        if summary && !eligible(conn, vote, crew)? {
            continue;
        }
        let options: OpinionOptions = serde_json::from_str(&r.get::<_, String>(5)?)?;
        if !line.is_empty() {
            line.push('\n');
        }
        if summary {
            line.push_str(&format!(
                "Summarize the opinions on {id}. Read `non opinions {id}`. Cite crew numbers on every line. \
                 Ask at most three questions for the owner. Run `non opinion {id} {vote} --summary JSON`. \
                 Use this form: {}", nonlinear_wire::OPINION_SUMMARY
            ));
        } else {
            let materials = options.materials();
            let sizes = estimates::of_team(conn, team)?.steps_in_words();
            line.push_str(&format!(
                "Give your opinion on {id}. Read `non view {id}` and `non opinions {id}`. \
                 Read only {materials}. Don’t claim, edit or build anything. Choose {sizes}. "
            ));
            if let Some(page) = page_for(conn, Actor::Crew(crew), &options)? {
                line.push_str(&page.words("non"));
                line.push(' ');
            }
            if second {
                line.push_str(
                    "Read the first-round answers. If you change your mind, explain why. ",
                );
            }
            line.push_str(&format!(
                "Run `non opinion {id} {vote} --answer JSON`. Choose do_it, do_it_but or dont. \
                 In read, list links to the files and pages you read. Use [] if you read nothing. Use this form: {}",
                nonlinear_wire::OPINION_ANSWER
            ));
        }
        ids.push(if summary { -vote } else { vote });
    }
    Ok(())
}

pub(super) fn heard(tx: &Tx, crew: i64, ids: &[i64]) -> Result<(), CoreError> {
    let told = tx
        .conn
        .prepare_cached(
            "UPDATE votes SET summary_told=?1 WHERE summary_by=?2 AND summary_told IS NULL
         AND id IN (SELECT -value FROM json_each(?3) WHERE value<0) RETURNING id,issue_id",
        )?
        .query_map(params![tx.now, crew, json!(ids).to_string()], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    for (vote, issue) in told {
        tx.event(
            "opinion.told",
            Some(issue),
            Value::Null,
            json!({"vote":vote,"crew":crew}),
        )?;
    }
    Ok(())
}
