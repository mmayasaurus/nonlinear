//! Read unified diff paths, guard the text and check evidence for findings.
use super::{CoreError, ReviewFinding, ReviewWeight, check_text};

// Git quotes a path as a C string, with octal escapes for individual
// bytes. An unquoted name with spaces can have a tab after it.
fn git_name(raw: &str) -> Option<String> {
    let raw = raw.strip_suffix('\t').unwrap_or(raw);
    let Some(inner) = raw.strip_prefix('"') else {
        return Some(raw.to_owned());
    };
    let mut bytes = inner.strip_suffix('"')?.bytes();
    let mut name = Vec::new();
    while let Some(byte) = bytes.next() {
        if byte != b'\\' {
            if byte == b'"' {
                return None;
            }
            name.push(byte);
            continue;
        }
        name.push(match bytes.next()? {
            c @ (b'"' | b'\\') => c,
            b't' => b'\t',
            b'n' => b'\n',
            b'r' => b'\r',
            b'a' => 7,
            b'b' => 8,
            b'v' => 11,
            b'f' => 12,
            c @ b'0'..=b'3' => {
                let digit = |b: u8| b.checked_sub(b'0').filter(|d| *d < 8);
                (c - b'0') * 64 + digit(bytes.next()?)? * 8 + digit(bytes.next()?)?
            }
            _ => return None,
        });
    }
    Some(String::from_utf8_lossy(&name).into_owned())
}

pub(super) fn check_patch(text: &str) -> Result<(), CoreError> {
    check_text(text)?;
    let inspect = |raw: &str| {
        if git_name(raw).is_none_or(|name| crate::code::holds_passwords(&name, &[])) {
            return Err(CoreError::Invalid(
                "A changed file may contain passwords. Keep it out of the review and ask again."
                    .into(),
            ));
        }
        Ok(())
    };
    let mut hunk = false;
    for line in text.lines() {
        if let Some(pair) = line.strip_prefix("diff --git ") {
            hunk = false;
            // Spaces alone don't delimit Git names. Consider every possible
            // split, including changes with no ---/+++ (e.g. binary files).
            let mut found = false;
            for (at, _) in pair.match_indices(' ') {
                let (old, new) = (&pair[..at], &pair[at + 1..]);
                if (new.starts_with("b/") || new.starts_with("\"b/"))
                    && git_name(old).is_some()
                    && git_name(new).is_some()
                {
                    inspect(old)?;
                    inspect(new)?;
                    found = true;
                }
            }
            if !found {
                return Err(CoreError::Invalid(
                    "Git’s file names couldn’t be read. Check the change and ask again.".into(),
                ));
            }
        } else if line.starts_with("@@ ") {
            hunk = true;
        } else if hunk {
            // Inspect the content on both sides, including unchanged context.
            if let Some(content) = line.strip_prefix(['+', '-', ' '])
                && crate::code::holds_passwords("", content.as_bytes())
            {
                return Err(CoreError::Invalid(
                    "This review may contain a key. Remove it before asking again.".into(),
                ));
            }
        } else if let Some(raw) = [
            "--- ",
            "+++ ",
            "rename from ",
            "rename to ",
            "copy from ",
            "copy to ",
        ]
        .iter()
        .find_map(|prefix| line.strip_prefix(prefix))
        {
            inspect(raw)?;
        }
    }
    Ok(())
}

fn shown(change: &str, place: &str) -> bool {
    let Some((path, n)) = place.rsplit_once(':') else {
        return false;
    };
    let Ok(n) = n.parse::<usize>() else {
        return false;
    };
    let mut file = false;
    let mut line = None;
    for text in change.lines() {
        if text.starts_with("diff --git ") {
            file = false;
            line = None;
        } else if line.is_none()
            && let Some(name) = text.strip_prefix("+++ ").and_then(git_name)
        {
            file = name.strip_prefix("b/") == Some(path);
        } else if file && text.starts_with("@@ ") {
            line = text
                .split_whitespace()
                .nth(2)
                .and_then(|s| s.strip_prefix('+'))
                .and_then(|s| s.split(',').next()?.parse::<usize>().ok());
        } else if let Some(at) = line
            && text.starts_with(['+', ' '])
        {
            if at == n && n != 0 {
                return true;
            }
            line = at.checked_add(1);
        }
    }
    false
}

