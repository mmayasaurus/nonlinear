//! A preview belongs to the window. The page can name a position in it,
//! never a path to open. Files are read in place, never extracted or moved.
use std::collections::VecDeque;
use std::fs::{File, OpenOptions};
use std::io::{BufReader, BufWriter, Seek, Write};
use std::os::unix::fs::OpenOptionsExt;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use nonlinear_core::{Ctx, look_through};
use nonlinear_import::talks;
use nonlinear_wire::{BringPreview, ComingTalk, OldTalk};
use rustix::fs::OFlags;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::door::App;
use crate::refusal::Refusal;

const CHANGED: &str = "The conversations changed. Choose them again to see what’s there now.";
const GONE: &str = "That preview is gone. Choose the conversations again.";
const CANNOT: &str = "Couldn’t read that file. Choose a conversation export or paste the words.";

#[derive(Default)]
pub(crate) struct Previews(Mutex<VecDeque<Arc<Preview>>>);

struct Preview {
    list: BringPreview,
    made: Instant,
    source: Source,
    archive_bytes: Option<u64>,
    hashes: Vec<([u8; 32], u64)>,
}

pub(crate) enum Source {
    File(PathBuf),
    Paste(String),
}

impl Source {
    fn read(
        &self,
        app: &App,
        allow_archive: impl FnOnce(u64) -> bool,
        mut each: impl FnMut(OldTalk),
    ) -> Result<talks::Report, Refusal> {
        // Preview and replay must count exactly the same nonempty conversations.
        let mut skipped = 0;
        let mut visible = |mut talk: OldTalk| {
            nonlinear_core::clean_copy(&mut talk);
            if talk.said.is_empty() {
                skipped += 1;
            } else {
                each(talk);
            }
        };
        let mut report = match self {
            Self::File(path) => {
                let flags = OFlags::NOFOLLOW | OFlags::NONBLOCK;
                let file: File = OpenOptions::new()
                    .read(true)
                    .custom_flags(flags.bits().cast_signed())
                    .open(path)
                    .map_err(|_| Refusal::invalid(CANNOT))?;
                if !file.metadata().is_ok_and(|m| m.is_file()) {
                    return Err(Refusal::invalid(CANNOT));
                }
                let free = (app.settings.free_memory)().or_else(app.settings.memory);
                talks::read(
                    file,
                    nonlinear_core::exported_html,
                    free,
                    allow_archive,
                    visible,
                )
                .map_err(Refusal::invalid)
            }
            Self::Paste(words) => {
                visible(talks::paste(words).map_err(Refusal::invalid)?);
                Ok(talks::Report::default())
            }
        }?;
        report.skipped += skipped;
        Ok(report)
    }
}

// Hide the whole value on a match, including in the title. Never put
// unreviewed outside words in a receipt, in a log or in the search index.
fn hide(words: &mut String) -> usize {
    let found = look_through::keys_only(words);
    for item in found.iter().rev() {
        words.replace_range(item.from..item.to, "[hidden]");
    }
    found.len()
}

fn checked(talk: &mut OldTalk) -> usize {
    let mut hidden = hide(&mut talk.name);
    for line in &mut talk.said {
        hidden += hide(&mut line.words);
    }
    // Build a missing title only after hiding possible keys. A key cut
    // short for a title may no longer be recognisable.
    if talk.name.trim().is_empty()
        && let Some(first) = talk.said.first()
    {
        talk.name = first
            .words
            .trim()
            .lines()
            .next()
            .unwrap_or_default()
            .chars()
            .take(90)
            .collect();
    }
    if !look_through::keys_only(&talk.their_id).is_empty() {
        talk.their_id = nonlinear_wire::hex(&Sha256::digest(talk.their_id.as_bytes()));
    }
    hidden
}

fn fingerprint(talk: &OldTalk) -> Option<([u8; 32], u64)> {
    let bytes = serde_json::to_vec(talk).ok()?;
    Some((Sha256::digest(&bytes).into(), bytes.len() as u64))
}

pub(crate) enum Look {
    Done(Value),
    Large(Source, u64),
}

pub(crate) fn look(app: &App, source: Source, approved: Option<u64>) -> Result<Look, Refusal> {
    let mut hashes = Vec::new();
    let mut talks = Vec::new();
    let mut archive_bytes = None;
    let allow_archive = |size: u64| {
        archive_bytes = Some(size);
        size <= approved.unwrap_or(512 << 20)
    };
    let report = source.read(app, allow_archive, |mut talk| {
        let hidden = checked(&mut talk);
        hashes.push(fingerprint(&talk));
        talks.push(ComingTalk {
            number: talks.len() as u32,
            source: talk.source.name().into(),
            name: talk.name.chars().take(100).collect(),
            length: talk.said.len(),
            begun: talk.begun,
            hidden,
        });
    });
    if let Some(size) = archive_bytes
        && size > approved.unwrap_or(512 << 20)
    {
        if approved.is_some() {
            return Err(Refusal::invalid(CHANGED));
        }
        return Ok(Look::Large(source, size));
    }
    let report = report?;
    if talks.is_empty() {
        return Err(Refusal::invalid(
            "No conversations were found. Choose another export or paste the text.",
        ));
    }
    talks.sort_by_key(|one| (one.hidden == 0, std::cmp::Reverse(one.begun)));
    let list = BringPreview {
        batch: uuid::Uuid::new_v4().to_string(),
        total: talks.len(),
        talks,
        skipped: report.skipped,
        other_answers: report.other_answers,
        unreadable: report.unreadable,
    };
    let first = part(&list, 0);
    let preview = Arc::new(Preview {
        list,
        made: Instant::now(),
        source,
        archive_bytes,
        hashes: hashes
            .into_iter()
            .collect::<Option<_>>()
            .ok_or_else(|| Refusal::invalid(CANNOT))?,
    });
    let mut previews = app
        .previews
        .0
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    if previews.len() == 4 {
        previews.pop_front();
    }
    previews.push_back(preview);
    Ok(Look::Done(first))
}

