//! Each carrier gets just one thing wrong. Check the reason too, so a failure
//! to reach the carrier can't stand in for finding a lost frame.

use std::io::Read;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;

use super::*;
use nonlinear_server::carry::{Asking, CarryError, Line};
use nonlinear_wire::carry::{
    About, Down, Frame, Frames, MailMark, Mark, News, PlaceId, PlaceNow, Say, Taken, Up,
};

#[derive(Clone, Copy, Debug, PartialEq)]
enum Fault {
    ReleaseThrough,
    ReleaseDown,
    TakeDown,
    UndoTaken,
    TakeByNumber,
    AfterByNumber,
    ShortNumber,
    ShortStepNumber,
    ShortSeries,
    OneStep,
    ForgetClose,
    LoseOnRetry,
    ReopenAfterStop,
    IgnoreClosedExpiry,
    KeepBytes,
    HideRefusedLines,
    FullBeforeDuplicate,
    ShortSteps,
    ShortMail,
    ForgetRelease,
    HalfPut,
    NoRefusal,
    SlowSend,
    LateSend,
    SlowClose,
    SlowChange(u64),
    LockWhileWaiting,
    SleepThroughChange(u64),
    SleepThroughSend(u64),
    SlowLine,
    RefuseLine,
    KeepLine,
    SlowPace(bool),
    SlowWait,
    WakeOne,
    LeakCount,
    TooManyAllowances,
    SlowMissing,
    ForgetStrangers,
    ForgetCalls,
    ForgetLook,
}

struct Broken {
    carrier: OverHttp,
    fault: Fault,
    marks: Mutex<Vec<MailMark>>,
    restarted: AtomicBool,
    cut: Option<std::net::TcpListener>,
    boxes: std::sync::RwLock<()>,
}

struct SlowAnswer(Box<dyn Line>, Fault);

impl Line for SlowAnswer {
    fn ender(&self) -> Arc<dyn Fn() + Send + Sync> {
        self.0.ender()
    }

    fn send(&mut self, what: &Say, frame: Option<&Frame>) -> Result<(), CarryError> {
        self.0.send(what, frame)
    }

    fn receive(&mut self, wait: Duration) -> Result<Option<(News, Vec<Frame>)>, CarryError> {
        let Some((news, frames)) = self.0.receive(wait)? else {
            return Ok(None);
        };
        // The next turn has already come by the time the kit sees this answer.
        let delay = match (self.1, &news) {
            (Fault::SlowPace(yes), News::Pace { ms, accepted }) if *accepted == yes => Some(ms),
            (Fault::SlowWait, News::Wait { ms, .. }) => Some(ms),
            _ => None,
        };
        if let Some(ms) = delay {
            thread::sleep(Duration::from_millis(ms + 100));
        }
        Ok(Some((news, frames)))
    }
}

impl Carrier for Broken {
    fn line(
        &self,
        doors: &[nonlinear_wire::carry::AtDoor],
        origin: Option<&str>,
    ) -> Result<Box<dyn Line>, CarryError> {
        if matches!(self.fault, Fault::SlowPace(_) | Fault::SlowWait) {
            return Ok(Box::new(SlowAnswer(
                self.carrier.line(doors, origin)?,
                self.fault,
            )));
        }
        if self.fault == Fault::SlowLine {
            thread::sleep(Duration::from_millis(600));
        }
        if self.fault == Fault::RefuseLine {
            return Err(CarryError::NotOurs);
        }
        if self.fault == Fault::SlowMissing
            && doors.iter().any(|door| {
                !self
                    .marks
                    .lock()
                    .unwrap()
                    .iter()
                    .any(|m| m.place == door.place)
            })
        {
            thread::sleep(Duration::from_millis(70));
        }
        self.carrier.line(doors, origin)
    }

    fn about(&self, key: &DoorKey) -> Result<About, CarryError> {
        let mut about = self.carrier.about(key)?;
        if self.fault == Fault::LeakCount {
            about.live_today.insert(PlaceId::random().unwrap(), 1);
        }
        if self.fault == Fault::TooManyAllowances {
            use nonlinear_wire::carry::{Allowance, Of};
            about.limits.allowance = vec![
                Allowance {
                    of: Of::Requests,
                    most: 10,
                    used: None,
                    ends_at: 1,
                };
                101
            ];
        }
        // The first `about` ends the time in which these still know everything.
        if self.fault == Fault::ForgetCalls && self.restarted.load(Ordering::Relaxed) {
            about.requests_today.clear();
        }
        if matches!(
            self.fault,
            Fault::ForgetStrangers | Fault::ForgetCalls | Fault::ForgetLook
        ) {
            self.restarted.store(true, Ordering::Relaxed);
        }
        Ok(about)
    }

