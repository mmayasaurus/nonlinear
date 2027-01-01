//! Rank only material this reader may see. Neither a hidden document's
//! length nor its readiness for meaning can change an answer.
use nonlinear_wire::{FindHit, FindPlace, Finds, How, name_key};
use rusqlite::Connection;
use std::collections::{BTreeMap, HashMap};
use std::ops::Range;
use std::sync::Arc;

use super::index::{Column, Document, surrounded};

use super::sources::{self, Source};
use super::{Counted, Finding, Kind, Meaning, Passage, Ref, Size, Why, by_words, join, settings};
use crate::search::{all_typed, any_of, cut, words};
use crate::{CoreError, Ctx, Store, issues, sizes};

pub(super) fn cut_source(source: &Source, size: usize) -> Vec<Passage> {
    let cut = |text: &str| {
        super::passages::including_names(
            source.kind,
            source.id,
            source.version,
            &source.name,
            text,
            size,
        )
    };
    let Some(breaks) = &source.pdf_breaks else {
        return cut(&source.body);
    };
    let mut out = Vec::new();
    let mut start = 0;
    for end in breaks.iter().copied().chain([source.body.len()]) {
        let page = &source.body[start..end];
        if !page.trim().is_empty() {
            for mut passage in cut(page) {
                passage.at.from += start as u32;
                passage.at.to += start as u32;
                out.push(passage);
            }
        }
        start = end + 1;
    }
    if out.is_empty() { cut("") } else { out }
}

struct Question {
    typed: Vec<String>,
    terms: Vec<String>,
    whole: String,
    id: Option<i64>,
}

fn tokens(s: &str) -> Vec<String> {
    words(&crate::code::folded(s))
}

impl Question {
    fn new(asked: &str, id: Option<i64>) -> Self {
        let typed = all_typed(asked);
        // Exactly the columns by_words expects, including repeats in a phrase.
        let mut terms = Vec::new();
        if let Some(any) = any_of(&words(&asked.replace('\0', ""))) {
            terms.extend(any.split(" OR ").map(tokens));
        }
        terms.extend(
            typed
                .iter()
                .map(|term| tokens(term))
                .filter(|term| term.len() > 1),
        );
        Self {
            typed,
            terms: terms.iter().map(|term| surrounded(term)).collect(),
            whole: name_key(asked),
            id,
        }
    }

    fn count(&self, times: &mut [u32], column: &Column, weight: u32) -> bool {
        let mut found = false;
        for (times, term) in times.iter_mut().zip(&self.terms) {
            let n = column.count(term);
            *times = times.saturating_add(n.saturating_mul(weight));
            found |= n > 0;
        }
        found
    }

    // Check the punctuation and accents only for candidates with every
    // word. A single plain word in ASCII has already matched exactly.
    fn exact(&self, row: &Counted, text: &str) -> bool {
        if row.times.contains(&0) {
            return false;
        }
        (self.terms.len() == 1 && self.terms[0].trim() == self.whole && text.is_ascii())
            || name_key(text).contains(&self.whole)
    }

    // Return the byte range in this very version, even when another
    // paragraph says the same thing.
    fn paragraph(&self, text: &str) -> Range<usize> {
        let mut best = 0..text.len();
        let mut score = 0;
        for part in crate::pages::pieces(text) {
            if part.kind == crate::pages::PieceKind::Gap {
                continue;
            }
            let body = &text[part.from..part.to];
            let here = Column::new(body);
            let count = self
                .terms
                .iter()
                .filter(|term| here.count(term) > 0)
                .count();
            let exact = name_key(body).contains(&self.whole);
            if count > score || exact {
                best = part.from..part.from + body.trim_end().len();
                score = count;
            }
            if exact {
                break;
            }
        }
        best
    }
}

struct Match<'a> {
    source: &'a Source,
    at: Ref,
    headings: &'a [Arc<str>],
    heading_offsets: &'a [usize],
    by_title: bool,
    repeats_name: bool,
    exact: Option<u8>,
}

