//! What is said once the data folder that is open isn't what it was any more. It
//! is the same wherever that is noticed.

/// What was moved or replaced.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Moved {
    /// The data folder, its lock or the database in it. Or the database has a
    /// second name.
    Folder,
    /// Only the log of the database.
    Log,
}

impl Moved {
    /// What has happened, as a sentence.
    pub fn what(self) -> &'static str {
        match self {
            Moved::Folder => {
                "The data folder, or the database in it, was moved or replaced while Nonlinear was \
                 running, or that file has a second name now."
            }
            Moved::Log => {
                "The file nonlinear.db-wal in the data folder, where the newest work is kept, was \
                 moved or replaced while Nonlinear was running."
            }
        }
    }

    /// What the server does then, to go on after "the server".
    pub fn then(self) -> &'static str {
        match self {
            Moved::Folder => "stops",
            Moved::Log => "saves everything into the database itself and stops",
        }
    }

    /// What to do about it. The app's window shows this too, so it names no setting for a
    /// Terminal. A new start alone would go on with whatever stands
    /// there now, or with an empty database. But if only the log is gone, that is
    /// all it takes, because the server saves what is in it before it stops.
    pub fn advice(self) -> &'static str {
        match self {
            Moved::Folder => {
                "Put back what was there, then start it again. Whoever changes something in that \
                 folder has to stop Nonlinear first."
            }
            Moved::Log => {
                "Start Nonlinear again. Only if the server's log says that it couldn't save \
                 everything, put the old file back first. Whoever changes something in that folder \
                 has to stop Nonlinear first."
            }
        }
    }
}