    fn place(&self, home: &DoorKey, place: &PlaceId, now: &PlaceNow) -> Result<(), CarryError> {
        if self.fault == Fault::KeepLine {
            let mut forever = now.clone();
            forever.until = None;
            return self.carrier.place(home, place, &forever);
        }
        if self.fault == Fault::SlowMissing {
            self.marks.lock().unwrap().push(MailMark {
                place: place.clone(),
                mark: Mark::default(),
            });
        }
        self.carrier.place(home, place, now)
    }

    fn empty(
        &self,
        home: &DoorKey,
        place: &PlaceId,
        last: Option<&Frame>,
    ) -> Result<(), CarryError> {
        if self.fault == Fault::ForgetClose {
            return Ok(());
        }
        if self.fault == Fault::SlowClose && last.is_some() {
            self.carrier.empty(home, place, last)?;
            thread::sleep(Duration::from_secs(7));
            return Ok(());
        }
        if matches!(
            self.fault,
            Fault::LoseOnRetry | Fault::IgnoreClosedExpiry | Fault::KeepBytes
        ) && let Some(frame) = last
        {
            let mut marks = self.marks.lock().unwrap();
            let mark = Mark::from(&frame.head().unwrap());
            if self.fault == Fault::LoseOnRetry
                && marks.iter().any(|m| m.place == *place && m.mark == mark)
            {
                return Err(CarryError::NotOurs);
            }
            self.carrier.empty(home, place, last)?;
            marks.push(MailMark {
                place: place.clone(),
                mark,
            });
            return Ok(());
        }
        self.carrier.empty(home, place, last)
    }

    fn exchange(&self, home: &DoorKey, up: &Up) -> Result<Down, CarryError> {
        use Fault::*;
        let _write = (self.fault == LockWhileWaiting).then(|| self.boxes.write().unwrap());
        let mut up = up.clone();
        if self.fault == KeepBytes
            && !self.marks.lock().unwrap().is_empty()
            && up.frames.iter().map(Frame::len).sum::<u64>() > 1000
        {
            return Ok(Down {
                not_taken: vec![nonlinear_wire::carry::NotTaken {
                    frame: 0,
                    why: nonlinear_wire::carry::WhyNot::Full,
                }],
                ..Default::default()
            });
        }
        match self.fault {
            ReleaseThrough => up.taken.append(&mut up.send_again),
            ReleaseDown | UndoTaken | ForgetRelease => {
                self.marks.lock().unwrap().extend_from_slice(&up.send_again)
            }
            TakeDown => self.marks.lock().unwrap().extend_from_slice(&up.taken),
            SlowSend if !up.frames.is_empty() => thread::sleep(Duration::from_secs(16)),
            SleepThroughSend(seconds) if !up.frames.is_empty() => {
                thread::sleep(Duration::from_secs(seconds))
            }
            LateSend if !up.frames.is_empty() => thread::sleep(Duration::from_secs(26)),
            ShortStepNumber | ShortSeries => {
                let mut keys = std::collections::BTreeSet::new();
                up.frames.retain(|frame| {
                    let head = frame.head().unwrap();
                    if self.fault == ShortStepNumber {
                        keys.insert((head.series, u64::from(head.n as u32)))
                    } else {
                        keys.insert((i64::from(head.series as u32), head.n))
                    }
                });
            }
            _ => (),
        }
        let mut got = self.carrier.exchange(home, &up)?;
        if let SlowChange(seconds) | SleepThroughChange(seconds) = self.fault
            && !got.looking.is_empty()
        {
            thread::sleep(Duration::from_secs(seconds));
        }
        if self.fault == HideRefusedLines {
            got.strangers = 0;
        }
        match self.fault {
            ForgetStrangers if self.restarted.load(Ordering::Relaxed) => got.strangers = 0,
            ForgetLook if self.restarted.load(Ordering::Relaxed) => got.looking.clear(),
            TakeByNumber => got.mail.retain(|frame| {
                let head = frame.head().unwrap();
                !up.taken.iter().any(|it| it.mark.n >= head.n)
            }),
            ShortMail if got.mail.len() > 100 => {
                got.mail.truncate(100);
                got.more = false;
            }
            HalfPut => {
                // Only the cut-off request goes to this listener. Hand its
                // unfinished body back to the home as though it were whole.
                let (mut stream, _) = self.cut.as_ref().unwrap().accept().unwrap();
                stream
                    .set_read_timeout(Some(Duration::from_secs(5)))
                    .unwrap();
                let mut bytes = Vec::new();
                stream.read_to_end(&mut bytes).unwrap();
                let start = bytes.windows(4).position(|it| it == b"\r\n\r\n").unwrap() + 4;
                got.mail.push(Frame(bytes[start..].to_vec()));
            }
            NoRefusal => got.not_taken.clear(),
            _ => (),
        }
        Ok(got)
    }

