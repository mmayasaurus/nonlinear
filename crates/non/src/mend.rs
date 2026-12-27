//! What comes in, with everything that is no text replaced by `�`.
//!
//! JavaScript cuts a text in the middle of an emoji without a word, and writes the half as
//! `\ud83d`. The library that reads the protocol takes such a line for rubbish and says
//! nothing about it, so whoever asked would wait for ever. The same goes for bytes that
//! aren't UTF-8. Here the line stays whole, and only the half is lost.

use std::io;
use std::pin::Pin;
use std::task::{Context, Poll, ready};

use tokio::io::{AsyncRead, ReadBuf};

/// The two halves of a character that JSON writes as two escapes, such as `\ud83d\ude00`.
/// No other piece is as long, so with this much to look at everything can be decided.
const LONGEST: usize = 12;

/// `�`, as an escape and as it is.
const ESCAPED: &[u8] = br"\ufffd";
const PLAIN: &[u8] = "\u{fffd}".as_bytes();

/// Lines of JSON that come in pieces, cut anywhere.
#[derive(Default)]
struct Mending {
    /// The end of the last piece, if it takes more to decide about it.
    held: Vec<u8>,
}

impl Mending {
    fn feed(&mut self, piece: &[u8], mended: &mut Vec<u8>) {
        self.held.extend_from_slice(piece);
        self.mend(false, mended);
    }

    fn end(&mut self, mended: &mut Vec<u8>) {
        self.mend(true, mended);
    }

    fn mend(&mut self, is_all: bool, mended: &mut Vec<u8>) {
        let mut rest = self.held.as_slice();
        loop {
            let plain = rest.iter().position(|byte| *byte == b'\\' || *byte >= 0x80);
            let (before, from) = rest.split_at(plain.unwrap_or(rest.len()));
            mended.extend_from_slice(before);
            rest = from;
            let looked_at = &rest[..rest.len().min(LONGEST)];
            // Nothing goes on in the next line.
            let is_enough = is_all || rest.len() >= LONGEST || looked_at.contains(&b'\n');
            if rest.is_empty() || !is_enough {
                break;
            }
            let (length, instead) = match rest[0] {
                b'\\' => escape(looked_at),
                _ => character(looked_at),
            };
            mended.extend_from_slice(instead.unwrap_or(&rest[..length]));
            rest = &rest[length..];
        }
        self.held = rest.to_vec();
    }
}

/// How long the escape is that this begins with, and what to put in its place if it is half
/// of something.
fn escape(from: &[u8]) -> (usize, Option<&'static [u8]>) {
    let (first, second) = (unit(from), from.get(6..).and_then(unit));
    match (first, second) {
        (Some(0xd800..=0xdbff), Some(0xdc00..=0xdfff)) => (12, None),
        (Some(0xd800..=0xdfff), _) => (6, Some(ESCAPED)),
        // A backslash that is one itself says nothing about what comes after it.
        _ if from.starts_with(br"\\") => (2, None),
        _ => (1, None),
    }
}

/// The number in an escape such as `\ud83d`.
fn unit(from: &[u8]) -> Option<u32> {
    let digits = from.strip_prefix(br"\u")?.get(..4)?;
    digits.iter().try_fold(0, |number, digit| {
        Some(number * 16 + char::from(*digit).to_digit(16)?)
    })
}

/// How long the character is that this begins with, and what to put in its place if it is
/// none.
fn character(from: &[u8]) -> (usize, Option<&'static [u8]>) {
    let Some(first) = from.utf8_chunks().next() else {
        return (from.len(), None);
    };
    match first.valid().chars().next() {
        Some(character) => (character.len_utf8(), None),
        None => (first.invalid().len(), Some(PLAIN)),
    }
}

/// Something that is read, mended on the way.
pub(crate) struct Mended<R> {
    from: R,
    mending: Mending,
    /// What was mended, and how much of it is given out.
    ready: Vec<u8>,
    given: usize,
    has_ended: bool,
}

impl<R> Mended<R> {
    pub(crate) fn new(from: R) -> Mended<R> {
        Mended {
            from,
            mending: Mending::default(),
            ready: Vec::new(),
            given: 0,
            has_ended: false,
        }
    }
}

impl<R: AsyncRead + Unpin> AsyncRead for Mended<R> {
    fn poll_read(
        mut self: Pin<&mut Self>,
        context: &mut Context<'_>,
        into: &mut ReadBuf<'_>,
    ) -> Poll<io::Result<()>> {
        let this = &mut *self;
        while this.given == this.ready.len() && !this.has_ended {
            let mut space = [0; 8 * 1024];
            let mut piece = ReadBuf::new(&mut space);
            ready!(Pin::new(&mut this.from).poll_read(context, &mut piece))?;
            this.ready.clear();
            this.given = 0;
            if piece.filled().is_empty() {
                this.has_ended = true;
                this.mending.end(&mut this.ready);
            } else {
                this.mending.feed(piece.filled(), &mut this.ready);
            }
        }
        let left = &this.ready[this.given..];
        let now = left.len().min(into.remaining());
        into.put_slice(&left[..now]);
        this.given += now;
        Poll::Ready(Ok(()))
    }
}

#[cfg(test)]
#[path = "mend_tests.rs"]
mod mend_tests;
