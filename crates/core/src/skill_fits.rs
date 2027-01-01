//! Selecting from an approved library is independent of reading, importing or
//! granting access to a guide. No file is opened and no agent supplies these facts.
use crate::{CoreError, code, search};
use nonlinear_wire::{WhenGiven, name_key};
use regex::Regex;
use std::collections::{BTreeMap, BTreeSet, HashMap};

#[derive(Default)]
pub struct FitFacts {
    pub project: Option<i64>,
    pub job: Option<i64>,
    pub kind: Option<String>,
    pub labels: Vec<String>,
    /// Title and body of the issue.
    pub words: String,
    /// Paths relative to the project.
    pub files: Vec<String>,
}

/// Both conditions on one line must hold. A guide with no lines is unrestricted.
pub struct SkillFor {
    pub project: Option<i64>,
    pub job: Option<i64>,
}

pub struct SkillFacts {
    pub id: i64,
    pub when: WhenGiven,
    pub for_work: Vec<SkillFor>,
    pub patterns: Vec<Pattern>,
    pub description: String,
}

#[derive(Debug, PartialEq, Eq)]
pub enum FitWhy {
    Always,
    ForThisProject,
    ForThisWork,
    TheseFiles(String),
    TheseWords(Vec<String>),
}

/// Compile once per pattern, never once per issue file. Only *, ** and ? are
/// special. A plain file name can occur anywhere. A path starts at the root.
pub struct Pattern {
    text: String,
    matches: Regex,
}

impl Pattern {
    pub fn new(text: &str) -> Result<Self, CoreError> {
        let invalid = || {
            CoreError::Invalid("Use a path inside the project, with * or ? for parts of a name and ** for folders.".into())
        };
        if !code::inside(text) || text.contains(['\\', '\0']) {
            return Err(invalid());
        }
        let mut pattern = String::from(r"(?s)\A");
        if !text.contains('/') {
            pattern.push_str("(?:.*/)?");
        }
        let mut rest = text;
        while let Some(at) = rest.find(['*', '?']) {
            pattern.push_str(&regex::escape(&rest[..at]));
            rest = &rest[at..];
            let (wildcard, skip) = if rest.starts_with("**/") {
                ("(?:.*/)?", 3)
            } else if rest.starts_with("**") {
                (".*", 2)
            } else if rest.starts_with('*') {
                ("[^/]*", 1)
            } else {
                ("[^/]", 1)
            };
            pattern.push_str(wildcard);
            rest = &rest[skip..];
        }
        pattern.push_str(&regex::escape(rest));
        pattern.push_str(r"\z");
        let matches = Regex::new(&pattern).map_err(|_| invalid())?;
        Ok(Self {
            text: text.to_owned(),
            matches,
        })
    }
}

impl SkillFacts {
    fn scope(&self, facts: &FitFacts) -> Option<FitWhy> {
        let mut project = None;
        for rule in &self.for_work {
            if rule.project.is_some() && rule.project != facts.project {
                continue;
            }
            if let Some(job) = rule.job {
                if Some(job) == facts.job {
                    return Some(FitWhy::ForThisWork);
                }
            } else if rule.project.is_some() {
                project = Some(FitWhy::ForThisProject);
            }
        }
        project
    }

    /// Discovery and automatic selection have the same boundary. A high search
    /// score or a matching path cannot cross it, even for an Always guide.
    pub fn may_find(&self, facts: &FitFacts) -> bool {
        matches!(self.when, WhenGiven::Always | WhenGiven::WhenItFits)
            && (self.for_work.is_empty() || self.scope(facts).is_some())
    }
}

// In nearly every sentence, and in most descriptions of a guide ("Use this when ...").
const SAY_NOTHING: [&str; 48] = [
    "a", "all", "an", "and", "any", "are", "as", "at", "be", "by", "can", "do", "for", "from",
    "has", "have", "how", "if", "in", "into", "is", "it", "its", "no", "not", "of", "on", "or",
    "so", "that", "the", "them", "then", "there", "this", "to", "up", "use", "used", "using",
    "was", "what", "when", "where", "which", "will", "with", "you",
];

/// `words` contains description hits from the core's text search, with the
/// lower BM25 score first. One shared word by itself doesn't select a guide.
/// `most` counts Always guides, but never takes one away. None means all.
pub fn fits(
    facts: &FitFacts,
    all: &[SkillFacts],
    words: &[(i64, f64)],
    most: Option<usize>,
) -> Vec<(i64, FitWhy)> {
    let scores: HashMap<_, _> = words
        .iter()
        .copied()
        .filter(|(_, score)| score.is_finite())
        .collect();
    let terms: BTreeMap<_, _> = std::iter::once(&facts.words)
        .chain(&facts.kind)
        .chain(&facts.labels)
        .flat_map(|s| search::words(s))
        .filter(|word| !SAY_NOTHING.contains(&word.to_lowercase().as_str()))
        .map(|word| (name_key(&word), word))
        .collect();
    let files: Vec<_> = facts
        .files
        .iter()
        .filter(|path| code::inside(path))
        .collect();
    let mut choices = Vec::new();
    for skill in all.iter().filter(|s| s.may_find(facts)) {
        let (order, score, why) = if skill.when == WhenGiven::Always {
            (0, 0.0, FitWhy::Always)
        } else if let Some(why) = skill.scope(facts) {
            (1, 0.0, why)
        } else if let Some(pattern) = skill
            .patterns
            .iter()
            .find(|p| files.iter().any(|name| p.matches.is_match(name)))
        {
            (2, 0.0, FitWhy::TheseFiles(pattern.text.clone()))
        } else if let Some(&score) = scores.get(&skill.id) {
            let shared: BTreeSet<_> = search::words(&skill.description)
                .iter()
                .filter_map(|word| terms.get(&name_key(word)))
                .cloned()
                .collect();
            if shared.len() < 2 {
                continue;
            }
            (3, score, FitWhy::TheseWords(shared.into_iter().collect()))
        } else {
            continue;
        };
        choices.push((order, score, skill.id, why));
    }
    choices.sort_by(|a, b| {
        a.0.cmp(&b.0)
            .then_with(|| a.1.total_cmp(&b.1))
            .then_with(|| a.2.cmp(&b.2))
    });
    choices
        .into_iter()
        .enumerate()
        .take_while(|(i, (order, ..))| *order == 0 || most.is_none_or(|n| *i < n))
        .map(|(_, (_, _, id, why))| (id, why))
        .collect()
}
