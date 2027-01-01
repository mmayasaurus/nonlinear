//! The comparison belongs to the copy it was made with, even after local edits.
use super::{App, Refusal, everyday_only, expect_since, note, ordinary, problem, read_only};
use nonlinear_core::{CoreError, LINEAR, Scratch, scratch_folder};
use nonlinear_wire::{
    Ms, PracticeFrom, PracticeLine, PracticeMissing, PracticeOdd, PracticeReport, practice_folder,
};
use rusqlite::OptionalExtension;
use serde_json::{Value, json};
use std::fs;
use std::path::{Path, PathBuf};

const MARKDOWN: &str = "comparison.md";
const PARTS: &str = "comparison.json";

pub(super) fn keep(work: &Path, report: &nonlinear_linear::report::Report) -> Result<(), Refusal> {
    let parts = PracticeReport {
        theirs: String::new(),
        outside: true,
        all_there: report.all_there(),
        lines: report
            .lines
            .iter()
            .map(|line| PracticeLine {
                kind: line.kind.to_string(),
                linear: line.linear,
                fetched: line.fetched,
                here: line.here,
                kept_only: line.kept_only,
            })
            .collect(),
        missing: report
            .missing
            .iter()
            .map(|item| PracticeMissing {
                kind: item.kind.to_string(),
                id: item.id.clone(),
                name: item.name.clone(),
                why: item.why.clone(),
                outside: true,
            })
            .collect(),
        odd: report
            .odd
            .iter()
            .map(|item| PracticeOdd {
                kind: item.kind.to_string(),
                id: item.id.clone(),
                what: item.what.clone(),
                why: item.why.clone(),
                count: item.count,
                incomplete: item.incomplete,
                outside: true,
            })
            .collect(),
        kept_here: report.kept_here,
        changed_meanwhile: report.changed_meanwhile.clone(),
        files: report.files.0,
        bytes: report.files.1,
        trash: report
            .trash
            .iter()
            .map(|(kind, count)| (kind.to_string(), *count))
            .collect(),
        took_ms: report.took.as_millis() as u64,
    };
    ordinary(&work.join(MARKDOWN), false).map_err(super::fill::disk)?;
    crate::keyring::write_in(work, MARKDOWN, report.markdown().as_bytes())
        .map_err(super::fill::disk)?;
    super::fill::write(work, PARTS, &parts)
}

fn markdown(folder: &Path) -> Result<String, CoreError> {
    let path = folder.join(MARKDOWN);
    if !ordinary(&path, false)? {
        return Err(problem());
    }
    fs::read_to_string(path).map_err(|_| problem())
}

pub(super) fn read(folder: &Path) -> Result<Value, Refusal> {
    if !note(folder)?.is_some_and(|n| n.filled == PracticeFrom::Linear) {
        return Ok(Value::Null);
    }
    let theirs = markdown(folder)?;
    let path = folder.join(PARTS);
    if !ordinary(&path, false)? {
        // Earlier copies kept only the Markdown.
        return Ok(json!({"theirs":theirs,"outside":true}));
    }
    let mut parts: PracticeReport =
        serde_json::from_slice(&fs::read(path).map_err(|_| problem())?).map_err(|_| problem())?;
    parts.theirs = theirs;
    Ok(json!(parts))
}

pub(crate) fn for_saving(app: &App, since: Ms) -> Result<(Scratch, PathBuf), Refusal> {
    if app.linear_keys().is_none() {
        return Err(everyday_only());
    }
    let _open = app.practice.open();
    let folder = practice_folder(app.store.dir());
    expect_since(note(&folder)?.as_ref(), Some(since))?;
    // A replacement can happen while the save dialog is open.
    let copy = scratch_folder(app.store.dir())?;
    let path = copy.path().join("Practice.md");
    fs::write(&path, markdown(&folder)?).map_err(super::fill::disk)?;
    Ok((copy, path))
}

pub(super) fn issue_url(app: &App, id: &str, since: Option<Ms>) -> Result<Value, Refusal> {
    let find = |db: &rusqlite::Connection| -> Result<Option<String>, CoreError> {
        Ok(db
            .query_row(
                "SELECT r.json ->> 'url' FROM issues i JOIN teams t ON t.id=i.team_id
            JOIN imported_ids m ON m.ours=i.id AND m.kind='issue'
            JOIN import_raw r ON r.id=m.theirs AND r.source=m.source AND r.kind='issues'
            WHERE m.source=?1 AND t.prefix||'-'||i.number=?2 COLLATE NOCASE",
                (LINEAR, id),
                |row| row.get::<_, Option<String>>(0),
            )
            .optional()?
            .flatten())
    };
    let url = if app.is_practice() {
        if since.is_some() {
            return Ok(Value::Null);
        }
        app.store.read(find)?
    } else {
        if app.linear_keys().is_none() {
            return Err(everyday_only());
        }
        let _open = app.practice.open();
        let folder = practice_folder(app.store.dir());
        let Some(copy) = note(&folder)? else {
            return Ok(Value::Null);
        };
        if since.is_some_and(|expected| expected != copy.since) {
            return Ok(Value::Null);
        }
        find(&read_only(&folder)?)?
    };
    Ok(json!(
        url.filter(|url| url.starts_with("https://linear.app/"))
    ))
}
