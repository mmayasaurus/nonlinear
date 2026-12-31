//! Read-only review of one selected skill, separate from discovery. No window
//! or agent operation accepts a path for this. A review never authorizes an
//! import: the files may have changed and the key scanner knows only its list.
use std::collections::BTreeSet;
use std::io::Read;
use std::os::unix::fs::MetadataExt;
use std::path::Path;

use nonlinear_core::{code, look_through::keys_only};
use nonlinear_wire::{hides_in, is_plain, is_readable_line};
use saphyr_parser::{Event, Parser};
use zeroize::Zeroizing;

use super::files::Folder;

const LARGE: u64 = 16 * 1024 * 1024;
const MANY: usize = 512;
const GUIDE: &str = "SKILL.md";
const UNREAD: &str = "Couldn’t read the skill folder. Check its permissions and try again.";
const HEADER: &str =
    "Check the YAML at the top of SKILL.md. Put a line with three hyphens before and after it.";

#[derive(Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Concern {
    Command,
    Hooks,
    AllowedTools,
    OwnHelper,
    NeedsProgram,
    Program,
    HiddenLetters,
    PrivateFile,
    Link,
    NotRead,
    Binary,
    Large,
}

#[derive(Debug, Default)]
pub struct SkillFile {
    /// Relative to the selected folder. Unreadable or private names are withheld.
    pub name: Option<String>,
    pub bytes: Option<u64>,
    pub concerns: BTreeSet<Concern>,
    /// Lines only, never a command, match, value or snippet.
    pub key_lines: Vec<usize>,
}

#[derive(Debug)]
pub struct SkillLook {
    pub files: Vec<SkillFile>,
    pub many_files: bool,
    pub large: bool,
}

/// Walk only the selected folder. Neither discovery nor a review follows links,
/// executes commands or opens paths named by a document.
pub fn look_into(folder: &Path) -> Result<SkillLook, &'static str> {
    let expected = folder.file_name().and_then(|s| s.to_str()).ok_or(UNREAD)?;
    let root = Folder::open(folder).map_err(|_| UNREAD)?;
    let mut guide = SkillFile {
        name: Some(GUIDE.into()),
        ..SkillFile::default()
    };
    if let Some(text) = guide.read(&root, GUIDE, LARGE) {
        check_guide(&text, expected, &mut guide.concerns)?;
    } else if !guide.concerns.contains(&Concern::Large) {
        return Err("Choose a folder with its own SKILL.md file saved as UTF-8 text.");
    }
    let mut bytes = guide.bytes.unwrap_or_default();
    let mut files = vec![guide];
    // Pending folders cost a name, not an open file descriptor each.
    let mut pending = vec![String::new()];
    // Count directories too, including empty ones. Stop while listing a huge
    // directory, before sorting or examining the rest of its children.
    let mut left = MANY - 1;
    let mut many_files = false;
    'walk: while let Some(prefix) = pending.pop() {
        let dir = root.below(Path::new(&prefix)).map_err(|_| UNREAD)?;
        let limit = left + 1 + usize::from(prefix.is_empty());
        for (name, kind) in dir.entries(true, limit).map_err(|_| UNREAD)? {
            if prefix.is_empty() && name == GUIDE {
                continue;
            }
            if left == 0 {
                many_files = true;
                break 'walk;
            }
            left -= 1;
            let path = format!("{prefix}{name}");
            let mut file = SkillFile {
                name: (is_readable_line(&path) && keys_only(&path).is_empty())
                    .then(|| path.clone()),
                ..SkillFile::default()
            };
            if file.name.is_none()
                || name.starts_with('.')
                || !code::inside(&path)
                || code::holds_passwords(&path, &[])
                || matches!(
                    name.to_ascii_lowercase().as_str(),
                    "auth.json" | "tokens.json" | "mcp_credentials.json" | "mcp_oauth_tokens.json"
                )
            {
                file.name = None;
                file.concerns.insert(Concern::PrivateFile);
            } else if kind.is_symlink() {
                file.concerns.insert(Concern::Link);
            } else if kind.is_dir() {
                pending.push(format!("{path}/"));
                continue;
            } else if kind.is_file() {
                drop(file.read(&dir, &name, LARGE.saturating_sub(bytes)));
            } else {
                file.concerns.insert(Concern::NotRead);
            }
            bytes = bytes.saturating_add(file.bytes.unwrap_or_default());
            files.push(file);
        }
    }
    Ok(SkillLook {
        many_files,
        large: bytes > LARGE,
        files,
    })
}

impl SkillFile {
    fn read(&mut self, dir: &Folder, name: &str, remaining: u64) -> Option<Zeroizing<String>> {
        let Some((file, info)) = dir
            .file(name)
            .ok()
            .flatten()
            .and_then(|f| f.metadata().ok().map(|info| (f, info)))
        else {
            self.concerns.insert(Concern::NotRead);
            return None;
        };
        self.bytes = Some(info.len());
        if info.mode() & 0o111 != 0
            || self
                .name
                .as_deref()
                .is_some_and(|n| n.starts_with("scripts/"))
        {
            self.concerns.insert(Concern::Program);
        }
        if info.len() > remaining {
            self.concerns.insert(Concern::Large);
            self.concerns.insert(Concern::NotRead);
            return None;
        }
        let mut text = Zeroizing::new(String::new());
        if file.take(info.len() + 1).read_to_string(&mut text).is_err() || text.contains('\0') {
            self.concerns.insert(Concern::Binary);
            return None;
        }
        if text.len() as u64 != info.len() {
            self.concerns.insert(Concern::NotRead);
            return None;
        }
        if text.starts_with("#!") {
            self.concerns.insert(Concern::Program);
        }
        if text.lines().any(|line| {
            !is_plain(line) && hides_in(line).into_iter().any(|(c, odd)| odd && c != '\t')
        }) {
            self.concerns.insert(Concern::HiddenLetters);
        }
        let mut at = 0;
        let mut line = 1;
        for hit in keys_only(&text) {
            line += text.as_bytes()[at..hit.from]
                .iter()
                .filter(|&&b| b == b'\n')
                .count();
            self.key_lines.push(line);
            at = hit.from;
        }
        self.key_lines.dedup();
        Some(text)
    }
}

