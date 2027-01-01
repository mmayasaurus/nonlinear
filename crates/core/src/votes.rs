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

use nonlinear_wire::{
    AskedToVote, EndedVote, IssueVotes, OwnVote, RunningVote, VoteResult, VoteSaid, VoteSkipped,
    VoteTaken,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::claims::{ACTIVE_RUN, may_work_in};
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

/// How many rounds of an issue are given at once.
const ROUNDS: usize = 10;

/// Those who were asked and can still vote, or have.
const ASKED: &str = "SELECT a.crew_id, c.name,
        EXISTS(SELECT 1 FROM vote_said s WHERE s.vote_id = a.vote_id AND s.who = 'crew:' || a.crew_id) AS has
    FROM vote_asked a JOIN crew c ON c.id = a.crew_id
    WHERE a.vote_id = ?1 AND (c.trashed_at IS NULL OR has)";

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
            changed_at_once(who.len())?;
            if ids.is_empty() || who.is_empty() {
                return Err(invalid("Choose at least one issue and one agent."));
            }
            if until.is_some_and(|until| until <= tx.now) {
                return Err(invalid("Choose a time in the future."));
            }
            let mut crew = Vec::new();
            for name in who {
                at_most(NAME, name, "The name of an agent", SHORTER)?;
                let id = person(tx.conn, &json!(name))?.can_be_chosen()?.crew;
                let id = id.ok_or_else(|| {
                    invalid("You can vote without being asked. Choose agents here.")
                })?;
                if !crew.contains(&(id, name)) {
                    crew.push((id, name));
                }
            }
            let mut votes = Vec::new();
            for id in ids {
                let issue = find_issue(tx.conn, id)?;
                if estimates::are_off(tx.conn, issue.team)? {
                    return Err(CoreError::Invalid(format!(
                        "The team of {} doesn’t use estimates. Choose a scale in its settings first.",
                        issue.name
                    )));
                }
                if running(tx.conn, issue.id)?.is_some() {
                    return Err(CoreError::Invalid(format!(
                        "There is already a vote on {}. End it first, or leave the issue out.",
                        issue.name
                    )));
                }
                for (one, name) in &crew {
                    if !may_work_in(tx.conn, *one, issue.team)? {
                        return Err(CoreError::Invalid(format!(
                            "\"{name}\" doesn’t work in the team of {}. Choose somebody else.",
                            issue.name
                        )));
                    }
                }
                tx.conn.execute(
                    "INSERT INTO votes(issue_id, asked_at, until) VALUES(?1, ?2, ?3)",
                    params![issue.id, tx.now, until],
                )?;
                let vote = tx.conn.last_insert_rowid();
                for (one, _) in &crew {
                    tx.conn.execute(
                        "INSERT INTO vote_asked(vote_id, crew_id) VALUES(?1, ?2)",
                        [vote, *one],
                    )?;
                }
                let asked: Vec<i64> = crew.iter().map(|(one, _)| *one).collect();
                tx.event(
                    "vote.ask",
                    Some(issue.id),
                    Value::Null,
                    json!({ "vote": vote, "asked": asked, "until": until }),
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
            may_vote(tx, vote, &issue.name)?;
            if let Some(size) = size {
                estimates::can_be_chosen(tx.conn, issue.team, size)?;
            }
            let why = why.trim();
            at_most(LINE, why, "The reason", SHORTER)?;
            if !why.is_empty() {
                one_line(why, "The reason")?;
            }
            let who = tx.ctx.actor.author()?;
            let session = crate::claims::own_session(tx.conn, tx.ctx, false)?.map(|(id, _)| id);
            let again = tx.conn.execute(
                "UPDATE vote_said SET session_id = ?3, size = ?4, why = ?5, at = ?6
                 WHERE vote_id = ?1 AND who = ?2",
                params![vote, who, session, size, why, tx.now],
            )? > 0;
            if !again {
                tx.conn.execute(
                    "INSERT INTO vote_said(vote_id, who, session_id, size, why, at)
                     VALUES(?1, ?2, ?3, ?4, ?5, ?6)",
                    params![vote, who, session, size, why, tx.now],
                )?;
            }
            tx.event(
                "vote.say",
                Some(issue.id),
                Value::Null,
                json!({ "vote": vote, "again": again }),
            )?;
            let (voted, of) = counted(tx.conn, vote)?;
            // The owner can still want to vote, so the agents alone don't end it.
            let ended = voted == of && has_said(tx.conn, vote, "owner")?;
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
        owners(ctx, "Only the owner can decide what comes of a vote.")?;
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
    /// that run or that nothing was made of yet.
    pub fn votes(&self, actor: Actor, id: Option<&str>) -> Result<Vec<IssueVotes>, CoreError> {
        self.read(|conn| {
            let issues: Vec<i64> = match (id, actor) {
                (Some(id), _) => vec![find_issue(conn, id)?.id],
                (None, Actor::Crew(crew)) => waiting(conn, crew)?.into_iter().map(|one| one.0).collect(),
                (None, _) => conn
                    .prepare(
                        "SELECT DISTINCT i.id FROM votes v JOIN issues i ON i.id = v.issue_id
                         JOIN teams t ON t.id = i.team_id
                         WHERE (v.ended_at IS NULL OR v.settled_by IS NULL AND NOT EXISTS(
                                 SELECT 1 FROM votes l WHERE l.issue_id = v.issue_id AND l.id > v.id))
                           AND i.trashed_at IS NULL AND t.trashed_at IS NULL
                           AND t.estimates ->> 'scale' <> 'off'
                         ORDER BY t.prefix, i.number",
                    )?
                    .query_map([], |r| r.get(0))?
                    .collect::<Result<_, _>>()?,
            };
            issues
                .into_iter()
                .map(|issue| of_issue(conn, issue, actor))
                .collect()
        })
    }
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
        .prepare_cached("SELECT id FROM votes WHERE issue_id = ?1 AND ended_at IS NULL")?
        .query_row([issue], |r| r.get(0))
        .optional()?)
}

/// The issue of a vote, and whether it is over. Refused for an issue in the trash.
fn there(conn: &Connection, vote: i64) -> Result<(i64, bool), CoreError> {
    conn.query_row(
        "SELECT v.issue_id, v.ended_at IS NOT NULL FROM votes v
         JOIN issues i ON i.id = v.issue_id JOIN teams t ON t.id = i.team_id
         WHERE v.id = ?1 AND i.trashed_at IS NULL AND t.trashed_at IS NULL",
        [vote],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .optional()?
    .ok_or_else(|| CoreError::NotFound("This vote isn’t there any more.".into()))
}

fn has_said(conn: &Connection, vote: i64, who: &str) -> Result<bool, CoreError> {
    Ok(conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM vote_said WHERE vote_id = ?1 AND who = ?2)",
        params![vote, who],
        |r| r.get(0),
    )?)
}

