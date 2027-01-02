//! How much the AI programs are used.

mod claude;
mod codex;
mod follow;
mod tokens;

pub(crate) use follow::{
    Counting, ask_again, folders, follow, limits, plan, plans, refresh, since, tokens,
};
pub use tokens::{Counted, Source, read_session_files};
pub(crate) use tokens::{LINE, helper_text};

use sha2::{Digest, Sha256};

use nonlinear_core::{Answer, Thinks, is_a_models_name};

/// What a line of a session file says. Mostly nothing that is counted.
#[derive(Default)]
struct Said {
    answers: Vec<Answer>,
    thinks: Option<Thinks>,
    /// It looks like something that is counted, and it or a part of it has a form that isn't
    /// known. What it says is never passed on: there can be words of a conversation in it.
    is_odd: bool,
}

impl Said {
    fn nothing() -> Said {
        Said::default()
    }

    fn odd() -> Said {
        Said {
            is_odd: true,
            ..Said::default()
        }
    }

    fn answer(answer: Answer) -> Said {
        Said {
            answers: vec![answer],
            ..Said::default()
        }
    }
}

/// Reads the lines of one file, one after the other.
trait Lines {
    fn read(&mut self, line: &[u8]) -> Said;
    /// What the next lines go by, for whoever reads on from here later. Only names of runs and
    /// models, words that a price goes by, and numbers.
    fn state(&self) -> String;
}

/// The number that stands for an answer, made from the names that lead to it.
fn number(of: &[&str]) -> i64 {
    number_of(of.join("\n").as_bytes())
}

/// The number that stands for these bytes.
fn number_of(bytes: &[u8]) -> i64 {
    let hash = Sha256::digest(bytes);
    let mut first = [0; 8];
    first.copy_from_slice(&hash[..8]);
    i64::from_be_bytes(first)
}

/// The name of a model as it is kept. With more than one `/` in it, it says where somebody has
/// the model, so only what stands after the last one is its name.
fn model(name: Option<String>) -> Option<String> {
    let name = name?;
    let name = match name.matches('/').count() {
        0 | 1 => &*name,
        _ => name.rsplit('/').next()?,
    };
    is_a_models_name(name).then(|| name.to_owned())
}

/// Whether one of these words stands in a line, as the name of a field or as a value. In a text
/// that somebody quotes there, the marks around it are written in another way.
fn names(line: &str, words: &[&str]) -> bool {
    words.iter().any(|word| line.contains(word))
}
