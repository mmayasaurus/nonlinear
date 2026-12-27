//! The Mac's Keychain, with a stand-in for the Mac itself. Only the last test asks the real one,
//! and only for whoever builds it for that.

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::time::Instant;

use super::*;

const WORD: &str = "0123456789abcdef0123456789abcdef";
const OTHER: &str = "fedcba9876543210fedcba9876543210";
/// For what has to come at some time, however busy the Mac is.
const LONG: Duration = Duration::from_secs(60);
/// For what never comes.
const SHORT: Duration = Duration::from_millis(50);

fn key(words: &str) -> Secret {
    Secret::new(words.into())
}

fn has(safe: &dyn Safe, name: &str) -> Option<String> {
    let found = safe.get(name).ok().expect("an answer");
    found.map(|key| String::from_utf8(key.open().to_vec()).unwrap())
}

fn over(items: Arc<dyn Safe>, word: &str, patience: Duration) -> Keychain {
    Keychain {
        word: word.into(),
        items,
        turn: Arc::default(),
        patience,
    }
}

/// A Mac that always says no in the same way.
#[derive(Debug)]
struct SaysNo(OSStatus);

impl Safe for SaysNo {
    fn get(&self, _: &str) -> Result<Option<Secret>, NoSafe> {
        Err(why(self.0))
    }
    fn put(&self, _: &str, _: &Secret) -> Result<(), NoSafe> {
        Err(why(self.0))
    }
    fn take_away(&self, _: &str) -> Result<(), NoSafe> {
        Err(why(self.0))
    }
}

/// A Mac that asks its owner first, and nobody answers until the test does.
#[derive(Debug)]
struct Asks {
    begun: Sender<()>,
    answer: Mutex<Receiver<()>>,
    calls: AtomicUsize,
    behind: Arc<InMemory>,
}

impl Asks {
    fn wait(&self) {
        self.calls.fetch_add(1, Ordering::SeqCst);
        self.begun.send(()).unwrap();
        self.answer.lock().unwrap().recv_timeout(LONG).unwrap();
    }
}

impl Safe for Asks {
    fn get(&self, name: &str) -> Result<Option<Secret>, NoSafe> {
        self.wait();
        self.behind.get(name)
    }
    fn put(&self, name: &str, key: &Secret) -> Result<(), NoSafe> {
        self.wait();
        self.behind.put(name, key)
    }
    fn take_away(&self, name: &str) -> Result<(), NoSafe> {
        self.wait();
        self.behind.take_away(name)
    }
}