pub(super) fn checked(
    change: &str,
    findings: &[ReviewFinding],
) -> Result<Vec<ReviewFinding>, CoreError> {
    let mut found = findings.to_vec();
    for one in &mut found {
        if one.what.trim().is_empty() || one.why.trim().is_empty() {
            return Err(CoreError::Invalid(
                "Say what you found and why it matters.".into(),
            ));
        }
        if one.weight == ReviewWeight::Must
            && !one.place.as_deref().is_some_and(|p| shown(change, p))
            && one.example.as_deref().is_none_or(|s| s.trim().is_empty())
        {
            one.weight = ReviewWeight::Should;
        }
    }
    Ok(found)
}

/// The worktree confirmed by non start, never a path supplied in a review.
#[derive(PartialEq)]
pub struct ReviewSource {
    pub folder: String,
    pub base: String,
    pub previous: Option<String>,
}

fn source(
    conn: &rusqlite::Connection,
    ctx: &crate::Ctx,
    id: &str,
    target: &nonlinear_wire::ReviewTarget,
    since: bool,
) -> Result<Option<ReviewSource>, CoreError> {
    let issue = super::find_issue(conn, id)?;
    if !super::writer(conn, &issue)?.is_some_and(|writer| writer.is(ctx)) {
        return Err(CoreError::Forbidden(
            "Only the writer can send this change. Check the claim first.".into(),
        ));
    }
    let Some((repo, place)) = crate::git_work::claimed_place(conn, issue.id)? else {
        return Ok(None);
    };
    if repo != target.repo || place.branch != target.branch {
        return Err(super::invalid());
    }
    super::check_target(conn, ctx, &issue, target)?;
    let base = conn.query_row(
        "SELECT default_branch FROM repos WHERE name=?1",
        [&repo],
        |row| row.get(0),
    )?;
    let previous = if since {
        Some(
            super::current(conn, issue.id)?
                .page
                .target
                .ok_or_else(super::invalid)?
                .commit,
        )
    } else {
        None
    };
    Ok(Some(ReviewSource {
        folder: place.folder,
        base,
        previous,
    }))
}

impl crate::Store {
    /// Never wait for Git while holding the database. Recheck the source in
    /// the write transaction, including when a claim had no worktree yet.
    pub fn review_with(
        &self,
        ctx: &crate::Ctx,
        id: &str,
        change: &nonlinear_wire::ReviewAction,
        verify: impl FnOnce(
            &ReviewSource,
            &nonlinear_wire::ReviewTarget,
            &str,
            Option<&str>,
        ) -> Result<(), CoreError>,
    ) -> Result<Vec<i64>, CoreError> {
        use nonlinear_wire::ReviewAction;
        let (target, patch, delta) = match change {
            ReviewAction::Request { target, patch } => (target, patch, None),
            ReviewAction::Since {
                target,
                patch,
                difference,
                ..
            }
            | ReviewAction::Answer {
                target,
                patch,
                difference,
                ..
            } => (target, patch, Some(difference.as_str())),
            _ => {
                return self.write(ctx, "review", &(id, change), |tx| {
                    super::apply(tx, id, change)
                });
            }
        };
        let read = |conn: &rusqlite::Connection| source(conn, ctx, id, target, delta.is_some());
        let checked = if self.has_answered(ctx)? {
            None
        } else {
            self.read(read)?
        };
        if let Some(at) = &checked {
            verify(at, target, patch, delta)?;
        }
        self.write(ctx, "review", &(id, change), |tx| {
            if read(tx.conn)? != checked {
                return Err(super::invalid());
            }
            super::apply(tx, id, change)
        })
    }
}