    fn after(
        &self,
        key: &DoorKey,
        place: &PlaceId,
        from: Mark,
        how: &Asking,
    ) -> Result<Frames, CarryError> {
        use Fault::*;
        let _read = (self.fault == LockWhileWaiting).then(|| self.boxes.read().unwrap());
        if matches!(self.fault, SleepThroughChange(_) | SleepThroughSend(_)) && how.wait > 1 {
            let once = Asking { wait: 0, ..*how };
            self.carrier.after(key, place, from, &once)?;
            thread::sleep(Duration::from_secs(how.wait));
            return self.carrier.after(key, place, from, &once);
        }
        let answer = self.carrier.after(key, place, from, how);
        if self.fault == IgnoreClosedExpiry
            && matches!(answer, Err(CarryError::NotOurs))
            && self.marks.lock().unwrap().iter().any(|m| m.place == *place)
        {
            return Ok(Frames::default());
        }
        let mut got = answer?;
        match self.fault {
            TakeDown | ReleaseDown => {
                let marks = self.marks.lock().unwrap();
                got.frames.retain(|frame| {
                    let mark = Mark::from(&frame.head().unwrap());
                    !marks.iter().any(|it| {
                        if self.fault == TakeDown {
                            mark <= it.mark
                        } else {
                            mark == it.mark
                        }
                    })
                });
            }
            AfterByNumber => got.frames.retain(|frame| frame.head().unwrap().n > from.n),
            OneStep if got.frames.len() > 1 => {
                got.frames.truncate(1);
                got.more = true;
            }
            ShortSteps if got.frames.len() > 100 => {
                got.frames.truncate(100);
                got.more = false;
            }
            WakeOne if how.wait > 0 => {
                let first = {
                    let mut marks = self.marks.lock().unwrap();
                    marks.push(MailMark {
                        place: place.clone(),
                        mark: from,
                    });
                    marks.len() == 1
                };
                if !first {
                    thread::sleep(Duration::from_secs(how.wait));
                }
            }
            _ => (),
        }
        Ok(got)
    }

    fn put(&self, key: &DoorKey, place: &PlaceId, frame: &Frame) -> Result<Taken, CarryError> {
        use Fault::*;
        let Some(head) = frame.head() else {
            return self.carrier.put(key, place, frame);
        };
        let mark = Mark::from(&head);
        if self.fault == ReopenAfterStop && self.restarted.load(Ordering::Relaxed) {
            return Ok(Taken::New);
        }
        let mut marks = self.marks.lock().unwrap();
        let named = marks.iter().any(|it| it.place == *place && it.mark == mark);
        match self.fault {
            UndoTaken if named => {
                self.carrier.put(key, place, frame)?;
                return Ok(Taken::New);
            }
            ForgetRelease if named && self.restarted.load(Ordering::Relaxed) => {
                return Ok(Taken::Before);
            }
            ShortNumber
                if marks.iter().any(|it| {
                    it.mark.series == mark.series && it.mark.n as u32 == mark.n as u32
                }) =>
            {
                return Ok(Taken::Before);
            }
            FullBeforeDuplicate if marks.len() == 2 => return Err(CarryError::Full),
            ShortNumber | FullBeforeDuplicate => marks.push(MailMark {
                place: place.clone(),
                mark,
            }),
            _ => (),
        }
        self.carrier.put(key, place, frame)
    }
}

