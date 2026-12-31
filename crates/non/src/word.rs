//! What the agent program says right before it uses a tool for its agent: which
//! conversation asks, and from which folder. Its hooks know that for each call. This
//! program, which was started once, can't.

use std::path::{Path, PathBuf};

use serde_json::{Map, Value};

use crate::hooks::Program;

/// The tool that the program's hook calls. The other tools begin with a small letter, so
/// the hook that runs before those never runs before this one.
pub(crate) const HOOK: &str = "Hook";

/// How many words are kept. One stays behind for each call that the owner refused.
const MOST: usize = 64;

/// What was said before one call.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Word {
    /// The program's own name for the call.
    call: String,
    tool: String,
    pub program: Program,
    pub session: String,
    pub folder: PathBuf,
}

impl Word {
    /// Reads what a hook gives. Nothing if the program hasn't filled in all of it.
    fn read(given: &Map<String, Value>) -> Option<Word> {
        let as_it_came = |name: &str| {
            let said = given.get(name)?.as_str()?;
            // A program that doesn't know a name could leave it as it stands.
            (!said.trim().is_empty() && !said.contains("${")).then_some(said)
        };
        let said = |name: &str| as_it_came(name).map(str::trim);
        // A space at the end belongs to the folder's name.
        let folder = Path::new(as_it_came("folder")?);
        // mcp__SERVER__TOOL, in both programs.
        let tool = said("tool")?.rsplit("__").next()?;
        Some(Word {
            call: said("call")?.into(),
            tool: tool.into(),
            program: crate::hooks::called(said("program")?)?,
            session: said("session")?.into(),
            folder: folder.is_absolute().then(|| folder.to_owned())?,
        })
    }

    fn says_the_same(&self, other: &Word) -> bool {
        let what = |word: &Word| (word.program, word.session.clone(), word.folder.clone());
        what(self) == what(other)
    }
}

/// What is known about a call.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Said {
    Word(Word),
    Nothing,
    /// There are several that differ, and nobody can tell which is about this call.
    Unclear,
}

/// The words that wait for their calls.
#[derive(Debug, Default)]
pub(crate) struct Words {
    waiting: Vec<Word>,
    /// This program's calls carry the name that its hooks have for them.
    calls_have_names: bool,
    /// The hook is there. So a call without a word isn't one from a program without the hook.
    pub has_spoken: bool,
}

impl Words {
    pub(crate) fn hear(&mut self, given: &Map<String, Value>) {
        let Some(word) = Word::read(given) else {
            return;
        };
        self.has_spoken = true;
        // A hook can run twice for one call.
        self.waiting.retain(|other| other.call != word.call);
        self.waiting.push(word);
        if self.waiting.len() > MOST {
            self.waiting.remove(0);
        }
    }

    /// The word about a call of this tool, which counts for this one only. `names` is
    /// everything that came with the call and could be the program's name for it.
    ///
    /// Without such a name, whatever waits for this tool has to say the same. How long a
    /// word has waited says nothing: the owner may have been asked in between.
    ///
    /// This relies on calls that carry their name, or else on a hook that runs before each:
    /// without both, a word that a refused call left behind counts for the next call of that
    /// tool, even if that one comes from another folder.
    pub(crate) fn about(&mut self, tool: &str, names: &[&str]) -> Said {
        let same_tool = |word: &Word| word.tool == tool;
        // The tool has to fit too: other names come with a call that an agent can know, and it
        // can make up a word for one of those.
        let its_own = |word: &Word| same_tool(word) && names.contains(&word.call.as_str());
        if let Some(at) = self.waiting.iter().position(its_own) {
            self.calls_have_names = true;
            return Said::Word(self.waiting.remove(at));
        }
        if self.calls_have_names {
            return Said::Nothing;
        }
        let Some(at) = self.waiting.iter().position(same_tool) else {
            return Said::Nothing;
        };
        let first = self.waiting[at].clone();
        let mut all = self.waiting.iter().filter(|word| same_tool(word));
        if all.all(|word| word.says_the_same(&first)) {
            self.waiting.remove(at);
            return Said::Word(first);
        }
        // The next try has a word of its own, and none of these.
        self.waiting.retain(|word| !same_tool(word));
        Said::Unclear
    }
}

#[cfg(test)]
#[path = "word_tests.rs"]
mod word_tests;
