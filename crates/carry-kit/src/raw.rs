//! Requests as they are, for what no program of ours would send.

use std::io::{Read, Write};
use std::net::TcpStream;

use crate::{Kit, LONG, Stop, not_looked_at};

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

impl Web<'_> {
    pub(crate) fn send(
        &self,
        method: &str,
        path: &str,
        headers: &[(&str, &str)],
        body: &[u8],
    ) -> Result<Answer, Stop> {
        let failed =
            |error: std::io::Error| Stop::Wrong(format!("{method} got no answer: {error}"));
        let at = if self.host.contains(':') {
            self.host.to_owned()
        } else {
            format!("{}:80", self.host)
        };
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
        stream.read_to_end(&mut all).map_err(failed)?;
        read(&all).ok_or_else(|| Stop::Wrong(format!("The answer to {method} isn't HTTP.")))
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
    if answer.header("transfer-encoding") == Some("chunked") {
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
        all.extend(chunks.get(end + 2..end + 2 + length)?);
        chunks = chunks.get(end + 2 + length + 2..)?;
    }
}