fn try_fault(fault: Fault, name: &str) -> Result<(), Stop> {
    let ours = Ours::with_limits(None, |settings| {
        if fault == Fault::KeepBytes {
            settings.limits.stored = Some(5000);
        }
        if fault == Fault::FullBeforeDuplicate {
            settings.limits.piece = Some(512);
            settings.limits.waiting = Some(1024);
        }
    });
    let mut address = ours.address.clone();
    let cut = (fault == Fault::HalfPut).then(|| {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        address = format!("http://{}", listener.local_addr().unwrap());
        listener
    });
    let broken = Broken {
        carrier: over_http(&ours.address),
        fault,
        marks: Mutex::default(),
        restarted: AtomicBool::new(false),
        boxes: Default::default(),
        cut,
    };
    let again = || {
        broken.restarted.store(true, Ordering::Relaxed);
        Ok(())
    };
    let kit = Kit {
        carrier: &broken,
        home: ours.home.clone(),
        address: Some(address),
        app: None,
        again: Some(&again),
        use_up_the_day: false,
    };
    let check = CHECKS.iter().find(|(it, _)| *it == name).unwrap().1;
    check(&kit)
}

#[test]
fn the_kit_repeats_the_close_after_a_lost_answer() {
    let result = try_fault(
        Fault::LoseOnRetry,
        "a_closed_place_gives_only_its_last_frame",
    );
    assert_eq!(result, Err(Stop::from(CarryError::NotOurs)));
}

#[test]
fn the_kit_checks_both_the_last_frame_and_the_shut_door_after_a_stop() {
    let result = try_fault(
        Fault::ReopenAfterStop,
        "a_closed_box_stays_closed_after_a_hard_stop",
    );
    assert!(
        matches!(result, Err(Stop::Wrong(ref why)) if why.contains("new mail after a stop")),
        "{result:?}"
    );
}

#[test]
fn the_kit_checks_the_expiry_of_a_closed_box() {
    let result = try_fault(
        Fault::IgnoreClosedExpiry,
        "an_unpaired_place_goes_by_itself",
    );
    assert!(
        matches!(result, Err(Stop::Wrong(ref why)) if why.contains("a closed box at its end")),
        "{result:?}"
    );
}

const WAIT: &str = "everybody_who_waits_hears_of_a_frame";
const FIRST: &str = "a_request_that_waits_ends_with_the_first_frame";
const MARK: &str = "a_mark_is_its_series_and_its_number";
const RELEASE: &str = "only_the_named_marks_are_let_go";
const MANY: &str = "many_small_frames_all_come";
const KEEP: &str = "a_place_keeps_its_marks_until_it_is_closed";

#[test]
fn the_kit_notices_each_break_in_the_mail() {
    use Fault::*;
    let mut missed = Vec::new();
    for (fault, name, reason) in [
        (
            HalfPut,
            "half_a_frame_is_never_kept",
            "mail after half a frame",
        ),
        (ReleaseThrough, RELEASE, "mail around a released mark"),
        (ReleaseDown, RELEASE, "steps with the same marks"),
        (TakeDown, RELEASE, "steps with the same marks"),
        (UndoTaken, RELEASE, "released through taken"),
        (TakeByNumber, MARK, "mail of a later series"),
        (AfterByNumber, MARK, "a lower number in a later series"),
        (ShortNumber, MARK, "mail with large marks"),
        (ShortStepNumber, MARK, "steps with large marks"),
        (ShortSeries, MARK, "steps with large marks"),
        (ForgetClose, KEEP, "steps in a place opened again"),
        (
            FullBeforeDuplicate,
            "a_full_place_still_knows_what_it_has",
            "mail that is there already",
        ),
        (ShortSteps, MANY, "more steps"),
        (ShortMail, MANY, "more mail"),
        (
            ForgetRelease,
            IN_MEMORY,
            "mail that was released before the stop",
        ),
    ] {
        let seen = try_fault(fault, name);
        if !matches!(&seen, Err(Stop::Wrong(why)) if why.contains(reason)) {
            missed.push((fault, seen));
        }
    }
    assert!(missed.is_empty(), "{missed:?}");
}

#[test]
#[ignore = "waits for the next turn in each room"]
fn the_next_turn_can_come_before_the_kit_sends_again() {
    let mut missed = vec![];
    let two = "two_doors_of_one_person_share_the_pace_and_the_wait";
    for (fault, name) in [
        (Fault::SlowPace(true), two),
        (Fault::SlowPace(false), two),
        (Fault::SlowWait, two),
        (
            Fault::SlowPace(true),
            "all_rooms_share_one_second_and_each_person_keeps_their_day",
        ),
        (
            Fault::SlowPace(true),
            "a_room_keeps_reading_after_a_large_or_early_look",
        ),
    ] {
        let seen = try_fault(fault, name);
        if !matches!(seen, Err(Stop::NotLookedAt(_))) {
            missed.push((fault, name, seen));
        }
    }
    assert!(missed.is_empty(), "{missed:?}");
}

