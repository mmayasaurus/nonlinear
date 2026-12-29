//! How long each proof took, for whoever wants to know how fast another Mac is.

use std::fmt::Display;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::Path;
#[cfg(target_os = "macos")]
use std::process::Command;
use std::thread;
use std::time::Instant;

/// Writes one line into `proof-times.txt` when it goes, whether the test worked or not. The file
/// is in the folder `tmp` of the build folder. The check on GitHub prints it.
pub struct Timed {
    name: &'static str,
    load: String,
    since: Instant,
    notes: Vec<String>,
}

impl Timed {
    pub fn new(name: &'static str) -> Timed {
        Timed {
            name,
            load: load(),
            since: Instant::now(),
            notes: Vec::new(),
        }
    }

    /// Something else that the line says.
    pub fn note(&mut self, what: impl Display) {
        self.notes.push(what.to_string());
    }
}

impl Drop for Timed {
    fn drop(&mut self) {
        let outcome = ["passed", "FAILED"][usize::from(thread::panicking())];
        let took = self.since.elapsed().as_secs_f64();
        let mut line = format!(
            "{} {outcome} after {took:.1} s, begun at a load of {}",
            self.name, self.load
        );
        for note in &self.notes {
            line.push_str("; ");
            line.push_str(note);
        }
        line.push('\n');
        let file = Path::new(env!("CARGO_TARGET_TMPDIR")).join("proof-times.txt");
        let file = OpenOptions::new().create(true).append(true).open(file);
        // Nothing hangs on it, and a second failure would hide the first.
        let _ = file.and_then(|mut file| file.write_all(line.as_bytes()));
    }
}

/// How many programs wanted to run at once in the last minute, on average.
#[cfg(target_os = "macos")]
fn load() -> String {
    let said = Command::new("/usr/sbin/sysctl")
        .args(["-n", "vm.loadavg"])
        .output();
    let said = said.map(|said| String::from_utf8_lossy(&said.stdout).into_owned());
    let first = said.ok().and_then(|said| {
        let first = said
            .split_whitespace()
            .find(|word| word.parse::<f64>().is_ok());
        first.map(str::to_owned)
    });
    first.unwrap_or_else(|| "nobody knows what".into())
}

#[cfg(not(target_os = "macos"))]
fn load() -> String {
    let said = std::fs::read_to_string("/proc/loadavg");
    let first = said.ok().and_then(|said| {
        let first = said
            .split_whitespace()
            .find(|word| word.parse::<f64>().is_ok());
        first.map(str::to_owned)
    });
    first.unwrap_or_else(|| "nobody knows what".into())
}
