use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::thread;
use std::time::Duration;

use nonlinear_server::{Log, Told};
use nonlinear_wire::InboxKind;
use nonlinear_wire::MacShows;
use serde_json::{Value, json};
use tempfile::TempDir;

use super::{CHANGED, Center, Known, Later, Notices, OFFER, Page, Standing, TOLD};
use crate::note::{Note, OFFERED};
use crate::outside::Outside;
use crate::quit::{Answer, Question};
use crate::words::Card;
use crate::words::words_tests::notice;

/// A Mac that is made up. It does what the real one was seen to do: it takes a notice without
/// an error also when it shows none.
pub struct MadeUp {
    pub says: Mutex<Result<MacShows, String>>,
    /// What the owner says when they are asked.
    answer: Mutex<Result<MacShows, String>>,
    there: Mutex<Vec<Card>>,
    /// What was done with notices, in that order.
    did: Mutex<Vec<String>>,
    /// All that were ever shown.
    shown: Mutex<Vec<Card>>,
    asked: Mutex<u32>,
    refuses: AtomicBool,
    /// It takes a notice, and only says so when nobody waits for it any more.
    is_late: AtomicBool,
    /// It doesn't say what stands there.
    keeps_it_to_itself: AtomicBool,
    /// Done once, when the Mac has its next answer and hasn't given it yet.
    before_it_says: Mutex<Option<Work>>,
    /// It takes a notice, and shows it only when the test says so.
    is_slow: AtomicBool,
    pending: Mutex<Vec<Card>>,
}

impl Center for MadeUp {
    fn says(&self) -> Result<MacShows, String> {
        let says = self.says.lock().unwrap().clone();
        let before = self.before_it_says.lock().unwrap().take();
        if let Some(before) = before {
            before();
        }
        says
    }
    fn ask(&self) -> Result<(), String> {
        *self.asked.lock().unwrap() += 1;
        let answer = self.answer.lock().unwrap().clone()?;
        *self.says.lock().unwrap() = Ok(answer);
        Ok(())
    }
    fn show(&self, card: &Card) -> Result<(), String> {
        if self.refuses.load(Ordering::SeqCst) {
            return Err("no".into());
        }
        self.shown.lock().unwrap().push(card.clone());
        self.did.lock().unwrap().push(format!("show {}", card.name));
        if self.is_slow.load(Ordering::SeqCst) {
            self.pending.lock().unwrap().push(card.clone());
            return Ok(());
        }
        let mut there = self.there.lock().unwrap();
        there.retain(|one| one.name != card.name);
        there.push(card.clone());
        if self.is_late.load(Ordering::SeqCst) {
            return Err("too late".into());
        }
        Ok(())
    }
    fn there(&self) -> Result<Vec<Standing>, String> {
        if self.keeps_it_to_itself.load(Ordering::SeqCst) {
            return Err("it hangs".into());
        }
        let there = self.there.lock().unwrap();
        let standing = |card: &Card| Standing {
            name: card.name.clone(),
            lines: card.lines.clone(),
        };
        Ok(there.iter().map(standing).collect())
    }
    fn take_away(&self, names: &[String]) {
        self.did
            .lock()
            .unwrap()
            .push(format!("take {}", names.join(" ")));
        let mut there = self.there.lock().unwrap();
        there.retain(|card| !names.contains(&card.name));
        let mut pending = self.pending.lock().unwrap();
        pending.retain(|card| !names.contains(&card.name));
    }
}

/// Our windows, made up too.
#[derive(Default)]
struct Windows {
    in_front: AtomicBool,
    /// The page doesn't know the events.
    is_deaf: AtomicBool,
    /// Done once, before the page in front hears the next event.
    before_it_hears: Mutex<Option<Work>>,
    heard: Mutex<Vec<(String, Value)>>,
}

impl Page for Windows {
    fn is_in_front(&self) -> bool {
        self.in_front.load(Ordering::SeqCst)
    }
    fn tell_the_front(&self, event: &str, detail: &Value) -> bool {
        let before = self.before_it_hears.lock().unwrap().take();
        if let Some(before) = before {
            before();
        }
        let takes = self.is_in_front() && !self.is_deaf.load(Ordering::SeqCst);
        if takes {
            self.tell_all(event, detail);
        }
        takes
    }
    fn tell_all(&self, event: &str, detail: &Value) {
        let mut heard = self.heard.lock().unwrap();
        heard.push((event.into(), detail.clone()));
    }
}

/// Nothing outside of the app is needed here but the Mac's settings.
#[derive(Default)]
pub struct Settings(pub Mutex<u32>);

