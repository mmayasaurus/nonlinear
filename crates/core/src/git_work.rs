//! A claim's working copy and the owner's decisions about a linked repository.
//! The server checks real folders outside the database lock. Nothing here runs git.
mod choices;
mod queue;
pub(crate) use choices::take_back;

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use nonlinear_wire::{
    GitPage, GitWork, MergeHow, MergeRules, MergeView, MergeWho, PullChoice, RepoView, StartPlace,
    WorkRepo,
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
    pub drafts: BTreeSet<String>,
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
    /// A commit proven to be on GitHub’s current default branch.
    pub in_default: Option<String>,
    /// Only the result of a direct squash into that branch.
    pub squash: Option<String>,
}

/// A yes covers this exact merge and the live links the owner saw. The target
/// and the default are identical for an eligible PR. A bare SHA from an older
/// version cannot establish the destination. Only internal table aliases go here.
pub(crate) fn approval_key(p: &str) -> String {
    format!(
        "(SELECT json_array(r.github_id, {p}.commit_id, r.default_branch,
                    json_group_array(json_array(i.id, t.id, rt.linked_at, link.kind) ORDER BY i.id))
        FROM issue_pulls link JOIN issues i ON i.id=link.issue_id
        JOIN teams t ON t.id=i.team_id JOIN repo_teams rt ON rt.team_id=t.id
        JOIN repos r ON r.id=rt.repo_id
        WHERE link.pull_id={p}.id AND r.id={p}.repo_id AND r.github_id IS NOT NULL
          AND link.kind IN ('part','finishes') AND rt.linked_at IS NOT NULL
          AND i.trashed_at IS NULL AND t.trashed_at IS NULL
          AND {p}.state='open' AND {p}.counts_here AND NOT {p}.from_outside
          AND {p}.into_default AND NOT {p}.stacked AND r.default_branch<>''
          AND {p}.commit_id<>'' HAVING count(*)>0)"
    )
}

pub(crate) fn approval_mark(key: &str) -> String {
    use sha2::{Digest, Sha256};
    nonlinear_wire::hex(&Sha256::digest(key))
}

fn observed_target(target: Option<String>, observed: &str) -> Result<String, CoreError> {
    target
        .filter(|key| approval_mark(key) == observed)
        .ok_or_else(|| {
            CoreError::Invalid(
                "The pull request or its linked issues changed. Check them before deciding again."
                    .into(),
            )
        })
}

pub(crate) fn approved(p: &str) -> String {
    format!(
        "CASE WHEN {p}.approved IS NULL THEN 0 ELSE {p}.approved IS {} END",
        approval_key(p)
    )
}

/// Both an approval and the right to undo its withdrawal expire together.
/// A withdrawal has a leading minus, so it can never match an approval key.
fn expire(conn: &Connection, which: &str, id: i64) -> Result<bool, CoreError> {
    let changed = conn
        .prepare_cached(&format!(
            "UPDATE pull_requests AS p SET approved=NULL
        WHERE {which} AND p.approved IS NOT NULL AND ltrim(p.approved, '-') IS NOT {}",
            approval_key("p")
        ))?
        .execute([id])?;
    Ok(changed != 0)
}

pub(crate) fn expire_approval(conn: &Connection, pull: i64) -> Result<bool, CoreError> {
    expire(conn, "p.id=?1", pull)
}

/// Restoring a team or a repository can add a link to a PR approved in another team.
pub(crate) fn check_team_links(conn: &Connection, team: i64) -> Result<(), CoreError> {
    expire(
        conn,
        "p.id IN (SELECT ip.pull_id FROM issue_pulls ip
        JOIN issues i ON i.id=ip.issue_id WHERE i.team_id=?1)",
        team,
    )?;
    Ok(())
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
    Err(not_linked())
}

fn not_linked() -> CoreError {
    CoreError::NotFound("Check the repository in Team settings under GitHub. It must be linked and GitHub must have answered.".into())
}

/// Don't reveal even the presence of a repository outside the agent's teams.
pub(crate) fn visible_repo(
    conn: &Connection,
    ctx: &Ctx,
    name: &str,
) -> Result<(i64, Vec<String>), CoreError> {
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
        return Err(not_linked());
    }
    Ok((repo, teams))
}