#[test]
fn the_kit_tries_again_if_the_door_expired_before_the_line_opened() {
    let name = "an_expiring_door_ends_a_sleeping_line";
    assert_eq!(try_fault(Fault::SlowLine, name), Ok(()));
    assert_eq!(
        try_fault(Fault::RefuseLine, name),
        Err(Stop::from(CarryError::NotOurs))
    );
    assert!(matches!(
        try_fault(Fault::KeepLine, name),
        Err(Stop::Wrong(_))
    ));
}

#[test]
#[ignore = "waits for a slow close"]
fn a_slow_reply_to_the_close_is_not_a_slow_reader() {
    let name = "a_closed_place_gives_only_its_last_frame";
    assert_eq!(try_fault(Fault::SlowClose, name), Ok(()));
    let seen = try_fault(Fault::SleepThroughChange(10), name);
    assert!(matches!(seen, Err(Stop::NotLookedAt(_))), "{seen:?}");
}

#[test]
#[ignore = "waits for a slow change to a door"]
fn waiting_ends_after_the_door_changes() {
    let name = "the_doors_as_they_are_now_shut_out_whoever_isnt_among_them";
    assert_eq!(try_fault(Fault::SlowChange(16), name), Ok(()));
    let seen = try_fault(Fault::SleepThroughChange(16), name);
    assert!(matches!(seen, Err(Stop::NotLookedAt(_))), "{seen:?}");
}

#[test]
#[ignore = "waits for the reader to give up before the change"]
fn an_empty_answer_can_come_before_a_late_change() {
    let closed = try_fault(
        Fault::SlowChange(16),
        "a_closed_place_gives_only_its_last_frame",
    );
    let changed = try_fault(
        Fault::SlowChange(26),
        "the_doors_as_they_are_now_shut_out_whoever_isnt_among_them",
    );
    let sent = try_fault(Fault::LateSend, WAIT);
    let all = [closed, changed, sent];
    assert!(
        all.iter()
            .all(|seen| matches!(seen, Err(Stop::NotLookedAt(_)))),
        "{all:?}"
    );
    let seen = try_fault(Fault::LockWhileWaiting, FIRST);
    assert!(
        matches!(&seen, Err(Stop::Wrong(why)) if why.contains("wait")),
        "{seen:?}"
    );
}

#[test]
#[ignore = "waits for a slow exchange and for the end of a wait"]
fn waiting_ends_after_the_send_even_when_the_send_takes_time() {
    assert_eq!(try_fault(Fault::SlowSend, FIRST), Ok(()));
    assert_eq!(try_fault(Fault::LateSend, FIRST), Ok(()));
    assert_eq!(try_fault(Fault::SlowSend, WAIT), Ok(()));
    for (name, seconds) in [(FIRST, 26), (WAIT, 16)] {
        let seen = try_fault(Fault::SleepThroughSend(seconds), name);
        assert!(matches!(seen, Err(Stop::NotLookedAt(_))), "{seen:?}");
    }
    let seen = try_fault(Fault::WakeOne, WAIT);
    assert!(matches!(seen, Err(Stop::Wrong(why)) if why.contains("one of three")));
}

#[test]
fn missing_refusals_are_reported() {
    let seen = try_fault(Fault::NoRefusal, KEEP);
    assert!(matches!(seen, Err(Stop::Wrong(why)) if why.contains("a refused piece")));
}

#[test]
fn a_phone_can_get_just_one_step_at_a_time() {
    for name in [
        MARK,
        RELEASE,
        KEEP,
        MANY,
        "two_puts_of_the_same_number_leave_one",
        "fresh_takes_the_older_ones_away_only_once_its_last_piece_is_there",
        "a_box_takes_no_frame_to_all_and_a_log_no_other",
        "fifty_puts_and_exchanges_at_once_lose_none",
    ] {
        assert_eq!(try_fault(Fault::OneStep, name), Ok(()), "{name}");
    }
}

#[test]
fn the_kit_catches_a_count_at_another_door() {
    let result = try_fault(Fault::LeakCount, "a_line_hears_nothing_from_another_room");
    assert!(matches!(result,Err(Stop::Wrong(why)) if why.contains("counts")));
}

