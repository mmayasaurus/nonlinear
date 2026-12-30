//! The Mac's Keychain, with a stand-in for the Mac itself. Only the last test asks the real one,
//! and only for whoever builds it for that.

use std::env;
use std::process::Command;
use std::sync::mpsc::Sender;
use std::thread::JoinHandle;

use tempfile::TempDir;

use super::*;

const WORD: &str = "0123456789abcdef0123456789abcdef";
const OTHER: &str = "fedcba9876543210fedcba9876543210";
/// For what has to come at some time, however busy the Mac is.
const LONG: Duration = Duration::from_secs(60);
/// For what never comes. Long enough to begin in time on a busy Mac.
const SHORT: Duration = Duration::from_secs(1);

fn key(words: &str) -> Secret {
    Secret::new(words.into())
}

fn has(safe: &dyn Safe, name: &str) -> Option<String> {
    let found = safe.get(name).expect("an answer");
    found.map(|key| String::from_utf8(key.open().to_vec()).unwrap())
}

fn over(items: Arc<dyn Safe>, word: &str, patience: Duration) -> Keychain {
    Keychain {
        word: OnceLock::from(word.to_owned()),
        store: Weak::new(),
        items,
        turn: Arc::default(),
        patience,
    }
}

fn keychain(patience: Duration) -> Keychain {
    over(Arc::new(InMemory::default()), WORD, patience)
}

/// The same one, for somebody with more or less patience.
fn with(safe: &Keychain, patience: Duration) -> Keychain {
    Keychain {
        turn: Arc::clone(&safe.turn),
        ..over(Arc::clone(&safe.items), WORD, patience)
    }
}

/// Takes the turn, and has it until it is told to let go.
fn hold(safe: &Keychain) -> (Sender<()>, JoinHandle<Result<(), NoSafe>>) {
    let safe = with(safe, LONG);
    let ((begun, begins), (say, answer)) = (channel(), channel());
    let held = move |_: &dyn Safe, _: &str| {
        begun.send(()).unwrap();
        answer.recv_timeout(LONG).map_err(|_| NoSafe::Silent)
    };
    let held = thread::spawn(move || safe.ask("held", held));
    begins.recv_timeout(LONG).unwrap();
    (say, held)
}

fn until(so: impl Fn() -> bool) {
    let since = Instant::now();
    while !so() {
        assert!(since.elapsed() < LONG, "waited too long");
        thread::sleep(Duration::from_millis(1));
    }
}

fn works(safe: &dyn Safe) {
    assert_eq!(has(safe, "a"), None);
    safe.put("a", &key("one")).unwrap();
    safe.put("b", &key("other")).unwrap();
    assert_eq!(has(safe, "a").as_deref(), Some("one"));
    safe.put("a", &key("two")).unwrap();
    assert_eq!(has(safe, "a").as_deref(), Some("two"));
    safe.take_away("a").unwrap();
    assert_eq!(has(safe, "a"), None);
    safe.take_away("a").unwrap();
    assert_eq!(has(safe, "b").as_deref(), Some("other"));
}

#[test]
fn a_key_is_put_in_changed_and_taken_away() {
    works(&InMemory::default());
    works(&keychain(LONG));
    // Any bytes, not only a text.
    let safe = InMemory::default();
    safe.put("a", &Secret::new(vec![0, 255, 0])).unwrap();
    let found = safe.get("a").ok().flatten().unwrap();
    assert_eq!(found.open(), [0, 255, 0]);
}

#[test]
fn another_data_folder_never_reaches_these_keys() {
    let mac = Arc::new(InMemory::default());
    let (mine, test) = (
        over(mac.clone(), WORD, LONG),
        over(mac.clone(), OTHER, LONG),
    );
    mine.put("a", &key("mine")).unwrap();
    assert_eq!(has(&test, "a"), None);
    test.put("a", &key("test")).unwrap();
    test.take_away("a").unwrap();
    assert_eq!(has(&mine, "a").as_deref(), Some("mine"));
    // And this is why.
    let names: Vec<String> = mac.kept().keys().cloned().collect();
    assert_eq!(names, [format!("{WORD}.a")]);
}

#[test]
fn only_saving_a_key_needs_to_make_a_word() {
    let b = nonlinear_core::testing::Bench::new();
    let store = Arc::new(b.store);
    let db = rusqlite::Connection::open(store.dir().join("nonlinear.db")).unwrap();
    db.execute(
        "UPDATE settings SET value = 'damaged' WHERE key = 'safe.word'",
        [],
    )
    .unwrap();
    let safe = Keychain {
        word: OnceLock::new(),
        store: Arc::downgrade(&store),
        ..keychain(LONG)
    };
    let why = store.known_word_for_names().unwrap_err().to_string();
    assert_eq!(safe.get("a").err().unwrap().to_string(), why);

    db.execute(
        "UPDATE settings SET key = 'before' WHERE key = 'safe.word'",
        [],
    )
    .unwrap();
    assert!(safe.get("a").unwrap().is_none());
    safe.take_away("a").unwrap();
    assert!(store.known_word_for_names().unwrap().is_none());
    safe.put("a", &key("one")).unwrap();
    let word = store.known_word_for_names().unwrap().unwrap();
    assert_eq!(safe.word.get(), Some(&word));
    assert_eq!(has(&safe, "a").as_deref(), Some("one"));
}

