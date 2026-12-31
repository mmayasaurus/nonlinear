//! A claim's working copy and the owner's decisions about a linked repository.
//! The server checks real folders outside the database lock. Nothing here runs git.
mod choices;
pub(crate) use choices::take_back;

use std::path::{Path, PathBuf};

use nonlinear_wire::{
    GitWork, MergeHow, MergeRules, MergeView, MergeWho, PullChoice, RepoView, StartPlace, WorkRepo,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::access::{can_see_team, find_to_change, in_the_team};
use crate::claims::{holder, own_session};
use crate::issues::{find_issue, issue_name};
use crate::teams::team_id;
use crate::{Actor, CoreError, Ctx, StandDownCode, Store};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorkClone {
    pub github_id: i64,
    pub repo: String,
    pub folder: PathBuf,
    pub quiet_hours: Option<u32>,
    pub extra: Vec<String>,
    pub busy: Vec<(PathBuf, String)>,
    pub pulls: Vec<WorkPull>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorkPull {
    pub number: u32,
    pub branch: String,
    pub commit: String,
    pub issue: Option<String>,
    pub url: String,
    pub open: bool,
}

// An earlier shift may have made the branch. A live claim on any other
// issue keeps it. Never tell an agent which other issues those are.
fn branch_review(
    conn: &Connection,
    repo: i64,
    pull: i64,
    branch: &str,
    default: String,
) -> Result<nonlinear_wire::BranchReview, CoreError> {
    let mut made = conn.prepare(
        "SELECT DISTINCT c.issue_id FROM claims c JOIN issue_pulls ip ON c.issue_id=ip.issue_id
         WHERE ip.pull_id=?1 AND ip.kind='finishes' AND c.work_repo=?2 AND c.branch=?3 AND c.made_branch",
    )?;
    let mut rows = made.query(params![pull, repo, branch])?;
    let mut made_for_its_issue = false;
    while let Some(row) = rows.next()? {
        made_for_its_issue |= crate::pull_moves::is_its_branch(conn, branch, row.get(0)?)?;
    }
    let in_use = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM claims c WHERE c.ended_at IS NULL
         AND (c.work_repo=?2 OR c.work_repo IS NULL) AND (c.branch=?3 OR c.begun_on=?3)
         AND NOT EXISTS(SELECT 1 FROM issue_pulls ip WHERE ip.pull_id=?1
         AND ip.kind='finishes' AND ip.issue_id=c.issue_id))",
        params![pull, repo, branch],
        |row| row.get(0),
    )?;
    Ok(nonlinear_wire::BranchReview {
        made_for_its_issue,
        in_use,
        counts: vec![default],
    })
}

fn blocked(why: &str) -> CoreError {
    CoreError::StandDown {
        code: StandDownCode::Blocked,
        message: why.into(),
        detail: Value::Null,
    }
}

fn changed() -> CoreError {
    CoreError::Invalid(
        "This changed since you last looked. Check the latest details and try again.".into(),
    )
}

fn linked(conn: &Connection, name: &str) -> Result<i64, CoreError> {
    let mut q = conn.prepare_cached(
        "SELECT id FROM repos WHERE name=?1 AND github_id IS NOT NULL
        AND EXISTS(SELECT 1 FROM repo_teams rt JOIN teams t ON t.id=rt.team_id
            WHERE rt.repo_id=repos.id AND rt.linked_at IS NOT NULL AND t.trashed_at IS NULL)",
    )?;
    let mut rows = q.query([name])?;
    if let Some(row) = rows.next()? {
        let id = row.get(0)?;
        if rows.next()?.is_none() {
            return Ok(id);
        }
    }
    Err(CoreError::NotFound("Check the repository in Team settings under GitHub. It must be linked and GitHub must have answered.".into()))
}

pub(crate) fn rules(conn: &Connection, team: i64) -> Result<MergeRules, CoreError> {
    let text: String = conn
        .prepare_cached("SELECT merge_rules FROM teams WHERE id=?1 AND trashed_at IS NULL")?
        .query_row([team], |r| r.get(0))
        .optional()?
        .ok_or_else(changed)?;
    Ok(serde_json::from_str(&text)?)
}

