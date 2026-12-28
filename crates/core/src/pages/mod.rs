//! The text of a page: cut into pieces, and two versions of it joined. No database, no clock.
#![cfg_attr(not(test), expect(dead_code, reason = "nothing writes pages yet"))]

mod compare;
mod join;
mod pieces;
mod spelling;

#[cfg(test)]
mod join_tests;
#[cfg(test)]
mod pieces_tests;
#[cfg(test)]
mod random_tests;
#[cfg(test)]
mod samples;
#[cfg(test)]
mod spelling_tests;