/// The stand-in, what hears that it was asked, and what answers for the owner.
fn asks() -> (Arc<Asks>, Receiver<()>, Sender<()>) {
    let (begun, begins) = channel();
    let (say, answer) = channel();
    let mac = Asks {
        begun,
        answer: Mutex::new(answer),
        calls: AtomicUsize::new(0),
        behind: Arc::default(),
    };
    (Arc::new(mac), begins, say)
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
    works(&over(Arc::new(InMemory::default()), WORD, LONG));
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
fn only_the_everyday_folder_gets_the_real_keychain() {
    // Making one asks the Mac nothing.
    let real = chosen(true, || Ok(WORD.into())).unwrap();
    assert_eq!(format!("{real:?}"), "Keychain");
    let test = chosen(false, || panic!("nobody needs its word")).unwrap();
    assert_eq!(format!("{test:?}"), "InMemory");
    assert_eq!(PATIENCE, Duration::from_secs(10));
}

#[test]
fn a_keychain_that_says_no_is_told_in_words() {
    let told = [
        (-128, NoSafe::Refused),
        (-25293, NoSafe::Refused),
        (-25308, NoSafe::Locked),
        (-25315, NoSafe::Locked),
        (-25320, NoSafe::Locked),
        (-25307, NoSafe::NotThere),
        (-25292, NoSafe::NotThere),
        (-34018, NoSafe::Failed(Some(-34018))),
    ];
    for (code, expected) in told {
        let safe = over(Arc::new(SaysNo(code)), WORD, LONG);
        assert_eq!(safe.get("a").err(), Some(expected), "{code}");
        assert_eq!(safe.put("a", &key("one")), Err(expected), "{code}");
        assert_eq!(safe.take_away("a"), Err(expected), "{code}");
    }
    let all = told.map(|(_, no)| no);
    for no in all
        .into_iter()
        .chain([NoSafe::Silent, NoSafe::Failed(None)])
    {
        let words = no.to_string();
        assert!(words.contains("Keychain"), "{words}");
        // It says what to do, too.
        let to_do = ["Try again", "try again", "Unlock", "answer it"];
        assert!(to_do.iter().any(|some| words.contains(some)), "{words}");
    }
}

#[test]
fn nobody_waits_longer_than_their_patience() {
    let (mac, begins, say) = asks();
    let safe = Arc::new(over(mac.clone(), WORD, SHORT));
    mac.behind.put(&format!("{WORD}.b"), &key("b")).unwrap();
    assert_eq!(safe.put("a", &key("late")), Err(NoSafe::Silent));
    begins.recv_timeout(LONG).unwrap();
    // While the Mac still asks, nothing else is even tried. It wouldn't be known in which
    // order they are done later.
    assert_eq!(safe.take_away("a"), Err(NoSafe::Silent));
    assert_eq!(safe.get("b").err(), Some(NoSafe::Silent));
    assert_eq!(mac.calls.load(Ordering::SeqCst), 1);

    // Somebody says yes after all. Then it is done, and the next one gets its turn.
    say.send(()).unwrap();
    let since = Instant::now();
    while mac.behind.kept().len() < 2 || *lock(&safe.turn.now) != Now::Free {
        assert!(since.elapsed() < LONG);
        thread::yield_now();
    }
    assert_eq!(has(&*mac.behind, &format!("{WORD}.a")).unwrap(), "late");
    let patient = Keychain {
        patience: LONG,
        word: WORD.into(),
        items: mac.clone(),
        turn: Arc::clone(&safe.turn),
    };
    say.send(()).unwrap();
    assert_eq!(has(&patient, "b").as_deref(), Some("b"));
}

#[test]
fn a_call_waits_for_the_one_before_it() {
    let (mac, begins, say) = asks();
    let safe = Arc::new(over(mac.clone(), WORD, LONG));
    let first = {
        let safe = Arc::clone(&safe);
        thread::spawn(move || safe.put("a", &key("one")))
    };
    begins.recv_timeout(LONG).unwrap();
    // One that has less patience gives up before the first one does, and is never done.
    let hasty = Keychain {
        patience: SHORT,
        word: WORD.into(),
        items: mac.clone(),
        turn: Arc::clone(&safe.turn),
    };
    assert_eq!(hasty.take_away("a"), Err(NoSafe::Silent));
    let second = {
        let safe = Arc::clone(&safe);
        thread::spawn(move || has(&*safe, "a"))
    };
    say.send(()).unwrap();
    say.send(()).unwrap();
    first.join().unwrap().unwrap();
    assert_eq!(second.join().unwrap().as_deref(), Some("one"));
    assert_eq!(mac.calls.load(Ordering::SeqCst), 2);
}

#[test]
fn a_crash_on_the_way_is_an_error_and_no_more() {
    #[derive(Debug)]
    struct Crashes;
    impl Safe for Crashes {
        fn get(&self, _: &str) -> Result<Option<Secret>, NoSafe> {
            panic!("on purpose")
        }
        fn put(&self, _: &str, _: &Secret) -> Result<(), NoSafe> {
            Ok(())
        }
        fn take_away(&self, _: &str) -> Result<(), NoSafe> {
            Ok(())
        }
    }
    let safe = over(Arc::new(Crashes), WORD, LONG);
    assert_eq!(safe.get("a").err(), Some(NoSafe::Failed(None)));
    assert_eq!(safe.put("a", &key("one")), Ok(()));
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

/// The one test with the Mac's real Keychain, for the owner. Without `KEYCHAIN_ROUND` while it
/// is built it does nothing.
///
/// Round 1 tries everything and leaves one made-up item. Round 2 is another program for the
/// Mac, as the app is after an update: it reads that item and takes it away.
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
            works_for_real(&safe);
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

/// As `works`, and leaves nothing.
fn works_for_real(safe: &dyn Safe) {
    works(safe);
    safe.take_away("b").unwrap();
    assert_eq!(has(safe, "b"), None);
}
