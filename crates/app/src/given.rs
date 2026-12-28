//! What the app is started with.

use std::env;
use std::ffi::OsString;
use std::fmt;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{self, PathBuf};

use nonlinear_core::{CoreError, Home};
use nonlinear_server::Places;
use nonlinear_wire::CopyKind;

/// Where the server listens, unless something else does already.
pub const PORT: u16 = 47321;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Given {
    pub data: Data,
    /// The port, if one was named.
    pub port: Option<u16>,
}

/// Which data folder this copy of the app is for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Data {
    /// The owner's own. No other build has a word for it.
    #[cfg(feature = "everyday")]
    Everyday,
    /// One for test data, which somebody named.
    Test(PathBuf),
}

/// What can be wrong with that. The words are for the log, and so for whoever started it in a
/// Terminal.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Wrong {
    /// The app that the owner uses always knows its folder. So only the other builds have this.
    #[cfg(not(feature = "everyday"))]
    NoFolder,
    Port,
}

impl fmt::Display for Wrong {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(match self {
            #[cfg(not(feature = "everyday"))]
            Wrong::NoFolder => {
                "This copy of Nonlinear is for tests, so it doesn't open your everyday data. Set \
                 NONLINEAR_HOME to a folder for test data, then start it again."
            }
            Wrong::Port => {
                "NONLINEAR_PORT has to be a whole number from 0 to 65535. Leave it out for the \
                 usual one."
            }
        })
    }
}

impl Given {
    pub fn from_the_environment() -> Result<Given, Wrong> {
        Given::read(env::var_os("NONLINEAR_HOME"), env::var_os("NONLINEAR_PORT"))
    }

    /// One that is empty counts as not there.
    fn read(home: Option<OsString>, port: Option<OsString>) -> Result<Given, Wrong> {
        let there = |value: Option<OsString>| value.filter(|value| !value.is_empty());
        let data = match there(home) {
            Some(home) => Data::Test(home.into()),
            None => Data::usual()?,
        };
        let port = there(port).map(|port| number(&port)).transpose()?;
        Ok(Given { data, port })
    }
}

impl Data {
    #[cfg(feature = "everyday")]
    fn usual() -> Result<Data, Wrong> {
        Ok(Data::Everyday)
    }

    #[cfg(not(feature = "everyday"))]
    fn usual() -> Result<Data, Wrong> {
        Err(Wrong::NoFolder)
    }

    pub fn open(&self) -> Result<Home, CoreError> {
        match self {
            #[cfg(feature = "everyday")]
            Data::Everyday => Home::everyday(),
            Data::Test(folder) => Home::open(folder),
        }
    }

    /// Whether this copy may open it at all. Asking opens nothing.
    pub fn is_allowed(&self) -> bool {
        match self {
            #[cfg(feature = "everyday")]
            Data::Everyday => true,
            Data::Test(folder) => Home::place(folder).is_ok(),
        }
    }

    /// What the page says about it.
    pub fn kind(&self) -> CopyKind {
        #[cfg(feature = "trial")]
        if crate::trial::as_everyday() {
            return CopyKind::Everyday;
        }
        match self {
            #[cfg(feature = "everyday")]
            Data::Everyday => CopyKind::Everyday,
            Data::Test(_) => CopyKind::Test,
        }
    }

    /// Where it is, as it was named.
    pub fn folder(&self) -> Option<PathBuf> {
        match self {
            #[cfg(feature = "everyday")]
            Data::Everyday => {
                Some(env::home_dir()?.join(PathBuf::from_iter(nonlinear_wire::EVERYDAY_FOLDER)))
            }
            Data::Test(folder) => Some(folder.clone()),
        }
    }

    /// Whether this is what the owner uses every day. Only that may change something for them
    /// outside of its own folder, such as start at login.
    pub fn is_everyday(&self) -> bool {
        self.kind() == CopyKind::Everyday
    }

    /// Where the owner's AI programs and their settings are, for the one that opens the
    /// everyday folder. A trial that only calls itself everyday doesn't get them: it would
    /// start the owner's programs.
    pub fn places(&self) -> Option<Places> {
        match self {
            #[cfg(feature = "everyday")]
            Data::Everyday => Places::of_this_mac(),
            Data::Test(_) => None,
        }
    }

    /// The name that the Mac knows this app by. A second start of the same app only shows the
    /// window of the first one, and goes by this. So a copy for tests has another one for each
    /// folder.
    pub fn identifier(&self, app: &str) -> String {
        match self {
            #[cfg(feature = "everyday")]
            Data::Everyday => app.into(),
            Data::Test(_) => format!("{app}.test-{}", self.sign()),
        }
    }

    /// Stands for the folder wherever the copies of the app share something.
    pub fn sign(&self) -> String {
        match self {
            #[cfg(feature = "everyday")]
            Data::Everyday => "everyday".into(),
            Data::Test(folder) => {
                let whole = path::absolute(folder).unwrap_or_else(|_| folder.clone());
                let folder = Home::place(folder).unwrap_or(whole);
                let mut hash = DefaultHasher::new();
                // By its parts, so that a slash more makes no difference.
                folder.components().collect::<PathBuf>().hash(&mut hash);
                format!("{:016x}", hash.finish())
            }
        }
    }
}

fn number(given: &OsString) -> Result<u16, Wrong> {
    let text = given.to_str().unwrap_or_default();
    let digits = !text.is_empty() && text.bytes().all(|b| b.is_ascii_digit());
    text.parse().ok().filter(|_| digits).ok_or(Wrong::Port)
}

#[cfg(test)]
#[path = "given_tests.rs"]
mod given_tests;
