//! Check the current value again on Undo. A yes can never cross a push.
use super::{changed, linked, rules, work_repo};
use crate::access::find_to_change;
use crate::store::newest_event;
use crate::teams::team_id;
use crate::undo::Event;
use crate::{Actor, CoreError, Ctx, Store, Tx};
use nonlinear_wire::{MergeRules, PullKind, WorkRepo};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

fn settings(r: &WorkRepo) -> Value {
    json!([
        r.public_title,
        r.trust_push,
        r.quiet_hours,
        r.disposable,
        r.lock_files,
        r.remove_branch
    ])
}

fn owner(ctx: &Ctx) -> Result<(), CoreError> {
    if ctx.actor != Actor::Owner {
        return Err(CoreError::Forbidden(
            "Only the owner can change GitHub settings and links.".into(),
        ));
    }
    Ok(())
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Choice {
    Rules {
        team: i64,
    },
    Repo {
        repo: i64,
    },
    Trust {
        repo: i64,
        author: String,
    },
    Folder {
        repo: i64,
        folder: String,
    },
    Approval {
        repo: i64,
        pull: i64,
        target: String,
    },
    Link {
        repo: i64,
        pull: i64,
        issue: i64,
    },
}

impl Choice {
    fn current(&self, tx: &Tx) -> Result<Value, CoreError> {
        let conn = tx.conn;
        match self {
            Self::Rules { .. } => {}
            Self::Repo { repo }
            | Self::Folder { repo, .. }
            | Self::Approval { repo, .. }
            | Self::Trust { repo, .. }
            | Self::Link { repo, .. } => {
                let name: String = conn
                    .query_row("SELECT name FROM repos WHERE id=?1", [repo], |r| r.get(0))
                    .optional()?
                    .ok_or_else(changed)?;
                if linked(conn, &name)? != *repo {
                    return Err(changed());
                }
            }
        }
        Ok(match self {
            Self::Rules { team } => json!(rules(conn, *team)?),
            Self::Repo { repo } => {
                let r = work_repo(conn, *repo)?;
                settings(&r)
            }
            Self::Folder { repo, folder } => json!(
                conn.query_row(
                    "SELECT trashed_at IS NULL FROM clones WHERE repo_id=?1 AND folder=?2",
                    params![repo, folder],
                    |r| r.get::<_, bool>(0)
                )
                .optional()?
            ),
            Self::Approval { repo, pull, target } => json!(
                conn.query_row(
                    &format!(
                        "SELECT p.approved IS ?2 FROM pull_requests p
                        WHERE p.id=?1 AND p.repo_id=?3 AND {}=?2",
                        super::approval_key("p")
                    ),
                    params![pull, target, repo],
                    |r| r.get::<_, bool>(0)
                )
                .optional()?
                .ok_or_else(changed)?
            ),
            Self::Trust { repo, author } => json!(
                conn.query_row(
                    "SELECT login FROM trusted WHERE repo_id=?1 AND github_id=?2",
                    params![repo, author],
                    |r| r.get::<_, String>(0)
                )
                .optional()?
            ),
            Self::Link { pull, issue, .. } => json!(
                conn.query_row(
                    "SELECT kind,by FROM issue_pulls WHERE issue_id=?1 AND pull_id=?2",
                    [issue, pull],
                    |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?))
                )
                .optional()?
            ),
        })
    }

    fn set(&self, tx: &Tx, was: Value, to: Value) -> Result<Vec<i64>, CoreError> {
        if self.current(tx)? != was {
            return Err(changed());
        }
        if was == to {
            return Ok(vec![]);
        }
        let conn = tx.conn;
        let mut on = None;
        let mut which = None;
        let kind = match self {
            Self::Rules { team } => {
                conn.execute(
                    "UPDATE teams SET merge_rules=?1 WHERE id=?2",
                    params![
                        serde_json::to_string(&serde_json::from_value::<MergeRules>(to.clone())?)?,
                        team
                    ],
                )?;
                "team.merging"
            }
            Self::Repo { repo } => {
                conn.execute(
                    "UPDATE repos SET public_title=?1->>0,trust_push=?1->>1,quiet_hours=?1->>2,
                         disposable=?1->3,lock_files=?1->4,remove_branch=?1->>5 WHERE id=?2",
                    params![to.to_string(), repo],
                )?;
                which = Some(*repo);
                "repo.work"
            }
            Self::Trust { repo, author } => {
                if let Some(login) = to.as_str() {
                    conn.execute(
                        "INSERT INTO trusted(repo_id,github_id,login) VALUES(?1,?2,?3)",
                        params![repo, author, login],
                    )?;
                } else {
                    conn.execute(
                        "DELETE FROM trusted WHERE repo_id=?1 AND github_id=?2",
                        params![repo, author],
                    )?;
                }
                which = Some(*repo);
                "repo.trust"
            }
            Self::Folder { repo, folder } => {
                // This is a registration only. Even Undo of the first
                // registration never changes a file in the repository.
                if to.is_null() {
                    conn.execute(
                        "DELETE FROM clones WHERE repo_id=?1 AND folder=?2",
                        params![repo, folder],
                    )?;
                } else {
                    let n = conn.execute(
                        "INSERT INTO clones(repo_id,folder,trashed_at) VALUES(?1,?2,?3)
                        ON CONFLICT(folder) DO UPDATE SET trashed_at=excluded.trashed_at,repo_id=excluded.repo_id
                        WHERE clones.repo_id=excluded.repo_id OR clones.trashed_at IS NOT NULL",
                        params![repo, folder, (to == false).then_some(tx.now)],
                    )?;
                    if n != 1 {
                        return Err(changed());
                    }
                }
                which = Some(*repo);
                "repo.folder"
            }
            Self::Approval { repo, pull, target } => {
                let yes = if to == true {
                    target.clone()
                } else {
                    format!("-{target}")
                };
                conn.execute(
                    "UPDATE pull_requests SET approved=?1 WHERE id=?2",
                    params![yes, pull],
                )?;
                which = Some(*repo);
                "repo.merge_approval"
            }
            Self::Link { repo, pull, issue } => {
                let (number, approved): (u32, bool) = conn
                    .query_row(
                        &format!(
                            "SELECT p.number,{} FROM issues i JOIN teams t ON t.id=i.team_id
                        JOIN pull_requests p ON p.repo_id=?2 WHERE i.id=?1 AND p.id=?3 AND {}
                        AND i.trashed_at IS NULL AND t.trashed_at IS NULL",
                            super::approved("p"),
                            super::team_links_repo("p")
                        ),
                        [issue, repo, pull],
                        |row| Ok((row.get(0)?, row.get(1)?)),
                    )
                    .optional()?
                    .ok_or_else(changed)?;
                if to.is_null() {
                    conn.execute(
                        "DELETE FROM issue_pulls WHERE issue_id=?1 AND pull_id=?2",
                        [issue, pull],
                    )?;
                } else {
                    conn.execute(
                        "INSERT INTO issue_pulls(issue_id,pull_id,kind,by) VALUES(?1,?2,?3,?4)
                        ON CONFLICT(issue_id,pull_id) DO UPDATE SET kind=excluded.kind,by=excluded.by",
                        params![issue, pull, to[0].as_str(), to[1].as_str()],
                    )?;
                }
                if super::expire_approval(conn, *pull)? && approved {
                    let mut side = json!({"pull":pull,"repo":repo,"number":number,"state":"open"});
                    let mut before = side.clone();
                    before["with"] = json!(true);
                    side["what"] = json!(crate::pulls::LINKS_CHANGED);
                    tx.event("pull.change", Some(*issue), before, side)?;
                }
                crate::relations::release_finished_waits(tx, *pull, false)?;
                on = Some(*issue);
                "pull.link"
            }
        };
        match self {
            Self::Trust { repo, author } => crate::merged::reconsider(tx, *repo, Some(author))?,
            Self::Repo { repo } if was[1] != to[1] => crate::merged::reconsider(tx, *repo, None)?,
            _ => {}
        }
        let side = |v: Value| json!({"choice":self,"value":v,"repo":which,"team":if let Self::Rules{team}=self {Some(*team)} else {None}});
        tx.event(kind, on, side(was), side(to))?;
        Ok(vec![newest_event(conn)?])
    }
}

