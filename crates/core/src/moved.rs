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

    /// What to do about it. A new start alone would go on with whatever stands
    /// there now, or with an empty database. But if only the log is gone, that is
    /// all it takes: once there is newer work, the old log would undo it.
    pub fn advice(self) -> &'static str {
        match self {
            Moved::Folder => {
                "Put back what was there, or set NONLINEAR_HOME to where the folder is now, then \
                 start it again. Whoever changes something in that folder has to stop Nonlinear \
                 first."
            }
            Moved::Log => {
                "Start Nonlinear again, and don't put the old file back after that, because it \
                 would undo newer work. If the server's log says that it couldn't save everything, \
                 put the old file back before the next start. Whoever changes something in that \
                 folder has to stop Nonlinear first."
            }
        }
    }
}
