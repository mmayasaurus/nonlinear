//! Which agent is calling. It is said in one of four places and never guessed.

use std::env;
use std::ffi::OsString;
use std::fmt;
use std::fs::File;
use std::io::{ErrorKind, Read};
use std::path::{Path, PathBuf};

use nonlinear_wire::{name_key, quoted};

/// The file that can hold an agent's name, in the folder it works in or above.
pub(crate) const FILE: &str = ".fleet-agent";

const VARIABLES: [&str; 2] = ["NONLINEAR_AGENT", "FLEET_AGENT"];

/// How many characters a name in a file can have.
const LONGEST: usize = 200;

/// How much of a file is read for it.
const LOOKED_AT: u64 = 64 * 1024;

/// Where a name was found.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Source {
    /// `--agent`
    Option,
    Variable(&'static str),
    File(PathBuf),
}

/// An agent as somebody named it. Whether the crew has it is still to be seen.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Named {
    pub name: String,
    pub source: Source,
}

/// A place that says something, and nobody can tell what.
#[derive(Debug)]
pub(crate) struct IdentityError(String);

impl fmt::Display for IdentityError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(&self.0)
    }
}

/// Who `--agent`, the environment or a file in this folder or above says it is.
/// The first that names someone decides. One that is empty counts as not there.
pub(crate) fn find(flag: Option<&str>, folder: &Path) -> Result<Option<Named>, IdentityError> {
    find_in(flag, |name| env::var_os(name), folder)
}

fn find_in(
    flag: Option<&str>,
    variable: impl Fn(&str) -> Option<OsString>,
    folder: &Path,
) -> Result<Option<Named>, IdentityError> {
    let named = |name: &str, source| Named {
        name: name.trim().into(),
        source,
    };
    if let Some(name) = flag.filter(|name| says_something(name)) {
        return Ok(Some(named(name, Source::Option)));
    }
    for variable_name in VARIABLES {
        let Some(value) = variable(variable_name) else {
            continue;
        };
        let value = value.to_str().ok_or_else(|| {
            IdentityError(format!(
                "The environment variable {variable_name} can't be read as text: it isn't UTF-8. \
                 Set it to your name in the crew, or take it away."
            ))
        })?;
        if says_something(value) {
            return Ok(Some(named(value, Source::Variable(variable_name))));
        }
    }
    // The nearest one decides. An empty one says that nobody is meant here,
    // whatever is further up.
    for above in folder.ancestors() {
        let path = above.join(FILE);
        if let Some(name) = first_line(&path)? {
            let source = Source::File(path);
            return Ok(says_something(&name).then(|| named(&name, source)));
        }
    }
    Ok(None)
}

/// Whether there is anything to see in a name.
fn says_something(name: &str) -> bool {
    !name_key(name).is_empty()
}

/// The first line of a file that says something, or an empty one if none does.
/// Nothing if there is no such file.
fn first_line(path: &Path) -> Result<Option<String>, IdentityError> {
    let refused = |why: &str| {
        IdentityError(format!(
            "The file below should have the name of an agent in its first line, but {why}. \
             Correct it, or say who you are with --agent.\n{}",
            quoted("", &path.to_string_lossy())
        ))
    };
    let unreadable = || refused("it can't be read");
    match path.symlink_metadata() {
        // A link could lead anywhere, and what is there would be shown.
        Ok(found) if !found.is_file() => return Err(refused("it isn't an ordinary file")),
        Ok(_) => {}
        // Also if what is above isn't a folder.
        Err(error) if matches!(error.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => {
            return Ok(None);
        }
        Err(_) => return Err(unreadable()),
    }
    let mut start = Vec::new();
    File::open(path)
        .and_then(|file| file.take(LOOKED_AT).read_to_end(&mut start))
        .map_err(|_| unreadable())?;
    let line = start
        .split(|byte| matches!(byte, b'\n' | b'\r'))
        .find(|line| !line.trim_ascii().is_empty())
        .unwrap_or_default();
    let line = str::from_utf8(line).map_err(|_| refused("that isn't text in UTF-8"))?;
    if line.chars().count() > LONGEST {
        return Err(refused("that has more than 200 characters"));
    }
    Ok(Some(line.into()))
}

#[cfg(test)]
#[path = "identity_tests.rs"]
mod identity_tests;
