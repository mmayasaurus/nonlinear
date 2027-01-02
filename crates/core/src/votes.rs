//! Votes on how big an issue is. Agents say it apart from each other, and where they differ, the
//! issue isn't clear yet.
//!
//! **Nobody sees a number before the vote is over, the owner neither.** What somebody said stands
//! in `vote_said` and nowhere else: not in the history, a notice, a brief or an answer to whoever
//! voted. Two functions read it: `said`, which finds nothing as long as the vote runs, and
//! `own`, which gives the owner back what they said themselves.
//!
//! A vote never sets an estimate. That is an edit like any other, and `estimated` notes that
//! something was made of the result.

mod opinions;

use nonlinear_wire::{
    AskedToVote, EndedVote, IssueVotes, OwnVote, RunningVote, VoteResult, VoteSaid, VoteSkipped,
    VoteTaken, VotesPage,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::claims::ACTIVE_RUN;
use crate::estimates;
use crate::inbox::{self, About};
use crate::issues::{find_issue, one_line};
use crate::people::person;
use crate::sizes::{LINE, NAME, SHORTER, at_most, changed_at_once};
use crate::store::newest_event;
use crate::undo::Event;
use crate::undo_rules::events_of_step;
use crate::views::shown;
use crate::{Actor, CoreError, Ctx, InboxKind, Ms, Store, Tx};

/// How many rounds of an issue are given, if nobody asks for more.
const ROUNDS: u32 = 10;
/// How many issues are in one answer.
const PART: usize = 20;

/// Everybody who was asked: whether they have voted, and whether they can vote now. Nobody can
/// who is retired or doesn't work in the team of the issue any more. Whoever counts them, lets
/// them vote, tells them of it or ends the vote goes by this.
const ASKED: &str = "SELECT a.vote_id, a.crew_id, c.name, a.told_at, a.rowid AS place,
        EXISTS(SELECT 1 FROM vote_said s WHERE s.vote_id = a.vote_id AND s.who = 'crew:' || a.crew_id) AS has,
        c.trashed_at IS NULL AND (NOT EXISTS(SELECT 1 FROM crew_teams w WHERE w.crew_id = c.id)
            OR EXISTS(SELECT 1 FROM crew_teams w WHERE w.crew_id = c.id AND w.team_id = o.team_id)) AS can
    FROM vote_asked a JOIN crew c ON c.id = a.crew_id JOIN votes u ON u.id = a.vote_id
    JOIN issues o ON o.id = u.issue_id";

/// The votes that somebody can take part in. One in the trash, or in a team that doesn't
/// estimate now, rests: it goes on where it was once that is over.
const RUNNING: &str = "votes v JOIN issues i ON i.id = v.issue_id JOIN teams t ON t.id = i.team_id
    WHERE v.ended_at IS NULL AND i.trashed_at IS NULL AND t.trashed_at IS NULL
      AND v.opinions IS NULL AND t.estimates ->> 'scale' <> 'off'";

impl Store {
    /// Asks some of the crew how big these issues are. Owner only. Gives back the numbers of the
    /// votes.
    pub fn ask_for_vote(
        &self,
        ctx: &Ctx,
        ids: &[String],
        who: &[String],
        until: Option<Ms>,
    ) -> Result<Vec<i64>, CoreError> {
        owners(ctx, "Only the owner can ask for a vote.")?;
        self.write(ctx, "ask_for_vote", &(ids, who, until), |tx| {
            changed_at_once(ids.len())?;
            if ids.is_empty() {
                return Err(invalid("Choose at least one issue and one agent."));
            }
            let crew = recipients(tx, who, until)?;
            let mut votes = Vec::new();
            for id in ids {
                let issue = find_issue(tx.conn, id)?;
                if estimates::are_off(tx.conn, issue.team)? {
                    return Err(CoreError::Invalid(format!(
                        "Estimates are off for {}’s team. Choose a scale in team settings.",
                        issue.name
                    )));
                }
                if running(tx.conn, issue.id)?.is_some() {
                    return Err(CoreError::Invalid(format!(
                        "There is already a vote on {}. End it first, or leave the issue out.",
                        issue.name
                    )));
                }
                let vote = start(tx, &issue, &crew, until, None, None)?;
                tx.event(
                    "vote.ask",
                    Some(issue.id),
                    Value::Null,
                    json!({ "vote": vote, "asked": crew, "until": until }),
                )?;
                votes.push(vote);
            }
            Ok(votes)
        })
    }

    /// Says how big an issue is, in the vote that runs on it. Without a size the caller can't
    /// say. It takes the place of what the same one said before.
    pub fn vote(
        &self,
        ctx: &Ctx,
        id: &str,
        size: Option<f64>,
        why: &str,
    ) -> Result<VoteTaken, CoreError> {
        // The request is kept as a mark of what was asked, and never as the number.
        self.write(ctx, "vote", &(id, size, why), |tx| {
            let issue = find_issue(tx.conn, id)?;
            let Some(vote) = running(tx.conn, issue.id)? else {
                return Err(CoreError::Invalid(format!(
                    "No vote is open on {}. Carry on with your work.",
                    issue.name
                )));
            };
            if let Some(size) = size {
                estimates::can_be_chosen(tx.conn, issue.team, size)?;
            }
            let why = why.trim();
            at_most(LINE, why, "The reason", SHORTER)?;
            if !why.is_empty() {
                one_line(why, "The reason")?;
            }
            let again = record(tx, &issue, vote, size, why)?;
            tx.event(
                "vote.say",
                Some(issue.id),
                Value::Null,
                json!({ "vote": vote, "again": again }),
            )?;
            let (voted, of) = counted(tx.conn, vote)?;
            let ended = is_over(tx.conn, vote)?;
            if ended {
                end(tx, vote, issue.id)?;
                inbox::tell(tx, InboxKind::VoteEnded, About::issue(issue.id))?;
            }
            Ok(VoteTaken { voted, of, ended })
        })
    }

    /// Ends a vote with those who have voted. Owner only.
    pub fn end_vote(&self, ctx: &Ctx, vote: i64) -> Result<(), CoreError> {
        owners(ctx, "Only the owner can end a vote.")?;
        self.write(ctx, "end_vote", &vote, |tx| {
            let (issue, ended) = there(tx.conn, vote)?;
            if ended {
                return Err(invalid("This vote is already over."));
            }
            end(tx, vote, issue)
        })
    }

    /// Leaves the estimate as it is. The result goes from the page of the issue and stays in its
    /// history. Owner only.
    pub fn settle_vote(&self, ctx: &Ctx, vote: i64) -> Result<Vec<i64>, CoreError> {
        owners(ctx, "Only the owner can dismiss vote results.")?;
        self.write(ctx, "settle_vote", &vote, |tx| {
            let since = newest_event(tx.conn)?;
            let (_, ended) = there(tx.conn, vote)?;
            if !ended {
                return Err(invalid("This vote is still open. End it first."));
            }
            settle(tx, vote, true)?;
            events_of_step(tx.conn, since)
        })
    }

    /// The votes on an issue. Without one those that wait for this agent, and for the owner all
    /// that run or that nothing was made of yet, in parts: `after` is the `next` of the one
    /// before. `rounds`: at most so many that are over.
    pub fn votes(
        &self,
        actor: Actor,
        id: Option<&str>,
        rounds: Option<u32>,
        after: Option<i64>,
    ) -> Result<VotesPage, CoreError> {
        self.read(|conn| {
            // Each issue, with the number of its last vote.
            let all: Vec<(i64, i64)> = match (id, actor) {
                (Some(id), _) => vec![(find_issue(conn, id)?.id, 0)],
                (None, Actor::Crew(crew)) => waiting(conn, crew)?
                    .into_iter()
                    .map(|(issue, vote, _)| (issue, vote))
                    .collect(),
                (None, _) => conn
                    .prepare(
                        "SELECT i.id, v.id FROM votes v JOIN issues i ON i.id = v.issue_id
                         JOIN teams t ON t.id = i.team_id
                         WHERE v.opinions IS NULL AND v.settled_by IS NULL AND NOT EXISTS(
                                 SELECT 1 FROM votes l WHERE l.issue_id = v.issue_id AND l.opinions IS NULL AND l.id > v.id)
                           AND i.trashed_at IS NULL AND t.trashed_at IS NULL
                           AND t.estimates ->> 'scale' <> 'off'
                         ORDER BY v.id",
                    )?
                    .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                    .collect::<Result<_, _>>()?,
            };
            let total = u32::try_from(all.len()).unwrap_or(u32::MAX);
            // By the number of the vote, because those before it can go while somebody reads on.
            let after = after.filter(|_| id.is_none()).unwrap_or(-1);
            let mut left = all.into_iter().filter(|one| one.1 > after);
            let part: Vec<_> = left.by_ref().take(PART).collect();
            Ok(VotesPage {
                total,
                next: left.next().and(part.last()).map(|one| one.1),
                issues: part
                    .into_iter()
                    .map(|(issue, _)| of_issue(conn, issue, actor, rounds.unwrap_or(ROUNDS)))
                    .collect::<Result<_, _>>()?,
            })
        })
    }
}

fn recipients(tx: &Tx, who: &[String], until: Option<Ms>) -> Result<Vec<i64>, CoreError> {
    changed_at_once(who.len())?;
    if who.is_empty() {
        return Err(invalid("Choose at least one issue and one agent."));
    }
    if until.is_some_and(|until| until <= tx.now) {
        return Err(invalid("Choose a time in the future."));
    }
    let mut crew = Vec::new();
    for name in who {
        at_most(NAME, name, "The name of an agent", SHORTER)?;
        let id = person(tx.conn, &json!(name))?.can_be_chosen()?.crew;
        let id =
            id.ok_or_else(|| invalid("You can vote without being asked. Choose agents here."))?;
        if !crew.contains(&id) {
            crew.push(id);
        }
    }

    Ok(crew)
}

fn start(
    tx: &Tx,
    issue: &crate::issues::Found,
    crew: &[i64],
    until: Option<Ms>,
    options: Option<&str>,
    first: Option<i64>,
) -> Result<i64, CoreError> {
    tx.conn.execute(
        "INSERT INTO votes(issue_id, asked_at, until, opinions, first_round)
         VALUES(?1, ?2, ?3, ?4, ?5)",
        params![issue.id, tx.now, until, options, first],
    )?;
    let vote = tx.conn.last_insert_rowid();
    for one in crew {
        tx.conn.execute(
            "INSERT INTO vote_asked(vote_id, crew_id) VALUES(?1, ?2)",
            [vote, *one],
        )?;
    }
    let cant: Option<String> = tx
        .conn
        .prepare_cached(&format!(
            "SELECT name FROM ({ASKED}) WHERE vote_id = ?1 AND NOT can"
        ))?
        .query_row([vote], |r| r.get(0))
        .optional()?;
    if let Some(name) = cant {
        return Err(CoreError::Invalid(format!(
            "“{name}” isn’t on {}’s team. Choose another agent.",
            issue.name
        )));
    }

    Ok(vote)
}

fn record(
    tx: &Tx,
    issue: &crate::issues::Found,
    vote: i64,
    size: Option<f64>,
    why: &str,
) -> Result<bool, CoreError> {
    let session = crate::claims::own_session(tx.conn, tx.ctx, false)?.map(|(id, _)| id);
    let (run, wrapper) = may_vote(tx, vote, &issue.name, session)?;
    let who = tx.ctx.actor.author()?;
    let values = params![vote, who, session, run, wrapper, size, why, tx.now];
    let again = tx.conn.execute(
        "UPDATE vote_said SET session_id = ?3, run = ?4, wrapper = ?5, size = ?6, why = ?7, at = ?8
         WHERE vote_id = ?1 AND who = ?2",
        values,
    )? > 0;
    if !again {
        tx.conn.execute(
            "INSERT INTO vote_said(vote_id, who, session_id, run, wrapper, size, why, at)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            values,
        )?;
    }
    Ok(again)
}

fn asked(conn: &Connection, id: i64, show_receipt: bool) -> Result<Vec<AskedToVote>, CoreError> {
    Ok(conn
        .prepare_cached(&format!(
            "SELECT name, has, told_at IS NOT NULL FROM ({ASKED}) WHERE vote_id = ?1 AND (can OR has) ORDER BY place"
        ))?
        .query_map([id], |r| {
            Ok(AskedToVote {
                crew: r.get(0)?,
                has_voted: r.get(1)?,
                received: show_receipt.then_some(r.get(2)?),
            })
        })?
        .collect::<Result<_, _>>()?)
}

fn invalid(why: &str) -> CoreError {
    CoreError::Invalid(why.into())
}

/// Checked before the change, because a repeated request never reaches it.
fn owners(ctx: &Ctx, why: &str) -> Result<(), CoreError> {
    match ctx.actor {
        Actor::Owner => Ok(()),
        _ => Err(CoreError::Forbidden(why.into())),
    }
}

// ---- What is there ----

/// The vote that runs on an issue.
fn running(conn: &Connection, issue: i64) -> Result<Option<i64>, CoreError> {
    Ok(conn
        .prepare_cached(&format!("SELECT v.id FROM {RUNNING} AND v.issue_id = ?1"))?
        .query_row([issue], |r| r.get(0))
        .optional()?)
}

/// For a vote `v`: nobody is left who could still say something. The owner can want to, so the
/// agents alone don't end it. But if none of them voted and none can now, there is nothing to
/// wait for.
fn nobody_left() -> String {
    format!(
        "NOT EXISTS(SELECT 1 FROM ({ASKED}) WHERE vote_id = v.id AND can AND NOT has)
         AND (EXISTS(SELECT 1 FROM vote_said WHERE vote_id = v.id AND who = 'owner')
              OR NOT EXISTS(SELECT 1 FROM ({ASKED}) WHERE vote_id = v.id AND has))"
    )
}

fn is_over(conn: &Connection, vote: i64) -> Result<bool, CoreError> {
    let sql = format!("SELECT {} FROM votes v WHERE v.id = ?1", nobody_left());
    Ok(conn.prepare_cached(&sql)?.query_row([vote], |r| r.get(0))?)
}

/// The issue of a vote, and whether it is over. Refused for an issue in the trash.
fn there(conn: &Connection, vote: i64) -> Result<(i64, bool), CoreError> {
    conn.query_row(
        "SELECT v.issue_id, v.ended_at IS NOT NULL FROM votes v
         JOIN issues i ON i.id = v.issue_id JOIN teams t ON t.id = i.team_id
         WHERE v.id = ?1 AND v.opinions IS NULL AND i.trashed_at IS NULL AND t.trashed_at IS NULL",
        [vote],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()?
    .ok_or_else(|| {
        CoreError::NotFound(
            "This vote is no longer available. Check whether the issue or its team is in Trash."
                .into(),
        )
    })
}

/// How many of those asked have voted, and how many they are: whoever can vote, or has.
fn counted(conn: &Connection, vote: i64) -> Result<(u32, u32), CoreError> {
    Ok(conn
        .prepare_cached(&format!(
            "SELECT coalesce(sum(has), 0), count(*) FROM ({ASKED}) WHERE vote_id = ?1 AND (can OR has)"
        ))?
        .query_row([vote], |r| Ok((r.get(0)?, r.get(1)?)))?)
}

/// For the page, the list and the brief of an issue: how many have voted, while a vote runs.
pub(crate) fn voted(conn: &Connection, issue: i64) -> Result<Option<(u32, u32)>, CoreError> {
    running(conn, issue)?
        .map(|vote| counted(conn, vote))
        .transpose()
}

/// What everybody said, the first one first. Nothing as long as the vote runs: the query asks
/// for that, so no caller has to.
fn said(conn: &Connection, vote: i64) -> Result<Vec<(String, Option<f64>, String)>, CoreError> {
    let mut all = conn.prepare_cached(
        "SELECT s.who, s.size, s.why FROM vote_said s JOIN votes v ON v.id = s.vote_id
         WHERE v.id = ?1 AND v.ended_at IS NOT NULL ORDER BY s.at, s.who",
    )?;
    let mut rows = all.query([vote])?;
    let mut said = Vec::new();
    while let Some(r) = rows.next()? {
        said.push((r.get(0)?, r.get(1)?, r.get(2)?));
    }
    Ok(said)
}

/// What the owner said themselves, so that the window can show it to them again.
fn own(conn: &Connection, vote: i64, actor: Actor) -> Result<Option<OwnVote>, CoreError> {
    if actor != Actor::Owner {
        return Ok(None);
    }
    Ok(conn
        .prepare_cached("SELECT size, why FROM vote_said WHERE vote_id = ?1 AND who = 'owner'")?
        .query_row([vote], |r| {
            Ok(OwnVote {
                size: r.get(0)?,
                why: r.get(1)?,
            })
        })
        .optional()?)
}

fn of_issue(
    conn: &Connection,
    issue: i64,
    actor: Actor,
    most: u32,
) -> Result<IssueVotes, CoreError> {
    let (name, title, outside, team): (String, String, bool, i64) = conn.query_row(
        "SELECT t.prefix || '-' || i.number, i.title, i.outside, t.id
         FROM issues i JOIN teams t ON t.id = i.team_id WHERE i.id = ?1",
        [issue],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    let mut votes = conn.prepare_cached(
        // How many were asked is what it was at the end. Some of them may be gone since.
        "SELECT id, until, ended_at, settled_by IS NOT NULL,
             (SELECT e.after ->> 'of' FROM events e WHERE e.issue_id = ?1 AND e.kind = 'vote.end'
                  AND e.after ->> 'vote' = votes.id)
         FROM votes WHERE issue_id = ?1 AND opinions IS NULL ORDER BY id DESC",
    )?;
    let mut rows = votes.query([issue])?;
    let (mut runs, mut ended, mut rounds) = (None, Vec::new(), 0);
    while let Some(r) = rows.next()? {
        let id = r.get(0)?;
        let Some(ended_at) = r.get(2)? else {
            if running(conn, issue)?.is_none() {
                continue;
            }
            runs = Some(RunningVote {
                id,
                until: r.get(1)?,
                asked: asked(conn, id, false)?,
                mine: own(conn, id, actor)?,
            });
            continue;
        };
        rounds += 1;
        if rounds <= most {
            let of: Option<u32> = r.get(4)?;
            ended.push(round(
                conn,
                id,
                (ended_at, of.unwrap_or_default(), r.get(3)?),
            )?);
        }
    }
    let scale = estimates::of_team(conn, team)?;
    Ok(IssueVotes {
        issue: name,
        title,
        outside,
        sizes: scale.steps_in_words(),
        estimates: scale,
        running: runs,
        ended,
        rounds,
    })
}

/// How a round ended. Nothing is averaged: where they differ, the lowest and the highest count.
fn round(
    conn: &Connection,
    id: i64,
    (ended_at, of, settled): (Ms, u32, bool),
) -> Result<EndedVote, CoreError> {
    let (mut sizes, mut skipped) = (Vec::new(), Vec::new());
    for (who, size, why) in said(conn, id)? {
        let who = shown(conn, who)?;
        match size {
            Some(size) => sizes.push(VoteSaid { who, size, why }),
            None => skipped.push(VoteSkipped { who, why }),
        }
    }
    let at = |better: fn(f64, f64) -> bool| {
        let best = (0..sizes.len()).reduce(|best, one| {
            if better(sizes[one].size, sizes[best].size) {
                one
            } else {
                best
            }
        });
        best.unwrap_or_default()
    };
    let (low, high) = (at(|one, best| one < best), at(|one, best| one > best));
    // The owner alone agrees with nobody.
    let has_agent = sizes.iter().any(|one| one.who != "owner");
    let result = if !has_agent || sizes.len() == 1 && of > 1 {
        VoteResult::TooFew { said: sizes, of }
    } else if sizes[low].size == sizes[high].size {
        VoteResult::AllSay {
            size: sizes[low].size,
            said: sizes,
        }
    } else {
        VoteResult::Apart {
            low: sizes[low].clone(),
            high: sizes[high].clone(),
            others: (0..sizes.len())
                .filter(|&one| one != low && one != high)
                .map(|one| sizes[one].clone())
                .collect(),
        }
    };
    Ok(EndedVote {
        id,
        ended_at,
        result,
        skipped,
        settled,
    })
}

// ---- Voting ----

/// Refuses an agent that wasn't asked, and a second name of a run that has voted already.
/// Returns the run and its wrapper as they are when this vote is cast.
fn may_vote(
    tx: &Tx,
    vote: i64,
    issue: &str,
    session: Option<&str>,
) -> Result<(Option<String>, Option<String>), CoreError> {
    let crew = match tx.ctx.actor {
        Actor::Owner => return Ok((None, None)),
        Actor::Crew(crew) => crew,
        Actor::System | Actor::ReadOnly => {
            return Err(CoreError::Forbidden(
                "Only the owner and the agents that were asked can vote.".into(),
            ));
        }
    };
    let can: Option<bool> = tx
        .conn
        .prepare_cached(&format!(
            "SELECT can FROM ({ASKED}) WHERE vote_id = ?1 AND crew_id = ?2"
        ))?
        .query_row([vote, crew], |r| r.get(0))
        .optional()?;
    if can != Some(true) {
        let why = match can {
            None => format!("You weren’t asked to vote on {issue}."),
            Some(_) => {
                format!("{issue} isn’t in one of your teams any more, so you can’t vote on it.")
            }
        };
        return Err(CoreError::Forbidden(format!(
            "{why} Carry on with your work."
        )));
    }
    // `non run` has its own name for a run. One of the two may know only that name. Two programs
    // that each named their run inside it are two voters, as in `same_place` of `proof.rs`.
    let Some(session) = session else {
        return Ok((None, None));
    };
    let (run, wrapper): (Option<String>, Option<String>) = tx.conn.query_row(
        &format!(
            "SELECT run, nullif(external_id, run) FROM (
            SELECT {ACTIVE_RUN} AS run, external_id FROM sessions WHERE id = ?1)"
        ),
        [session],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let other: Option<String> = tx
        .conn
        .query_row(
            "SELECT who FROM vote_said WHERE vote_id = ?1 AND who <> 'crew:' || ?2
               AND (run = ?3 OR (wrapper IS NULL AND ?4 = run)
                    OR (?4 IS NULL AND wrapper = ?3)) LIMIT 1",
            params![vote, crew, run, wrapper],
            |r| r.get(0),
        )
        .optional()?;
    if let Some(other) = other {
        let other = shown(tx.conn, other)?;
        return Err(CoreError::Invalid(format!(
            "You already voted on {issue} as \"{other}\", and one run has one vote. To change it, \
             vote again as \"{other}\"."
        )));
    }
    Ok((run, wrapper))
}

fn end(tx: &Tx, vote: i64, issue: i64) -> Result<(), CoreError> {
    close(tx, vote)?;
    let (voted, of) = counted(tx.conn, vote)?;
    tx.event(
        "vote.end",
        Some(issue),
        Value::Null,
        json!({ "vote": vote, "voted": voted, "of": of }),
    )
}

fn close(tx: &Tx, vote: i64) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE votes SET ended_at = ?1 WHERE id = ?2",
        [tx.now, vote],
    )?;
    Ok(())
}

/// Ends each vote whose time is over or that nobody is left to answer, with those who have voted.
pub(crate) fn end_due(tx: &Tx) -> Result<(), CoreError> {
    // Upgrade tests write to databases made before there were votes.
    #[cfg(test)]
    if !tx.conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('votes') WHERE name = 'opinions')",
        [],
        |r| r.get::<_, bool>(0),
    )? {
        return Ok(());
    }
    opinions::end_due(tx)?;
    let due = format!(
        "SELECT v.id, i.id FROM {RUNNING} AND (v.until <= ?1 OR {})",
        nobody_left()
    );
    let due: Vec<(i64, i64)> = tx
        .conn
        .prepare_cached(&due)?
        .query_map([tx.now], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    for (vote, issue) in due {
        end(tx, vote, issue)?;
        inbox::tell_anyway(tx, InboxKind::VoteEnded, About::issue(issue))?;
    }
    Ok(())
}

