//! What the server writes down about itself: one line for each call and for each
//! job that did something. Never a key, a title, a text, a path or a folder.

use std::fmt;
use std::io::{self, Write};
use std::panic::Location;
use std::path::Path;
use std::sync::Arc;

use jiff::Timestamp;

/// Where the lines go. Everything is written through this.
#[derive(Clone)]
pub struct Log(Arc<dyn Fn(&str) + Send + Sync>);

impl Log {
    pub fn new(write: impl Fn(&str) + Send + Sync + 'static) -> Log {
        Log(Arc::new(write))
    }

    /// To standard error.
    pub fn standard() -> Log {
        Log::new(|line| {
            // With nowhere to write to there is nobody to tell.
            let _ = writeln!(io::stderr().lock(), "{line}");
        })
    }

    /// Writes one line, with the time before it. Whatever is in the text, it
    /// stays one line.
    pub(crate) fn line(&self, text: impl fmt::Display) {
        let one: String = text
            .to_string()
            .chars()
            .map(|c| if c.is_control() { ' ' } else { c })
            .collect();
        let time = Timestamp::now().strftime("%Y-%m-%dT%H:%M:%SZ");
        (self.0)(&format!("{time} {one}"));
    }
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