/// Only a link from the issue's own team allows a merge.
pub(crate) fn team_links_repo(pull: &str) -> String {
    format!(
        "EXISTS(SELECT 1 FROM repo_teams rt WHERE rt.team_id=i.team_id
        AND rt.repo_id={pull}.repo_id AND rt.linked_at IS NOT NULL)"
    )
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
        (SELECT 1 FROM clones WHERE folder=s.worktree)
        AND s.worktree NOT IN (SELECT folder FROM claims WHERE folder IS NOT NULL)
        ORDER BY s.worktree",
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
        self.git_work_page(team, None)
    }

    pub fn git_work_page(&self, team: &str, page: Option<&GitPage>) -> Result<GitWork, CoreError> {
        self.read(|conn| {
            let team = team_id(conn, team)?;
            let mut result = GitWork {
                rules: rules(conn, team)?,
                repos: vec![],
                pulls: vec![],
                links: vec![],
                unreadable: vec![],
                protected: vec![],
                total: 0,
            };
            if let Some(page) = page {
                let issue = find_issue(conn, &page.issue)?;
                if issue.team != team {
                    return Err(changed());
                }
                let limit = page.limit.clamp(1, 1000);
                let search = page.search.trim();
                if let Some((pull, mark)) = &page.preview {
                    let target = conn
                        .query_row(
                            &format!(
                                "SELECT {} FROM pull_requests p WHERE p.id=?1",
                                approval_key("p")
                            ),
                            [pull],
                            |r| r.get::<_, Option<String>>(0),
                        )
                        .optional()?
                        .flatten();
                    let key = observed_target(target, mark)?;
                    // The warning covers every linked issue, even while the
                    // owner searches the list or has only seen its first page.
                    if page.offset == 0 {
                        let omitted = |path: &str| -> rusqlite::Result<Vec<String>> {
                            conn.prepare_cached(
                                "SELECT DISTINCT file.value FROM json_each(?1, '$[3]') link
                             JOIN issues i ON i.id=(link.value ->> 0)
                             JOIN pull_requests p ON p.id=?2 JOIN repos r ON r.id=p.repo_id
                             JOIN json_each(i.commit_reviews, '$.unreadable') review
                             JOIN json_each(review.value, ?3) file
                             WHERE review.value->>'$.target.repo'=r.name
                               AND review.value->>'$.target.branch'=p.branch
                               AND review.value->>'$.target.commit'=p.commit_id
                             ORDER BY file.value",
                            )?
                            .query_map(params![key, pull, path], |row| row.get(0))?
                            .collect()
                        };
                        result.unreadable = omitted("$.names")?;
                        result.protected = omitted("$.protected")?;
                    }
                    // Read the very links covered by the mark, including how each is linked.
                    let links = "FROM json_each(?1, '$[3]') link
                        JOIN issues i ON i.id=(link.value ->> 0) JOIN teams t ON t.id=i.team_id
                        WHERE instr(lower(t.prefix || '-' || i.number), lower(?2))>0";
                    result.total = conn
                        .prepare_cached(&format!("SELECT count(*) {links}"))?
                        .query_row(params![key, search], |r| r.get(0))?;
                    let mut q = conn.prepare_cached(&format!(
                        "SELECT i.id, t.prefix || '-' || i.number, link.value ->> 3
                         {links} ORDER BY i.id DESC LIMIT ?3 OFFSET ?4"
                    ))?;
                    let mut rows = q.query(params![key, search, limit, page.offset])?;
                    while let Some(row) = rows.next()? {
                        let kind = match row.get::<_, String>(2)?.as_str() {
                            "finishes" => nonlinear_wire::PullKind::Finishes,
                            "part" => nonlinear_wire::PullKind::Part,
                            _ => return Err(changed()),
                        };
                        result.links.push((row.get(0)?, row.get(1)?, kind));
                    }
                } else {
                    let choices = "FROM repo_teams rt JOIN repos r ON r.id=rt.repo_id
                        JOIN pull_requests p ON p.repo_id=r.id
                        WHERE rt.team_id=?1 AND rt.linked_at IS NOT NULL AND r.github_id IS NOT NULL
                          AND p.state IN ('open','draft')
                          AND NOT EXISTS(SELECT 1 FROM issue_pulls ip
                              WHERE ip.pull_id=p.id AND ip.issue_id=?2 AND ip.kind<>'not')
                          AND instr(lower(r.name || ' #' || p.number),lower(?3))>0";
                    result.total = conn
                        .prepare_cached(&format!("SELECT count(*) {choices}"))?
                        .query_row(params![team, issue.id, search], |r| r.get(0))?;
                    let mut q = conn.prepare_cached(&format!(
                        "SELECT p.number,p.title,p.state,p.commit_id,r.github_id,r.name
                         {choices} ORDER BY r.name,p.number DESC LIMIT ?4 OFFSET ?5"
                    ))?;
                    let mut rows = q.query(params![team, issue.id, search, limit, page.offset])?;
                    let looks = self.pull_looks();
                    while let Some(row) = rows.next()? {
                        let number = row.get(0)?;
                        let state = crate::pulls::state_of(&row.get::<_, String>(2)?)?;
                        let title = match looks.get(
                            row.get(4)?,
                            number,
                            &row.get::<_, String>(3)?,
                            state,
                        ) {
                            Some(look) => look.title.clone(),
                            None => row.get(1)?,
                        };
                        result.pulls.push(PullChoice {
                            repo: row.get(5)?,
                            number,
                            title,
                        });
                    }
                }
                return Ok(result);
            }
            let mut q = conn.prepare(
                "SELECT repo_id FROM repo_teams JOIN repos ON id=repo_id
                WHERE team_id=?1 AND linked_at IS NOT NULL AND github_id IS NOT NULL ORDER BY name",
            )?;
            for id in q.query_map([team], |r| r.get(0))? {
                result.repos.push(work_repo(conn, id?)?);
            }
            Ok(result)
        })
    }

    pub fn repo_for_work(&self, ctx: &Ctx, name: &str) -> Result<RepoView, CoreError> {
        self.read(|conn| {
            let (repo, teams) = visible_repo(conn, ctx, name)?;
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
            let (repo, _) = visible_repo(conn, ctx, name)?;
            let Some((session, _)) = own_session(conn, ctx, false)? else {
                return Err(blocked("Only the agent working on this issue can merge it."));
            };
            let mut q = conn.prepare(&format!(
                "SELECT p.id,p.number,p.commit_id,r.github_id,{},r.default_branch
                FROM pull_requests p JOIN repos r ON r.id=p.repo_id
                WHERE r.id=?1 AND p.branch=?2 AND (?3 IS NULL OR p.number=?3) AND p.state='open'
                AND p.from_outside=0 AND p.counts_here=1 AND p.into_default=1 AND NOT p.stacked AND p.branch<>r.default_branch", approved("p"))
            )?;
            let mut pulls = q.query(params![repo, branch, wanted])?;
            let Some(row) = pulls.next()? else {
                return Err(blocked("No eligible open pull request matches this branch. Check the issue and GitHub."));
            };
            let (id, number, commit, github, yes): (i64, u32, String, i64, bool) = (row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?);
            let default_branch = row.get(5)?;
            if pulls.next()?.is_some() {
                return Err(blocked("More than one pull request matches. Give its number to non merge."));
            }
            let mut links = conn.prepare_cached(&format!(
                "SELECT i.team_id,c.session_id,c.kind,{},c.branch,c.work_repo,
                i.id IN ({})
                FROM issue_pulls ip JOIN issues i ON i.id=ip.issue_id
                JOIN teams t ON t.id=i.team_id AND t.trashed_at IS NULL
                JOIN pull_requests p ON p.id=ip.pull_id
                LEFT JOIN claims c ON c.issue_id=i.id AND c.ended_at IS NULL
                WHERE ip.pull_id=?1 AND ip.kind IN ('part','finishes') AND i.trashed_at IS NULL",
                team_links_repo("p"), crate::relations::WAITING_FOR_PULL,
            ))?;
            let mut rows = links.query([id])?;
            let mut how = None;
            let mut allow_empty = true;
            while let Some(link) = rows.next()? {
                if link.get::<_, Option<String>>(1)?.as_deref() != Some(session)
                    || link.get::<_, String>(2)? != "work"
                    || !link.get::<_, bool>(3)?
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
                allow_empty &= rule.no_checks;
            }
            let how = match how {
                None => return Err(blocked("Link this pull request to the issue it works on before merging.")),
                Some(MergeHow::Merge) => "merge",
                Some(MergeHow::Squash) => "squash",
            };
            // Take the checks and the words that named these issues from one reading.
            let (checks, text_mark) = self.checked_head(github, number, &commit, allow_empty)
                .ok_or_else(|| blocked("The latest commit doesn’t have two clean results. Check the pull request on the issue and wait for GitHub."))?;
            Ok(MergeView {
                default_branch,
                number,
                commit,
                github_id: github,
                how: how.into(),
                checks,
                text_mark,
                // A pre-merge check cannot grant permission to remove a branch later.
                branch_after: None,
            })
        })
    }

    pub fn work_clones(&self) -> Result<Vec<WorkClone>, CoreError> {
        self.read(|conn| {
            let drafts = conn.prepare("SELECT DISTINCT draft ->> '$.folder' FROM code_drafts")?
                .query_map([], |r| r.get(0))?
                .collect::<Result<BTreeSet<String>, _>>()?;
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
                    AND (state<>'merged' OR into_default=1) AND branch<>'' ORDER BY github_merged DESC,number DESC",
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
                        in_default: None,
                        squash: None,
                    });
                }
                result.push(WorkClone {
                    repo,
                    github_id: row.get(4)?,
                    folder: PathBuf::from(row.get::<_, String>(2)?),
                    quiet_hours: row.get(3)?,
                    extra: serde_json::from_str(&row.get::<_, String>(5)?)?,
                    busy: busy.clone(),
                    drafts: drafts.clone(),
                    pulls,
                });
            }
            Ok(result)
        })
    }
}

