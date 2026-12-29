//! The kit: it tries out a carrier from outside, and what passes here is one. `docs/carrier.md`
//! says in words what these checks look at. Whoever changes one changes the other.

mod boxes;
mod liar;
mod limits;
mod lines;
mod logs;
mod marks;
mod pages;
mod raw;
mod sockets;

use std::fmt::Debug;
use std::path::PathBuf;
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_server::carry::{Asking, Carrier, CarryError};
use nonlinear_wire::carry::{
    CarrierPart, DoorHash, DoorKey, Down, Frame, Frames, Head, MailMark, Mark, May, PlaceId,
    PlaceKind, PlaceNow, Up, Way,
};
use rand::RngExt;

pub use liar::{Liar, Lie, Lying, stand_before};

/// How long an ordinary call may take. A reader gets its requested wait as well.
pub const LONG: Duration = Duration::from_secs(30);

/// The carrier that is tried, and what is known about it.
pub struct Kit<'a> {
    pub carrier: &'a dyn Carrier,
    /// The home's own key there.
    pub home: DoorKey,
    /// Where it is on the web, if it speaks `carry/1` there.
    pub address: Option<String>,
    /// The files that it should hand out.
    pub app: Option<PathBuf>,
    /// Stops it hard and starts it again at the same address.
    pub again: Option<&'a (dyn Fn() -> Result<(), String> + Sync)>,
    /// Whether what is left of the day there may be used up.
    pub use_up_the_day: bool,
}

/// Why a check ended early.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Stop {
    /// The carrier doesn't do what the page says.
    Wrong(String),
    /// This couldn't be tried, and why.
    NotLookedAt(String),
}

impl From<CarryError> for Stop {
    fn from(error: CarryError) -> Stop {
        if matches!(error, CarryError::UsedUp { .. }) {
            return Stop::NotLookedAt(error.to_string());
        }
        Stop::Wrong(format!("A call failed that has to work: {error}"))
    }
}

impl From<String> for Stop {
    fn from(why: String) -> Stop {
        Stop::Wrong(why)
    }
}

pub type Seen = Result<(), Stop>;
pub type Check = fn(&Kit) -> Seen;