pub(crate) fn take_back(tx: &Tx, event: &Event) -> Result<String, CoreError> {
    owner(tx.ctx)?;
    let choice: Choice = serde_json::from_value(event.after["choice"].clone())?;
    // Once the target went away, even changing it back doesn't revive a withdrawal.
    if let Choice::Approval { pull, target, .. } = &choice
        && event.before["value"] == true
        && !tx.conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM pull_requests WHERE id=?1 AND approved=?2)",
            params![pull, format!("-{target}")],
            |row| row.get::<_, bool>(0),
        )?
    {
        return Err(changed());
    }
    choice.set(
        tx,
        event.after["value"].clone(),
        event.before["value"].clone(),
    )?;
    Ok("Undid the change to GitHub settings or links.".into())
}

impl Store {
    pub fn merge_rules(
        &self,
        ctx: &Ctx,
        team: &str,
        from: &MergeRules,
        to: &MergeRules,
    ) -> Result<Vec<i64>, CoreError> {
        owner(ctx)?;
        if to.wait_hours == Some(0) {
            return Err(CoreError::Invalid(
                "Enter at least one hour or choose to wait for the result.".into(),
            ));
        }
        self.write(ctx, "merge_rules", &(team, from, to), |tx| {
            Choice::Rules {
                team: team_id(tx.conn, team)?,
            }
            .set(tx, json!(from), json!(to))
        })
    }

