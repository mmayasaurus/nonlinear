//! The browser tests read the port from the first line.
use std::io::{self, Write};

use nonlinear_linear::stand_in::Workspace;

fn main() -> io::Result<()> {
    let server = Workspace::with(25, 50, 120).serve()?;
    writeln!(io::stdout().lock(), "{}", server.port())?;
    loop {
        std::thread::park();
    }
}
