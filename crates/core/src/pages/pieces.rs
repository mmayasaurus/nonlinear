//! Where one piece of a page ends and the next begins.
//!
//! comrak says on which line a block begins and ends. Everything else is done with whole lines,
//! so the pieces are always the whole text, also where comrak is wrong about a place.

use comrak::arena_tree::NodeEdge;
use comrak::nodes::NodeValue;
use comrak::{Arena, Node, Options, parse_document};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PieceKind {
    /// One property at the top of the page, or one of the two lines around them.
    Property,
    Heading(u8),
    Text,
    /// A point of a list with everything in it, up to the first point under it.
    Item {
        /// 0 for a point that lies in no other.
        depth: u8,
        /// Whether its box is ticked, if it has one.
        tick: Option<bool>,
    },
    /// A row of a table. The first one has the line of dashes with it.
    Row,
    Code,
    Html,
    Rule,
    /// Blank lines.
    Gap,
}

/// Whole lines, from `from` up to `to`, in bytes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Piece {
    pub from: usize,
    pub to: usize,
    pub kind: PieceKind,
}

/// All pieces of a text. Put together again they are the text, byte for byte.
pub fn pieces(text: &str) -> Vec<Piece> {
    let arena = Arena::new();
    cut(text, parse_document(&arena, text, &options()), |_, _| {})
}

/// What a heading says, without the marks that make it one: `## Overview ##` has them at both
/// ends, another has a line of `=` below.
pub(super) fn heading_words(piece: &str) -> String {
    let arena = Arena::new();
    let page = parse_document(&arena, piece, &options());
    let mut words = String::new();
    let heading = page
        .descendants()
        .find(|n| matches!(n.data().value, NodeValue::Heading(_)));
    for node in heading.into_iter().flat_map(|h| h.descendants()) {
        match &node.data().value {
            NodeValue::Text(text) => words.push_str(text),
            NodeValue::Code(code) => words.push_str(&code.literal),
            NodeValue::SoftBreak | NodeValue::LineBreak => words.push(' '),
            _ => (),
        }
    }
    words
}

/// What the page editor knows, and nothing else. What comrak would move or leave out of what it
/// read stays in its place, because every line belongs to a piece.
pub(super) fn options() -> Options<'static> {
    let mut options = Options::default();
    options.extension.table = true;
    options.extension.strikethrough = true;
    options.extension.tasklist = true;
    options.extension.autolink = true;
    options.extension.footnotes = true;
    options.extension.ofm_callouts = true;
    options.extension.front_matter_delimiter = Some("---".to_owned());
    options.parse.leave_footnote_definitions = true;
    options.parse.leave_link_reference_definitions = true;
    options
}

/// A block and the lines it stands on, the first being 0 and the last one meant too.
struct Block {
    first: usize,
    last: usize,
    kind: PieceKind,
}

/// `each` hears every block that went into a piece, with the number of that piece. A piece can
/// hold several blocks.
pub(super) fn cut<'a>(
    text: &str,
    page: Node<'a>,
    mut each: impl FnMut(usize, Node<'a>),
) -> Vec<Piece> {
    let lines = Lines::of(text);
    let (blocks, nodes) = blocks(&lines, page);
    let mut pieces: Vec<Piece> = Vec::with_capacity(blocks.len() * 2);
    // Which piece each block became.
    let mut became = Vec::with_capacity(blocks.len());
    let mut at = 0;
    for (i, block) in blocks.iter().enumerate() {
        lines.add_rest(at, block.first, &mut pieces);
        let next = blocks.get(i + 1).map_or(lines.len(), |next| next.first);
        let mut end = (block.last + 1).clamp(block.first + 1, next.max(block.first + 1));
        while end > block.first + 1 && lines.is_blank(end - 1) {
            end -= 1;
        }
        became.push(pieces.len());
        pieces.push(lines.piece(block.first, end, block.kind));
        at = end;
    }
    lines.add_rest(at, lines.len(), &mut pieces);
    for (block, node) in nodes {
        each(became[block], node);
    }
    pieces
}