/// Whoever tries out a finished app gives it a home of its own. Making a `Keychain` asks the Mac
/// nothing.
#[test]
fn only_the_everyday_folder_in_its_own_home_gets_the_real_keychain() {
    const WHOSE: &str = "NONLINEAR_TEST_WHOSE_HOME";
    let lines = Arc::new(Mutex::new(Vec::new()));
    let log = {
        let lines = Arc::clone(&lines);
        Log::new(move |line| lock(&lines).push(line.to_owned()))
    };
    let Ok(whose) = env::var(WHOSE) else {
        let account = home_by_account().unwrap();
        let invented = TempDir::new().unwrap();
        for (whose, home) in [
            ("the account's", &*account),
            ("invented", invented.path()),
            ("empty", Path::new("")),
        ] {
            let test = "only_the_everyday_folder_in_its_own_home_gets_the_real_keychain";
            let ran = Command::new(env::current_exe().unwrap())
                .args(["--exact", &format!("safe::safe_tests::{test}")])
                .env("HOME", home)
                .env(WHOSE, whose)
                .output()
                .unwrap();
            let said = String::from_utf8_lossy(&ran.stdout);
            assert!(ran.status.success() && said.contains("1 passed"), "{said}");
        }
        let unknown = is_at_home(Some(&account), None).unwrap_err();
        assert!(unknown.contains("didn't say"), "{unknown}");
        return;
    };
    // Started again, with this home.
    let b = nonlinear_core::testing::Bench::new();
    let store = Arc::new(b.store);
    assert!(real(false, &log, &store).is_none());
    assert!(lock(&lines).is_empty());
    let made = real(true, &log, &store);
    if whose != "the account's" {
        assert!(made.is_none());
        let line = lock(&lines).pop().unwrap();
        assert!(line.contains("memory") && line.contains("HOME"), "{line}");
        // No folder in it.
        assert!(!line.contains('/'), "{line}");
        return;
    }
    #[cfg(not(target_os = "macos"))]
    {
        assert!(made.is_none());
        let line = lock(&lines).pop().unwrap();
        assert!(
            line.contains("memory") && line.contains("no Keychain"),
            "{line}"
        );
        assert!(!line.contains('/'), "{line}");
    }
    #[cfg(target_os = "macos")]
    {
        let made = made.unwrap();
        assert_eq!(format!("{made:?}"), "Keychain");
        assert!(made.word.get().is_none());
        assert_eq!(made.patience, Duration::from_secs(10));
        assert_eq!(format!("{:?}", made.items), "Mac");

        // Keep the turns that real gave them, but let neither call reach the Mac.
        let mut first = made;
        first.items = Arc::new(InMemory::default());
        first.patience = SHORT;
        let (say, held) = hold(&first);
        let mut second = real(true, &log, &store).unwrap();
        second.items = Arc::clone(&first.items);
        second.patience = SHORT;
        let busy = second.put("a", &key("early"));
        say.send(()).unwrap();
        assert_eq!(held.join().unwrap(), Ok(()));

        let (say, answer) = channel();
        let late = first.ask("a", move |_, _| {
            answer.recv_timeout(LONG).unwrap();
            Ok(())
        });
        assert_eq!(late, Err(NoSafe::Silent));
        drop(first);
        let still_busy = second.put("a", &key("late"));
        say.send(()).unwrap();
        assert_eq!(busy, Err(NoSafe::NotDone));
        assert_eq!(still_busy, Err(NoSafe::NotDone));
        until(|| lock(&second.turn.line).now == Now::Free);
        assert_eq!(has(&second, "a"), None);
        second.put("a", &key("after")).unwrap();
    }
}

