//! GitHub can only prove what it checked on the head that actually merged.
//! No title, branch name or review text is copied into a system comment.
use crate::{CoreError, SeenPull, Tx};
use nonlinear_wire::PullState;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct SeenWork {
    pub author_id: Option<String>,
    pub login: Option<String>,
    pub viewer: bool,
    #[serde(default)]
    pub can_push: bool,
    pub parents: Option<u32>,
    /// Passed, failed and running. None means the head or the list was incomplete.
    pub checks: Option<(u32, u32, u32)>,
    pub files: Option<Vec<String>>,
}

impl SeenWork {
    pub(crate) fn counts(
        &self,
        conn: &Connection,
        repo: Option<i64>,
        body: &str,
    ) -> Result<(bool, bool), CoreError> {
        let other = if body.contains("<!-- nonlinear:") {
            let word: String = conn.query_row(
                "SELECT value FROM settings WHERE key='board.word'",
                [],
                |r| r.get(0),
            )?;
            body.split("<!-- nonlinear:").skip(1).any(|part| {
                part.split_once("-->")
                    .is_none_or(|(marker, _)| marker.trim() != word)
            })
        } else {
            false
        };
        Ok((
            !other
                && trusted(
                    conn,
                    repo,
                    self.can_push,
                    self.viewer,
                    self.author_id.as_deref(),
                )?,
            other,
        ))
    }
}

