//! How much one call can hold. A list or a text without a limit could keep the
//! database busy while everybody else waits, or fill the memory.
//!
//! Ask these before anything is compared or saved, and outside the change where
//! that is possible: a change makes everybody else wait. Give the refusal back
//! inside it, so that the request still counts as a sign of life.

use std::collections::HashSet;
use std::hash::Hash;
use std::path::Path;

use nonlinear_wire::MAX_TEXT;

use crate::CoreError;
use crate::error::{about_path, given_back};
use crate::issues::{optional, quoted};

/// The labels an issue can have.
pub(crate) const LABELS: usize = 50;
/// The files that a new issue can come with.
pub(crate) const FILES: usize = 50;
/// The choices a question can offer.
pub(crate) const CHOICES: usize = 20;
/// The questions that one notice is about.
pub(crate) const NEWS: usize = 100;
/// The teams that a crew member is limited to.
pub(crate) const TEAMS: usize = 100;
/// The other issues that a claim names.
pub(crate) const OTHERS: usize = 100;

/// The rows or lines that can be read at once, and the changes that can be made at once.
pub(crate) const AT_ONCE: usize = 1000;

/// How many characters the name of an area, a type, a model family or an account
/// can have, as other names.
/// Also for what is only looked up, such as an ID: a refusal names it, and must
/// not give back megabytes.
pub(crate) const NAME: usize = 100;
/// The same for a label, written with its group.
pub(crate) const LABEL: usize = 200;
/// For what is a line or so: a choice, a line of "done means", what a fact goes
/// by, and a search.
pub(crate) const LINE: usize = 1000;
/// For a path, and for what can be as long as one: a branch and a portrait. No
/// program can open a longer path on a Mac.
pub(crate) const PATH: usize = 1024;
/// For a question and what goes with it, an answer, a fact, a part of a handoff,
/// a reason, a crew member's strengths, and what shows that a line is met. What a
/// check found is as long: it goes on each line, or into a handoff.
pub(crate) const LONG: usize = 100_000;
/// For a description and a comment, which are kept as they are given.
pub(crate) const WHOLE: usize = MAX_TEXT;

/// How many bytes the path of a database can have. SQLite takes 512 and keeps 8 of
/// them for the "-journal" that it puts after the name.
const DATABASE_PATH: usize = 504;
/// The longest path below a folder with backups that SQLite opens: a copy that
/// isn't finished, with a third number after its time.
const COPY: usize = "/2026-12-25T07-00-00Z-999.partial/nonlinear.db".len();
/// How many bytes the path of a folder can have, so that everything in it can be
/// opened: a data folder, one that backups are copied into, and one backup.
pub(crate) const DATA_FOLDER: usize = DATABASE_PATH - "/backups".len() - COPY;
pub(crate) const SECOND_FOLDER: usize =
    DATABASE_PATH - "/nonlinear-backup-2026-12-25T07-00-00Z-0123abcd".len() - COPY;
pub(crate) const ONE_BACKUP: usize = DATABASE_PATH - "/nonlinear.db".len();

/// How many bytes the name of something that the owner chose can have, and what is kept
/// for it. In bytes, because only programs write and read them. A draft is somebody's own
/// words, and can be as long as a description: `WHOLE`.
pub(crate) const PREF_KEY: usize = 200;
pub(crate) const PREF: usize = 200 * 1024;

/// A message in a chat, and an answer: as a description, because somebody may paste a log.
pub(crate) const MESSAGE: usize = WHOLE;
/// What the owner tells a model about a chat as a whole.
pub(crate) const INSTRUCTIONS: usize = LONG;
/// The name of a model, as its program gives it. A chat's own name is as long as other names.
pub(crate) const MODEL: usize = LABEL;
/// How many bytes the settings of a chat or a model can have, as they are kept.
pub(crate) const TUNING: usize = 20_000;
/// The files that go along with one message.
pub(crate) const CHAT_FILES: usize = 20;

/// What to do about a text that is too long.
pub(crate) const SHORTER: &str = "Make it shorter.";
pub(crate) const ATTACH: &str = "Put the rest in a file and attach it.";

/// Refuses a text with more characters than this. `what` starts the sentence,
/// and `instead` is a sentence that says what to do.
pub(crate) fn at_most(
    limit: usize,
    text: &str,
    what: &str,
    instead: &str,
) -> Result<(), CoreError> {
    // No character is smaller than a byte.
    if text.len() <= limit || text.chars().nth(limit).is_none() {
        return Ok(());
    }
    Err(CoreError::Invalid(format!(
        "{what} can be {} characters at most. {instead}",
        with_commas(limit)
    )))
}