fn part(list: &BringPreview, from: usize) -> Value {
    json!(BringPreview {
        total: list.total,
        batch: list.batch.clone(),
        talks: list.talks.iter().skip(from).take(100).cloned().collect(),
        skipped: list.skipped,
        other_answers: list.other_answers,
        unreadable: list.unreadable
    })
}

pub(crate) fn more(app: &App, batch: &str, from: usize) -> Result<Value, Refusal> {
    Ok(part(&preview_for(app, batch)?.list, from))
}

pub(crate) fn forget(app: &App, batch: &str) {
    let mut last = app
        .previews
        .0
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    last.retain(|one| one.list.batch != batch);
}

fn preview_for(app: &App, batch: &str) -> Result<Arc<Preview>, Refusal> {
    app.previews
        .0
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .iter()
        .find(|one| one.list.batch == batch && one.made.elapsed() < Duration::from_secs(3600))
        .cloned()
        .ok_or_else(|| Refusal::invalid(GONE))
}

impl Preview {
    // Search and save both read the very same redacted versions the owner
    // chose. The source can have changed or been replaced after preview.
    fn visit(
        &self,
        app: &App,
        choices: Option<&[u32]>,
        mut each: impl FnMut(u32, &OldTalk) -> Result<(), Refusal>,
    ) -> Result<(), Refusal> {
        let mut number = 0;
        let mut visited = 0;
        let mut result = Ok(());
        let mut changed = false;
        let approved = |size| {
            changed = self.archive_bytes.is_none_or(|seen| size > seen);
            !changed
        };
        let read = self.source.read(app, approved, |mut talk| {
            if result.is_ok() && choices.is_none_or(|list| list.get(visited) == Some(&number)) {
                checked(&mut talk);
                result = match fingerprint(&talk) {
                    Some(hash) if self.hashes.get(number as usize) == Some(&hash) => {
                        each(number, &talk)
                    }
                    _ => Err(Refusal::invalid(CHANGED)),
                };
                visited += 1;
            }
            number += 1;
        });
        if changed {
            return Err(Refusal::invalid(CHANGED));
        }
        read?;
        result?;
        if visited != choices.map_or(self.hashes.len(), <[u32]>::len) {
            return Err(Refusal::invalid(CHANGED));
        }
        Ok(())
    }
}

/// Only a press searches beyond the titles. The page gets positions, never
/// a new set of words or a copy of every conversation to keep in memory.
pub(crate) fn find(app: &App, batch: &str, words: &str) -> Result<Value, Refusal> {
    let preview = preview_for(app, batch)?;
    let needle = nonlinear_wire::name_key(words);
    if needle.is_empty() {
        return Err(Refusal::invalid(
            "Enter words to find in the conversations.",
        ));
    }
    let mut matches = Vec::new();
    preview.visit(app, None, |number, talk| {
        if talk
            .said
            .iter()
            .any(|line| nonlinear_wire::name_key(&line.words).contains(&needle))
        {
            matches.push(number);
        }
        Ok(())
    })?;
    Ok(json!(matches))
}

pub(crate) fn bring(
    app: &App,
    ctx: &Ctx,
    batch: &str,
    choices: &[u32],
    keep: bool,
) -> Result<Value, Refusal> {
    const DISK: &str = "Couldn’t copy the conversations. Check available disk space and try again.";
    let mut selected = None;
    if !app.store.has_answered(ctx)? {
        let preview = preview_for(app, batch)?;
        if choices.is_empty() || choices.windows(2).any(|pair| pair[0] >= pair[1]) {
            return Err(Refusal::invalid("Choose the conversations again."));
        }
        let mut bytes = 0_u64;
        for &index in choices {
            let (_, size) = preview
                .hashes
                .get(index as usize)
                .ok_or_else(|| Refusal::invalid(CHANGED))?;
            bytes = bytes.saturating_add(*size);
        }
        app.store.room_for_conversations(bytes)?;
        // Only after the press. Keep no path and no whole archive in memory.
        // Finish reading the outside file before taking the store's write lock.
        let file = tempfile::tempfile_in(app.store.dir()).map_err(|_| Refusal::invalid(DISK))?;
        let mut out = BufWriter::new(file);
        preview.visit(app, Some(choices), |_, talk| {
            serde_json::to_writer(&mut out, talk).map_err(|_| Refusal::invalid(DISK))?;
            out.write_all(b"\n").map_err(|_| Refusal::invalid(DISK))
        })?;
        let mut file = out.into_inner().map_err(|_| Refusal::invalid(DISK))?;
        file.rewind().map_err(|_| Refusal::invalid(DISK))?;
        selected = Some(file);
    }
    let talks = selected.into_iter().flat_map(|file| {
        serde_json::Deserializer::from_reader(BufReader::new(file))
            .into_iter::<OldTalk>()
            .map(|talk| talk.map_err(|_| nonlinear_core::CoreError::Invalid(DISK.into())))
    });
    let result = app.store.bring_in(ctx, batch, choices, keep, talks)?;
    forget(app, batch);
    Ok(json!(result))
}