impl Outside for Settings {
    fn open_link(&self, _: &str) -> Result<(), String> {
        unreachable!()
    }
    fn open_file(&self, _: &Path) -> Result<(), String> {
        unreachable!()
    }
    fn show_in_finder(&self, _: &Path) -> Result<(), String> {
        unreachable!()
    }
    fn show_inside(&self, _: &Path) -> Result<(), String> {
        unreachable!()
    }
    fn to_the_trash(&self, _: &Path) -> Result<(), String> {
        unreachable!()
    }
    fn open_notice_settings(&self) -> Result<(), String> {
        *self.0.lock().unwrap() += 1;
        Ok(())
    }
    fn run_in_terminal(&self, _: &Path) -> Result<(), String> {
        unreachable!()
    }
    fn choose_folder(&self, _: &str) -> Option<PathBuf> {
        unreachable!()
    }
    fn choose_file(&self, _: &str) -> Option<PathBuf> {
        unreachable!()
    }
    fn choose_place(&self, _: &str) -> Option<PathBuf> {
        unreachable!()
    }
    fn at_login(&self, _: Option<bool>) -> Result<bool, String> {
        unreachable!()
    }
    fn ask(&self, _: &Question) -> Option<Answer> {
        unreachable!()
    }
}

type Work = Box<dyn FnOnce() + Send>;

pub struct Bench {
    dir: TempDir,
    pub mac: Arc<MadeUp>,
    windows: Arc<Windows>,
    pub settings: Arc<Settings>,
    /// What comes later, and after how long.
    later: Arc<Mutex<Vec<(Duration, Work)>>>,
    /// How long ago somebody used a key or the mouse.
    last_input: Arc<Mutex<Duration>>,
    /// The lines of the log.
    said: Arc<Mutex<Vec<String>>>,
    pub notices: Arc<Notices>,
}

/// On this Mac notices are allowed, and another program is in front.
pub fn bench() -> Bench {
    let mac = Arc::new(MadeUp {
        says: Mutex::new(Ok(MacShows::Allowed)),
        answer: Mutex::new(Ok(MacShows::Allowed)),
        there: Mutex::default(),
        did: Mutex::default(),
        shown: Mutex::default(),
        asked: Mutex::default(),
        refuses: AtomicBool::new(false),
        is_late: AtomicBool::new(false),
        is_slow: AtomicBool::new(false),
        pending: Mutex::default(),
        keeps_it_to_itself: AtomicBool::new(false),
        before_it_says: Mutex::default(),
    });
    on(mac, "one")
}

/// Another copy of the app on this Mac, with a data folder of its own.
fn on(mac: Arc<MadeUp>, sign: &str) -> Bench {
    let dir = TempDir::new().unwrap();
    let (windows, settings) = (Arc::<Windows>::default(), Arc::<Settings>::default());
    let later = Arc::<Mutex<Vec<(Duration, Work)>>>::default();
    let queue = Arc::clone(&later);
    let said = Arc::<Mutex<Vec<String>>>::default();
    let log = Arc::clone(&said);
    let last_input = Arc::<Mutex<Duration>>::default();
    let input = Arc::clone(&last_input);
    let come_later: Later = Box::new(move |after, work| queue.lock().unwrap().push((after, work)));
    let notices = Arc::new(Notices {
        center: Arc::clone(&mac) as _,
        page: Arc::clone(&windows) as _,
        outside: Arc::clone(&settings) as _,
        later: come_later,
        last_input: Box::new(move || *input.lock().unwrap()),
        offered: Note::in_the_settings(Some(dir.path().join("settings")), OFFERED),
        log: Log::new(move |line| log.lock().unwrap().push(line.to_owned())),
        sign: sign.into(),
        above: None,
        coming: Mutex::default(),
        known: Mutex::new(Known::default()),
        looking: Mutex::default(),
    });
    Bench {
        dir,
        mac,
        windows,
        settings,
        later,
        last_input,
        said,
        notices,
    }
}

impl Bench {
    fn tell(&self, line: i64, kind: InboxKind) -> Told {
        self.notices.tell(&notice(line, kind)).unwrap()
    }

    /// The next thing that waits for its time comes now. Gives back how long it would have been.
    fn time_goes_by(&self) -> Duration {
        let (after, work) = self.later.lock().unwrap().remove(0);
        work();
        after
    }

    fn nothing_waits(&self) -> bool {
        self.later.lock().unwrap().is_empty()
    }

    fn there(&self) -> Vec<String> {
        let there = self.mac.there.lock().unwrap();
        there.iter().map(|card| card.title.clone()).collect()
    }

    fn how_often_shown(&self) -> usize {
        self.mac.shown.lock().unwrap().len()
    }

    fn mac_says(&self, says: MacShows) {
        *self.mac.says.lock().unwrap() = Ok(says);
    }

    fn in_front(&self, is: bool) {
        self.windows.in_front.store(is, Ordering::SeqCst);
    }

    /// What the page has heard since this was asked last.
    fn heard(&self) -> Vec<(String, Value)> {
        std::mem::take(&mut *self.windows.heard.lock().unwrap())
    }
}