/// Ends each vote from the day of a backup, with what was said in it, also one that rests: its
/// numbers may have been seen since, and nobody is to vote who knows them. `through`: the last
/// event of that day, so that a vote asked for after the start goes on.
pub(crate) fn end_after_going_back(tx: &Tx, through: Option<i64>) -> Result<(), CoreError> {
    // A summary still belongs to the same writer, but the shift that heard is gone.
    // A delayed restore must leave a notice delivered since the backup alone.
    tx.conn.execute(
        "UPDATE votes SET summary_told=NULL WHERE summary_by IS NOT NULL AND summary IS NULL
         AND summary_told IS NOT NULL AND (?1 IS NULL OR NOT EXISTS(
             SELECT 1 FROM events e WHERE e.id>?1 AND e.issue_id=votes.issue_id
             AND e.kind='opinion.told' AND e.after->>'vote'=votes.id))",
        [through],
    )?;
    let all: Vec<(i64, i64, bool)> = tx
        .conn
        .prepare(
            "SELECT id, issue_id, opinions IS NOT NULL FROM votes v WHERE ended_at IS NULL AND (?1 IS NULL OR EXISTS(
                 SELECT 1 FROM events e WHERE e.issue_id = v.issue_id AND e.kind IN ('vote.ask','opinion.ask')
                     AND e.after ->> 'vote' = v.id AND e.id <= ?1))",
        )?
        .query_map([through], |r| Ok((r.get(0)?, r.get(1)?,r.get(2)?)))?
        .collect::<Result<_, _>>()?;
    for (vote, issue, opinion) in all {
        if opinion {
            opinions::finish(tx, vote, issue, false)?;
            continue;
        }
        end(tx, vote, issue)?;
        inbox::tell_anyway(tx, InboxKind::VoteEnded, About::issue(issue))?;
    }
    Ok(())
}