macro_rules! checks {
    ($($module:ident :: $name:ident),* $(,)?) => {
        /// All that there is, by name.
        pub const CHECKS: &[(&str, Check)] = &[$((stringify!($name), $module::$name)),*];
    };
}
checks! {
    boxes::without_a_key_with_a_wrong_one_and_with_anothers_the_answer_is_the_same,
    boxes::a_door_that_may_take_cant_put_and_the_other_way_round,
    boxes::only_the_home_opens_closes_and_exchanges,
    boxes::two_puts_of_the_same_number_leave_one,
    boxes::fifty_puts_and_exchanges_at_once_lose_none,
    boxes::fresh_takes_the_older_ones_away_only_once_its_last_piece_is_there,
    // Check for misplaced frames before any closed place can hide one.
    boxes::a_box_takes_no_frame_to_all_and_a_log_no_other,
    boxes::a_closed_place_gives_only_its_last_frame,
    boxes::an_unpaired_place_goes_by_itself,
    boxes::the_doors_as_they_are_now_shut_out_whoever_isnt_among_them,
    boxes::a_request_that_waits_ends_with_the_first_frame,
    boxes::nothing_it_answers_says_what_kind_of_piece_it_was,
    boxes::a_quiet_time_forgets_no_count_and_no_look,
    marks::a_mark_is_its_series_and_its_number,
    marks::only_the_named_marks_are_let_go,
    marks::a_place_keeps_its_marks_until_it_is_closed,
    marks::a_full_place_still_knows_what_it_has,
    marks::many_small_frames_all_come,
    marks::everybody_who_waits_hears_of_a_frame,
    marks::half_a_frame_is_never_kept,
    logs::a_log_begins_at_each_door_and_only_the_home_writes,
    sockets::pongs_do_not_pile_up_before_admission,
    sockets::pongs_do_not_pile_up_after_admission,
    lines::one_line_carries_the_log_mail_and_what_is_open,
    lines::a_line_wakes_after_twenty_breaks,
    lines::the_first_message_must_fit_every_door_and_origin,
    lines::a_room_remembers_no_messages_and_gives_everybody_one_order,
    lines::two_doors_of_one_person_share_the_pace_and_the_wait,
    lines::a_room_only_lets_a_reader_send_a_look,
    lines::an_expiring_door_ends_a_sleeping_line,
    lines::an_open_log_waits_for_a_gap_and_starts_at_its_door,
    lines::a_line_hears_nothing_from_another_room,
    // The burst still counts after restoring the limit. The next check waits a second.
    lines::a_slow_reader_cannot_hold_up_a_room,
    lines::all_rooms_share_one_second_and_each_person_keeps_their_day,
    sockets::a_ping_can_come_between_two_pieces_of_the_door_list,
    sockets::a_long_message_stops_at_the_header_or_the_next_piece,
    sockets::client_messages_need_a_mask_and_bundles_need_bytes,
    sockets::a_refusal_gives_no_reason,
    sockets::here_and_close_are_answered,
    sockets::a_pace_only_names_the_interval_and_acceptance,
    sockets::a_room_refuses_a_bundle_larger_than_a_piece,
    sockets::withdrawal_interrupts_a_blocked_write,
    lines::a_changed_room_right_ends_the_line,
    lines::a_removed_door_leaves_the_room,
    lines::closing_a_log_with_a_last_step_ends_the_line,
    lines::a_log_hides_when_the_home_was_here,
    lines::looking_ends_with_the_line,
    lines::a_box_starts_after_the_mark_and_sends_late_steps,
    lines::a_home_cannot_open_more_lines_than_it_names,
    lines::four_full_pieces_can_cross_each_way,
    lines::a_full_box_gives_no_receipt,
    lines::an_open_limit_stays_open,
    lines::a_writer_cannot_hear_the_room,
    lines::a_room_keeps_count_when_empty,
    lines::the_home_day_stops_only_live_writes,
    lines::half_the_day_slows_the_room,
    lines::changing_limits_keeps_the_day,
    lines::one_door_replaces_its_oldest_line,
    lines::a_look_does_not_delay_writing,
    lines::a_room_keeps_reading_after_a_large_or_early_look,
    limits::a_removed_closed_box_gives_back_its_bytes,
    limits::it_keeps_to_the_limits_that_it_names,
    pages::the_app_comes_byte_for_byte_with_the_right_headers,
    pages::a_page_from_the_named_address_gets_through_and_from_any_other_gets_the_404,
    limits::what_was_taken_in_is_there_after_a_hard_stop,
    limits::a_closed_box_stays_closed_after_a_hard_stop,
    // Last, because nothing works after it until the day is over.
    limits::a_day_that_is_used_up_is_said_with_its_end,
}

pub(crate) fn wrong<T>(why: impl Into<String>) -> Result<T, Stop> {
    Err(Stop::Wrong(why.into()))
}

pub(crate) fn not_looked_at<T>(why: impl Into<String>) -> Result<T, Stop> {
    Err(Stop::NotLookedAt(why.into()))
}

/// Ends the check if the two aren't the same.
pub(crate) fn same<T: PartialEq + Debug>(what: &str, got: &T, want: &T) -> Seen {
    if got == want {
        return Ok(());
    }
    let short = |it: &T| format!("{it:?}").chars().take(300).collect::<String>();
    wrong(format!(
        "{what}: got {}, and not {}",
        short(got),
        short(want)
    ))
}

/// That this was refused, and with exactly this.
pub(crate) fn refused<T: Debug>(what: &str, got: Result<T, CarryError>, want: &CarryError) -> Seen {
    if !matches!(want, CarryError::UsedUp { .. })
        && let Err(error @ CarryError::UsedUp { .. }) = got
    {
        return Err(error.into());
    }
    same(what, &got.map(drop), &Err(want.clone()))
}

/// That it says "the key fits, and the question doesn't", in whatever words.
pub(crate) fn misfit<T: Debug>(what: &str, got: Result<T, CarryError>) -> Seen {
    match got {
        Err(CarryError::Refused(_)) => Ok(()),
        Err(error @ CarryError::UsedUp { .. }) => Err(error.into()),
        got => wrong(format!("{what}: got {got:?}, and not a refusal with 400")),
    }
}

