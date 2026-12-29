//! A reader has a starting mark, never a row for how far they got.
use nonlinear_wire::carry::{KeyHash, Mark, PlaceKind, PlaceNow, Way};
use std::ops::Bound::{self, Excluded, Included};

pub(super) fn direction(kind: PlaceKind) -> Option<Way> {
    match kind {
        PlaceKind::Box => Some(Way::ToPhone),
        PlaceKind::Log => Some(Way::ToAll),
        PlaceKind::Room => None,
    }
}

pub(super) fn start(place: &PlaceNow, key: &KeyHash, after: Mark) -> Bound<Mark> {
    if place.kind == PlaceKind::Log {
        // As with take and put, any matching permission counts.
        let first = place
            .doors
            .iter()
            .filter(|d| d.hash == *key && d.may.take())
            .map(|d| d.first.unwrap_or_default())
            .min();
        if let Some(first) = first
            && first > after
        {
            return Included(first);
        }
    }
    Excluded(after)
}
