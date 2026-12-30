//! The everyday board keeps the key even when it replaces the practice copy.

use nonlinear_linear::{Error, Keys, Secret};
use nonlinear_wire::CopyKind;

use crate::App;

struct LinearKeys<'a>(&'a App);

impl App {
    /// Use on a blocking thread. Only the board that starts the copy has these keys.
    pub fn linear_keys(&self) -> Option<impl Keys + '_> {
        match self.settings.window.as_ref()?.copy {
            CopyKind::Everyday | CopyKind::Test => Some(LinearKeys(self)),
            CopyKind::Backup { .. } | CopyKind::Practice { .. } => None,
        }
    }
}

fn storage(error: impl std::fmt::Display) -> Error {
    Error::Storage(error.to_string())
}

impl Keys for LinearKeys<'_> {
    fn get(&self) -> Result<Option<Secret>, Error> {
        let Some(name) = self.0.store.linear_key_name().map_err(storage)? else {
            return Ok(None);
        };
        let Some(key) = self.0.safe.get(&name).map_err(storage)? else {
            return Ok(None);
        };
        let text = std::str::from_utf8(key.open()).map_err(|_| Error::Key)?;
        Secret::new(text.into()).map(Some)
    }

    fn keep(&self, key: &Secret) -> Result<(), Error> {
        let name = self.0.store.make_linear_key_name().map_err(storage)?;
        let key = crate::Secret::new(key.open().as_bytes().to_vec());
        self.0.store.takes_changes().map_err(storage)?;
        self.0.safe.put(&name, &key).map_err(storage)
    }

    fn forget(&self) -> Result<(), Error> {
        let name = self.0.store.linear_key_name().map_err(storage)?;
        self.0.store.takes_changes().map_err(storage)?;
        if let Some(name) = name {
            self.0.safe.take_away(&name).map_err(storage)?;
        }
        Ok(())
    }
}

#[cfg(test)]
#[path = "linear_key_tests.rs"]
mod linear_key_tests;
