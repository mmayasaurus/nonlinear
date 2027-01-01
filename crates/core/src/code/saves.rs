//! A draft belongs to a window, a saved version to the issue. The two versions
//! are ordinary kept files. The history only says which lines changed.
use nonlinear_wire::{CodeBuffer, CodeConflict, CodeDraft, CodeVersion};
use rusqlite::{OptionalExtension, params};
use serde_json::{Value, json};
use similar::{MergeResolution, TextDiff, TextMerge};
use uuid::Uuid;

use super::{holds_passwords, inside};
use crate::{Actor, CoreError, Ctx, Store, issues::find_issue, sent};

pub fn join_code(buffer: &mut CodeBuffer, from: &str, to: &str) {
    buffer.places.clear();
    buffer.tail.clear();
    if from == buffer.text || to == buffer.text {
        buffer.tail.push_str(to);
        return;
    }
    if from == to {
        buffer.tail.push_str(&buffer.text);
        return;
    }
    let merge = TextMerge::from_lines(from, to, &buffer.text);
    for region in merge.regions() {
        let ours = || {
            region
                .ours_range()
                .filter_map(|i| merge.ours_line(i))
                .collect::<String>()
        };
        let theirs = || {
            region
                .theirs_range()
                .filter_map(|i| merge.theirs_line(i))
                .collect::<String>()
        };
        match region.resolution() {
            MergeResolution::Theirs => buffer.tail.push_str(&theirs()),
            MergeResolution::Ours | MergeResolution::Both | MergeResolution::Unchanged => {
                buffer.tail.push_str(&ours())
            }
            _ => buffer.places.push(CodeConflict {
                above: std::mem::take(&mut buffer.tail),
                line: u32::try_from(region.theirs_range().start + 1).unwrap_or(u32::MAX),
                yours: ours(),
                theirs: theirs(),
            }),
        }
    }
}

fn changed(before: &str, after: &str) -> String {
    let diff = TextDiff::from_lines(before, after);
    let mut ranges = Vec::new();
    let mut more = 0;
    for op in diff.ops() {
        if op.tag() == similar::DiffTag::Equal {
            continue;
        }
        if ranges.len() == 5 {
            more += 1;
            continue;
        }
        let range = op.new_range();
        let start = range.start + 1;
        ranges.push(if range.end > start {
            format!("{start} to {}", range.end)
        } else {
            start.to_string()
        });
    }
    if more > 0 {
        return format!(
            "Lines {} and {more} more. See Earlier versions in Code",
            ranges.join(", ")
        );
    }
    if ranges.len() == 1 && !ranges[0].contains(' ') {
        format!("Line {}", ranges[0])
    } else {
        format!("Lines {}", ranges.join(", "))
    }
}

pub struct PendingCode {
    pub id: String,
    pub folder: String,
    pub path: String,
    pub stamp: String,
}

pub struct CodeSave<'a> {
    pub id: &'a str,
    pub folder: &'a str,
    pub root: &'a str,
    pub path: &'a str,
    pub stamp: &'a str,
    pub kept: &'a str,
    pub before: &'a str,
    pub after: &'a str,
    pub recovery: Uuid,
}

fn owner(ctx: &Ctx) -> Result<(), CoreError> {
    if ctx.actor == Actor::Owner {
        return Ok(());
    }
    Err(CoreError::Forbidden(
        "Only the owner can change a file in the Code tab.".into(),
    ))
}

