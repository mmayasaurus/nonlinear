//! What the server writes down about itself: one line for each call and for each
//! job that did something. Never a key, a title, a text, a path or a folder.

use std::io::{self, Write};
use std::panic::Location;
use std::path::Path;
use std::sync::mpsc::{self, Receiver, Sender, SyncSender, TryRecvError};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError};
use std::time::{Duration, Instant};
use std::{fmt, mem, thread};

use jiff::Timestamp;

/// How many lines wait at most to be written.
const WAITING: usize = 1000;

/// Where the lines go. Everything is written through this.
#[derive(Clone)]
pub struct Log(Way);

#[derive(Clone)]
enum Way {
    /// Whoever has something to say hands it over itself.
    Direct(Arc<dyn Fn(&str) + Send + Sync>),
    Queued(Arc<Queue>),
}

impl Log {
    /// Hands each line to this, which must not take long.
    pub fn new(write: impl Fn(&str) + Send + Sync + 'static) -> Log {
        Log(Way::Direct(Arc::new(write)))
    }

    /// Writes the lines from a thread of its own. Nobody ever waits for that: a
    /// pipe that nobody reads would otherwise hold up every call. What there is
    /// no room for is left out and counted.
    pub fn to(out: impl Write + Send + 'static) -> Log {
        let (to, lines) = mpsc::sync_channel(WAITING);
        let queue = Arc::new(Queue {
            to,
            left_out: Mutex::default(),
        });
        let of_it = Arc::downgrade(&queue);
        let write = move || write_all(out, &lines, || Some(of_it.upgrade()?.take_left_out()));
        // Without a thread there is no log, and nobody who could be told.
        let _ = thread::Builder::new().name("log".into()).spawn(write);
        Log(Way::Queued(queue))
    }

    /// To standard error. There is one for the whole program.
    pub fn standard() -> Log {
        static STANDARD: OnceLock<Log> = OnceLock::new();
        STANDARD.get_or_init(|| Log::to(io::stderr())).clone()
    }

    /// Writes one line, with the time before it. Whatever is in the text, it
    /// stays one line.
    pub fn line(&self, text: impl fmt::Display) {
        let one: String = text
            .to_string()
            .chars()
            .map(|c| if c.is_control() { ' ' } else { c })
            .collect();
        self.write(with_time(&one));
    }

    /// A log that says before each line what it is about, and writes it into this one.
    /// For a second server in the same program.
    pub(crate) fn about(&self, what: &'static str) -> Log {
        let into = self.clone();
        Log::new(move |text| {
            // The time comes first.
            let (time, line) = text.split_once(' ').unwrap_or(("", text));
            into.write(format!("{time} {what}: {line}"));
        })
    }

    /// Writes text without a time, also for errors at startup.
    pub(crate) fn write(&self, text: String) {
        let text = nonlinear_wire::text_shown(&text);
        match &self.0 {
            Way::Direct(write) => write(&text),
            Way::Queued(queue) => queue.add(text),
        }
    }

    /// Waits until everything said so far is written, but no longer than this.
    pub fn finish(&self, until: Instant) {
        let Way::Queued(queue) = &self.0 else {
            return;
        };
        let (done, written) = mpsc::channel();
        while queue.to.try_send(Entry::Done(done.clone())).is_err() {
            if Instant::now() >= until {
                return;
            }
            thread::sleep(Duration::from_millis(5));
        }
        let _ = written.recv_timeout(until.saturating_duration_since(Instant::now()));
    }
}

struct Queue {
    to: SyncSender<Entry>,
    /// How many lines there was no room for since the last one that was added.
    /// Never held while something is written.
    left_out: Mutex<usize>,
}

enum Entry {
    Text(String),
    /// Says that everything before it is written.
    Done(Sender<()>),
}

impl Queue {
    fn add(&self, text: String) {
        let mut left_out = self.left_out();
        // Where the lines are missing.
        if *left_out > 0 && self.to.try_send(Entry::Text(missing(*left_out))).is_ok() {
            *left_out = 0;
        }
        if *left_out > 0 || self.to.try_send(Entry::Text(text)).is_err() {
            *left_out += 1;
        }
    }

    fn take_left_out(&self) -> usize {
        mem::take(&mut *self.left_out())
    }

    fn left_out(&self) -> MutexGuard<'_, usize> {
        self.left_out.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Writes what comes until there is nobody left to say anything. Whenever it has
/// caught up, it says itself how many lines are missing.
fn write_all(mut out: impl Write, lines: &Receiver<Entry>, left_out: impl Fn() -> Option<usize>) {
    // With nowhere to write to there is nobody to tell.
    let mut write = |text: &str| drop(out.write_all(format!("{text}\n").as_bytes()));
    loop {
        let entry = match lines.try_recv() {
            Err(TryRecvError::Empty) => {
                if let Some(count @ 1..) = left_out() {
                    write(&missing(count));
                }
                lines.recv().ok()
            }
            entry => entry.ok(),
        };
        match entry {
            Some(Entry::Text(text)) => write(&text),
            Some(Entry::Done(done)) => {
                let _ = done.send(());
            }
            None => return,
        }
    }
}

fn missing(count: usize) -> String {
    with_time(&format!(
        "lines left out here, because nobody took them in time: {count}"
    ))
}

fn with_time(text: &str) -> String {
    let time = Timestamp::now().strftime("%Y-%m-%dT%H:%M:%SZ");
    format!("{time} {text}")
}

impl fmt::Debug for Log {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("Log")
    }
}

/// Makes a crash write only where it happened. What it says itself may quote
/// what somebody wrote.
pub fn quiet_crashes(log: Log) {
    std::panic::set_hook(Box::new(move |crash| {
        log.line(crash_line(crash.location()));
    }));
}

fn crash_line(at: Option<&Location>) -> String {
    let Some(at) = at else {
        return "crash".into();
    };
    let file = Path::new(at.file()).file_name().unwrap_or_default();
    format!("crash in {}, line {}", file.to_string_lossy(), at.line())
}
