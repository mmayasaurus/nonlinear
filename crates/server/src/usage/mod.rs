//! How much the AI programs are used.

mod claude;
mod codex;
mod tokens;

pub use tokens::{Counted, Source, count_tokens};

use sha2::{Digest, Sha256};

use nonlinear_core::Answer;

/// What a line of a session file says.
enum Said {
    /// Nothing that is counted.
    Nothing,
    Answer(Answer),
    /// It looks like something that is counted, and has a form that isn't known. What it says
    /// is never passed on: there can be words of a conversation in it.
    Odd,
}

/// Reads the lines of one file, one after the other.
trait Lines {
    fn read(&mut self, line: &[u8]) -> Said;
    /// What the next lines go by, for whoever reads on from here later. Only names of runs and
    /// models, and numbers.
    fn state(&self) -> String;
}

/// The number that stands for an answer, made from the names that lead to it.
fn number(of: &[&str]) -> i64 {
    let hash = Sha256::digest(of.join("\n"));
    let mut first = [0; 8];
    first.copy_from_slice(&hash[..8]);
    i64::from_be_bytes(first)
}

/// Whether one of these words stands in a line, as the name of a field or as a value. In a text
/// that somebody quotes there, the marks around it are written in another way.
fn names(line: &str, words: &[&str]) -> bool {
    words.iter().any(|word| line.contains(word))
}
