//! Lines on their way to somewhere that is slow, or takes nothing at all.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::io::{self, Write};
use std::sync::mpsc::{Receiver, SyncSender, sync_channel};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_server::Log;

const LONG: Duration = Duration::from_secs(60);

/// Takes a line whenever it is let to, and keeps it.
struct Slow {
    begun: SyncSender<()>,
    may: Receiver<()>,
    kept: Arc<Mutex<Vec<u8>>>,
}

impl Write for Slow {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        let _ = self.begun.try_send(());
        // Whatever comes once nobody holds it back any more is taken at once.
        let _ = self.may.recv();
        self.kept.lock().unwrap().extend_from_slice(bytes);
        Ok(bytes.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

#[test]
fn what_does_not_fit_is_left_out_and_counted() {
    let kept = Arc::new(Mutex::new(Vec::new()));
    let (begun, begins) = sync_channel(1);
    let (go_on, may) = sync_channel(0);
    let log = Log::to(Slow {
        begun,
        may,
        kept: Arc::clone(&kept),
    });
    log.line("number 0");
    begins.recv_timeout(LONG).unwrap();
    // Now it is stuck with the first one, and nobody has to wait for it.
    let (said, all_said) = sync_channel(1);
    let speaker = log.clone();
    thread::spawn(move || {
        for number in 1..=5000 {
            speaker.line(format!("number {number}"));
        }
        speaker.finish(Instant::now() + Duration::from_millis(100));
        let _ = said.send(());
    });
    all_said.recv_timeout(LONG).expect("nobody to wait");
    assert!(kept.lock().unwrap().is_empty());

    drop(go_on);
    log.finish(Instant::now() + LONG);
    log.line("and on it goes");
    log.finish(Instant::now() + LONG);
    let text = String::from_utf8(kept.lock().unwrap().clone()).unwrap();
    let lines: Vec<&str> = text.lines().collect();
    let written = lines.iter().take_while(|line| line.contains(" number "));
    let written = written.count();
    assert!((1000..5000).contains(&written), "{written}");
    for (number, line) in lines[..written].iter().enumerate() {
        assert!(line.ends_with(&format!(" number {number}")), "{line}");
    }
    // The count stands where they are missing.
    let count = format!(" nobody took them in time: {}", 5001 - written);
    assert!(lines[written].ends_with(&count), "{}", lines[written]);
    assert!(lines[written + 1].ends_with(" and on it goes"));
    assert_eq!(lines.len(), written + 2);
}

#[test]
fn a_line_shows_letters_that_would_hide_in_the_terminal() {
    let log = Log::new(|line| assert!(line.ends_with("a�b c� 👩\u{200d}💻"), "{line:?}"));
    log.line("a\u{200b}b\nc\u{feff} 👩\u{200d}💻");
}

#[test]
fn lines_of_many_come_whole() {
    let kept = Arc::new(Mutex::new(Vec::new()));
    let (begun, _) = sync_channel(1);
    let (_, may) = sync_channel(0);
    let log = Log::to(Slow {
        begun,
        may,
        kept: Arc::clone(&kept),
    });
    let writers: Vec<_> = (0..8)
        .map(|_| {
            let log = log.clone();
            thread::spawn(move || (0..50).for_each(|_| log.line("one\nline")))
        })
        .collect();
    for writer in writers {
        writer.join().unwrap();
    }
    log.finish(Instant::now() + LONG);
    let text = String::from_utf8(kept.lock().unwrap().clone()).unwrap();
    assert_eq!(text.lines().count(), 400);
    assert!(
        text.lines().all(|line| line.ends_with("Z one line")),
        "{text}"
    );
}