impl Match<'_> {
    fn show(&self, q: &Question, why: Why) -> Result<FindHit, CoreError> {
        let source = self.source;
        let p = self.at;
        let mut hit = source.hit.clone();
        let mut heading: Vec<String> = self.headings.iter().map(ToString::to_string).collect();
        let mut at = FindPlace {
            id: p.id,
            version: p.version,
            from: p.from,
            to: p.to,
            line: None,
            pdf_page: source
                .pdf_breaks
                .as_ref()
                .map(|breaks| 1 + breaks.partition_point(|&i| i < p.from as usize) as u32),
        };
        let mut text = &source.body[p.from as usize..p.to as usize];
        if matches!(source.kind, Kind::Page | Kind::File)
            && matches!(why, Why::Words | Why::SomeWords)
        {
            let part = q.paragraph(text);
            at.from += part.start as u32;
            at.to = p.from + part.end as u32;
            text = &text[part];
        }
        if source.kind == Kind::Issue {
            if self.exact == Some(0) {
                hit.place = "id".into();
            } else if self.by_title {
                hit.place = "title".into();
            }
        }
        if source.kind == Kind::File && !text.is_empty() {
            heading.insert(0, hit.snippet.clone());
        }
        if !text.is_empty() {
            hit.snippet = if text.chars().take(321).count() <= 320 {
                text.trim().into()
            } else if matches!(why, Why::Meaning | Why::Both) || q.typed.is_empty() {
                cut(text.trim(), 320)
            } else {
                crate::snippets::of_pieces("", text, &q.typed)?
            };
        }
        Ok(FindHit {
            hit,
            at,
            heading,
            why,
            checked: source.checked.clone(),
        })
    }
}

enum Reader<'a> {
    Store(&'a Store),
    Brief(&'a Connection),
}

fn ranked(
    texts: &[(Source, Arc<Document>)],
    q: &Question,
    prefs: &Finding,
    meaning: Option<&Meaning>,
    reader: Reader<'_>,
    limit: usize,
    expand: bool,
) -> Result<Finds, CoreError> {
    let mut counted = Vec::new();
    let mut matches = HashMap::new();
    let mut near = Vec::new();
    for (source, document) in texts {
        let by_id = source.kind == Kind::Issue && Some(source.id) == q.id;
        let name = if source.kind == Kind::File {
            &source.hit.snippet
        } else {
            &source.name
        };
        let named = !name.is_empty() && name_key(name) == q.whole;
        let mut first = true;
        let mut title_counts = vec![0; q.terms.len()];
        let by_title = q.count(&mut title_counts, &document.name, 5);
        for section in &document.sections {
            let mut times = title_counts.clone();
            let mut length = document.name.length;
            let mut heading = false;
            for title in &section.titles {
                length = length.saturating_add(title.length);
                heading |= q.count(&mut times, title, 5);
            }
            for p in &section.parts {
                let at = p.at;
                let score = meaning.and_then(|m| m.score(p));
                let mut row = Counted {
                    at,
                    length: length.saturating_add(p.body.length),
                    times: times.clone(),
                    meaning_ready: score.is_some(),
                };
                let body = q.count(&mut row.times, &p.body, 1);
                if let Some(score) = score
                    && score >= prefs.bar
                {
                    near.push((at, score));
                }
                let exact = if first && by_id {
                    Some(0)
                } else if first && named {
                    Some(1)
                } else if body && q.exact(&row, &source.body[at.from as usize..at.to as usize]) {
                    Some(2)
                } else {
                    None
                };
                counted.push(row);
                matches.insert(
                    at,
                    Match {
                        source,
                        at,
                        headings: &section.headings,
                        heading_offsets: &section.heading_offsets,
                        by_title: by_title && !body,
                        repeats_name: !first && by_title && !heading && !body,
                        exact,
                    },
                );
                first = false;
            }
        }
    }
    near.sort_unstable_by(|(a, sa), (b, sb)| sb.total_cmp(sa).then(a.cmp(b)));
    let words = by_words(&q.whole, &counted, prefs.share);
    // Keep BM25 order within each group of exact hits.
    let mut exact: Vec<Ref> = matches
        .iter()
        .filter_map(|(&at, m)| (m.exact == Some(0)).then_some(at))
        .collect();
    for level in [1, 2] {
        exact.extend(
            words
                .iter()
                .map(|w| w.at)
                .filter(|at| matches[at].exact == Some(level)),
        );
    }
    let depth = if prefs.depth == 0 {
        Size::All
    } else {
        Size::First(prefs.depth)
    };
    let joined = join(&exact, &words, &near, prefs.bar, depth, prefs.offset);
    let mut answer = Finds {
        reading_pdfs: texts.iter().any(|(s, _)| s.reading_pdf).then_some(true),
        ..Default::default()
    };
    let mut shown = Vec::new();
    if joined.is_empty()
        && let Some(first) = by_words(&q.whole, &counted, 0.0).first()
    {
        let m = &matches[&first.at];
        answer.closest = Some(m.show(q, Why::SomeWords)?);
        shown.push(m);
    }
    let mut outside = BTreeMap::new();
    for found in joined {
        let m = &matches[&found.at];
        // The title counts in the score of every passage. On its own it
        // only needs one result, even for a page with hundreds of sections.
        if m.repeats_name && matches!(found.why, Why::Words | Why::SomeWords) {
            continue;
        }
        if !expand && prefs.outside > 0 && m.source.hit.outside {
            let count = outside.entry(&m.source.hit.by).or_insert(0usize);
            *count += 1;
            if *count > prefs.outside {
                continue;
            }
        }
        if limit != 0 && answer.hits.len() == limit {
            answer.more += 1;
        } else {
            answer.hits.push(m.show(q, found.why)?);
            shown.push(m);
        }
    }
    // The excerpts are already cut. Read their writers at one moment,
    // with one transaction even when there are hundreds of matches.
    if !shown.is_empty() {
        let credit = |conn: &Connection| {
            let excerpts = answer.closest.iter_mut().chain(&mut answer.hits);
            for (m, found) in shown.into_iter().zip(excerpts) {
                if matches!(reader, Reader::Brief(_)) && !prefs.brief_text {
                    found.hit.snippet.clear();
                }
                sources::authors(conn, m.source, found, &q.typed, m.heading_offsets)?;
            }
            Ok(())
        };
        match reader {
            Reader::Store(store) => store.read(credit)?,
            Reader::Brief(conn) => credit(conn)?,
        }
    }
    answer.more_from = outside
        .into_iter()
        .filter(|(_, n)| *n > prefs.outside)
        .map(|(by, n)| (by.clone(), (n - prefs.outside) as u32))
        .collect();
    answer.total = answer.hits.len()
        + answer.more
        + answer
            .more_from
            .iter()
            .map(|(_, n)| *n as usize)
            .sum::<usize>();
    Ok(answer)
}

pub(crate) fn brief_pages(
    conn: &Connection,
    ctx: &Ctx,
    store: &Store,
    words: &str,
    meaning: Option<&Meaning>,
) -> Result<Vec<FindHit>, CoreError> {
    let prefs = settings(conn)?;
    let pages = store.word_index.read(
        || sources::page_sources(conn, ctx, store.now()),
        prefs.words,
        false,
    )?;
    Ok(ranked(
        &pages,
        &Question::new(words, None),
        &prefs,
        meaning,
        Reader::Brief(conn),
        0,
        false,
    )?
    .hits)
}

pub struct Search<'a> {
    pub words: &'a str,
    pub limit: Option<usize>,
    pub how: How,
    pub private: bool,
    pub expand: bool,
    pub meaning: Result<&'a Meaning, &'a str>,
}

