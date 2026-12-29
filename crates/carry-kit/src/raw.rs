//! Requests as they are, for what no program of ours would send.

use std::io::{Read, Write};
use std::net::TcpStream;

use nonlinear_wire::carry::CARRY;

use crate::{Kit, LONG, Stop, not_looked_at};

const ANSWER_MOST: u64 = 64 * 1024 * 1024;

/// An answer, in small letters where that makes no difference.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Answer {
    pub status: u16,
    /// In the order in which they came. Without `date`, and without what Cloudflare puts in front
    /// of every answer, because those differ each time.
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl Answer {
    pub(crate) fn header(&self, name: &str) -> Option<&str> {
        let mut all = self.headers.iter();
        all.find(|(it, _)| it == name).map(|(_, value)| &**value)
    }
}

pub(crate) struct Web<'a> {
    pub host: &'a str,
}

impl<'a> Kit<'a> {
    /// The carrier as a browser or a stranger sees it.
    pub(crate) fn web(&'a self) -> Result<Web<'a>, Stop> {
        let address = self.address.as_deref().map(|it| it.trim_end_matches('/'));
        match address.and_then(|address| address.strip_prefix("http://")) {
            Some(host) => Ok(Web { host }),
            None => not_looked_at("the rest of it needs a web address that begins with http://"),
        }
    }
}

/// Host (without IPv6 brackets) and port for `http://` or `ws://`, defaulting to 80.
pub(crate) fn host_and_port(host: &str) -> Option<(String, u16)> {
    if host.contains('@') {
        return None;
    }
    let authority: axum::http::uri::Authority = host.parse().ok()?;
    let port = match host.strip_prefix(authority.host())? {
        "" => 80,
        rest => rest.strip_prefix(':')?.parse::<u16>().ok()?,
    };
    Some((authority.host().trim_matches(['[', ']']).to_owned(), port))
}

/// Whether the single `nonlinear` header lists `CARRY` (version 1), as in `1` or `1, 2`.
pub(crate) fn speaks_carry<'a>(mut values: impl Iterator<Item = &'a str>) -> bool {
    let Some(value) = values.next() else {
        return false;
    };
    if values.next().is_some() {
        return false;
    }
    let mut found = false;
    for part in value.split(',') {
        let part = part.trim();
        if part.is_empty()
            || !part.bytes().all(|b| b.is_ascii_digit())
            || (part.len() > 1 && part.starts_with('0'))
        {
            return false;
        }
        let Ok(version) = part.parse::<u32>() else {
            return false;
        };
        if version == CARRY {
            found = true;
        }
    }
    found
}

impl Web<'_> {
    pub(crate) fn target(&self) -> Option<(String, u16)> {
        host_and_port(self.host)
    }

    pub(crate) fn send(
        &self,
        method: &str,
        path: &str,
        headers: &[(&str, &str)],
        body: &[u8],
    ) -> Result<Answer, Stop> {
        let failed =
            |error: std::io::Error| Stop::Wrong(format!("{method} got no answer: {error}"));
        let at = self
            .target()
            .ok_or_else(|| Stop::Wrong(format!("{method} got no answer: bad address")))?;
        let mut stream = TcpStream::connect(at).map_err(failed)?;
        stream.set_read_timeout(Some(LONG)).map_err(failed)?;
        let mut request = format!("{method} {path} HTTP/1.1\r\nhost: {}\r\n", self.host);
        for (name, value) in headers {
            request += &format!("{name}: {value}\r\n");
        }
        request += &format!(
            "content-length: {}\r\nconnection: close\r\n\r\n",
            body.len()
        );
        stream.write_all(request.as_bytes()).map_err(failed)?;
        stream.write_all(body).map_err(failed)?;
        let mut all = Vec::new();
        stream
            .take(ANSWER_MOST + 1)
            .read_to_end(&mut all)
            .map_err(failed)?;
        if all.len() as u64 > ANSWER_MOST {
            return Err(Stop::Wrong(format!(
                "The answer to {method} is too long. Limit it to 64 MiB."
            )));
        }
        let answer =
            read(&all).ok_or_else(|| Stop::Wrong(format!("The answer to {method} isn't HTTP.")))?;
        if answer.status == 429 {
            return not_looked_at("the carrier's allowance is used up");
        }
        Ok(answer)
    }
}