fn trusted(
    conn: &Connection,
    repo: Option<i64>,
    can_push: bool,
    viewer: bool,
    author: Option<&str>,
) -> Result<bool, CoreError> {
    let Some(author) = author.filter(|id| !id.is_empty()) else {
        return Ok(false);
    };
    Ok(viewer || conn.prepare_cached("SELECT 1 FROM repos r WHERE r.id=?1 AND
        ((r.trust_push AND ?2) OR EXISTS(SELECT 1 FROM trusted WHERE repo_id=r.id AND github_id=?3))")?
        .exists(params![repo,can_push,author])?)
}

// Re-evaluate the same rule even if GitHub is away. A revoked grant never
// restores an earlier approval when the account is trusted again.
pub(crate) fn reconsider(tx: &Tx, repo: i64, author: Option<&str>) -> Result<(), CoreError> {
    let conn = tx.conn;
    let mut q = conn.prepare(
        "SELECT id,viewer,author_id,other_board,counts_here FROM pull_requests
        WHERE repo_id=?1 AND (?2 IS NULL OR author_id=?2)",
    )?;
    let mut rows = q.query(params![repo, author])?;
    let mut changed = Vec::new();
    while let Some(row) = rows.next()? {
        // GitHub has to confirm push permission anew after a change of trust.
        let counts = !row.get::<_, bool>(3)?
            && trusted(
                conn,
                Some(repo),
                false,
                row.get(1)?,
                row.get::<_, Option<String>>(2)?.as_deref(),
            )?;
        if counts != row.get::<_, bool>(4)? {
            changed.push((row.get::<_, i64>(0)?, counts));
        }
    }
    for (id, counts) in changed {
        conn.execute(
            "UPDATE pull_requests SET counts_here=?1,approved=NULL WHERE id=?2",
            params![counts, id],
        )?;
        if !counts {
            crate::relations::release_finished_waits(tx, id, true)?;
        }
    }
    Ok(())
}

pub(crate) fn pending(conn: &Connection, issue: i64) -> Result<Option<String>, CoreError> {
    Ok(conn.query_row("SELECT CAST(p.number AS TEXT) FROM issue_pulls ip JOIN pull_requests p ON p.id=ip.pull_id
        JOIN issues i ON i.id=ip.issue_id JOIN repo_teams rt ON rt.team_id=i.team_id AND rt.repo_id=p.repo_id
        WHERE ip.issue_id=?1 AND ip.kind='finishes' AND p.state IN ('open','draft') AND p.counts_here
        AND p.from_outside=0 AND rt.linked_at IS NOT NULL ORDER BY p.number LIMIT 1",[issue],|r|r.get(0)).optional()?)
}

pub(crate) fn evidence(tx: &Tx, issue: i64, pulls: &[i64]) -> Result<bool, CoreError> {
    let mut q = tx.conn.prepare(
        "SELECT r.name,p.commit_id,p.checks,t.merge_rules,p.number FROM issue_pulls ip
        JOIN issues i ON i.id=ip.issue_id JOIN teams t ON t.id=i.team_id
        JOIN pull_requests p ON p.id=ip.pull_id JOIN repos r ON r.id=p.repo_id
        WHERE ip.issue_id=?1 AND ip.kind='finishes' AND p.state='merged' AND p.into_default=1
        AND p.counts_here AND p.id IN (SELECT value FROM json_each(?2))",
    )?;
    let mut rows = q.query(params![issue, serde_json::to_string(pulls)?])?;
    let missing: Vec<String> = tx
        .conn
        .prepare_cached(
            "SELECT line FROM (SELECT row_number() OVER (ORDER BY position,id) AS line,met_at
         FROM done_means WHERE issue_id=?1) WHERE met_at IS NULL ORDER BY line",
        )?
        .query_map([issue], |row| Ok(row.get::<_, i64>(0)?.to_string()))?
        .collect::<Result<_, _>>()?;
    // Refer to the numbered lines. Their words may have come from outside.
    let missing = match missing.as_slice() {
        [] => String::new(),
        [line] => format!(" Line {line} of “Done means” still needs proof."),
        lines => format!(
            " Lines {} of “Done means” still need proof.",
            lines.join(", ")
        ),
    };
    // Who has to verify these lines is decided by nobody_has_to_look.
    let mut all = true;
    let mut seen = 0;
    while let Some(row) = rows.next()? {
        seen += 1;
        let merged: u32 = row.get(4)?;
        let (repo, commit, checks, rules): (String, String, Option<String>, String) =
            (row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?);
        let rule: nonlinear_wire::MergeRules = serde_json::from_str(&rules)?;
        let (passed, words) = match checks
            .as_deref()
            .map(serde_json::from_str::<(u32, u32, u32)>)
            .transpose()?
        {
            None => (false, "GitHub hasn’t confirmed every check.".to_owned()),
            Some((0, 0, 0)) => (rule.no_checks, "GitHub reported no checks.".into()),
            Some((ok, failed, running)) => (
                failed == 0 && running == 0,
                format!(
                    "{ok} of {} checks passed. {failed} failed. {running} still running.",
                    ok + failed + running
                ),
            ),
        };
        all &= passed;
        let head = if commit.len() == 40 && commit.bytes().all(|b| b.is_ascii_hexdigit()) {
            format!(" at {commit}")
        } else {
            String::new()
        };
        crate::issues::add_comment(
            tx,
            issue,
            "proof",
            &format!("GitHub merged {repo}#{merged}{head}. {words}{missing}"),
            None,
        )?;
    }
    Ok(all && seen > 0 && seen == pulls.len())
}

pub(crate) fn checks(pull: &SeenPull) -> Result<Option<String>, CoreError> {
    Ok(if pull.state == PullState::Merged {
        pull.work
            .checks
            .map(|c| serde_json::to_string(&c))
            .transpose()?
    } else {
        None
    })
}

/// These values also stand in the history. Only the observation is known.
/// The same GitHub account may be used by the owner and their agents.
pub(crate) fn warning(what: &str) -> Option<&'static str> {
    Some(match what {
        "merged owner only" => "Your rule says only you merge. Was it you?",
        "merged without approval" => {
            "You hadn’t approved this commit. Check the changes on GitHub."
        }
        "merged other way" => {
            "The merge method didn’t match the team’s rule. Check the commit on GitHub."
        }
        "merged before clean" => {
            "Nonlinear hadn’t confirmed that this commit was clean. Check the result on GitHub."
        }
        _ => return None,
    })
}