impl Store {
    /// Resolve the window's local number only while this exact repository is linked.
    pub fn review_target(&self, pull: i64, head: &str) -> Result<(String, i64, u32), CoreError> {
        self.read(|conn| {
            let (repo, name, github_id, number): (i64, String, i64, u32) = conn
                .query_row(
                    "SELECT r.id,r.name,r.github_id,p.number FROM pull_requests p
                     JOIN repos r ON r.id=p.repo_id
                     WHERE p.id=?1 AND p.commit_id=?2 AND r.github_id IS NOT NULL",
                    params![pull, head],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                )
                .optional()?
                .ok_or_else(changed)?;
            if repo != linked(conn, &name)? {
                return Err(changed());
            }
            Ok((name, github_id, number))
        })
    }
}

impl Store {
    /// Only a failed job seen on this issue, in a repository the caller
    /// can still read. Ask again after GitHub answers in case a link changed.
    pub fn check_job(&self, ctx: &Ctx, id: &str, job: &str) -> Result<String, CoreError> {
        self.still_here(ctx.actor)?;
        self.read(|conn| {
            let issue = find_issue(conn, id)?;
            let missing = || {
                CoreError::NotFound(
                    "Couldn’t find that failed job. Check the issue ID and job number.".into(),
                )
            };
            if !can_see_team(conn, ctx.actor, issue.team)? {
                return Err(missing());
            }
            let crew = match ctx.actor {
                Actor::Crew(n) => Some(n),
                _ => None,
            };
            for pull in crate::pulls::pulls_on(self, conn, issue.id, crew)? {
                let (Some(status), Some(details)) = (pull.status, pull.details) else {
                    continue;
                };
                if !(status.looked_at..=status.valid_until).contains(&self.now()) {
                    continue;
                }
                let prefix = format!("https://github.com/{}/actions/runs/", pull.repo);
                if details.checks.iter().any(|check| {
                    check.result == nonlinear_wire::CheckResult::Failed
                        && check
                            .job
                            .as_ref()
                            .is_some_and(|(n, url)| n == job && url.starts_with(&prefix))
                }) {
                    return match visible_repo(conn, ctx, &pull.repo) {
                        // Another answer would say that there is such a job.
                        Err(CoreError::NotFound(_)) => Err(missing()),
                        seen => seen.map(|_| pull.repo),
                    };
                }
            }
            Err(missing())
        })
    }
}