fn read(all: &[u8]) -> Option<Answer> {
    let end = all.windows(4).position(|it| it == b"\r\n\r\n")?;
    let mut lines = std::str::from_utf8(&all[..end]).ok()?.split("\r\n");
    let status = lines.next()?.split(' ').nth(1)?.parse().ok()?;
    let mut headers = Vec::new();
    for line in lines {
        let (name, value) = line.split_once(':')?;
        let name = name.to_ascii_lowercase();
        if name != "date" && !name.starts_with("cf-") {
            headers.push((name, value.trim().to_owned()));
        }
    }
    let mut answer = Answer {
        status,
        headers,
        body: all[end + 4..].to_vec(),
    };
    if answer
        .header("transfer-encoding")
        .is_some_and(|it| it.eq_ignore_ascii_case("chunked"))
    {
        answer.body = in_one(&answer.body)?;
    }
    Some(answer)
}

/// Puts a body together that came in chunks.
fn in_one(mut chunks: &[u8]) -> Option<Vec<u8>> {
    let mut all = Vec::new();
    loop {
        let end = chunks.windows(2).position(|it| it == b"\r\n")?;
        let length = std::str::from_utf8(&chunks[..end]).ok()?;
        let length = usize::from_str_radix(length.split(';').next()?.trim(), 16).ok()?;
        if length == 0 {
            return Some(all);
        }
        let (chunk, rest) = chunks[end + 2..].split_at_checked(length)?;
        all.extend_from_slice(chunk);
        chunks = rest.strip_prefix(b"\r\n")?;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chunked_can_be_written_with_a_capital() {
        let response = b"HTTP/1.1 200 OK\r\nTransfer-Encoding: Chunked\r\n\r\n2\r\nok\r\n0\r\n\r\n";
        assert_eq!(read(response).map(|it| it.body), Some(b"ok".to_vec()));
    }

    #[test]
    fn a_chunk_too_long_for_the_answer_is_refused() {
        let chunks = format!("{:x}\r\n", usize::MAX);
        assert_eq!(in_one(chunks.as_bytes()), None);
    }

    #[test]
    #[allow(clippy::unwrap_used)]
    fn the_kit_stops_reading_a_long_answer() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let host = listener.local_addr().unwrap().to_string();
        let sent = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = Vec::new();
            while !request.ends_with(b"\r\n\r\n") {
                let mut byte = [0];
                stream.read_exact(&mut byte).unwrap();
                request.extend(byte);
            }
            stream.write_all(b"HTTP/1.1 200 OK\r\n\r\n").unwrap();
            for _ in 0..1024 {
                if stream.write_all(&[0; 65536]).is_err() {
                    break;
                }
            }
        });
        let answer = Web { host: &host }.send("GET", "/", &[], b"");
        sent.join().unwrap();
        assert!(matches!(answer, Err(Stop::Wrong(why)) if why.contains("too long")));
    }

    #[test]
    fn host_and_port_adds_port_80_when_missing() {
        for (host, want) in [
            ("127.0.0.1", Some(("127.0.0.1".into(), 80))),
            ("localhost", Some(("localhost".into(), 80))),
            ("127.0.0.1:8080", Some(("127.0.0.1".into(), 8080))),
            ("[::1]", Some(("::1".into(), 80))),
            ("[::1]:8080", Some(("::1".into(), 8080))),
            ("user@127.0.0.1", None),
            ("127.0.0.1:99999", None),
            ("", None),
        ] {
            assert_eq!(host_and_port(host), want, "{host}");
        }
    }

    #[test]
    fn speaks_carry_reads_a_version_list() {
        for good in ["1", "1, 2", "2, 1", "2,1,3"] {
            assert!(speaks_carry(std::iter::once(good)), "{good}");
        }
        for bad in ["", "2", "11", "1, two", "1, ", "+1", "01, 2"] {
            assert!(!speaks_carry(std::iter::once(bad)), "{bad}");
        }
        assert!(!speaks_carry(std::iter::empty()));
        assert!(!speaks_carry(["1", "2"].into_iter()));
    }
}