fn work_repo(conn: &Connection, id: i64) -> Result<WorkRepo, CoreError> {
    let strings = |sql: &str| -> rusqlite::Result<Vec<String>> {
        conn.prepare_cached(sql)?
            .query_map([id], |r| r.get(0))?
            .collect()
    };
    let mut repo = conn.query_row(
        "SELECT name,public_title,trust_push,quiet_hours,remove_branch FROM repos WHERE id=?1",
        [id],
        |r| {
            Ok(WorkRepo {
                name: r.get(0)?,
                public_title: r.get(1)?,
                trust_push: r.get(2)?,
                remove_branch: r.get(4)?,
                quiet_hours: r.get(3)?,
                disposable: vec![],
                lock_files: vec![],
                folders: vec![],
                trusted: vec![],
                suggestions: vec![],
            })
        },
    )?;
    repo.disposable =
        strings("SELECT value FROM repos r,json_each(r.disposable) WHERE r.id=?1 ORDER BY key")?;
    repo.lock_files =
        strings("SELECT value FROM repos r,json_each(r.lock_files) WHERE r.id=?1 ORDER BY key")?;
    repo.folders = strings(
        "SELECT folder FROM clones WHERE repo_id=?1 AND trashed_at IS NULL ORDER BY folder",
    )?;
    repo.trusted = conn
        .prepare_cached(
            "SELECT github_id,login FROM trusted WHERE repo_id=?1 ORDER BY login,github_id",
        )?
        .query_map([id], |r| {
            Ok(nonlinear_wire::TrustedAuthor {
                author_id: r.get(0)?,
                login: r.get(1)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    repo.suggestions = strings(
        "SELECT DISTINCT s.worktree FROM sessions s JOIN claims c ON c.session_id=s.id
        JOIN issues i ON i.id=c.issue_id JOIN repo_teams rt ON rt.team_id=i.team_id
        WHERE rt.repo_id=?1 AND s.worktree IS NOT NULL AND i.trashed_at IS NULL AND NOT EXISTS
        (SELECT 1 FROM clones WHERE folder=s.worktree) ORDER BY s.worktree",
    )?;
    Ok(repo)
}

pub(crate) fn claimed_place(
    conn: &Connection,
    issue: i64,
) -> Result<Option<(String, StartPlace)>, CoreError> {
    Ok(conn
        .query_row(
            "SELECT r.name,c.branch,c.folder,r.private FROM claims c
        JOIN repos r ON r.id=c.work_repo WHERE c.issue_id=?1 AND c.ended_at IS NULL AND c.folder IS NOT NULL",
            [issue],
            |r| {
                Ok((
                    r.get(0)?,
                    StartPlace {
                        branch: r.get(1)?,
                        folder: r.get(2)?,
                        private: r.get(3)?,
                        started: true,
                    },
                ))
            },
        )
        .optional()?)
}

impl Store {
    pub fn git_work(&self, team: &str) -> Result<GitWork, CoreError> {
        self.read(|conn| {
            let team = team_id(conn, team)?;
            let mut result = GitWork {
                rules: rules(conn, team)?,
                repos: vec![],
                pulls: vec![],
            };
            let mut q = conn.prepare(
                "SELECT repo_id FROM repo_teams JOIN repos ON id=repo_id
                WHERE team_id=?1 AND linked_at IS NOT NULL AND github_id IS NOT NULL ORDER BY name",
            )?;
            for id in q.query_map([team], |r| r.get(0))? {
                let id = id?;
                let repo = work_repo(conn, id)?;
                let mut pulls = conn.prepare_cached(
                    "SELECT p.number,p.title,p.state,p.commit_id,r.github_id
                     FROM pull_requests p JOIN repos r ON r.id=p.repo_id
                     WHERE p.repo_id=?1 AND p.state IN ('open','draft') ORDER BY p.number DESC",
                )?;
                let mut rows = pulls.query([id])?;
                let looks = self.pull_looks();
                while let Some(row) = rows.next()? {
                    let number = row.get(0)?;
                    let state = crate::pulls::state_of(&row.get::<_, String>(2)?)?;
                    let title =
                        match looks.get(row.get(4)?, number, &row.get::<_, String>(3)?, state) {
                            Some(look) => look.title.clone(),
                            None => row.get(1)?,
                        };
                    result.pulls.push(PullChoice {
                        repo: repo.name.clone(),
                        number,
                        title,
                    });
                }
                result.repos.push(repo);
            }
            Ok(result)
        })
    }

    pub fn repo_for_work(&self, ctx: &Ctx, name: &str) -> Result<RepoView, CoreError> {
        self.read(|conn| {
            let repo = linked(conn, name)?;
            let mut q = conn.prepare(
                "SELECT team_id,prefix FROM repo_teams JOIN teams ON teams.id=team_id
                WHERE repo_id=?1 AND linked_at IS NOT NULL AND trashed_at IS NULL ORDER BY prefix",
            )?;
            let mut rows = q.query([repo])?;
            let mut teams = Vec::new();
            while let Some(row) = rows.next()? {
                if can_see_team(conn, ctx.actor, row.get(0)?)? {
                    teams.push(row.get(1)?);
                }
            }
            if teams.is_empty() || ctx.actor == Actor::ReadOnly {
                return Err(blocked("Ask the owner for access to the team that uses this repository."));
            }
            Ok(conn.query_row(
                "SELECT private, default_branch, public_title, github_id, (SELECT value FROM settings WHERE key='board.word')
                FROM repos WHERE id=?1",
                [repo],
                |r| {
                    Ok(RepoView {
                        private: r.get(0)?,
                        default_branch: r.get(1)?,
                        public_title: r.get(2)?,
                        github_id: r.get(3)?,
                        board_word: r.get(4)?,
                        teams,
                    })
                },
            )?)
        })
    }

    /// The first claim folder wins. A preview with more than one possible clone
    /// would be a guess, so in that case the agent chooses by running non start.
    pub fn start_place(&self, issue: &str) -> Result<Option<(String, StartPlace)>, CoreError> {
        self.read(|conn| {
            let issue = find_issue(conn, issue)?;
            if let Some(actual) = claimed_place(conn, issue.id)? {
                return Ok(Some(actual));
            }
            let mut q = conn.prepare(
                "SELECT r.name,c.folder,r.private,r.public_title,i.title FROM issues i
                JOIN repo_teams rt ON rt.team_id=i.team_id AND rt.linked_at IS NOT NULL
                JOIN repos r ON r.id=rt.repo_id JOIN clones c ON c.repo_id=r.id AND c.trashed_at IS NULL WHERE i.id=?1",
            )?;
            let mut rows = q.query([issue.id])?;
            let Some(row) = rows.next()? else { return Ok(None) };
            let private = row.get(2)?;
            let branch = nonlinear_wire::work_branch(&issue.name, &crate::views::branch_name(&issue.name, &row.get::<_, String>(4)?), private, row.get(3)?);
            let plan = (
                row.get(0)?,
                StartPlace {
                    branch,
                    folder: row.get(1)?,
                    private,
                    started: false,
                },
            );
            Ok(rows.next()?.is_none().then_some(plan))
        })
    }

    pub fn started_work(
        &self,
        ctx: &Ctx,
        id: &str,
        repo: &str,
        branch: &str,
        folder: &Path,
        made: bool,
    ) -> Result<(), CoreError> {
        self.write(ctx, "started", &(id, repo, branch, folder, made), |tx| {
            let issue = find_to_change(tx, id)?;
            in_the_team(tx, &issue)?;
            let repo = linked(tx.conn, repo)?;
            let Some((session, _)) = own_session(tx.conn, ctx, false)? else {
                return Err(blocked("Claim the issue in this session first."));
            };
            let claim = holder(tx.conn, issue.id)?
                .filter(|c| !c.check && c.session == session)
                .ok_or_else(|| blocked("This session no longer has the issue. Check who has it before continuing."))?;
            let folder = folder.to_str().filter(|_| folder.is_absolute()).ok_or_else(changed)?;
            let n = tx.conn.execute(
                "UPDATE claims SET folder=?1, branch=?2, made_branch=CASE WHEN folder IS NULL THEN ?3 ELSE made_branch END, work_repo=?4
                WHERE id=?5 AND (folder IS NULL OR (folder=?1 AND branch=?2 AND work_repo=?4))
                AND EXISTS(SELECT 1 FROM repo_teams WHERE team_id=?6 AND repo_id=?4 AND linked_at IS NOT NULL)",
                params![folder, branch, made, repo, claim.id, issue.team],
            )?;
            if n != 1 {
                return Err(blocked("The claim has another folder or the repository changed. Check the issue before continuing."));
            }
            crate::claims::continue_in(tx, session, folder, Some(folder))?;
            crate::claims::note_place(tx, session, Some(issue.id))?;
            tx.event("claim.started", Some(issue.id), Value::Null, json!({"claim":claim.id,"repo":repo}))
        })
    }

    /// Check every link to work, including those in another team. No agent
    /// can use a second, less restrictive issue to bypass the first team's rule.
    pub fn to_merge(
        &self,
        ctx: &Ctx,
        name: &str,
        branch: &str,
        wanted: Option<u32>,
    ) -> Result<MergeView, CoreError> {
        self.read(|conn| {
            let repo = linked(conn, name)?;
            let Some((session, _)) = own_session(conn, ctx, false)? else {
                return Err(blocked("Only the agent working on this issue can merge it."));
            };
            let mut q = conn.prepare(
                "SELECT p.id,p.number,p.commit_id,r.github_id,p.approved IS p.commit_id,r.remove_branch,r.default_branch
                FROM pull_requests p JOIN repos r ON r.id=p.repo_id
                WHERE r.id=?1 AND p.branch=?2 AND (?3 IS NULL OR p.number=?3) AND p.state='open'
                AND p.from_outside=0 AND p.counts_here=1 AND p.into_default=1 AND p.branch<>r.default_branch",
            )?;
            let mut pulls = q.query(params![repo, branch, wanted])?;
            let Some(row) = pulls.next()? else {
                return Err(blocked("No eligible open pull request matches this branch. Check the issue and GitHub."));
            };
            let (id, number, commit, github, yes): (i64, u32, String, i64, bool) = (row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?);
            let branch_after = if row.get::<_, bool>(5)? { Some(branch_review(conn, repo, id, branch, row.get(6)?)?) } else { None };
            if pulls.next()?.is_some() {
                return Err(blocked("More than one pull request matches. Give its number to non merge."));
            }
            let mut links = conn.prepare_cached(&format!(
                "SELECT i.team_id,c.session_id,c.kind,rt.linked_at,c.branch,c.work_repo,
                i.id IN ({})
                FROM issue_pulls ip JOIN issues i ON i.id=ip.issue_id
                LEFT JOIN claims c ON c.issue_id=i.id AND c.ended_at IS NULL
                LEFT JOIN repo_teams rt ON rt.team_id=i.team_id AND rt.repo_id=?2
                WHERE ip.pull_id=?1 AND ip.kind IN ('part','finishes') AND i.trashed_at IS NULL",
                crate::relations::WAITING_FOR_PULL,
            ))?;
            let mut rows = links.query([id, repo])?;
            let mut how = None;
            let mut checks = None;
            while let Some(link) = rows.next()? {
                if link.get::<_, Option<String>>(1)?.as_deref() != Some(session)
                    || link.get::<_, String>(2)? != "work"
                    || link.get::<_, Option<i64>>(3)?.is_none()
                    || !can_see_team(conn, ctx.actor, link.get(0)?)?
                    || link.get::<_, Option<String>>(4)?.is_some_and(|b| b != branch)
                    || link.get::<_, Option<i64>>(5)?.is_some_and(|r| r != repo)
                {
                    return Err(blocked("Claim each issue this pull request works on in this session before merging."));
                }
                if link.get::<_, bool>(6)? {
                    return Err(blocked("The owner chose another pull request to go first. Check the blocking issue before merging."));
                }
                let rule = rules(conn, link.get(0)?)?;
                match rule.who {
                    MergeWho::Owner => return Err(blocked("Only the owner can merge this pull request.")),
                    MergeWho::AfterYes if !yes => return Err(blocked("The owner hasn’t approved this commit. Ask them to check the issue.")),
                    _ => {}
                }
                if how.replace(rule.how).is_some_and(|first| first != rule.how) {
                    return Err(blocked("The teams chose different ways to merge. Ask the owner to review the rules."));
                }
                checks = self.clean_check_count(github, number, &commit, rule.no_checks);
                if checks.is_none() {
                    return Err(blocked("The latest commit doesn’t have two clean results. Check the pull request on the issue and wait for GitHub."));
                }
            }
            let how = match how {
                None => return Err(blocked("Link this pull request to the issue it works on before merging.")),
                Some(MergeHow::Merge) => "merge",
                Some(MergeHow::Squash) => "squash",
            };
            Ok(MergeView {
                number,
                commit,
                github_id: github,
                how: how.into(),
                checks: checks.ok_or_else(changed)?,
                branch_after,
            })
        })
    }

    pub fn work_clones(&self) -> Result<Vec<WorkClone>, CoreError> {
        self.read(|conn| {
            let mut busy = Vec::new();
            let mut q = conn.prepare(
                "SELECT s.folder,c.name FROM sessions s JOIN crew c ON c.id=s.crew_id WHERE s.ended_at IS NULL
                UNION SELECT s.worktree,c.name FROM sessions s JOIN crew c ON c.id=s.crew_id WHERE s.ended_at IS NULL AND s.worktree IS NOT NULL
                UNION SELECT w.folder,c.name FROM claims w JOIN crew c ON c.id=w.crew_id WHERE w.ended_at IS NULL AND w.folder IS NOT NULL",
            )?;
            let mut rows = q.query([])?;
            while let Some(row) = rows.next()? {
                busy.push((PathBuf::from(row.get::<_, String>(0)?), row.get(1)?));
            }
            let mut result = Vec::new();
            let mut clones = conn.prepare(
                "SELECT r.id,r.name,c.folder,r.quiet_hours,r.github_id,r.disposable FROM clones c JOIN repos r ON r.id=c.repo_id
                WHERE c.trashed_at IS NULL AND EXISTS(SELECT 1 FROM repo_teams rt JOIN teams t ON t.id=rt.team_id
                    WHERE rt.repo_id=r.id AND rt.linked_at IS NOT NULL AND t.trashed_at IS NULL) ORDER BY c.folder",
            )?;
            let mut rows = clones.query([])?;
            while let Some(row) = rows.next()? {
                let repo: String = row.get(1)?;
                let mut pulls = Vec::new();
                let mut q = conn.prepare_cached(
                    "SELECT branch,commit_id,number,state<>'merged',
                    (SELECT issue_id FROM issue_pulls WHERE pull_id=p.id AND kind IN ('part','finishes') ORDER BY kind,issue_id LIMIT 1)
                    FROM pull_requests p WHERE repo_id=?1 AND state IN ('draft','open','merged') AND from_outside=0
                    AND branch<>'' ORDER BY github_merged DESC,number DESC",
                )?;
                let mut found = q.query([row.get::<_, i64>(0)?])?;
                while let Some(p) = found.next()? {
                    let number: u32 = p.get(2)?;
                    let issue = p.get::<_, Option<i64>>(4)?.map(|i| issue_name(conn, i)).transpose()?;
                    pulls.push(WorkPull {
                        number,
                        branch: p.get(0)?,
                        commit: p.get(1)?,
                        issue,
                        url: nonlinear_wire::pull_url(&repo, number),
                        open: p.get(3)?,
                    });
                }
                result.push(WorkClone {
                    repo,
                    github_id: row.get(4)?,
                    folder: PathBuf::from(row.get::<_, String>(2)?),
                    quiet_hours: row.get(3)?,
                    extra: serde_json::from_str(&row.get::<_, String>(5)?)?,
                    busy: busy.clone(),
                    pulls,
                });
            }
            Ok(result)
        })
    }
}