/// How many of those asked have voted, and how many they are.
fn counted(conn: &Connection, vote: i64) -> Result<(u32, u32), CoreError> {
    Ok(conn
        .prepare_cached(&format!(
            "SELECT coalesce(sum(has), 0), count(*) FROM ({ASKED})"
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
        said.push((shown(conn, r.get(0)?)?, r.get(1)?, r.get(2)?));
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

fn of_issue(conn: &Connection, issue: i64, actor: Actor) -> Result<IssueVotes, CoreError> {
    let (name, title, outside, team): (String, String, bool, i64) = conn.query_row(
        "SELECT t.prefix || '-' || i.number, i.title, i.outside, t.id
         FROM issues i JOIN teams t ON t.id = i.team_id WHERE i.id = ?1",
        [issue],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    let mut votes = conn.prepare_cached(
        "SELECT id, until, ended_at, settled_by IS NOT NULL FROM votes WHERE issue_id = ?1
         ORDER BY id DESC",
    )?;
    let mut rows = votes.query([issue])?;
    let (mut runs, mut ended, mut rounds) = (None, Vec::new(), 0);
    while let Some(r) = rows.next()? {
        let id = r.get(0)?;
        let Some(ended_at) = r.get(2)? else {
            runs = Some(RunningVote {
                id,
                until: r.get(1)?,
                asked: conn
                    .prepare_cached(&format!("{ASKED} ORDER BY a.rowid"))?
                    .query_map([id], |r| {
                        Ok(AskedToVote {
                            crew: r.get(1)?,
                            has_voted: r.get(2)?,
                        })
                    })?
                    .collect::<Result<_, _>>()?,
                mine: own(conn, id, actor)?,
            });
            continue;
        };
        rounds += 1;
        if ended.len() < ROUNDS {
            ended.push(round(conn, id, ended_at, r.get(3)?)?);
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
fn round(conn: &Connection, id: i64, ended_at: Ms, settled: bool) -> Result<EndedVote, CoreError> {
    let (mut sizes, mut skipped) = (Vec::new(), Vec::new());
    for (who, size, why) in said(conn, id)? {
        match size {
            Some(size) => sizes.push(VoteSaid { who, size, why }),
            None => skipped.push(VoteSkipped { who, why }),
        }
    }
    let (_, of) = counted(conn, id)?;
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
    let result = if sizes.is_empty() || sizes.len() == 1 && of > 1 {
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
fn may_vote(tx: &Tx, vote: i64, issue: &str) -> Result<(), CoreError> {
    let crew = match tx.ctx.actor {
        Actor::Owner => return Ok(()),
        Actor::Crew(crew) => crew,
        Actor::System | Actor::ReadOnly => {
            return Err(CoreError::Forbidden(
                "Only the owner and the agents that were asked can vote.".into(),
            ));
        }
    };
    let asked: bool = tx.conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM vote_asked WHERE vote_id = ?1 AND crew_id = ?2)",
        [vote, crew],
        |r| r.get(0),
    )?;
    if !asked {
        return Err(CoreError::Forbidden(format!(
            "You weren’t asked to vote on {issue}. Carry on with your work."
        )));
    }
    let other: Option<String> = tx
        .conn
        .query_row(
            &format!(
                "WITH runs AS (SELECT id, crew_id, {ACTIVE_RUN} AS run FROM sessions)
                 SELECT c.name FROM vote_said s JOIN runs r ON r.id = s.session_id
                 JOIN crew c ON c.id = r.crew_id JOIN runs mine ON mine.id = ?2
                 WHERE s.vote_id = ?1 AND r.crew_id <> ?3 AND r.run = mine.run LIMIT 1"
            ),
            params![vote, tx.ctx.session, crew],
            |r| r.get(0),
        )
        .optional()?;
    match other {
        Some(other) => Err(CoreError::Invalid(format!(
            "You already voted on {issue} as \"{other}\", and one run has one vote. To change it, \
             vote again as \"{other}\"."
        ))),
        None => Ok(()),
    }
}

fn end(tx: &Tx, vote: i64, issue: i64) -> Result<(), CoreError> {
    tx.conn.execute(
        "UPDATE votes SET ended_at = ?1 WHERE id = ?2",
        [tx.now, vote],
    )?;
    let (voted, of) = counted(tx.conn, vote)?;
    tx.event(
        "vote.end",
        Some(issue),
        Value::Null,
        json!({ "vote": vote, "voted": voted, "of": of }),
    )
}

/// Ends each vote whose time is over, with those who have voted.
pub(crate) fn end_due(tx: &Tx) -> Result<(), CoreError> {
    // Upgrade tests write to databases made before there were votes.
    #[cfg(test)]
    if !tx.conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name = 'votes')",
        [],
        |r| r.get::<_, bool>(0),
    )? {
        return Ok(());
    }
    let due: Vec<(i64, i64)> = tx
        .conn
        .prepare_cached("SELECT id, issue_id FROM votes WHERE ended_at IS NULL AND until <= ?1")?
        .query_map([tx.now], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    for (vote, issue) in due {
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
    settle(tx, vote, event.before["settled"] == true)?;
    Ok("Restored the result of the vote.".into())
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
        "UPDATE votes SET settled_by = ?2
         WHERE issue_id = ?1 AND ended_at IS NOT NULL AND settled_by IS NULL",
        [issue, newest_event(tx.conn)?],
    )?;
    Ok(())
}

// ---- Telling the agents ----

/// The issues that wait for this agent's vote: the number of each, that of the vote, and whether
/// the agent has heard of it.
fn waiting(conn: &Connection, crew: i64) -> Result<Vec<(i64, i64, bool)>, CoreError> {
    let mut all = conn.prepare_cached(
        "SELECT i.id, v.id, a.told_at IS NOT NULL FROM vote_asked a JOIN votes v ON v.id = a.vote_id
         JOIN issues i ON i.id = v.issue_id JOIN teams t ON t.id = i.team_id
         WHERE a.crew_id = ?1 AND v.ended_at IS NULL
           AND i.trashed_at IS NULL AND t.trashed_at IS NULL AND t.estimates ->> 'scale' <> 'off'
           AND NOT EXISTS(SELECT 1 FROM vote_said s WHERE s.vote_id = v.id AND s.who = 'crew:' || ?1)
           AND (NOT EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?1)
                OR EXISTS(SELECT 1 FROM crew_teams WHERE crew_id = ?1 AND team_id = t.id))
         ORDER BY v.id",
    )?;
    let waiting = all.query_map([crew], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
    Ok(waiting.collect::<Result<_, _>>()?)
}

/// What an agent hears of votes that it doesn't know of yet, with the newest of them. The steps
/// stand there, so that no turn is lost on a number that isn't one.
pub(crate) fn notice(conn: &Connection, crew: i64) -> Result<Option<(i64, String)>, CoreError> {
    // Every answer asks this, so most of them end here.
    if !conn
        .prepare_cached(
            "SELECT EXISTS(SELECT 1 FROM vote_asked WHERE crew_id = ?1 AND told_at IS NULL)",
        )?
        .query_row([crew], |r| r.get::<_, bool>(0))?
    {
        return Ok(None);
    }
    let new: Vec<_> = waiting(conn, crew)?
        .into_iter()
        .filter(|one| !one.2)
        .collect();
    let Some(&(issue, vote, _)) = new.last() else {
        return Ok(None);
    };
    let line = if new.len() == 1 {
        let (id, team): (String, i64) = conn.query_row(
            "SELECT t.prefix || '-' || i.number, t.id FROM issues i JOIN teams t ON t.id = i.team_id
             WHERE i.id = ?1",
            [issue],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        let sizes = estimates::of_team(conn, team)?.steps_in_words();
        format!(
            "Vote on the size of {id}: {sizes}. Read it with `non view {id}`, then run `non vote {id} \
             SIZE --why \"REASON\"`. You need no claim."
        )
    } else {
        format!(
            "{} issues need your vote on their size. Run `non votes`. You need no claim.",
            new.len()
        )
    };
    Ok(Some((vote, line)))
}

/// The agent has heard of every vote up to this one.
pub(crate) fn heard(tx: &Tx, crew: i64, vote: i64) -> Result<(), CoreError> {
    let told: Vec<(i64, i64)> = tx
        .conn
        .prepare(
            "UPDATE vote_asked SET told_at = ?1 WHERE crew_id = ?2 AND vote_id <= ?3 AND told_at IS NULL
             RETURNING vote_id, (SELECT issue_id FROM votes WHERE id = vote_id)",
        )?
        .query_map([tx.now, crew, vote], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    for (vote, issue) in told {
        tx.event(
            "vote.told",
            Some(issue),
            Value::Null,
            json!({ "vote": vote, "crew": crew }),
        )?;
    }
    Ok(())
}