fn changed(to: &str) -> [(String, Value); 1] {
    [(CHANGED.to_owned(), json!(to))]
}

const HALF_A_MINUTE: Duration = Duration::from_secs(30);

#[test]
fn only_notices_that_share_a_page_become_one() {
    let b = bench();
    let (shown, mut heard) = tokio::sync::mpsc::unbounded_channel();
    b.notices.when_shown_together(shown);
    assert_eq!(b.tell(1, InboxKind::Asked), Told::Shown);
    assert_eq!(b.there(), ["agent-a has a question for you"]);
    assert_eq!(b.tell(2, InboxKind::Stuck), Told::Shown);
    assert_eq!(b.tell(3, InboxKind::Stuck), Told::WithOthers);
    assert_eq!(
        b.there(),
        ["agent-a has a question for you", "agent-a is stuck"]
    );
    assert_eq!(b.notices.there(), [1, 2, 3]);
    assert!(heard.is_empty());
    assert_eq!(b.time_goes_by(), HALF_A_MINUTE);
    b.time_goes_by();
    assert_eq!(heard.try_recv().unwrap(), [3]);
    assert_eq!(
        b.there(),
        [
            "agent-a has a question for you",
            "2 items need your attention"
        ]
    );
    assert_eq!(b.notices.there(), [1, 2, 3]);
    assert_eq!(b.how_often_shown(), 3);
}

#[test]
fn one_after_the_time_is_one_of_its_own() {
    let b = bench();
    b.tell(1, InboxKind::Asked);
    assert_eq!(b.time_goes_by(), HALF_A_MINUTE);
    assert!(b.nothing_waits());
    assert_eq!(b.tell(2, InboxKind::Stuck), Told::Shown);
    assert_eq!(
        b.there(),
        ["agent-a has a question for you", "agent-a is stuck"]
    );
}

/// Many of them would else be one banner after the other.
#[test]
fn as_long_as_more_come_there_is_one_for_all_of_them() {
    let b = bench();
    b.tell(1, InboxKind::Asked);
    b.tell(2, InboxKind::Asked);
    b.time_goes_by();
    assert_eq!(b.tell(3, InboxKind::Asked), Told::WithOthers);
    b.time_goes_by();
    assert_eq!(b.there(), ["3 items need your attention"]);
    b.time_goes_by();
    assert!(b.nothing_waits());
    assert_eq!(b.how_often_shown(), 3);
}

/// Else a busy crew would alert somebody who sleeps every 30 seconds, all night.
#[test]
fn as_long_as_nobody_looks_the_next_one_takes_longer() {
    let b = bench();
    let minutes = |many: u64| Duration::from_secs(60 * many);
    let mut line = 0;
    let mut tell = || {
        line += 1;
        b.tell(line, InboxKind::Asked)
    };
    tell();
    for wait in [HALF_A_MINUTE, minutes(2), minutes(10), minutes(10)] {
        assert_eq!(tell(), Told::WithOthers);
        assert_eq!(b.time_goes_by(), wait);
    }
    assert_eq!(b.there(), ["5 items need your attention"]);
    // A quiet time doesn't change that.
    assert_eq!(b.time_goes_by(), minutes(10));
    assert_eq!(tell(), Told::Shown);
    tell();

    // The owner clicks one, or comes to the window. What waits comes soon then, and the ten
    // minutes don't count any more.
    for there in [true, false] {
        if there {
            b.notices.was_clicked();
        } else {
            b.notices.came_to_the_front();
        }
        assert_eq!(b.time_goes_by(), minutes(10));
        let shown = b.how_often_shown();
        assert_eq!(b.time_goes_by(), HALF_A_MINUTE);
        assert_eq!(b.how_often_shown(), shown + 1);
        // Twice in a row makes nothing longer or shorter.
        tell();
        assert_eq!(b.time_goes_by(), minutes(2));
        tell();
    }
    assert_eq!(b.later.lock().unwrap().len(), 1);
}

#[test]
fn a_wait_that_is_short_already_doesnt_begin_anew() {
    let b = bench();
    b.tell(1, InboxKind::Asked);
    b.tell(2, InboxKind::Asked);
    b.notices.came_to_the_front();
    b.notices.was_clicked();
    assert_eq!(b.later.lock().unwrap().len(), 1);
    assert_eq!(b.time_goes_by(), HALF_A_MINUTE);
    assert_eq!(b.there(), ["2 items need your attention"]);
}

/// The Inbox puts the same thing about the same issue into one line.
#[test]
fn a_line_that_comes_again_counts_once() {
    let b = bench();
    b.tell(1, InboxKind::Asked);
    b.tell(2, InboxKind::Asked);
    b.tell(2, InboxKind::Asked);
    b.tell(1, InboxKind::Asked);
    b.time_goes_by();
    assert_eq!(b.there(), ["2 items need your attention"]);
    b.tell(2, InboxKind::Asked);
    b.time_goes_by();
    assert_eq!(b.there(), ["2 items need your attention"]);
}