    pub fn work_repo(
        &self,
        ctx: &Ctx,
        name: &str,
        was: &WorkRepo,
        to: &WorkRepo,
    ) -> Result<Vec<i64>, CoreError> {
        owner(ctx)?;
        if to.disposable.iter().chain(&to.lock_files).any(|name| {
            name.trim().is_empty()
                || matches!(name.as_str(), "." | ".." | ".git")
                || name.contains('/')
                || name.chars().any(char::is_control)
        }) {
            return Err(CoreError::Invalid(
                "Enter a file or folder name without a path. Keep .git out of the list.".into(),
            ));
        }
        self.write(
            ctx,
            "work_repo",
            &(name, settings(was), settings(to)),
            |tx| {
                let repo = linked(tx.conn, name)?;
                if was.name != name {
                    return Err(changed());
                }
                Choice::Repo { repo }.set(tx, settings(was), settings(to))
            },
        )
    }

    pub fn work_folder(
        &self,
        ctx: &Ctx,
        name: &str,
        folder: &str,
        add: bool,
    ) -> Result<Vec<i64>, CoreError> {
        owner(ctx)?;
        self.write(ctx, "work_folder", &(name, folder, add), |tx| {
            let repo = linked(tx.conn, name)?;
            let choice = Choice::Folder {
                repo,
                folder: folder.into(),
            };
            let was = choice.current(tx)?;
            if (was == true) == add {
                return Err(changed());
            }
            choice.set(tx, was, json!(add))
        })
    }

