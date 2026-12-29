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