#[test]
fn what_the_owner_has_clicked_isnt_counted_again() {
    let b = bench();
    b.tell(1, InboxKind::Finished);
    b.tell(2, InboxKind::Stuck);
    b.mac.there.lock().unwrap().clear();
    b.time_goes_by();
    assert_eq!(b.there(), ["agent-a is stuck"]);
}

/// The Mac takes it without an error, and nobody ever sees it.
#[test]
fn nothing_is_shown_while_the_mac_shows_none() {
    for (says, told) in [
        (MacShows::Unasked, Told::Unasked),
        (MacShows::Off, Told::Off),
        (MacShows::Unable, Told::Unable),
    ] {
        let b = bench();
        b.mac_says(says);
        assert_eq!(b.tell(1, InboxKind::Asked), told);
        assert_eq!((b.how_often_shown(), b.nothing_waits()), (0, true));
        assert_eq!(*b.mac.asked.lock().unwrap(), 0);
    }
    // Turned off while some wait to become one.
    let b = bench();
    b.tell(1, InboxKind::Asked);
    b.tell(2, InboxKind::Asked);
    b.mac_says(MacShows::Off);
    b.time_goes_by();
    assert_eq!(b.how_often_shown(), 1);
    assert!(b.nothing_waits());
}

#[test]
fn what_goes_wrong_is_said_and_the_next_one_comes() {
    let b = bench();
    b.mac.refuses.store(true, Ordering::SeqCst);
    let one = notice(1, InboxKind::Asked);
    assert_eq!(b.notices.tell(&one), Err("no".into()));
    b.mac.refuses.store(false, Ordering::SeqCst);
    assert_eq!(b.tell(2, InboxKind::Asked), Told::Shown);
    *b.mac.says.lock().unwrap() = Err("gone".into());
    assert_eq!(b.notices.tell(&one), Err("gone".into()));
}

#[test]
fn while_the_window_is_in_front_the_page_says_it() {
    let b = bench();
    b.in_front(true);
    assert_eq!(b.tell(7, InboxKind::Stuck), Told::InThePage);
    let words = json!({
        "title": "agent-a is stuck", "text": "TST-7, The issue 7", "address": "/issue/TST-7",
    });
    assert_eq!(b.heard(), [(TOLD.to_owned(), words)]);
    assert_eq!(b.how_often_shown(), 0);
    // The owner comes to the window before several became one.
    b.in_front(false);
    b.tell(1, InboxKind::Asked);
    b.tell(2, InboxKind::Asked);
    b.tell(3, InboxKind::Asked);
    b.in_front(true);
    b.time_goes_by();
    let heard = b.heard();
    assert_eq!(heard.len(), 1, "{heard:?}");
    assert_eq!(heard[0].1["title"], "2 items need your attention");
    assert_eq!(b.how_often_shown(), 1);
}

#[test]
fn what_is_over_goes_away_from_the_mac() {
    let b = bench();
    b.tell(1, InboxKind::Asked);
    b.time_goes_by();
    b.tell(2, InboxKind::Asked);
    b.tell(3, InboxKind::Asked);
    b.tell(4, InboxKind::Asked);
    b.notices.over(&[1, 4]);
    // One that hasn't come yet never does.
    assert_eq!(b.notices.there(), [2, 3]);
    b.time_goes_by();
    assert_eq!(b.there(), ["2 items need your attention"]);
    // One for several stays as long as one of them counts.
    b.notices.over(&[1, 2, 4]);
    assert_eq!(b.there().len(), 1);
    b.notices.over(&[2, 3]);
    assert!(b.there().is_empty());
}

#[test]
fn what_is_over_isnt_counted_in_the_next_one() {
    let b = bench();
    b.tell(1, InboxKind::Asked);
    b.tell(2, InboxKind::Asked);
    b.time_goes_by();
    b.notices.over(&[1]);
    b.tell(3, InboxKind::Asked);
    b.time_goes_by();
    assert_eq!(b.there(), ["2 items need your attention"]);
    assert_eq!(b.notices.there(), [2, 3]);
}

/// Another start of the app has shown it, and only the Mac knows its lines.
#[test]
fn one_from_an_earlier_start_goes_away_too() {
    let b = bench();
    let old = |lines: &[i64]| {
        let all = lines.iter().map(|&line| notice(line, InboxKind::Asked));
        Card::of(&all.collect::<Vec<_>>(), "one", None)
    };
    let mut other = old(&[9]);
    // One that was made by somebody who kept no lines.
    (other.name, other.lines) = ("something else".into(), Vec::new());
    *b.mac.there.lock().unwrap() = vec![old(&[1, 2]), old(&[3]), other];
    assert_eq!(b.notices.there(), [1, 2, 3]);
    b.notices.over(&[1, 2]);
    assert_eq!(b.notices.there(), [3]);
    b.notices.over(&[3]);
    assert_eq!(b.mac.there.lock().unwrap().len(), 1);
}