/// Waiting for the one before and the call itself have 10 seconds together, not each.
#[test]
fn waiting_for_a_turn_is_part_of_the_patience() {
    let patience = Duration::from_secs(2);
    let safe = Arc::new(keychain(patience));
    let (say, first) = hold(&safe);
    let ((asks, asked), (say_second, answer_second)) = (channel(), channel());
    let second = {
        let safe = Arc::clone(&safe);
        thread::spawn(move || {
            asks.send(Instant::now()).unwrap();
            safe.ask("a", move |_, _| {
                answer_second.recv_timeout(LONG).map_err(|_| NoSafe::Silent)
            })
        })
    };
    let since: Instant = asked.recv_timeout(LONG).unwrap();
    // Half of its patience goes by while it waits for its turn.
    thread::sleep((since + patience / 2).saturating_duration_since(Instant::now()));
    say.send(()).unwrap();
    assert_eq!(first.join().unwrap(), Ok(()));
    // The Mac answers it when more than its patience is over, but less than waiting and
    // a whole patience for the call would be.
    thread::sleep((since + patience * 5 / 4).saturating_duration_since(Instant::now()));
    let _ = say_second.send(());
    assert_eq!(second.join().unwrap(), Err(NoSafe::Silent));
}

#[test]
fn only_so_many_wait_and_the_next_one_is_told_at_once() {
    let safe = keychain(LONG);
    let (say, held) = hold(&safe);
    let waiting: Vec<_> = (0..32)
        .map(|n| {
            let safe = with(&safe, LONG);
            thread::spawn(move || safe.put(&n.to_string(), &key("one")))
        })
        .collect();
    until(|| lock(&safe.turn.line).waiting == 32);
    let since = Instant::now();
    assert_eq!(safe.put("late", &key("one")), Err(NoSafe::NotDone));
    assert!(since.elapsed() < LONG / 2);
    say.send(()).unwrap();
    assert_eq!(held.join().unwrap(), Ok(()));
    for one in waiting {
        assert_eq!(one.join().unwrap(), Ok(()));
    }
    assert_eq!(lock(&safe.turn.line).waiting, 0);
    assert_eq!(has(&safe, "31").as_deref(), Some("one"));
    assert_eq!(has(&safe, "late"), None);
}

/// Else it could be done and called `Silent`, though nothing was wrong.
#[test]
fn what_would_begin_with_hardly_any_time_left_does_not_begin() {
    let patience = Duration::from_secs(4);
    let safe = keychain(LONG);
    let (say, held) = hold(&safe);
    let last = {
        let safe = with(&safe, patience);
        thread::spawn(move || safe.put("a", &key("one")))
    };
    until(|| lock(&safe.turn.line).waiting == 1);
    // It still waits, but less than the tenth that is needed is left.
    thread::sleep(patience * 19 / 20);
    say.send(()).unwrap();
    assert_eq!(held.join().unwrap(), Ok(()));
    assert_eq!(last.join().unwrap(), Err(NoSafe::NotDone));
    assert_eq!(has(&safe, "a"), None);
}

#[test]
fn each_kind_of_interruption_says_what_to_do() {
    for (code, advice) in [
        (-25308, "with Nonlinear open"),
        (-25315, "answer the Mac's question"),
        (-25320, "Wake the Mac"),
    ] {
        let words = why(code).to_string();
        assert!(words.contains(advice), "{code}: {words}");
        assert!(!words.contains("is locked"), "{code}: {words}");
    }
}

#[test]
fn a_keychain_that_says_no_is_told_in_words() {
    let told = [
        (-128, NoSafe::Refused),
        (-25293, NoSafe::Refused),
        (-25308, NoSafe::CantAsk),
        (-25315, NoSafe::NeedsAnswer),
        (-25320, NoSafe::DarkWake),
        (-61, NoSafe::NotThere),
        (-25291, NoSafe::NotThere),
        (-25292, NoSafe::NotThere),
        (-25294, NoSafe::NotThere),
        (-25295, NoSafe::NotThere),
        (-25307, NoSafe::NotThere),
        (-34018, NoSafe::Failed(Some(-34018))),
    ];
    for (code, expected) in told.clone() {
        let answer = keychain(LONG).ask("a", move |_, _| Err::<(), _>(why(code)));
        assert_eq!(answer, Err(expected), "{code}");
    }
    let all = told.map(|(_, no)| no);
    let ours = [NoSafe::Silent, NoSafe::NotDone, NoSafe::Failed(None)];
    for no in all.into_iter().chain(ours) {
        let words = no.to_string();
        assert!(words.contains("Keychain"), "{words}");
        assert!(words.to_lowercase().contains("try again"), "{words}");
        // The owner may have chosen another keychain.
        assert!(!words.contains("login"), "{words}");
    }
    // A mistake of our own isn't blamed on the Mac.
    let ours = NoSafe::Failed(None).to_string();
    assert!(ours.contains("inside Nonlinear"), "{ours}");
    assert!(NoSafe::NotDone.to_string().contains("wasn't done"));
}

