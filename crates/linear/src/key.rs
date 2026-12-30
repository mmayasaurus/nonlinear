//! Only a window asks the Mac to remember a key. A trial needs just a Secret.

use std::fmt;

use ureq::http::HeaderValue;
use zeroize::Zeroizing;

use crate::Error;

pub struct Secret(Zeroizing<String>);

impl fmt::Debug for Secret {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("a key")
    }
}

impl Secret {
    pub fn new(text: String) -> Result<Self, Error> {
        let key = Self(Zeroizing::new(text));
        let text = key.open();
        if text.is_empty() || !text.bytes().all(|b| b.is_ascii_graphic()) {
            return Err(Error::Key);
        }
        Ok(key)
    }

    /// Borrow the key just long enough to use it. A copy needs its own protection.
    pub fn open(&self) -> &str {
        self.0.trim()
    }

    pub(super) fn header(&self) -> Result<HeaderValue, Error> {
        // Another crate's release settings can override the build's log limit.
        if log::STATIC_MAX_LEVEL > log::LevelFilter::Info {
            return Err(Error::Logging);
        }
        let mut value = HeaderValue::from_str(self.open()).map_err(|_| Error::Key)?;
        value.set_sensitive(true);
        Ok(value)
    }
}

pub trait Keys {
    fn get(&self) -> Result<Option<Secret>, Error>;
    fn keep(&self, key: &Secret) -> Result<(), Error>;
    fn forget(&self) -> Result<(), Error>;
}

#[cfg(test)]
#[test]
fn a_header_with_the_key_is_sensitive() {
    assert!(
        Secret::new("invented".into())
            .unwrap()
            .header()
            .unwrap()
            .is_sensitive()
    );
}
