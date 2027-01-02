//! Markdown pages, their versions and the join between writers.

mod export;
pub use export::PageForExport;
mod duplicate;
mod files;
mod issues;
mod place;
pub use files::{FileForExport, file_addresses};
pub(crate) use files::{files_only_in, readable_by_hash, readable_with};
pub(crate) use place::moved_back;
mod tree;
pub(crate) use tree::{LIVE, allowed_projects, can_read, for_note, visit, visit_pages};

pub(crate) fn note_text(
    c: &rusqlite::Connection,
    page: i64,
    number: Option<u32>,
) -> Result<String, crate::CoreError> {
    Ok(write::version(c, page, number)?.text)
}
mod write;
pub use write::linked_names;
pub(crate) use write::resolve_links;

mod around;
pub(crate) use around::{first_sentence, index_issue_pages, issue_links, link_text, linked_pages};
mod aside;
mod check;
mod compare;
pub(crate) use compare::{only_line_end, plain_ends, with_ends};
mod draft;
mod join;
mod law;
mod numbers;
mod pieces;
mod places;
mod side_by_side;
mod since;
mod spelling;
mod suggest;
pub(crate) use suggest::{IS_ONE as IS_SUGGESTION, decides_no_more, may_reply};
mod words;

// What the rest of the core takes from here.
pub use self::{
    join::{Place, join},
    pieces::{Piece, PieceKind, pieces},
    spelling::keep_spelling,
};

pub(crate) use pieces::is_blank;

pub(crate) struct PassagePieces {
    pub pieces: Vec<Piece>,
    /// Lines of code and table rows inside a list point, by piece.
    pub keep: Vec<(usize, std::ops::Range<usize>)>,
    /// For each quoted heading, the depth and last line of its own quote.
    pub quotes: std::collections::HashMap<usize, (usize, usize)>,
}

pub(crate) fn pieces_for_passages(text: &str) -> PassagePieces {
    use comrak::{Arena, nodes::NodeValue, parse_document};

    let arena = Arena::new();
    let page = parse_document(&arena, text, &pieces::options());
    let mut keep = Vec::new();
    let mut quotes = std::collections::HashMap::new();
    let parts = pieces::cut(text, page, |i, node| {
        let data = node.data();
        let header = match &data.value {
            NodeValue::Heading(_) => {
                let mut around = node.ancestors().filter(|n| {
                    matches!(
                        n.data().value,
                        NodeValue::BlockQuote | NodeValue::Callout(_)
                    )
                });
                if let Some(inner) = around.next() {
                    quotes.insert(i, (1 + around.count(), inner.data().sourcepos.end.line));
                }
                return;
            }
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
    PassagePieces {
        pieces: parts,
        keep,
        quotes,
    }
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