#[test]
fn the_mac_asks_only_when_the_owner_wants_it_to() {
    let b = bench();
    b.mac_says(MacShows::Unasked);
    assert_eq!(b.notices.look(), Ok(MacShows::Unasked));
    assert_eq!(b.notices.ask(), Ok(MacShows::Allowed));
    assert_eq!(b.heard(), changed("allowed"));
    assert!(b.nothing_waits());
    // The Mac asks once ever.
    for says in [MacShows::Allowed, MacShows::Off, MacShows::Unable] {
        b.mac_says(says);
        assert_eq!(b.notices.ask(), Ok(says));
    }
    assert_eq!(*b.mac.asked.lock().unwrap(), 1);
}

/// A click on the question itself is a no, and opens the settings, where the switch is.
#[test]
fn after_a_no_it_is_looked_at_again_for_two_minutes() {
    let b = bench();
    b.mac_says(MacShows::Unasked);
    *b.mac.answer.lock().unwrap() = Ok(MacShows::Off);
    assert_eq!(b.notices.ask(), Ok(MacShows::Off));
    assert_eq!(b.heard(), changed("off"));
    for _ in 0..10 {
        b.time_goes_by();
    }
    assert_eq!(b.heard(), []);
    b.mac_says(MacShows::Allowed);
    b.time_goes_by();
    assert_eq!(b.heard(), changed("allowed"));
    assert!(b.nothing_waits());

    // Without a yes it ends. With the button for the settings it begins anew, and only once.
    b.mac_says(MacShows::Off);
    b.notices.open_settings().unwrap();
    b.time_goes_by();
    b.notices.open_settings().unwrap();
    assert_eq!(*b.settings.0.lock().unwrap(), 2);
    let (mut long, mut times) = (Duration::ZERO, 0);
    while !b.nothing_waits() {
        long += b.time_goes_by();
        times += 1;
    }
    // One of them is the first round, which finds out that it doesn't count any more.
    assert_eq!((times, long), (41, Duration::from_secs(123)));
}

#[test]
fn a_question_that_the_mac_cant_ask_is_an_error() {
    let b = bench();
    b.mac_says(MacShows::Unasked);
    *b.mac.answer.lock().unwrap() = Err("not for this one".into());
    assert_eq!(b.notices.ask(), Err("not for this one".into()));
    assert!(b.nothing_waits());
}

#[test]
fn a_window_that_comes_to_the_front_looks_again() {
    let b = bench();
    b.mac_says(MacShows::Off);
    b.notices.came_to_the_front();
    assert_eq!(b.heard(), []);
    b.mac_says(MacShows::Allowed);
    b.notices.came_to_the_front();
    assert_eq!(b.heard(), changed("allowed"));
    b.notices.came_to_the_front();
    assert_eq!(b.heard(), []);
}

#[test]
fn the_offer_comes_once_and_only_after_something_was_missed() {
    let b = bench();
    b.mac_says(MacShows::Unasked);
    b.in_front(true);
    b.notices.came_to_the_front();
    // What the owner saw in the window wasn't missed.
    b.tell(1, InboxKind::Asked);
    b.notices.came_to_the_front();
    assert!(b.heard().iter().all(|(event, _)| event != OFFER));

    b.in_front(false);
    b.tell(2, InboxKind::Stuck);
    b.tell(3, InboxKind::Asked);
    b.in_front(true);
    // A page that doesn't know the event, or isn't there yet.
    b.windows.is_deaf.store(true, Ordering::SeqCst);
    b.notices.came_to_the_front();
    b.windows.is_deaf.store(false, Ordering::SeqCst);
    b.notices.came_to_the_front();
    let missed = json!({ "what": "stuck", "by": "agent-a", "at": 1_002 });
    assert_eq!(b.heard(), [(OFFER.to_owned(), missed)]);

    // "Not now". That holds for later starts too.
    b.in_front(false);
    b.tell(4, InboxKind::Asked);
    b.in_front(true);
    b.notices.came_to_the_front();
    assert_eq!(b.heard(), []);
    let folder = b.dir.path().join("settings");
    assert!(Note::in_the_settings(Some(folder), OFFERED).says_so());
    assert_eq!(*b.mac.asked.lock().unwrap(), 0);
}

#[test]
fn nobody_is_offered_what_the_mac_does_already() {
    let b = bench();
    b.mac_says(MacShows::Unasked);
    b.tell(1, InboxKind::Asked);
    b.in_front(true);
    b.mac_says(MacShows::Allowed);
    b.notices.came_to_the_front();
    assert_eq!(b.heard(), changed("allowed"));
}