impl Store {
    pub fn find(
        &self,
        ctx: &Ctx,
        words: &str,
        limit: usize,
        how: How,
        private: bool,
    ) -> Result<Finds, CoreError> {
        self.find_with(
            ctx,
            Search {
                words,
                limit: Some(limit),
                how,
                private,
                expand: false,
                meaning: Err("Search by meaning is off. Turn it on in Preferences, under Finding."),
            },
        )
    }

    pub fn find_with(&self, ctx: &Ctx, search: Search<'_>) -> Result<Finds, CoreError> {
        let Search {
            words,
            limit,
            how,
            private,
            expand,
            meaning,
        } = search;
        sizes::at_most(sizes::LINE, words, "A search", "Look for fewer words.")?;
        if words.trim().is_empty() {
            return Ok(Finds::default());
        }
        let (prefs, id) = self.read(|conn| {
            let id = match issues::find_issue(conn, words.trim()) {
                Ok(issue) => Some(issue.id),
                Err(CoreError::Invalid(_) | CoreError::NotFound(_)) => None,
                Err(error) => return Err(error),
            };
            Ok((settings(conn)?, id))
        })?;
        let q = Question::new(words, id);
        if q.terms.is_empty() && id.is_none() {
            return Ok(Finds::default());
        }
        let texts = self.word_index.read(
            || sources::sources(self, ctx, private, &self.stopping),
            prefs.words,
            private && ctx.actor == crate::Actor::Owner,
        )?;
        let meaning = if how == How::Words {
            Err("You asked to search by words.")
        } else if prefs.enabled && !prefs.meaning && self.finding_after_backup()? {
            Err(super::AFTER_BACKUP)
        } else if !prefs.enabled || !prefs.meaning {
            Err("Search by meaning is off. Turn it on in Preferences, under Finding.")
        } else {
            meaning
        };
        let mut result = ranked(
            &texts,
            &q,
            &prefs,
            meaning.ok(),
            Reader::Store(self),
            limit.unwrap_or(prefs.agent_hits),
            expand,
        )?;
        if let Err(reason) = meaning {
            result.by_words_only = Some(reason.to_owned());
        } else if private && ctx.actor == crate::Actor::Owner {
            result.progress = meaning.ok().map(|m| m.progress.clone());
        }
        Ok(result)
    }
}