/// The blocks in their order, no two on one line, and the nodes that are in each.
fn blocks<'a>(lines: &Lines, page: Node<'a>) -> (Vec<Block>, Vec<(usize, Node<'a>)>) {
    let mut blocks: Vec<Block> = Vec::new();
    let mut nodes = Vec::new();
    // How many points of lists we are in.
    let mut depth = 0_u8;
    // Whether what comes still belongs to the last point.
    let mut in_point = false;
    for edge in page.traverse() {
        let node = match edge {
            NodeEdge::Start(node) => node,
            NodeEdge::End(node) => {
                let value = &node.data().value;
                if matches!(value, NodeValue::Item(_) | NodeValue::TaskItem(_)) {
                    depth = depth.saturating_sub(1);
                    in_point = false;
                }
                continue;
            }
        };
        let data = node.data();
        let first = data.sourcepos.start.line.saturating_sub(1);
        let last = data.sourcepos.end.line.saturating_sub(1);
        let (kind, last) = match &data.value {
            NodeValue::FrontMatter(_) => {
                properties(lines, first, last, &mut blocks);
                nodes.push((blocks.len().saturating_sub(1), node));
                continue;
            }
            NodeValue::Item(_) | NodeValue::TaskItem(_) => {
                let tick = match &data.value {
                    NodeValue::TaskItem(task) => Some(task.symbol.is_some()),
                    _ => None,
                };
                // How far it goes shows only from what is in it.
                let kind = PieceKind::Item { depth, tick };
                let at = blocks.len();
                add(lines, first, first, kind, &mut blocks);
                // In `- - a` only the outer point owns the line.
                if at < blocks.len() {
                    nodes.push((at, node));
                }
                depth = depth.saturating_add(1);
                in_point = true;
                continue;
            }
            NodeValue::TableRow(row) => {
                in_point = false;
                (PieceKind::Row, last + usize::from(row.header))
            }
            NodeValue::Heading(heading) => (PieceKind::Heading(heading.level), last),
            NodeValue::CodeBlock(_) => (PieceKind::Code, last),
            NodeValue::HtmlBlock(_) => (PieceKind::Html, last),
            NodeValue::ThematicBreak(_) => (PieceKind::Rule, last),
            NodeValue::Paragraph | NodeValue::LinkReferenceDefinition(_) => (PieceKind::Text, last),
            _ => continue,
        };
        match blocks.last_mut() {
            Some(point) if in_point => point.last = point.last.max(last),
            _ => add(lines, first, last, kind, &mut blocks),
        }
        nodes.push((blocks.len().saturating_sub(1), node));
    }
    (blocks, nodes)
}

/// Two blocks can begin on one line, as in `- # Name`. The first one has the line then.
fn add(lines: &Lines, first: usize, last: usize, kind: PieceKind, blocks: &mut Vec<Block>) {
    match blocks.last_mut() {
        Some(before) if first <= before.first => before.last = before.last.max(last),
        _ if first >= lines.len() => {}
        _ => blocks.push(Block { first, last, kind }),
    }
}

/// A property goes on in lines that are indented, or that go on with a list.
fn properties(lines: &Lines, first: usize, last: usize, blocks: &mut Vec<Block>) {
    let kind = PieceKind::Property;
    let mut last = last.min(lines.len().saturating_sub(1));
    while last > first && lines.is_blank(last) {
        last -= 1;
    }
    add(lines, first, first, kind, blocks);
    for line in first + 1..last {
        let words = lines.get(line);
        let is_new = !words.starts_with([' ', '\t', '-', ']', '}']) && !lines.is_blank(line);
        match blocks.last_mut() {
            Some(before) if !is_new && before.first > first => {
                if !lines.is_blank(line) {
                    before.last = line;
                }
            }
            _ if lines.is_blank(line) => {}
            _ => add(lines, line, line, kind, blocks),
        }
    }
    if last > first {
        add(lines, last, last, kind, blocks);
    }
}

/// The lines as comrak counts them: `\n`, `\r\n` and a lone `\r` each end one.
struct Lines<'t> {
    text: &'t str,
    /// Where each begins, and behind them the end of the text.
    starts: Vec<usize>,
}

impl<'t> Lines<'t> {
    fn of(text: &'t str) -> Self {
        let bytes = text.as_bytes();
        let mut starts = vec![0];
        for (i, byte) in bytes.iter().enumerate() {
            let ends = match byte {
                b'\n' => true,
                b'\r' => bytes.get(i + 1) != Some(&b'\n'),
                _ => false,
            };
            if ends {
                starts.push(i + 1);
            }
        }
        if starts.last() != Some(&bytes.len()) {
            starts.push(bytes.len());
        }
        Lines { text, starts }
    }

    fn len(&self) -> usize {
        self.starts.len() - 1
    }

    fn get(&self, line: usize) -> &'t str {
        &self.text[self.starts[line]..self.starts[line + 1]]
    }

    fn is_blank(&self, line: usize) -> bool {
        is_blank(self.get(line))
    }

    fn piece(&self, first: usize, end: usize, kind: PieceKind) -> Piece {
        Piece {
            from: self.starts[first],
            to: self.starts[end],
            kind,
        }
    }

    /// The lines that no block has: blank ones, and what comrak names no block for, such as the
    /// label of a footnote without words.
    fn add_rest(&self, first: usize, end: usize, pieces: &mut Vec<Piece>) {
        let mut at = first;
        while at < end {
            let blank = self.is_blank(at);
            let from = at;
            while at < end && self.is_blank(at) == blank {
                at += 1;
            }
            let kind = if blank {
                PieceKind::Gap
            } else {
                PieceKind::Text
            };
            pieces.push(self.piece(from, at, kind));
        }
    }
}

/// Also a line of a quote with nothing in it.
pub(crate) fn is_blank(line: &str) -> bool {
    line.bytes()
        .all(|byte| matches!(byte, b' ' | b'\t' | b'>' | b'\r' | b'\n'))
}