/// It may only just have been loaded, or hang. Each thing is told once, so somebody has to say it.
#[test]
fn what_the_page_doesnt_take_the_mac_shows() {
    let b = bench();
    b.in_front(true);
    b.windows.is_deaf.store(true, Ordering::SeqCst);
    assert_eq!(b.tell(1, InboxKind::Stuck), Told::Shown);
    assert_eq!(b.there(), ["agent-a is stuck"]);
    // The same for those that were to become one.
    assert_eq!(b.tell(2, InboxKind::Stuck), Told::WithOthers);
    b.time_goes_by();
    assert_eq!(b.there(), ["2 items need your attention"]);
}

/// It doesn't answer in time, or it refuses the notice.
#[test]
fn what_waits_is_kept_when_the_mac_doesnt_answer() {
    for refuses in [false, true] {
        let b = bench();
        let hangs = |hangs: bool| {
            if refuses {
                b.mac.refuses.store(hangs, Ordering::SeqCst);
            } else {
                let says = if hangs {
                    Err("it hangs".into())
                } else {
                    Ok(MacShows::Allowed)
                };
                *b.mac.says.lock().unwrap() = says;
            }
        };
        b.tell(1, InboxKind::Asked);
        b.tell(2, InboxKind::Asked);
        hangs(true);
        for _ in 0..3 {
            assert_eq!(b.time_goes_by(), HALF_A_MINUTE);
        }
        assert_eq!(b.how_often_shown(), 1);
        assert_eq!(b.notices.there(), [1, 2]);
        // Once is enough.
        assert_eq!(b.said.lock().unwrap().len(), 1);
        // What comes meanwhile waits with it.
        hangs(false);
        assert_eq!(b.tell(3, InboxKind::Asked), Told::WithOthers);
        b.time_goes_by();
        assert_eq!(b.there(), ["3 items need your attention"]);
    }
}

/// Else the same thing would alert again and again, and stand there twice.
#[test]
fn what_the_mac_took_and_said_so_too_late_counts_as_shown() {
    let b = bench();
    b.mac.is_late.store(true, Ordering::SeqCst);
    assert_eq!(b.tell(1, InboxKind::Asked), Told::Shown);
    assert_eq!(b.tell(2, InboxKind::Asked), Told::WithOthers);
    b.time_goes_by();
    assert_eq!(b.there(), ["2 items need your attention"]);
    b.time_goes_by();
    assert_eq!((b.how_often_shown(), b.nothing_waits()), (2, true));
    assert!(b.said.lock().unwrap().is_empty());
}

#[test]
fn what_the_page_took_doesnt_come_again() {
    let b = bench();
    b.tell(1, InboxKind::Asked);
    b.tell(2, InboxKind::Asked);
    b.in_front(true);
    assert_eq!(b.tell(2, InboxKind::Asked), Told::InThePage);
    b.time_goes_by();
    let heard = b.heard();
    assert_eq!(
        heard.iter().filter(|(name, _)| name == TOLD).count(),
        1,
        "{heard:?}"
    );
    assert_eq!(b.how_often_shown(), 1);
}

/// A timer may still be on its way while the app ends. The log has said that these never come.
#[test]
fn what_waited_at_the_end_never_comes_after_all() {
    let b = bench();
    b.tell(1, InboxKind::Asked);
    b.tell(2, InboxKind::Asked);
    b.notices.the_app_ends();
    let said = b.said.lock().unwrap().clone();
    assert!(said[0].contains("so 1 thing stands only"), "{said:?}");
    b.time_goes_by();
    assert_eq!(b.how_often_shown(), 1);
}

/// The Mac takes a notice a moment before the notice stands there.
#[test]
fn what_is_over_before_it_stands_there_is_taken_away_too() {
    let b = bench();
    b.mac.is_slow.store(true, Ordering::SeqCst);
    b.tell(1, InboxKind::Asked);
    b.notices.over(&[1]);
    let pending = std::mem::take(&mut *b.mac.pending.lock().unwrap());
    b.mac.there.lock().unwrap().extend(pending);
    assert!(b.there().is_empty(), "{:?}", b.there());
}

#[test]
fn what_waited_when_notices_were_turned_off_is_in_the_log() {
    let b = bench();
    b.tell(1, InboxKind::Asked);
    b.tell(2, InboxKind::Asked);
    b.tell(3, InboxKind::Asked);
    b.mac_says(MacShows::Off);
    b.time_goes_by();
    let said = b.said.lock().unwrap().clone();
    let line = "notices were turned off meanwhile, so 2 things stand only in Nonlinear itself";
    assert_eq!(said.len(), 1, "{said:?}");
    assert!(said[0].ends_with(line), "{said:?}");
}

