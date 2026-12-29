use std::collections::{HashMap, HashSet};

use super::{Ref, WordHit};

#[derive(Clone, Copy, Debug)]
pub enum Size {
    First(usize),
    All,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Why {
    Words,
    SomeWords,
    Meaning,
    Both,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Found {
    pub at: Ref,
    pub why: Why,
}

/// Both lists come best first. The rank offset is added to each one-based place
/// (60 in the trial). Take the requested page only from the finished list.
pub fn join(
    exact: &[Ref],
    words: &[WordHit],
    meaning: &[(Ref, f32)],
    bar: f32,
    depth: Size,
    rank_offset: usize,
) -> Vec<Found> {
    let depth = match depth {
        Size::First(n) => n,
        Size::All => usize::MAX,
    };
    let vote = |rank: usize| 1.0 / (rank_offset as f64 + rank as f64);
    let mut votes = HashMap::new();
    let mut rank = 0;
    for hit in words {
        if rank == depth {
            break;
        }
        if hit.all || !hit.meaning_ready {
            votes.entry(hit.at).or_insert_with(|| {
                rank += 1;
                (
                    vote(rank),
                    rank,
                    if hit.all { Why::Words } else { Why::SomeWords },
                )
            });
        }
    }
    rank = 0;
    for &(at, score) in meaning {
        if rank == depth {
            break;
        }
        if score >= bar {
            let (sum, _, why) = votes.entry(at).or_insert((0.0, usize::MAX, Why::Meaning));
            if *sum == 0.0 || matches!(why, Why::Words | Why::SomeWords) {
                rank += 1;
                if *sum != 0.0 {
                    *why = Why::Both;
                }
                *sum += vote(rank);
            }
        }
    }
    // An all-word hit beyond the depth still explains the result, without a second vote.
    for hit in words.iter().skip(depth).filter(|hit| hit.all) {
        if let Some((_, _, why @ Why::Meaning)) = votes.get_mut(&hit.at) {
            *why = Why::Both;
        }
    }
    // The words that were asked for stand in these. Meaning may have found them, too.
    let front = exact.iter().map(|&at| Found {
        at,
        why: match votes.get(&at) {
            Some((_, _, Why::Meaning | Why::Both)) => Why::Both,
            _ => Why::Words,
        },
    });
    let front = front.collect::<Vec<_>>();
    let mut joined: Vec<_> = votes.into_iter().collect();
    joined.sort_unstable_by(|(a, (sa, wa, _)), (b, (sb, wb, _))| {
        sb.total_cmp(sa).then(wa.cmp(wb)).then(a.cmp(b))
    });

    let mut shown = HashSet::new();
    let middle = joined
        .into_iter()
        .map(|(at, (_, _, why))| Found { at, why });
    let rest = words.iter().map(|h| Found {
        at: h.at,
        why: if h.all { Why::Words } else { Why::SomeWords },
    });
    front
        .into_iter()
        .chain(middle)
        .chain(rest)
        .filter(|hit| shown.insert(hit.at))
        .collect()
}
