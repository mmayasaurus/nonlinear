//! A link in somebody's text is no authority to send them the key.

use std::io::{self, Write};

use ureq::http::Uri;

use crate::{Error, Linear, Stop};

pub(super) fn upload(url: &str) -> Result<Uri, Error> {
    let uri = url.parse::<Uri>().map_err(|_| Error::Address)?;
    if uri.scheme_str() != Some("https")
        || uri.host() != Some("uploads.linear.app")
        || uri.authority().map(|a| a.as_str()) != Some("uploads.linear.app")
    {
        return Err(Error::Address);
    }
    Ok(uri)
}

impl Linear {
    /// The caller chooses the destination and keeps it only after success.
    pub fn file(&self, url: &str, to: &mut dyn Write) -> Result<u64, Error> {
        #[cfg(feature = "testing")]
        let uri = if let Some(port) = self.port {
            if !url.starts_with(&format!("http://127.0.0.1:{port}/")) {
                return Err(Error::Address);
            }
            url.parse::<Uri>().map_err(|_| Error::Address)?
        } else {
            upload(url)?
        };
        #[cfg(not(feature = "testing"))]
        let uri = upload(url)?;

        loop {
            let mut answer = self
                .agent
                .get(uri.clone())
                .header("Authorization", self.key.header()?)
                .call()
                .map_err(|_| Error::Connection)?;
            match answer.status().as_u16() {
                200 => {
                    return io::copy(&mut answer.body_mut().as_reader(), to)
                        .map_err(|_| Error::File);
                }
                429 => self.wait_for_limit(answer.headers(), &Stop::default())?,
                401 => return Err(Error::Key),
                _ => return Err(Error::File),
            }
        }
    }
}
