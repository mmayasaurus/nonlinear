//! Only a window asks the Mac to remember a key. A trial needs just a Secret.

use std::fmt;

use keyring_core::{Credential, Error::NoEntry};
use ureq::http::HeaderValue;

use crate::Error;

pub struct Secret(String);

impl fmt::Debug for Secret {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("a key")
    }
}

impl Secret {
    pub fn new(text: String) -> Result<Self, Error> {
        let text = text.trim();
        if text.is_empty() || !text.bytes().all(|b| b.is_ascii_graphic()) {
            return Err(Error::Key);
        }
        Ok(Self(text.into()))
    }

    pub(super) fn header(&self) -> Result<HeaderValue, Error> {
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

pub trait Keys {
    fn get(&self) -> Result<Option<Secret>, Error>;
    fn keep(&self, key: &Secret) -> Result<(), Error>;
    fn forget(&self) -> Result<(), Error>;
}

// Use the credential directly. The default store is shared with other callers,
// and the mock entry's Debug includes the bytes of its secret.
pub struct Keychain(Box<Credential>);

impl Keychain {
    #[cfg(target_os = "macos")]
    /// Use this build's own service name so a test app cannot read the everyday key.
    pub fn new(service: &str) -> Result<Self, Error> {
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
}

impl Keys for Keychain {
    fn get(&self) -> Result<Option<Secret>, Error> {
        match self.0.get_password() {
            Ok(text) => Secret::new(text).map(Some),
            Err(NoEntry) => Ok(None),
            Err(_) => Err(Error::Keychain),
        }
    }

    fn keep(&self, key: &Secret) -> Result<(), Error> {
        self.0.set_password(&key.0).map_err(|_| Error::Keychain)
    }

    fn forget(&self) -> Result<(), Error> {
        match self.0.delete_credential() {
            Ok(()) | Err(NoEntry) => Ok(()),
            Err(_) => Err(Error::Keychain),
        }
    }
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
