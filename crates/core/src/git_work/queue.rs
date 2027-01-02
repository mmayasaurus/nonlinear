//! The window’s queue comes from the same look as the cards. No conversation
//! is read, and the limit on how many marks fit on a card doesn't apply here.

use nonlinear_wire::{PullMark, QueueIssue, QueuePull, pull_url};
use rusqlite::params;

use crate::pulls::state_of;
use crate::teams::{of_another_team, open_condition, team_id};
use crate::things::Thing;
use crate::{CoreError, Store, What};

impl Store {
    pub fn review_queue(
        &self,
        team: &str,
        project: Option<i64>,
    ) -> Result<Vec<QueuePull>, CoreError> {
        self.read(|conn| {
            let selected = team_id(conn, team)?;
            let lead = if let Some(id) = project {
                let project = Thing::find(conn, &What::Project(id))?;
                if !crate::projects::belongs_to(conn, &project, Some(selected))? {
                    return Err(of_another_team(&project, team));
                }
                project.team.ok_or_else(super::changed)?
            } else {
                selected
            };
            // An explicit wait stays even after its source issue finishes,
            // and belongs to the one pull named by the wait. Ordinary blocks
            // last only while their source issue is open. Count each target
            // once, even when several issues in the pull are holding it up.
            let open = open_condition("s.kind");
            let query = format!(
                "WITH links(pull, issue, active, no_checks) AS (
                   SELECT p.id, i.id, {open}, t.merge_rules ->> 'no_checks'
                   FROM issues i JOIN teams t ON t.id=i.team_id
                   JOIN statuses s ON s.id=i.status_id
                   JOIN issue_pulls ip ON ip.issue_id=i.id AND ip.kind<>'not'
                   JOIN pull_requests p ON p.id=ip.pull_id
                   WHERE ((?2 IS NULL AND i.team_id=?1) OR i.project_id=?2)
                     AND i.trashed_at IS NULL AND t.trashed_at IS NULL
                     AND p.state IN ('draft','open','merged') AND {linked}
                   UNION ALL
                   SELECT p.id, NULL, 1, t.merge_rules ->> 'no_checks'
                   FROM repo_teams rt JOIN teams t ON t.id=rt.team_id
                   JOIN pull_requests p ON p.repo_id=rt.repo_id
                   WHERE rt.team_id=?1 AND rt.linked_at IS NOT NULL AND p.state IN ('draft','open')
                     AND NOT EXISTS (
                       SELECT 1 FROM issue_pulls ip JOIN issues i ON i.id=ip.issue_id
                       JOIN teams other ON other.id=i.team_id
                       WHERE ip.pull_id=p.id AND ip.kind<>'not'
                         AND i.trashed_at IS NULL AND other.trashed_at IS NULL)
                 ), held(pull, issue, target) AS (
                   SELECT l.pull, l.issue, i.id FROM links l
                   JOIN relations b ON b.from_id=l.issue AND b.kind='blocks'
                   JOIN issues i ON i.id=b.to_id JOIN statuses s ON s.id=i.status_id
                   JOIN teams t ON t.id=i.team_id
                   WHERE (b.until_pull=l.pull OR (b.until_pull IS NULL AND l.active))
                     AND i.trashed_at IS NULL AND t.trashed_at IS NULL AND {open}
                 ), shown AS (
                   SELECT * FROM links l WHERE l.active OR EXISTS (
                     SELECT 1 FROM held h WHERE h.pull=l.pull AND h.issue=l.issue)
                 ), totals AS (
                   SELECT pull, count(DISTINCT target) AS waiting, min(no_checks) AS allow_empty
                   FROM shown LEFT JOIN held USING(pull,issue) GROUP BY pull
                 )
                 SELECT p.id, p.commit_id, p.title, r.name, p.number, p.state, p.from_outside,
                        r.github_id, totals.waiting, totals.allow_empty,
                        t.prefix || '-' || i.number, i.title, c.name, i.outside
                 FROM shown a JOIN totals USING(pull)
                 JOIN pull_requests p ON p.id=a.pull JOIN repos r ON r.id=p.repo_id
                 LEFT JOIN issues i ON i.id=a.issue LEFT JOIN teams t ON t.id=i.team_id
                 LEFT JOIN claims w ON w.issue_id=i.id AND w.ended_at IS NULL AND w.kind='work'
                 LEFT JOIN crew c ON c.id=w.crew_id
                 WHERE p.commit_id<>'' AND r.github_id IS NOT NULL
                 ORDER BY totals.waiting DESC, r.name, p.number DESC, p.id, t.prefix, i.number",
                linked = super::team_links_repo("p"),
            );
            let mut statement = conn.prepare_cached(&query)?;
            let mut rows = statement.query(params![lead, project])?;
            let looks = self.pull_looks();
            let (now, elapsed) = (self.now(), self.elapsed().1);
            let mut queue = Vec::<QueuePull>::new();
            while let Some(row) = rows.next()? {
                let pull = row.get(0)?;
                if queue.last().is_none_or(|last| last.pull != pull) {
                    let head: String = row.get(1)?;
                    let repo: String = row.get(3)?;
                    let number = row.get(4)?;
                    let state = state_of(&row.get::<_, String>(5)?)?;
                    let seen = looks.get(row.get(7)?, number, &head, state);
                    // A shared project can span teams with different rules.
                    // All of them must allow an empty list of checks.
                    let no_checks = row.get(9)?;
                    let status = seen.map(|one| one.for_team(now, elapsed, no_checks));
                    let current = seen.filter(|_| {
                        status.as_ref().is_some_and(|status| {
                            (status.looked_at..=status.valid_until).contains(&now)
                        })
                    });
                    queue.push(QueuePull {
                        pull,
                        head,
                        title: match seen {
                            Some(one) => one.title.clone(),
                            None => row.get(2)?,
                        },
                        url: pull_url(&repo, number),
                        mark: PullMark {
                            repo,
                            number,
                            state,
                            from_outside: row.get(6)?,
                            status,
                        },
                        threads: current.map_or(0, |one| {
                            u32::try_from(one.details.threads.len()).unwrap_or(u32::MAX)
                        }),
                        conflict: current.is_some_and(|one| one.conflict),
                        holds_up: row.get(8)?,
                        issues: Vec::new(),
                    });
                }
                if let Some(id) = row.get(10)?
                    && let Some(last) = queue.last_mut()
                {
                    last.issues.push(QueueIssue {
                        id,
                        title: row.get(11)?,
                        agent: row.get(12)?,
                        outside: row.get(13)?,
                    });
                }
            }
            Ok(queue)
        })
    }
}
