//! Only a window asks the Mac to remember a key. A trial needs just a Key.

use std::fmt;

use keyring_core::{Credential, Error::NoEntry};
use ureq::http::HeaderValue;

use crate::Error;

pub struct Key(String);

impl fmt::Debug for Key {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("a key")
    }
}

impl Key {
    pub fn new(text: String) -> Result<Self, Error> {
        if text.is_empty() || !text.bytes().all(|b| b.is_ascii_graphic()) {
            return Err(Error::Key);
        }
        Ok(Self(text))
    }

    pub(crate) fn header(&self) -> Result<HeaderValue, Error> {
        // ureq-proto's trace includes every byte, even of sensitive headers.
        // At debug level ureq also prints some headers sent by the server.
        if log::log_enabled!(target: "ureq::run", log::Level::Debug)
            || log::log_enabled!(target: "ureq_proto::util", log::Level::Trace)
            || log::log_enabled!(target: "ureq::util", log::Level::Trace)
        {
            return Err(Error::Logging);
        }
        let mut value = HeaderValue::from_str(&self.0).map_err(|_| Error::Key)?;
        value.set_sensitive(true);
        Ok(value)
    }
}

// Use the credential directly. The default store is shared with other callers,
// and the mock entry's Debug includes the bytes of its secret.
pub struct Keys(Box<Credential>);

impl Keys {
    #[cfg(target_os = "macos")]
    pub fn keychain(service: &str) -> Result<Self, Error> {
        use apple_native_keyring_store::keychain::{Cred, MacKeychainDomain};
        // An empty service is a wildcard.
        if service.is_empty() {
            return Err(Error::Keychain);
        }
        Ok(Self(Box::new(Cred {
            domain: MacKeychainDomain::User,
            service: service.into(),
            account: "Linear".into(),
        })))
    }

    #[cfg(feature = "testing")]
    pub fn memory() -> Result<Self, Error> {
        Ok(Self(Box::new(keyring_core::mock::Cred {
            specifiers: ("test".into(), "test".into()),
            inner: Default::default(),
        })))
    }

    pub fn read(&self) -> Result<Option<Key>, Error> {
        match self.0.get_password() {
            Ok(text) => Key::new(text).map(Some),
            Err(NoEntry) => Ok(None),
            Err(_) => Err(Error::Keychain),
        }
    }

    pub fn save(&self, key: &Key) -> Result<(), Error> {
        self.0.set_password(&key.0).map_err(|_| Error::Keychain)
    }

    pub fn forget(&self) -> Result<(), Error> {
        match self.0.delete_credential() {
            Ok(()) | Err(NoEntry) => Ok(()),
            Err(_) => Err(Error::Keychain),
        }
    }
}
