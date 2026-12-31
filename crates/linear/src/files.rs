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

        let mut redirected: Option<Uri> = None;
        let mut limited = false;
        let mut retries = 0;
        loop {
            stop.check()?;
            let timeout = Some(super::TIMEOUT);
            // Keep automatic redirects off. Only the original upload gets a key,
            // even if the signed address points back to the same host.
            let request = match &redirected {
                None => self
                    .agent
                    .get(uri.clone())
                    .header("Authorization", self.key.header()?),
                Some(target) => self.agent.get(target.clone()),
            };
            let request = request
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
            let has_key = redirected.is_none();
            let result = worker(stop, move || {
                let mut answer = request.call().map_err(|_| Error::Connection)?;
                match answer.status().as_u16() {
                    200 => read_file(&mut answer.body_mut().as_reader(), &signal)
                        .map(Download::Complete),
                    429 => Ok(Download::Wait(answer.into_parts().0.headers)),
                    301 | 302 | 303 | 307 | 308 => {
                        let target = answer
                            .headers()
                            .get("location")
                            .and_then(|v| v.to_str().ok())
                            .and_then(|s| s.parse::<Uri>().ok())
                            .ok_or(Error::Redirect)?;
                        Ok(Download::Redirect(target))
                    }
                    300..=399 => Err(Error::Redirect),
                    401 if has_key => Err(Error::Key),
                    401 | 403 | 404 | 410 => Err(Error::Gone),
                    400..=499 => Err(Error::Refused),
                    500..=599 => Err(Error::Server),
                    _ => Err(Error::Connection),
                }
            });
            match result {
                Ok(Download::Redirect(target)) => {
                    if redirected.is_some() || !file_target(&uri, &target) {
                        return Err(Error::Redirect);
                    }
                    redirected = Some(target);
                }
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
                // This file only, or the key? One small question tells. Without it, a key that
                // was taken back in the middle would leave out all files and say they are gone.
                Err(Error::Key) => {
                    return Err(self
                        .check_key_until(stop)
                        .map_or_else(|(error, _)| error, |_| Error::Gone));
                }
                Err(error) => return Err(error),
            }
        }
    }
}

fn file_target(original: &Uri, target: &Uri) -> bool {
    // The test reader must stay on its stand-in's port.
    if original.scheme_str() == Some("http") {
        return target.scheme() == original.scheme() && target.authority() == original.authority();
    }
    target.scheme_str() == Some("https")
        && target
            .authority()
            .is_some_and(|a| !a.as_str().contains('@'))
}

enum Download {
    Redirect(Uri),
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
        let original = upload("https://uploads.linear.app/file?x=1").unwrap();
        assert!(file_target(
            &original,
            &"https://elsewhere.invalid/file".parse().unwrap()
        ));
        for url in [
            "http://uploads.linear.app/file",
            "https://uploads.linear.app@elsewhere.invalid/file",
            "/file",
        ] {
            assert!(!file_target(&original, &url.parse().unwrap()));
        }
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