#[test]
fn it_isnt_tried_for_ever() {
    let b = bench();
    b.tell(1, InboxKind::Asked);
    b.tell(2, InboxKind::Asked);
    b.tell(3, InboxKind::Asked);
    *b.mac.says.lock().unwrap() = Err("it hangs".into());
    for _ in 0..10 {
        b.time_goes_by();
    }
    assert!(b.nothing_waits());
    let said = b.said.lock().unwrap().clone();
    assert_eq!(said.len(), 2, "{said:?}");
    assert!(said[1].contains("it hangs"), "{said:?}");
    assert!(said[1].contains("2 things"), "{said:?}");
    b.mac_says(MacShows::Allowed);
    assert_eq!(b.tell(4, InboxKind::Asked), Told::Shown);
}

/// They never come on the Mac then, and a later start doesn't know of them.
#[test]
fn at_the_end_the_log_says_how_many_still_waited() {
    let b = bench();
    let said = || std::mem::take(&mut *b.said.lock().unwrap());
    b.notices.the_app_ends();
    b.tell(1, InboxKind::Asked);
    b.notices.the_app_ends();
    assert!(said().is_empty());
    for (line, stand) in [(2, "1 thing stands"), (3, "1 thing stands")] {
        b.tell(line, InboxKind::Asked);
        b.notices.the_app_ends();
        let said = said();
        assert_eq!(said.len(), 1, "{said:?}");
        assert!(said[0].contains(stand), "{said:?}");
    }
    // Once the Mac shows them they don't wait any more.
    b.time_goes_by();
    b.notices.the_app_ends();
    assert!(said().is_empty());
    // Nobody waits here for a Mac that doesn't answer, so how many there are isn't known.
    let asked = b.notices.coming();
    b.notices.the_app_ends();
    drop(asked);
    assert!(said()[0].contains("isn't known"));
}

/// It is looked at from two sides just when the owner comes back from the Mac's settings.
#[test]
fn an_old_answer_of_the_mac_never_comes_last() {
    let b = bench();
    b.mac_says(MacShows::Unasked);
    b.notices.look().unwrap();
    b.mac_says(MacShows::Off);
    let ((say, said), (go, wait)) = (mpsc::channel(), mpsc::channel::<()>());
    *b.mac.before_it_says.lock().unwrap() = Some(Box::new(move || {
        say.send(()).unwrap();
        wait.recv().unwrap();
    }));
    let look = || {
        let (notices, (over, is_over)) = (Arc::clone(&b.notices), mpsc::channel());
        thread::spawn(move || over.send(notices.look()).unwrap());
        is_over
    };
    let first = look();
    said.recv().unwrap();
    b.mac_says(MacShows::Allowed);
    let second = look();
    // Without an order it is over by now, and with one it waits.
    let early = second.recv_timeout(Duration::from_millis(300));
    go.send(()).unwrap();
    first.recv().unwrap().unwrap();
    early.or_else(|_| second.recv()).unwrap().unwrap();
    let last = b.heard().pop().unwrap();
    assert_eq!(last.1, "allowed");
}

#[test]
fn two_windows_that_come_to_the_front_together_offer_it_once() {
    let b = bench();
    b.mac_says(MacShows::Unasked);
    b.tell(1, InboxKind::Stuck);
    b.in_front(true);
    let notices = Arc::clone(&b.notices);
    let the_other = move || notices.came_to_the_front();
    *b.windows.before_it_hears.lock().unwrap() = Some(Box::new(the_other));
    b.notices.came_to_the_front();
    let heard = b.heard();
    assert_eq!(heard.len(), 1, "{heard:?}");
}

/// The Mac puts both into one list, because it is the same app for it. Their lines have the same
/// numbers.
#[test]
fn two_copies_of_the_app_leave_each_others_notices_alone() {
    let one = bench();
    let other = on(Arc::clone(&one.mac), "one-more");
    one.tell(4, InboxKind::Asked);
    other.tell(4, InboxKind::Stuck);
    other.tell(5, InboxKind::Stuck);
    assert_eq!(one.there().len(), 2);
    assert_eq!(one.notices.there(), [4]);
    other.time_goes_by();
    one.notices.over(&[4, 5]);
    assert_eq!(one.there(), ["2 items need your attention"]);
    assert_eq!(other.notices.there(), [4, 5]);
    other.notices.over(&[4, 5]);
    assert!(one.there().is_empty());
}

/// Then what this start has shown itself counts as there, and none stays beside the new one.
#[test]
fn a_list_that_the_mac_doesnt_give_leaves_nothing_behind() {
    let b = bench();
    b.tell(1, InboxKind::Asked);
    b.tell(2, InboxKind::Asked);
    b.time_goes_by();
    b.tell(3, InboxKind::Asked);
    b.notices.over(&[1]);
    b.mac.keeps_it_to_itself.store(true, Ordering::SeqCst);
    b.time_goes_by();
    assert_eq!(b.there(), ["2 items need your attention"]);
    assert!(b.said.lock().unwrap()[0].contains("it hangs"));
    assert_eq!(b.notices.there(), [2, 3]);
    b.notices.over(&[2, 3]);
    assert!(b.there().is_empty());
}