    pub fn may_merge(
        &self,
        ctx: &Ctx,
        pull: i64,
        commit: &str,
        default_branch: &str,
        observed: &str,
        yes: bool,
    ) -> Result<Vec<i64>, CoreError> {
        owner(ctx)?;
        self.write(ctx, "may_merge", &(pull, commit, default_branch, observed, yes), |tx| {
            let (repo, target) = tx.conn.query_row(
                &format!("SELECT p.repo_id,{} FROM pull_requests p JOIN repos r ON r.id=p.repo_id
                    WHERE p.id=?1 AND p.commit_id=?2 AND r.default_branch=?3", super::approval_key("p")),
                params![pull,commit,default_branch], |r| Ok((r.get(0)?, r.get::<_,Option<String>>(1)?))
            ).optional()?.ok_or_else(changed)?;
            let target = super::observed_target(target, observed)?;
            Choice::Approval { repo, pull, target }.set(tx, json!(!yes), json!(yes))
        })
    }

    pub fn link_pull(
        &self,
        ctx: &Ctx,
        id: &str,
        name: &str,
        number: u32,
        kind: PullKind,
    ) -> Result<Vec<i64>, CoreError> {
        owner(ctx)?;
        self.write(ctx, "link_pull", &(id, name, number, kind), |tx| {
            let issue = find_to_change(tx, id)?.id;
            self.link_in(tx, issue, name, number, kind)
        })
    }

    pub(crate) fn link_new_pull(
        &self,
        tx: &Tx,
        issue: &crate::issues::Found,
        pull: i64,
        head: &str,
        title: &str,
    ) -> Result<(), CoreError> {
        // Two windows can offer the same unlinked pull. A changed head, title or
        // link invalidates the offer and rolls the whole creation back.
        let (name, github, number, state, stored): (String, i64, u32, String, String) = tx
            .conn
            .query_row(
                "SELECT r.name,r.github_id,p.number,p.state,p.title FROM pull_requests p
             JOIN repos r ON r.id=p.repo_id JOIN repo_teams rt ON rt.repo_id=r.id
             WHERE p.id=?1 AND p.commit_id=?2 AND p.state IN ('open','draft')
                AND rt.team_id=?3 AND rt.linked_at IS NOT NULL AND r.github_id IS NOT NULL
                AND NOT EXISTS(SELECT 1 FROM issue_pulls ip JOIN issues i ON i.id=ip.issue_id
                    JOIN teams t ON t.id=i.team_id WHERE ip.pull_id=p.id AND ip.kind<>'not'
                    AND i.trashed_at IS NULL AND t.trashed_at IS NULL)",
                params![pull, head, issue.team],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
            )
            .optional()?
            .ok_or_else(changed)?;
        let shown = super::queue::title(
            self.pull_looks()
                .get(github, number, head, crate::pulls::state_of(&state)?),
            stored,
            &name,
            number,
        );
        if shown != title {
            return Err(changed());
        }
        // A link alone must never promise that merging finishes the issue.
        self.link_in(tx, issue.id, &name, number, PullKind::Related)?;
        Ok(())
    }

    fn link_in(
        &self,
        tx: &Tx,
        issue: i64,
        name: &str,
        number: u32,
        kind: PullKind,
    ) -> Result<Vec<i64>, CoreError> {
        let repo = linked(tx.conn, name)?;
        let (pull, github, commit, state): (i64, i64, String, String) = tx
            .conn
            .query_row(
                "SELECT p.id,r.github_id,p.commit_id,p.state FROM pull_requests p
                 JOIN repos r ON r.id=p.repo_id WHERE p.repo_id=?1 AND p.number=?2",
                params![repo, number],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .optional()?
            .ok_or_else(changed)?;
        let choice = Choice::Link { repo, pull, issue };
        let events = choice.set(tx, choice.current(tx)?, json!([kind, "owner"]))?;
        if kind != PullKind::Not && !events.is_empty() {
            // A link made between polls should work right away. Never use
            // a cached title or list of files from another head.
            if let Some(look) =
                self.pull_looks()
                    .get(github, number, &commit, crate::pulls::state_of(&state)?)
            {
                let files = look.files.as_ref().map(serde_json::to_string).transpose()?;
                tx.conn.execute(
                    "UPDATE pull_requests SET title=?1,branch=?2,changed_files=?3 WHERE id=?4",
                    params![look.title, look.branch, files, pull],
                )?;
            }
            crate::overlaps::warn(tx.conn, &[issue], true)?;
        }
        Ok(events)
    }

    pub fn trust_author(
        &self,
        ctx: &Ctx,
        name: &str,
        author: &str,
        pull: Option<i64>,
    ) -> Result<Vec<i64>, CoreError> {
        owner(ctx)?;
        self.write(ctx, "trust_author", &(name, author, pull), |tx| {
            let repo = linked(tx.conn, name)?;
            let choice = Choice::Trust {
                repo,
                author: author.to_owned(),
            };
            let before = choice.current(tx)?;
            // Revocation must work after a rename, a deleted account or the
            // last pull request losing its author. Never resolve by login.
            let to = if let Some(pull) = pull {
                let login: String = tx
                    .conn
                    .query_row(
                        "SELECT author_login FROM pull_requests WHERE id=?1 AND repo_id=?2
                        AND author_id=?3 AND author_login IS NOT NULL AND NOT viewer",
                        params![pull, repo, author],
                        |r| r.get(0),
                    )
                    .optional()?
                    .ok_or_else(changed)?;
                if !before.is_null() {
                    return Err(changed());
                }
                json!(login)
            } else {
                Value::Null
            };
            choice.set(tx, before, to)
        })
    }
}