/// The Mac asks its owner first, and nobody answers until the test does.
#[test]
fn nobody_waits_longer_than_their_patience() {
    let safe = keychain(SHORT);
    let (say, answer) = channel();
    let late = safe.ask("a", move |items, name| {
        answer.recv_timeout(LONG).unwrap();
        items.put(name, &key("late"))
    });
    assert_eq!(late, Err(NoSafe::Silent));
    // Until that ends, nothing else is even tried, not even by somebody with more patience.
    // It wouldn't be known in which order they are done later.
    let patient = with(&safe, LONG);
    assert_eq!(patient.take_away("a"), Err(NoSafe::NotDone));
    assert_eq!(patient.get("a").err(), Some(NoSafe::NotDone));

    // Somebody says yes after all. Then it is done, and the next one gets its turn.
    say.send(()).unwrap();
    until(|| lock(&safe.turn.line).now == Now::Free);
    assert_eq!(has(&patient, "a").as_deref(), Some("late"));
}

#[test]
fn a_call_waits_for_the_one_before_it() {
    let safe = Arc::new(keychain(LONG));
    let ((begun, begins), (say, answer)) = (channel(), channel());
    let first = {
        let safe = Arc::clone(&safe);
        let slow = move |items: &dyn Safe, name: &str| {
            begun.send(()).unwrap();
            answer.recv_timeout(LONG).unwrap();
            items.put(name, &key("one"))
        };
        thread::spawn(move || safe.ask("a", slow))
    };
    begins.recv_timeout(LONG).unwrap();
    let hasty = with(&safe, SHORT);
    // It gives up before the first one does, and is never done.
    assert_eq!(hasty.put("a", &key("two")), Err(NoSafe::NotDone));
    let read = {
        let safe = Arc::clone(&safe);
        thread::spawn(move || has(&*safe, "a"))
    };
    until(|| lock(&safe.turn.line).waiting == 1 || read.is_finished());
    // The read is waiting its turn while the first call still holds it.
    assert_eq!(lock(&safe.turn.line).waiting, 1);
    say.send(()).unwrap();
    assert_eq!(read.join().unwrap().as_deref(), Some("one"));
    assert_eq!(first.join().unwrap(), Ok(()));
}

#[test]
fn a_crash_on_the_way_is_an_error_and_no_more() {
    let safe = keychain(LONG);
    let crashed = safe.ask("a", |_, _| -> Result<(), _> { panic!("on purpose") });
    assert_eq!(crashed, Err(NoSafe::Failed(None)));
    works(&safe);
}

/// What it promises about its bytes, by the type that keeps them.
#[test]
fn a_secret_is_overwritten_when_it_goes() {
    fn overwritten(_: &impl zeroize::ZeroizeOnDrop) {}
    overwritten(&key("one").0);
    // Handed over and not copied, so that no second one stays behind.
    let bytes = vec![7; 100];
    let at = bytes.as_ptr();
    assert_eq!(Secret::new(bytes).open().as_ptr(), at);
}

#[test]
fn without_a_keychain_keys_stay_in_memory_and_the_log_says_so() {
    let lines = Arc::new(Mutex::new(Vec::new()));
    let log = {
        let lines = Arc::clone(&lines);
        Log::new(move |line| lock(&lines).push(line.to_owned()))
    };
    note_no_keychain(&log, Ok(()));
    let line = lock(&lines).pop().unwrap();
    assert!(
        line.contains("memory") && line.contains("no Keychain"),
        "{line}"
    );
    assert!(!line.contains('/'), "{line}");
    note_no_keychain(&log, Err("HOME is empty"));
    let line = lock(&lines).pop().unwrap();
    assert!(
        line.contains("memory") && line.contains("HOME is empty"),
        "{line}"
    );
}

/// The one test with the Mac's real Keychain, for the owner. Without `KEYCHAIN_ROUND` while it
/// is built it does nothing.
///
/// Round 1 tries everything and leaves one made-up item. Round 2 is another program for the
/// Mac, as the app is after an update: it reads that item and takes it away.
// Only a Mac has the Keychain.
#[cfg(target_os = "macos")]
#[test]
#[ignore = "asks the Mac's real Keychain, so only the owner runs it"]
fn the_real_keychain() {
    let Some(round) = option_env!("KEYCHAIN_ROUND") else {
        eprintln!("Nothing was tried: this needs KEYCHAIN_ROUND=1 or 2.");
        return;
    };
    let safe = over(
        Arc::new(Mac),
        "7d1c5e0b9a3f4826b1e4c07f52a98d36",
        12 * PATIENCE,
    );
    match round {
        "1" => {
            works(&safe);
            safe.take_away("b").unwrap();
            safe.put("left", &key("made up")).unwrap();
            eprintln!("Round 1 worked. It left one made-up item for round 2.");
        }
        "2" => {
            let since = Instant::now();
            let found = has(&safe, "left");
            let took = since.elapsed();
            safe.take_away("left").unwrap();
            assert_eq!(found.as_deref(), Some("made up"));
            eprintln!("Round 2 worked. Reading took {took:.1?}. Nothing is left.");
        }
        _ => panic!("KEYCHAIN_ROUND is 1 or 2"),
    }
}
