//! The text of a page: cut into pieces, and two versions of it joined. No database, no clock.
#![cfg_attr(not(test), expect(dead_code, reason = "nothing writes pages yet"))]

mod aside;
mod check;
mod compare;
mod draft;
mod join;
mod numbers;
mod pieces;
mod spelling;
mod words;

// What the rest of the core takes from here.
#[expect(unused_imports, reason = "nothing writes pages yet")]
pub use self::{
    join::{Joined, Place, join},
    pieces::{Piece, PieceKind, pieces},
    spelling::keep_spelling,
};

/// A list point can hold several blocks. Keep the lines of code and table
/// rows inside it so that even a very long point can be cut safely.
pub(crate) fn pieces_for_passages(
    text: &str,
) -> (Vec<Piece>, Vec<(usize, std::ops::Range<usize>)>) {
    use comrak::{Arena, nodes::NodeValue, parse_document};

    let arena = Arena::new();
    let page = parse_document(&arena, text, &pieces::options());
    let mut keep = Vec::new();
    let parts = pieces::cut(text, page, |i, node| {
        let data = node.data();
        let header = match &data.value {
            NodeValue::CodeBlock(_) => false,
            NodeValue::TableRow(row) => row.header,
            _ => return,
        };
        let point = node
            .ancestors()
            .find(|n| matches!(n.data().value, NodeValue::Item(_) | NodeValue::TaskItem(_)));
        if let Some(point) = point {
            let start = point.data().sourcepos.start.line;
            let first = data.sourcepos.start.line.saturating_sub(start);
            let last = data.sourcepos.end.line.saturating_sub(start) + usize::from(header);
            keep.push((i, first..last + 1));
        }
    });
    (parts, keep)
}

#[cfg(test)]
mod check_tests;
#[cfg(test)]
mod join_tests;
#[cfg(test)]
mod pieces_tests;
#[cfg(test)]
mod random_tests;
#[cfg(test)]
mod samples;
#[cfg(test)]
mod sections_tests;
#[cfg(test)]
mod spelling_tests;
