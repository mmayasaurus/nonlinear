//! A link in somebody's text is no authority to send them the key.

use super::worker;
use std::io::{Read, Seek, Write};

use tempfile::SpooledTempFile;

use ureq::http::Uri;

use crate::text::UPLOAD;
use crate::{Error, Linear, Stop};

fn upload(url: &str) -> Result<Uri, Error> {
    let uri = url.parse::<Uri>().map_err(|_| Error::Address)?;
    // Alone, the name would stand right behind another text in the finished program,
    // where `scripts/check-addresses.sh` takes the two for one address.
    let scheme = uri.scheme_str().unwrap_or_default();
    let place = uri.authority().map_or("", |a| a.as_str());
    if format!("{scheme}://{place}/") != UPLOAD {
        return Err(Error::Address);
    }
    Ok(uri)
}

impl Linear {
    /// The caller chooses the destination and keeps it only after success.
    pub fn file(&self, url: &str, to: &mut dyn Write, stop: &Stop) -> Result<u64, Error> {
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

        let mut limited = false;
        let mut retries = 0;
        loop {
            stop.check()?;
            let timeout = Some(super::TIMEOUT);
            let request = self
                .agent
                .get(uri.clone())
                .header("Authorization", self.key.header()?)
                .config()
                .timeout_global(None)
                .timeout_resolve(timeout)
                .timeout_connect(timeout)
                .timeout_send_request(timeout)
                .timeout_recv_response(timeout)
                .timeout_per_read(timeout)
                .timeout_per_write(timeout)
                .build();
            let signal = stop.clone();
            let result = worker(stop, move || {
                let mut answer = request.call().map_err(|_| Error::Connection)?;
                match answer.status().as_u16() {
                    200 => read_file(&mut answer.body_mut().as_reader(), &signal)
                        .map(Download::Complete),
                    429 => Ok(Download::Wait(answer.into_parts().0.headers)),
                    401 => Err(Error::Key),
                    300..=399 => Err(Error::Redirect),
                    403 | 404 | 410 => Err(Error::Gone),
                    400..=499 => Err(Error::Refused),
                    500..=599 => Err(Error::Server),
                    _ => Err(Error::Connection),
                }
            });
            match result {
                Ok(Download::Complete(mut file)) => {
                    let mut buf = [0; 64 * 1024];
                    let mut count = 0;
                    loop {
                        stop.check()?;
                        let n = file.read(&mut buf).map_err(|_| Error::Disk)?;
                        if n == 0 {
                            return Ok(count);
                        }
                        to.write_all(&buf[..n]).map_err(|_| Error::Disk)?;
                        count += n as u64;
                    }
                }
                Ok(Download::Wait(headers)) => {
                    self.wait_for_limit(&headers, limited, stop, &|_| {})?;
                    limited = true;
                }
                Err(Error::Connection | Error::Server) if retries < 2 => {
                    retries += 1;
                    self.wait(retries, stop)?;
                }
                Err(error) => return Err(error),
            }
        }
    }
}

enum Download {
    Wait(ureq::http::HeaderMap),
    Complete(SpooledTempFile),
}

// A Write needn't be seekable. Only a complete download may reach it.
// Large files spill into an unnamed temporary file.
fn read_file(from: &mut dyn Read, stop: &Stop) -> Result<SpooledTempFile, Error> {
    // Exercise the boundary without writing a full-size attachment in a test.
    let limit = if cfg!(test) {
        1024 * 1024
    } else {
        nonlinear_wire::MAX_FILE
    };
    let mut count = 0;
    let mut file = tempfile::spooled_tempfile(1024 * 1024);
    let mut buf = [0; 64 * 1024];
    loop {
        stop.check()?;
        let n = from.read(&mut buf).map_err(|_| Error::Connection)?;
        if n == 0 {
            break;
        }
        count += n as u64;
        if count > limit {
            return Err(Error::FileTooLarge);
        }
        file.write_all(&buf[..n]).map_err(|_| Error::Disk)?;
    }
    file.rewind().map_err(|_| Error::Disk)?;
    Ok(file)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn a_file_over_the_limit_never_reaches_the_destination() {
        use crate::stand_in::{Reply, Server};
        let server = Server::new(|r| {
            let size = 1024 * 1024 + usize::from(r.path == "/over");
            Reply::text(200, &"x".repeat(size))
        })
        .unwrap();
        let client = server.linear();
        let mut bytes = Vec::new();
        let stop = Stop::default();
        let result = client.file(&server.url("/over"), &mut bytes, &stop);
        assert_eq!(result, Err(Error::FileTooLarge));
        assert!(bytes.is_empty());
        assert_eq!(
            client.file(&server.url("/exact"), &mut bytes, &stop),
            Ok(1024 * 1024)
        );
        assert_eq!(server.calls(), 2);
    }

    #[test]
    fn a_file_may_take_longer_than_one_read_but_must_keep_moving() {
        use crate::stand_in::{Reply, Server};
        let server = Server::new(|r| {
            if r.path == "/silent" {
                Reply::text(200, "ab").slow(1, Duration::from_millis(600))
            } else {
                Reply::text(200, "abcdefghij").slow(1, Duration::from_millis(80))
            }
        })
        .unwrap();
        let mut client = server.linear();
        client.record_waits(0, Default::default());
        let mut bytes = Vec::new();
        let mut download =
            |path: &str| client.file(&server.url(path), &mut bytes, &Stop::default());
        assert_eq!(download("/moving"), Ok(10));
        assert_eq!(download("/silent"), Err(Error::Connection));
        assert_eq!(bytes, b"abcdefghij");
    }

    #[test]
    fn only_the_uploads_host_over_https() {
        assert!(upload("https://uploads.linear.app/file?x=1").is_ok());
        for url in [
            "http://uploads.linear.app/file",
            "https://uploads.linear.app:8443/file",
            "https://uploads.linear.app@elsewhere.invalid/file",
            "https://elsewhere.invalid@uploads.linear.app/file",
            "https://uploads.linear.app.invalid/file",
            "https://elsewhere.invalid/uploads.linear.app",
            "https://uploads.linear.app./file",
            "//uploads.linear.app/file",
            "https://api.linear.app/graphql",
            "https://uploads.linear.app\\@elsewhere.invalid/file",
        ] {
            assert!(upload(url).is_err());
        }
    }
}