/// Waits until something is so.
pub(crate) fn until(what: &str, mut so: impl FnMut() -> Result<bool, Stop>) -> Seen {
    let since = Instant::now();
    while !so()? {
        if since.elapsed() > LONG {
            return wrong(format!("waited {} seconds for: {what}", LONG.as_secs()));
        }
        thread::sleep(Duration::from_millis(20));
    }
    Ok(())
}

impl<'a> Kit<'a> {
    pub(crate) fn has(&self, part: CarrierPart) -> Result<bool, Stop> {
        Ok(self.carrier.about(&self.home)?.parts.contains(&part))
    }

    /// Opens a place with one door.
    pub(crate) fn open(&self, may: May) -> Result<Opened<'_>, Stop> {
        self.open_kind(PlaceKind::Box, may)
    }

    pub(crate) fn open_kind(&self, kind: PlaceKind, may: May) -> Result<Opened<'_>, Stop> {
        let opened = Opened {
            kit: self,
            name: PlaceId::random()?,
            key: DoorKey::random()?,
        };
        let mut as_it_is = as_it_is(&[(&opened.key, may)]);
        as_it_is.kind = kind;
        self.carrier.place(&self.home, &opened.name, &as_it_is)?;
        Ok(opened)
    }

    pub(crate) fn exchange(&self, up: Up) -> Result<Down, Stop> {
        Ok(self.carrier.exchange(&self.home, &up)?)
    }

    /// Sends frames down, all of which have to be taken.
    pub(crate) fn send(&self, frames: Vec<Frame>) -> Seen {
        let up = Up {
            frames,
            ..Up::default()
        };
        let down = self.exchange(up)?;
        same("frames that weren't taken", &down.not_taken, &vec![])
    }

    /// The mail that this place has, without taking it.
    pub(crate) fn mail(&self, place: &PlaceId) -> Result<Vec<Frame>, Stop> {
        let mut mail = self.exchange(Up::default())?.mail;
        mail.retain(|frame| frame.head().is_some_and(|it| it.mailbox == place.as_str()));
        Ok(mail)
    }
}

pub(crate) fn as_it_is(doors: &[(&DoorKey, May)]) -> PlaceNow {
    let doors = doors.iter().map(|(key, may)| DoorHash {
        hash: key.hash(),
        may: *may,
        most: None,
        first: None,
        person: None,
    });
    PlaceNow {
        kind: PlaceKind::Box,
        doors: doors.collect(),
        until: None,
        app_at: None,
    }
}

/// A place of the kit's own. It is removed when the check is over.
pub(crate) struct Opened<'a> {
    kit: &'a Kit<'a>,
    pub name: PlaceId,
    pub key: DoorKey,
}

impl Opened<'_> {
    pub(crate) fn head(&self, way: Way, series: i64, n: u64) -> Head {
        Head {
            v: 1,
            mailbox: self.name.as_str().into(),
            way,
            series,
            n,
            piece: (1, 1),
            fresh: false,
        }
    }

    pub(crate) fn mail(&self, n: u64) -> Result<Frame, Stop> {
        frame(&self.head(Way::ToMac, 0, n), 300)
    }

    pub(crate) fn step(&self, series: i64, n: u64) -> Result<Frame, Stop> {
        frame(&self.head(Way::ToPhone, series, n), 300)
    }

    /// Whatever there is after a mark.
    pub(crate) fn after(&self, series: i64, n: u64) -> Result<Frames, CarryError> {
        let mark = Mark { series, n };
        let how = Asking::default();
        self.kit.carrier.after(&self.key, &self.name, mark, &how)
    }

    pub(crate) fn taken(&self, n: u64) -> Vec<MailMark> {
        vec![MailMark {
            place: self.name.clone(),
            mark: Mark { series: 0, n },
        }]
    }
}

impl Drop for Opened<'_> {
    fn drop(&mut self) {
        // If that fails, the check has already said what is wrong.
        let _ = self.kit.carrier.empty(&self.kit.home, &self.name, None);
    }
}

/// A frame with random bytes in place of what is sealed: a carrier can't tell.
pub(crate) fn frame(head: &Head, sealed: usize) -> Result<Frame, Stop> {
    let mut bytes = vec![0; sealed];
    rand::rng().fill(&mut bytes[..]);
    Frame::new(head, &bytes).ok_or(Stop::Wrong("The kit made a head that is too long.".into()))
}