fn check_guide(
    text: &str,
    folder: &str,
    concerns: &mut BTreeSet<Concern>,
) -> Result<(), &'static str> {
    let mut lines = text.split_inclusive('\n');
    let first = lines.next().ok_or(HEADER)?;
    if first.trim_end() != "---" {
        return Err(HEADER);
    }
    let mut end = first.len();
    let body = loop {
        let line = lines.next().ok_or(HEADER)?;
        if line.trim_end() == "---" {
            break &text[end + line.len()..];
        }
        if line.trim_start().starts_with('%') {
            return Err(HEADER);
        }
        end += line.len();
    };
    if body.trim().is_empty() {
        return Err("Add the guide below the settings in SKILL.md.");
    }
    if body.contains("!`")
        || body
            .lines()
            .any(|line| line.trim_start().starts_with("! `"))
    {
        concerns.insert(Concern::Command);
    }
    // Only the first mapping matters. Reject duplicate keys, tags and aliases.
    // No parser message or scalar is returned, even when the input is malformed.
    let mut fields = BTreeSet::new();
    let mut parser = Parser::new_from_str(&text[first.len()..end])
        .map(|event| event.map(|(item, _)| item).map_err(|_| HEADER));
    let mut next = || parser.next().ok_or(HEADER)?;
    if !matches!(next()?, Event::StreamStart)
        || !matches!(next()?, Event::DocumentStart(_))
        || !matches!(next()?, Event::MappingStart(0, None))
    {
        return Err(HEADER);
    }
    loop {
        let field = match next()? {
            Event::MappingEnd => break,
            Event::Scalar(key, _, 0, None) if !key.is_empty() && key != "<<" => key,
            _ => return Err(HEADER),
        };
        if !fields.insert(field.clone()) {
            return Err(
                "A setting occurs twice at the top of SKILL.md. Keep one copy of each setting.",
            );
        }
        match field.as_ref() {
            "hooks" => {
                concerns.insert(Concern::Hooks);
            }
            "allowed-tools" => {
                concerns.insert(Concern::AllowedTools);
            }
            "agent" | "context" => {
                concerns.insert(Concern::OwnHelper);
            }
            "compatibility" => {
                concerns.insert(Concern::NeedsProgram);
            }
            _ => {}
        }
        let value = next()?;
        match field.as_ref() {
            "name" | "description" | "compatibility" | "license" => {
                let Event::Scalar(value, _, 0, None) = value else {
                    return Err(HEADER);
                };
                if field == "name" {
                    if value.is_empty()
                        || value.chars().count() > 64
                        || value.starts_with('-')
                        || value.ends_with('-')
                        || value.contains("--")
                        || !value
                            .chars()
                            .all(|c| c == '-' || (c.is_alphanumeric() && !c.is_uppercase()))
                    {
                        return Err(
                            "Use up to 64 lowercase letters or numbers for the skill name, with single hyphens between words.",
                        );
                    }
                    if value != folder {
                        return Err("Make the name in SKILL.md match its folder name.");
                    }
                } else if field == "description"
                    && (value.trim().is_empty() || value.chars().count() > 1024)
                {
                    return Err("Describe the skill in 1 to 1,024 characters.");
                } else if field == "compatibility"
                    && (value.trim().is_empty() || value.chars().count() > 500)
                {
                    return Err("Describe what the skill needs in 1 to 500 characters.");
                }
            }
            "metadata" => {
                if !matches!(value, Event::MappingStart(0, None)) {
                    return Err("Write metadata as pairs of names and text.");
                }
                let mut names = BTreeSet::new();
                loop {
                    match next()? {
                        Event::MappingEnd => break,
                        Event::Scalar(key, _, 0, None) if names.insert(key.clone()) => {}
                        _ => return Err(HEADER),
                    }
                    if !matches!(next()?, Event::Scalar(_, _, 0, None)) {
                        return Err("Write metadata as pairs of names and text.");
                    }
                }
            }
            _ => {
                let mut depth = 0usize;
                let mut current = value;
                loop {
                    match current {
                        Event::MappingStart(0, None) | Event::SequenceStart(0, None) => depth += 1,
                        Event::MappingEnd | Event::SequenceEnd => {
                            depth = depth.checked_sub(1).ok_or(HEADER)?
                        }
                        Event::Scalar(_, _, 0, None) => {}
                        _ => return Err(HEADER),
                    }
                    if depth == 0 {
                        break;
                    }
                    current = next()?;
                }
            }
        }
    }
    if !matches!(next()?, Event::DocumentEnd) || !matches!(next()?, Event::StreamEnd) {
        return Err(HEADER);
    }
    if !fields.contains("name") || !fields.contains("description") {
        return Err("Add a name and description at the top of SKILL.md.");
    }
    Ok(())
}