impl Store {
    /// Only revisit files that might have an interrupted save or a writer
    /// still holding the old file. The server rechecks the folder and fence.
    pub fn pending_code(&self) -> Result<Vec<PendingCode>, CoreError> {
        self.read(|conn| {
            let mut list = conn.prepare(
                "WITH pending(issue_id, folder, path, stamp) AS (
                   SELECT issue_id, folder, path, stamp FROM code_saves WHERE kept <> ''
                   UNION SELECT issue_id, draft ->> '$.folder', draft ->> '$.path', draft ->> '$.edit.stamp'
                         FROM code_drafts WHERE kept IS NOT NULL
                 )
                 SELECT t.prefix || '-' || i.number, p.folder, p.path, p.stamp
                 FROM pending p JOIN issues i ON i.id=p.issue_id JOIN teams t ON t.id=i.team_id
                 WHERE i.trashed_at IS NULL AND t.trashed_at IS NULL",
            )?;
            let rows = list.query_map([], |r| Ok(PendingCode {
                id: r.get(0)?, folder: r.get(1)?, path: r.get(2)?, stamp: r.get(3)?,
            }))?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    /// The versions stay. Only the temporary name stops being a place
    /// where a program might still write.
    pub fn released_code_copy(&self, kept: &str) -> Result<(), CoreError> {
        self.without_history(|tx| {
            self.takes_changes()?;
            tx.conn
                .execute("UPDATE code_saves SET kept='' WHERE kept=?1", [kept])?;
            Ok(())
        })
    }

    pub fn code_drafts(
        &self,
        id: &str,
        after: Option<Uuid>,
    ) -> Result<nonlinear_wire::CodeDrafts, CoreError> {
        self.read(|conn| {
            let issue = find_issue(conn, id)?;
            let total = conn.query_row(
                "SELECT count(*) FROM code_drafts WHERE issue_id=?1",
                [issue.id],
                |row| row.get::<_, u32>(0),
            )? as usize;
            // Only the key stays put while other windows save and remove drafts.
            let mut list = conn.prepare(
                "SELECT draft, kept, at FROM code_drafts WHERE issue_id=?1 AND key>?2
                 ORDER BY key LIMIT 16",
            )?;
            let mut rows = list.query(params![
                issue.id,
                after.map(|key| key.to_string()).unwrap_or_default()
            ])?;
            let mut pending = Vec::new();
            let mut drafts = Vec::new();
            let mut at = Vec::new();
            while drafts.len() < 15 {
                let Some(row) = rows.next()? else { break };
                let mut draft: CodeDraft = serde_json::from_str(&row.get::<_, String>(0)?)?;
                if let Some(kept) = row.get::<_, Option<String>>(1)? {
                    draft.interrupted = true;
                    let name = format!(".non-save-{}", draft.key);
                    let mut fields = kept.splitn(8, ':');
                    let path = fields
                        .nth(1)
                        .filter(|part| *part == name)
                        .and_then(|_| fields.nth(5))
                        .map(|dir| format!("{dir}/{name}"));
                    pending.push((draft.key, path));
                }
                at.push(row.get(2)?);
                drafts.push(draft);
            }
            let next = if rows.next()?.is_some() {
                drafts.last().map(|d| d.key)
            } else {
                None
            };
            Ok(nonlinear_wire::CodeDrafts {
                drafts,
                total,
                pending,
                at,
                next,
            })
        })
    }

    pub fn code_draft(
        &self,
        ctx: &Ctx,
        id: &str,
        key: Uuid,
        seen: Option<Uuid>,
        draft: Option<&CodeDraft>,
        kept: Option<&str>,
    ) -> Result<(), CoreError> {
        owner(ctx)?;
        let key = key.to_string();
        let text = draft.map(serde_json::to_string).transpose()?;
        if let Some(d) = draft
            && (d.key.to_string() != key
                || !inside(&d.path)
                || holds_passwords(&d.path, d.edit.from.as_bytes())
                || holds_passwords(&d.path, d.edit.to.as_bytes()))
        {
            return Err(CoreError::Invalid(
                "Can’t keep this draft. Copy your changes before closing.".into(),
            ));
        }
        self.without_history(|tx| {
            self.takes_changes()?;
            let issue = find_issue(tx.conn, id)?;
            // Only the save that knows the private name can release it.
            let there: Option<(i64, String, String, bool)> = tx.conn.query_row(
                "SELECT issue_id, revision, draft, kept IS NOT NULL AND kept IS NOT ?2
                 FROM code_drafts WHERE key = ?1",
                params![key, kept],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            ).optional()?;
            if matches!(there, Some((_, _, _, true))) {
                return Err(CoreError::Invalid(
                    "Nonlinear still needs this draft to check the file. Try again after recovery.".into(),
                ));
            }
            // A retry can arrive after a lost reply, including a reply to a removal.
            if there.as_ref().is_some_and(|(i, _, old, _)| *i == issue.id && Some(old) == text.as_ref())
                || (there.is_none() && draft.is_none())
            {
                return Ok(());
            }
            if there.as_ref().is_some_and(|(i, ..)| *i != issue.id)
                || there.map(|(_, revision, ..)| revision) != seen.map(|v| v.to_string())
                || draft.is_some_and(|d| Some(d.revision) == seen)
            {
                return Err(CoreError::Invalid(
                    "This draft changed in another window. Copy your changes before closing.".into(),
                ));
            }
            if let Some(d) = draft {
                tx.conn.execute(
                    "INSERT INTO code_drafts(key, issue_id, revision, draft, at, kept) VALUES(?1, ?2, ?3, ?4, ?5, ?6)
                     ON CONFLICT(key) DO UPDATE SET revision=excluded.revision, draft=excluded.draft, at=excluded.at, kept=NULL",
                    params![key, issue.id, d.revision.to_string(), text, tx.now, kept],
                )?;
            } else {
                tx.conn.execute("DELETE FROM code_drafts WHERE key = ?1", [&key])?;
            }
            Ok(())
        })
    }

    /// An interrupted exchange remains an ordinary, copyable draft even
    /// when the worktree, or the entire disk it was on, has disappeared.
    pub fn interrupted_code(
        &self,
        id: &str,
        stamp: &str,
    ) -> Result<Vec<(CodeDraft, String)>, CoreError> {
        self.read(|conn| {
            let issue = find_issue(conn, id)?;
            let mut list = conn.prepare(
                "SELECT draft, kept FROM code_drafts WHERE issue_id=?1 AND kept IS NOT NULL
                 AND draft ->> '$.edit.stamp' = ?2 ORDER BY at",
            )?;
            let rows = list.query_map(params![issue.id, stamp], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
            })?;
            rows.map(|row| {
                let (draft, kept) = row?;
                Ok((serde_json::from_str(&draft)?, kept))
            })
            .collect()
        })
    }

    pub fn code_versions(
        &self,
        id: &str,
        folder: &str,
        path: &str,
        stamp: &str,
        older: Option<i64>,
    ) -> Result<(usize, Vec<CodeVersion>), CoreError> {
        self.read(|conn| {
            let issue = find_issue(conn, id)?;
            let count = conn.query_row(
                "SELECT count(*) FROM code_saves WHERE issue_id=?1 AND folder=?2 AND path=?3 AND stamp=?4",
                params![issue.id, folder, path, stamp], |row| row.get::<_, u32>(0))? as usize;
            // Still inspect every private copy for late writes, even outside the page.
            let mut list = conn.prepare(
                "SELECT e.at, b.sha, a.sha, s.kept, s.event FROM code_saves s JOIN events e ON e.id=s.event
                 JOIN code_versions b ON s.event=b.event AND b.after_save=0
                 JOIN code_versions a ON s.event=a.event AND a.after_save=1
                 WHERE s.issue_id=?1 AND s.folder=?2 AND s.path=?3 AND s.stamp=?4
                 AND ((?5 IS NULL AND s.kept <> '') OR s.event IN (
                     SELECT event FROM code_saves WHERE issue_id=?1 AND folder=?2 AND path=?3 AND stamp=?4
                     AND (?5 IS NULL OR event < ?5) ORDER BY event DESC LIMIT 15
                 )) ORDER BY s.event DESC",
            )?;
            let rows = list.query_map(params![issue.id, folder, path, stamp, older], |r| {
                Ok(CodeVersion {
                    at: r.get(0)?,
                    before: r.get(1)?,
                    after: r.get(2)?,
                    kept: r.get(3)?,
                    event: r.get(4)?,
                })
            })?;
            Ok((count, rows.collect::<Result<_, _>>()?))
        })
    }

    /// Keep both sides before the atomic exchange. Until the event names
    /// them these have the same protection as a file on its way to an issue.
    pub fn keep_code(
        &self,
        ctx: &Ctx,
        before: &str,
        after: &str,
    ) -> Result<[String; 2], CoreError> {
        owner(ctx)?;
        Ok([
            self.save_blob(ctx, before.as_bytes())?.0,
            self.save_blob(ctx, after.as_bytes())?.0,
        ])
    }

    pub fn saved_code(
        &self,
        ctx: &Ctx,
        save: CodeSave<'_>,
        hashes: &[String; 2],
    ) -> Result<(), CoreError> {
        owner(ctx)?;
        let lines = changed(save.before, save.after);
        let input = (save.id, save.folder, save.path, save.stamp, hashes);
        self.write_naming(ctx, "code_save", &input, &[&hashes[0], &hashes[1]], |tx| {
            let issue = find_issue(tx.conn, save.id)?;
            tx.event("code.save", Some(issue.id), Value::Null, json!({"lines": lines}))?;
            let event = tx.conn.last_insert_rowid();
            tx.conn.execute(
                "INSERT INTO code_saves(event, issue_id, folder, path, stamp, kept, lines, claim)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, (SELECT c.id FROM claims c JOIN sessions s ON c.session_id=s.id
                 WHERE c.issue_id=?2 AND c.ended_at IS NULL AND coalesce(c.folder, s.worktree, s.folder)=?8))",
                params![event, issue.id, save.folder, save.path, save.stamp, save.kept, lines, save.root],
            )?;
            for (after, sha, size) in [
                (false, &hashes[0], save.before.len()),
                (true, &hashes[1], save.after.len()),
            ] {
                sent::is_named_from_now(tx, self.dir(), sha)?;
                tx.conn.execute(
                    "INSERT INTO code_versions(event, after_save, sha, size) VALUES(?1, ?2, ?3, ?4)",
                    params![event, after, sha, i64::try_from(size).unwrap_or(i64::MAX)],
                )?;
            }
            tx.conn.execute(
                "DELETE FROM code_drafts WHERE key=?1 AND issue_id=?2 AND kept=?3",
                params![save.recovery.to_string(), issue.id, save.kept],
            )?;
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        Home,
        testing::{Bench, owner_ctx},
    };

    #[test]
    fn both_versions_are_backed_up_and_only_emptying_the_issue_releases_them() {
        use crate::{files::is_whole, testing::shown};
        use nonlinear_wire::{TrashId, TrashKind};

        let bench = Bench::new();
        let id = bench.issue("A version");
        let store = &bench.store;
        let ctx = owner_ctx();
        let save = CodeSave {
            id: &id,
            folder: "work",
            root: "/work",
            path: "lines",
            stamp: "branch",
            kept: "git:private",
            before: "original",
            after: "changed",
            recovery: Uuid::new_v4(),
        };
        let hashes = store.keep_code(&ctx, save.before, save.after).unwrap();
        store.saved_code(&ctx, save, &hashes).unwrap();
        let pending = store.pending_code().unwrap();
        assert_eq!(pending.len(), 1);
        let one = &pending[0];
        assert_eq!(
            (
                &one.id,
                one.folder.as_str(),
                one.path.as_str(),
                one.stamp.as_str()
            ),
            (&id, "work", "lines", "branch")
        );
        store.released_code_copy("git:private").unwrap();
        assert!(store.pending_code().unwrap().is_empty());
        store.back_up().unwrap();
        for hash in &hashes {
            assert!(is_whole(&store.backups(), hash));
            assert!(store.outside_chats(&ctx, hash, false).is_err());
        }
        let kind = TrashKind::Issue;
        store.trash(&owner_ctx(), kind, &id).unwrap();
        assert!(hashes.iter().all(|sha| is_whole(store.dir(), sha)));
        store
            .empty_trash(&owner_ctx(), &shown(store, &[TrashId { kind, id }]))
            .unwrap();
        assert!(hashes.iter().all(|sha| !is_whole(store.dir(), sha)));
    }

    #[test]
    fn a_draft_survives_restart_and_a_stale_window_cannot_clear_it() {
        let bench = Bench::new();
        let id = bench.issue("Writing");
        let Bench { store, clock, dir } = bench;
        let ctx = owner_ctx();
        let key = Uuid::new_v4();
        let mut draft = CodeDraft {
            key,
            revision: Uuid::new_v4(),
            folder: "work".into(),
            path: "lines".into(),
            edit: nonlinear_wire::CodeEdit {
                stamp: "branch".into(),
                from: "one".into(),
                to: "".into(),
            },
            interrupted: false,
            place: 0,
        };
        let before = store.newest().unwrap();
        store
            .code_draft(&ctx, &id, key, None, Some(&draft), None)
            .unwrap();
        let seen = draft.revision;
        draft.revision = Uuid::new_v4();
        draft.edit.to = "more".into();
        store
            .code_draft(&ctx, &id, key, Some(seen), Some(&draft), None)
            .unwrap();
        assert_eq!(store.newest().unwrap(), before);
        assert!(store.close().is_some());
        let opened = Store::open(Home::open(dir.path()).unwrap(), clock).unwrap();
        assert!(
            opened
                .code_draft(&ctx, &id, key, Some(seen), None, None)
                .is_err()
        );
        assert_eq!(
            opened.code_drafts(&id, None).unwrap().drafts,
            [draft.clone()]
        );

        use crate::testing::shown;
        use nonlinear_wire::{EmptyTrash, TrashId, TrashKind};
        let kind = TrashKind::Issue;
        opened.trash(&owner_ctx(), kind, &id).unwrap();
        let these = shown(
            &opened,
            &[TrashId {
                kind,
                id: id.clone(),
            }],
        );
        let err = opened.empty_trash(&owner_ctx(), &these).unwrap_err();
        let CoreError::Unsent {
            message,
            shown: anyway,
        } = err
        else {
            panic!("{err:?}")
        };
        assert!(message.contains(&draft.path));
        // Change only the revision, keeping even the same trip to Trash.
        draft.revision = Uuid::new_v4();
        opened
            .without_history(|tx| {
                tx.conn.execute(
                    "UPDATE code_drafts SET revision=?1, draft=?2 WHERE key=?3",
                    params![
                        draft.revision.to_string(),
                        serde_json::to_string(&draft)?,
                        key.to_string()
                    ],
                )?;
                Ok(())
            })
            .unwrap();
        assert!(matches!(
            opened.empty_trash_as_shown(&owner_ctx(), &EmptyTrash::Confirmed { these, anyway }),
            Err(CoreError::Unsent { .. })
        ));
        opened.put_back(&owner_ctx(), kind, &id).unwrap();
        assert_eq!(
            opened.code_drafts(&id, None).unwrap().drafts,
            [draft.clone()]
        );

        // Another window finishes a draft between pages.
        for _ in 0..15 {
            draft.key = Uuid::new_v4();
            opened
                .code_draft(&ctx, &id, draft.key, None, Some(&draft), None)
                .unwrap();
        }
        let first = opened.code_drafts(&id, None).unwrap();
        let done = &first.drafts[0];
        opened
            .code_draft(&ctx, &id, done.key, Some(done.revision), None, None)
            .unwrap();
        let last = opened.code_drafts(&id, first.next).unwrap();
        assert_eq!(last.drafts.len(), 1);
        assert!(!first.drafts.contains(&last.drafts[0]));
    }
}
