//! Why a data folder can't be used as it is, for a program that has words of its own for that.
//! The sentences beside it are for whoever works in a Terminal. The app is also for people who
//! have never seen one.

use std::path::PathBuf;

use crate::CoreError;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CantUse {
    /// The folder is a link, and nothing is where it leads.
    LeadsNowhere(PathBuf),
    /// Another Nonlinear has it open.
    AlreadyOpen,
    /// Something else has the name of a file that is opened in there.
    OddFile {
        name: &'static str,
        is: Odd,
    },
    /// There is no database, or one that nobody ever used, and nothing new may begin here: see
    /// `Home::only_what_is_there`.
    NothingThere,
    /// The database isn't there, and a file beside it still holds a part of it.
    NoDatabase(Lacking),
    /// The log of the database isn't there, and some of the newest work was only in it.
    NoLog(Lacking),
    /// Another program has the database open, and goes by a log that is gone.
    OpenElsewhere,
    Damaged,
    /// A newer version of Nonlinear saved it.
    Newer,
    /// Its tables aren't the ones that this version makes, though their number is: a version from
    /// before the first release made it, or another program changed it.
    OtherShape,
    /// How much space the update needs, and whether a warning would go unheard.
    UpgradeSpace {
        needed: String,
        missing_log: bool,
    },
    /// Its disk can't keep a database safe.
    UnsafeDisk,
    /// The folder or the database in it was moved or replaced while it was open.
    FolderMoved,
    /// Only the log was. `all_is_saved` if everything from it is in the database itself.
    LogMoved {
        all_is_saved: bool,
    },
}

/// What a file is that isn't an ordinary one with one name.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Odd {
    Link,
    /// A folder, a pipe or the like.
    NoFile,
    /// The same file has another name somewhere else.
    SecondName,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Lacking {
    Missing,
    /// It is there, and nothing is in it.
    Empty,
}

impl CantUse {
    /// With the sentence for a Terminal.
    pub fn because(self, message: String) -> CoreError {
        CoreError::CantUse { why: self, message }
    }
}