/// It would alert anew, and say nothing new.
#[test]
fn a_line_that_comes_again_right_away_isnt_shown_again() {
    let b = bench();
    b.tell(1, InboxKind::Asked);
    assert_eq!(b.tell(1, InboxKind::Asked), Told::Shown);
    b.time_goes_by();
    assert_eq!((b.how_often_shown(), b.nothing_waits()), (1, true));
    // Later it is something new, and so it is once the owner has clicked the first one.
    b.tell(1, InboxKind::Asked);
    assert_eq!(b.how_often_shown(), 2);
    b.mac.there.lock().unwrap().clear();
    assert_eq!(b.tell(1, InboxKind::Asked), Told::WithOthers);
    b.time_goes_by();
    assert_eq!(b.there(), ["agent-a has a question for you"]);
}

/// The screen is locked, or it is night, and our window was in front.
#[test]
fn a_window_in_front_of_nobody_doesnt_count() {
    let b = bench();
    b.in_front(true);
    let away = |seconds| *b.last_input.lock().unwrap() = Duration::from_secs(seconds);
    away(119);
    assert_eq!(b.tell(1, InboxKind::Asked), Told::InThePage);
    away(120);
    assert_eq!(b.tell(2, InboxKind::Asked), Told::Shown);
    assert_eq!(b.tell(3, InboxKind::Asked), Told::WithOthers);
    b.time_goes_by();
    assert_eq!(b.there(), ["2 items need your attention"]);
    b.time_goes_by();
    // Whoever is told in the page is there again, so what comes later doesn't wait for long.
    away(0);
    assert_eq!(b.tell(4, InboxKind::Asked), Told::InThePage);
    b.in_front(false);
    b.tell(5, InboxKind::Asked);
    b.tell(6, InboxKind::Asked);
    assert_eq!(b.time_goes_by(), HALF_A_MINUTE);
}

/// There is never none of them, and nobody waits for the second one.
#[test]
fn the_old_one_goes_when_the_new_one_is_there() {
    let b = bench();
    b.tell(1, InboxKind::Asked);
    b.tell(2, InboxKind::Asked);
    b.time_goes_by();
    b.notices.over(&[1]);
    b.tell(3, InboxKind::Asked);
    b.time_goes_by();
    let name = |lines: &[i64]| {
        let all = lines.iter().map(|&line| notice(line, InboxKind::Asked));
        Card::of(&all.collect::<Vec<_>>(), "one", None).name
    };
    let (first, both, last) = (name(&[1]), name(&[1, 2]), name(&[2, 3]));
    assert!(b.notices.is_ours(&both), "{both}");
    let did = b.mac.did.lock().unwrap().clone();
    assert_eq!(
        did,
        [
            format!("show {first}"),
            format!("show {both}"),
            format!("take {first}"),
            format!("show {last}"),
            format!("take {both}"),
        ]
    );
}

/// Preferences has a button for it. Whoever has pressed that has been asked.
#[test]
fn a_yes_from_preferences_needs_no_offer_any_more() {
    let b = bench();
    b.mac_says(MacShows::Unasked);
    // The owner looks away from the Mac's question, and it is still open.
    *b.mac.answer.lock().unwrap() = Ok(MacShows::Unasked);
    b.notices.ask().unwrap();
    b.tell(1, InboxKind::Stuck);
    b.in_front(true);
    b.notices.came_to_the_front();
    assert_eq!(b.heard(), []);
    let folder = b.dir.path().join("settings");
    assert!(Note::in_the_settings(Some(folder), OFFERED).says_so());
}

/// The page puts it into a sentence.
#[test]
fn the_name_in_the_offer_is_clean_too() {
    let b = bench();
    b.mac_says(MacShows::Unasked);
    let mut one = notice(1, InboxKind::Stuck);
    one.by = Some(format!("a\u{202e}\n{}", "b".repeat(100)));
    b.notices.tell(&one).unwrap();
    b.in_front(true);
    b.notices.came_to_the_front();
    let by = b.heard().pop().unwrap().1["by"].clone();
    assert_eq!(by, format!("a {}…", "b".repeat(37)));
}

/// The Mac has a new one take the place of one with the same name.
#[test]
fn a_line_that_comes_again_much_later_takes_nothing_else_away() {
    let b = bench();
    b.tell(1, InboxKind::Asked);
    b.tell(2, InboxKind::Asked);
    b.time_goes_by();
    b.time_goes_by();
    assert!(b.nothing_waits());
    b.tell(1, InboxKind::Asked);
    assert_eq!(b.notices.there(), [1, 2]);
    assert_eq!(b.there().len(), 2);
    // The same one alone does.
    b.time_goes_by();
    b.tell(1, InboxKind::Asked);
    assert_eq!(b.there().len(), 2);
}
