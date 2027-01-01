//! Numbers are useful only for the exact passage that produced them. A query
//! looks up visible places, never the reverse.
use std::collections::HashMap;
use std::sync::Arc;

use nonlinear_wire::FindingProgress;

use super::{Passage, Ref, passages::model_inputs, search::cut_source, sources};
use crate::{Actor, CoreError, Ctx, Store};

pub const WIDTH: usize = 768;
#[derive(Debug, Clone)]
pub struct Numbers(pub [i8; WIDTH]);

impl Numbers {
    // Real rows are normalized and always have a nonzero component.
    pub const FAILED: Self = Self([0; WIDTH]);

    pub fn failed(&self) -> bool {
        self.0 == Self::FAILED.0
    }

    /// Each piece gets one vote, even if its row happened to be longer.
    pub fn average(rows: &[Vec<f32>]) -> Option<Self> {
        let mut sum = [0.0; WIDTH];
        for row in rows {
            if row.len() != WIDTH {
                return None;
            }
            let norm = length(row)?;
            for (value, &part) in sum.iter_mut().zip(row) {
                *value += part / norm;
            }
        }
        let norm = length(&sum)?;
        // As in the trial, use the whole range before restoring unit length.
        let scale = sum.iter().map(|x| (x / norm).abs()).fold(0.0, f32::max);
        Some(Self(
            sum.map(|x| ((x / norm) / scale * 127.0).round() as i8),
        ))
    }

    pub fn likeness(&self, other: &Self) -> f32 {
        let (mut dot, mut a, mut b) = (0, 0, 0);
        for (&x, &y) in self.0.iter().zip(&other.0) {
            let (x, y) = (i32::from(x), i32::from(y));
            dot += x * y;
            a += x * x;
            b += y * y;
        }
        dot as f32 / (a as f32 * b as f32).sqrt()
    }
}

fn length(row: &[f32]) -> Option<f32> {
    let norm = row.iter().map(|x| x * x).sum::<f32>().sqrt();
    (norm > 0.0 && norm.is_finite()).then_some(norm)
}

pub struct Work {
    pub passage: Passage,
    name: Arc<str>,
}

impl Work {
    /// Repeat long names and headings for only the batch being sent.
    pub fn texts(&self) -> Vec<String> {
        model_inputs(&self.name, &self.passage)
    }
}

pub type Prepared = HashMap<Ref, ([u8; 32], Arc<Numbers>)>;

pub struct Meaning {
    pub question: Numbers,
    pub prepared: Arc<Prepared>,
    pub progress: FindingProgress,
}

impl Meaning {
    pub(super) fn score(&self, passage: &super::index::Part) -> Option<f32> {
        let (print, numbers) = self.prepared.get(&passage.at)?;
        (*print == passage.print && !numbers.failed()).then(|| self.question.likeness(numbers))
    }
}

impl Store {
    /// Take a snapshot, then release the reader before any model is asked.
    pub fn finding_work(&self, words: usize) -> Result<Vec<Work>, CoreError> {
        self.finding_work_until(words, &self.stopping)
    }

    pub fn finding_work_until(
        &self,
        words: usize,
        stop: &std::sync::atomic::AtomicBool,
    ) -> Result<Vec<Work>, CoreError> {
        let owner = Ctx {
            actor: Actor::Owner,
            session: None,
            request_id: None,
        };
        let mut texts = sources::sources(self, &owner, false, stop)?;
        texts.sort_by_key(|source| std::cmp::Reverse(source.hit.at));
        // Alternate the most recently changed texts with pages read by
        // the most shifts. A page that belongs to both keeps its earlier turn.
        let popular = self.read(|conn| {
            let mut q = conn.prepare_cached(
                "SELECT page_id FROM page_reads GROUP BY page_id
                 ORDER BY count(*) DESC, max(at) DESC, page_id",
            )?;
            let mut order = HashMap::new();
            for (i, id) in q.query_map([], |row| row.get::<_, i64>(0))?.enumerate() {
                order.insert(id?, 2 * i + 1);
            }
            Ok(order)
        })?;
        let mut queued: Vec<_> = texts.into_iter().enumerate().collect();
        queued.sort_by_key(|(i, source)| {
            let recent = 2 * i;
            if source.kind == super::Kind::Page {
                recent.min(*popular.get(&source.id).unwrap_or(&recent))
            } else {
                recent
            }
        });
        let mut work = Vec::new();
        for (_, source) in queued {
            let pieces = cut_source(&source, words);
            let name: Arc<str> = source.name.into();
            work.extend(pieces.into_iter().map(|passage| Work {
                passage,
                name: name.clone(),
            }));
        }
        Ok(work)
    }
}