/// Refuses to look up more than this many at once. `what` says of what, such as
/// "issues".
pub(crate) fn at_once(count: usize, what: &str) -> Result<(), CoreError> {
    if count <= AT_ONCE {
        return Ok(());
    }
    Err(CoreError::Invalid(format!(
        "At most {} {what} can be read at once. Ask for fewer.",
        with_commas(AT_ONCE)
    )))
}

/// Refuses to change more than that many things in one step.
pub(crate) fn changed_at_once(count: usize) -> Result<(), CoreError> {
    if count <= AT_ONCE {
        return Ok(());
    }
    Err(CoreError::Invalid(format!(
        "At most {} things can be changed at once. Change them in several steps.",
        with_commas(AT_ONCE)
    )))
}

/// Refuses a folder whose path leaves too little room for what is in it. `path` is
/// where it really is, with every link followed.
pub(crate) fn leaves_room(limit: usize, path: &Path, instead: &str) -> Result<(), CoreError> {
    let bytes = path.as_os_str().len();
    if bytes <= limit {
        return Ok(());
    }
    Err(CoreError::Invalid(about_path(
        &format!(
            "The path of the folder below is too long for the files in it. It has {bytes} bytes, \
             and only {limit} fit. A plain letter is one byte, any other is more. {instead}"
        ),
        path,
    )))
}

/// `at_most` for a text that may be missing.
pub(crate) fn at_most_if_any(
    limit: usize,
    text: Option<&str>,
    what: &str,
    instead: &str,
) -> Result<(), CoreError> {
    text.map_or(Ok(()), |text| at_most(limit, text, what, instead))
}

/// A list of lines in a new issue.
pub(crate) struct List {
    /// One of them, as a sentence starts.
    one: &'static str,
    longest: usize,
    most: usize,
    /// What several of them are called.
    many: &'static str,
    /// What to do about more, as a sentence.
    instead: &'static str,
    /// What to say of one that is there twice. If nothing, it is only left out.
    twice: Option<&'static str>,
}

pub(crate) const DONE_MEANS: List = List {
    one: "A \"done means\" line",
    longest: LINE,
    most: 200,
    many: "lines of \"done means\"",
    instead: "Make it several issues.",
    twice: Some(
        "The \"done means\" line below is there twice. A proof names a line by its number, so \
         each has to be there once. Leave one of them out.",
    ),
};

pub(crate) const TOUCHES: List = List {
    one: "A file that is touched",
    longest: PATH,
    most: 500,
    many: "touched files",
    instead: "Name the folders they are in.",
    twice: None,
};

impl List {
    pub(crate) fn check_count(&self, count: usize) -> Result<(), CoreError> {
        if count > self.most {
            return Err(CoreError::Invalid(format!(
                "An issue can have {} {} at most. {}",
                self.most, self.many, self.instead
            )));
        }
        Ok(())
    }

    /// Each line trimmed, in the order given. `same` gives what makes two of them
    /// the same: then only the first is left, or both are refused. Only what is
    /// left counts.
    pub(crate) fn read<'a, K: Eq + Hash>(
        &self,
        given: &'a [String],
        same: impl Fn(&'a str) -> K,
    ) -> Result<Vec<&'a str>, CoreError> {
        let mut seen = HashSet::new();
        let mut lines = Vec::new();
        for line in given {
            at_most(self.longest, line, self.one, SHORTER)?;
            let line = optional(Some(line))
                .ok_or_else(|| CoreError::Invalid(format!("{} can't be empty.", self.one)))?;
            if !seen.insert(same(line)) {
                let Some(twice) = self.twice else {
                    continue;
                };
                let refusal = format!("{twice}\n{}", quoted("", &given_back(line)));
                return Err(CoreError::Invalid(refusal));
            }
            self.check_count(lines.len() + 1)?;
            lines.push(line);
        }
        Ok(lines)
    }
}

/// A number as people write it, such as `1,000`.
pub(crate) fn with_commas(number: usize) -> String {
    let digits = number.to_string();
    let mut written = String::new();
    for (place, digit) in digits.chars().enumerate() {
        if place > 0 && (digits.len() - place).is_multiple_of(3) {
            written.push(',');
        }
        written.push(digit);
    }
    written
}