// ---- What is made of it ----

/// Says that the result was settled, or that it isn't any more.
fn settle(tx: &Tx, vote: i64, settled: bool) -> Result<(), CoreError> {
    let (issue, was): (i64, bool) = tx.conn.query_row(
        "SELECT issue_id, settled_by IS NOT NULL FROM votes WHERE id = ?1",
        [vote],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if was == settled {
        return Ok(());
    }
    tx.event(
        "vote.settle",
        Some(issue),
        json!({ "vote": vote, "settled": was }),
        json!({ "vote": vote, "settled": settled }),
    )?;
    let by = settled.then(|| newest_event(tx.conn)).transpose()?;
    tx.conn.execute(
        "UPDATE votes SET settled_by = ?1 WHERE id = ?2",
        params![by, vote],
    )?;
    Ok(())
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    let vote = event.after["vote"].as_i64().unwrap_or_default();
    there(tx.conn, vote)?;
    let settled = event.before["settled"] == true;
    settle(tx, vote, settled)?;
    Ok(if settled {
        "Dismissed the vote results. The estimate is unchanged."
    } else {
        "Restored the vote results."
    }
    .into())
}

/// The estimate has just changed by the newest event. That settles the last vote on the issue,
/// and taking the same change back opens it again: nobody has made anything of it then.
pub(crate) fn estimated(tx: &Tx, issue: i64, taken_back: Option<i64>) -> Result<(), CoreError> {
    if let Some(event) = taken_back
        && tx.conn.execute(
            "UPDATE votes SET settled_by = NULL WHERE issue_id = ?1 AND settled_by = ?2",
            [issue, event],
        )? > 0
    {
        return Ok(());
    }
    tx.conn.execute(
        "UPDATE votes SET settled_by = ?2 WHERE settled_by IS NULL
         AND id = (SELECT max(id) FROM votes WHERE issue_id = ?1 AND opinions IS NULL AND ended_at IS NOT NULL)",
        [issue, newest_event(tx.conn)?],
    )?;
    Ok(())
}

// ---- Telling the agents ----

/// The issues that wait for this agent's vote: the number of each, that of the vote, and whether
/// the agent has heard of it.
fn waiting(conn: &Connection, crew: i64) -> Result<Vec<(i64, i64, bool)>, CoreError> {
    let mut all = conn.prepare_cached(&format!(
        "SELECT i.id, v.id, a.told_at IS NOT NULL
         FROM ({ASKED}) a CROSS JOIN {RUNNING}
           AND v.id = a.vote_id AND a.crew_id = ?1 AND a.can AND NOT a.has
         ORDER BY v.id"
    ))?;
    let waiting = all.query_map([crew], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
    Ok(waiting.collect::<Result<_, _>>()?)
}

/// What an agent hears of votes that it doesn't know of yet, with the numbers of them. The steps
/// stand there, so that no turn is lost on a number that isn't one.
pub(crate) fn notice(conn: &Connection, crew: i64) -> Result<(Vec<i64>, String), CoreError> {
    // Every answer asks this, so most of them end here. Nobody hears any more of a vote that
    // ended or that they answered before they were told.
    if !conn
        .prepare_cached(
            "SELECT EXISTS(SELECT 1 FROM vote_asked a JOIN votes v ON v.id = a.vote_id
                 WHERE a.crew_id = ?1 AND a.told_at IS NULL AND v.ended_at IS NULL
                   AND NOT EXISTS(SELECT 1 FROM vote_said s
                       WHERE s.vote_id = v.id AND s.who = 'crew:' || a.crew_id))
             OR EXISTS(SELECT 1 FROM votes WHERE summary_by=?1 AND summary_told IS NULL AND summary IS NULL)",
        )?
        .query_row([crew], |r| r.get::<_, bool>(0))?
    {
        return Ok((Vec::new(), String::new()));
    }
    let (mut ids, mut line) = estimate_notice(conn, crew)?;
    opinions::notice(conn, crew, &mut ids, &mut line)?;
    Ok((ids, line))
}

fn estimate_notice(conn: &Connection, crew: i64) -> Result<(Vec<i64>, String), CoreError> {
    let new: Vec<_> = waiting(conn, crew)?
        .into_iter()
        .filter(|one| !one.2)
        .collect();
    if new.is_empty() {
        return Ok((Vec::new(), String::new()));
    }
    let line = if let [(issue, ..)] = new[..] {
        let (id, team): (String, i64) = conn.query_row(
            "SELECT t.prefix || '-' || i.number, t.id FROM issues i JOIN teams t ON t.id = i.team_id
             WHERE i.id = ?1",
            [issue],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        let estimates = estimates::of_team(conn, team)?;
        let sizes = estimates.steps_in_words();
        let choice = if estimates.scale == nonlinear_wire::Scale::Any {
            format!("Choose {sizes}.")
        } else {
            format!("Choose from {sizes}.")
        };
        format!(
            "Estimate {id}. {choice} Read the issue with `non view {id}`, then run `non vote {id} \
             SIZE --why \"REASON\"`. You don’t need to claim the issue."
        )
    } else {
        format!(
            "You’ve been asked to vote on estimates for {} issues. Run `non votes`. You don’t need to claim the issues.",
            new.len()
        )
    };
    Ok((new.into_iter().map(|one| one.1).collect(), line))
}

/// The agent has heard of these votes.
pub(crate) fn heard(tx: &Tx, crew: i64, votes: &[i64]) -> Result<(), CoreError> {
    if votes.is_empty() {
        return Ok(());
    }
    opinions::heard(tx, crew, votes)?;
    let told: Vec<(i64, i64, bool)> = tx
        .conn
        .prepare(
            "UPDATE vote_asked SET told_at = ?1 WHERE crew_id = ?2 AND told_at IS NULL
                 AND vote_id IN (SELECT value FROM json_each(?3))
                 AND EXISTS(SELECT 1 FROM votes v WHERE v.id=vote_asked.vote_id AND v.ended_at IS NULL)
             RETURNING vote_id, (SELECT issue_id FROM votes WHERE id = vote_id), (SELECT opinions IS NOT NULL FROM votes WHERE id = vote_id)",
        )?
        .query_map(params![tx.now, crew, json!(votes).to_string()], |r| {
            Ok((r.get(0)?, r.get(1)?,r.get(2)?))
        })?
        .collect::<Result<_, _>>()?;
    for (vote, issue, opinion) in told {
        tx.event(
            if opinion { "opinion.told" } else { "vote.told" },
            Some(issue),
            Value::Null,
            json!({ "vote": vote, "crew": crew }),
        )?;
    }
    Ok(())
}