#[test]
fn the_kit_catches_a_slower_refusal_for_a_missing_place() {
    let result = try_fault(
        Fault::SlowMissing,
        "the_first_message_must_fit_every_door_and_origin",
    );
    assert!(matches!(result,Err(Stop::Wrong(why)) if why.contains("time")));
}

#[test]
fn the_kit_checks_the_space_of_a_removed_box() {
    let seen = try_fault(
        Fault::KeepBytes,
        "a_removed_closed_box_gives_back_its_bytes",
    );
    assert!(
        matches!(&seen, Err(Stop::Wrong(why)) if why.contains("space after removal")),
        "{seen:?}"
    );
}

#[test]
fn the_kit_counts_refused_lines_as_strangers() {
    let seen = try_fault(Fault::HideRefusedLines, "a_refusal_gives_no_reason");
    assert!(
        matches!(&seen, Err(Stop::Wrong(why)) if why.contains("strangers")),
        "{seen:?}"
    );
}

#[test]
fn the_kit_refuses_a_hundred_and_one_allowances() {
    let result = try_fault(
        Fault::TooManyAllowances,
        "it_keeps_to_the_limits_that_it_names",
    );
    assert!(
        matches!(result, Err(Stop::Wrong(ref why)) if why.contains("100 allowances")),
        "{result:?}"
    );
}

#[test]
fn the_kit_notices_what_a_quiet_time_forgot() {
    // Each waits 13 seconds, so all at once.
    thread::scope(|scope| {
        for (fault, what) in [
            (Fault::ForgetStrangers, "strangers"),
            (Fault::ForgetCalls, "requests_today"),
            (Fault::ForgetLook, "looking"),
        ] {
            scope.spawn(move || {
                let seen = try_fault(fault, "a_quiet_time_forgets_no_count_and_no_look");
                assert!(
                    matches!(&seen, Err(Stop::Wrong(why)) if why.contains(what)),
                    "{fault:?}: {seen:?}"
                );
            });
        }
    });
}

/// The kit looks at the app through something that answers two wrong calls by itself.
fn with_answers(to_post: &'static str, to_escaped: &'static str) -> Result<(), Stop> {
    use std::io::Write;
    use std::net::{Shutdown, TcpStream};

    let ours = Ours::new();
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let address = format!("http://{}", listener.local_addr().unwrap());
    let behind = ours.address.trim_start_matches("http://").to_owned();
    thread::spawn(move || {
        for stream in listener.incoming() {
            let mut stream = stream.unwrap();
            // The kit sends no body to a file, so all of it is there after the head.
            let mut asked = Vec::new();
            let mut byte = [0];
            while !asked.ends_with(b"\r\n\r\n") && stream.read(&mut byte).unwrap() == 1 {
                asked.push(byte[0]);
            }
            let mut answer = Vec::new();
            let own = match &asked {
                it if it.starts_with(b"POST / ") => to_post,
                it if it.starts_with(b"GET /index%2Ehtml ") => to_escaped,
                _ => "",
            };
            if own.is_empty() {
                let mut on = TcpStream::connect(&behind).unwrap();
                on.write_all(&asked).unwrap();
                on.read_to_end(&mut answer).unwrap();
            } else {
                answer.extend(format!("HTTP/1.1 {own}\r\ncontent-length: 0\r\n\r\n").bytes());
            }
            stream.write_all(&answer).unwrap();
            stream.shutdown(Shutdown::Both).ok();
        }
    });
    let name = "the_app_comes_byte_for_byte_with_the_right_headers";
    ours.try_with(&over_http(&ours.address), &address, name)
}

#[test]
fn a_service_may_answer_wrong_calls_at_files_in_its_own_way() {
    let there = "307 Temporary Redirect\r\nlocation: /index.html";
    assert_eq!(with_answers("405 Method Not Allowed", there), Ok(()));
}

#[test]
fn the_kit_notices_a_wrong_answer_at_a_file() {
    let elsewhere = "307 Temporary Redirect\r\nlocation: https://app.example/";
    for (to_post, to_escaped, what) in [
        ("200 OK", "", "POST / got 200"),
        ("", "200 OK", "GET /index%2Ehtml got 200"),
        ("", elsewhere, "GET /index%2Ehtml got 307"),
    ] {
        let seen = with_answers(to_post, to_escaped);
        assert!(
            matches!(&seen, Err(Stop::Wrong(why)) if why.contains(what)),
            "{seen:?}"
        );
    }
}
