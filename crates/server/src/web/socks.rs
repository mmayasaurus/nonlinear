//! The language of the gate, SOCKS5 (RFC 1928), with a name and a word (RFC 1929): what WebKit says
//! to us, and what we say to a proxy that the Mac has. Only connections, no packets.

use std::io::{self, ErrorKind};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};

use nonlinear_core::{key_hash, same_hash};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

use super::address::Host;

/// The name that goes with the word of each gate.
pub const USER: &str = "nonlinear";

const FIVE: u8 = 5;
/// Ways to say who one is: with nothing, with a name and a word, and "none of yours".
const OPEN: u8 = 0;
const WORD: u8 = 2;
const NONE: u8 = 0xff;
/// How long what a proxy says before the page's own words may be.
const HEAD: usize = 16 * 1024;

pub(super) const WORKED: u8 = 0;
pub(super) const FAILED: u8 = 1;
pub(super) const NOT_ALLOWED: u8 = 2;
pub(super) const NO_SUCH_HOST: u8 = 4;
pub(super) const REFUSED: u8 = 5;
const UNKNOWN_COMMAND: u8 = 7;
const UNKNOWN_KIND: u8 = 8;

fn wrong() -> io::Error {
    ErrorKind::InvalidData.into()
}

/// Hears who somebody is and where they want to go. An error ends the connection. Whoever
/// doesn't show the word with the first words learns nothing else here.
pub(super) async fn hear(from: &mut TcpStream, word: &str) -> io::Result<(Host, u16)> {
    if from.read_u8().await? != FIVE {
        return Err(wrong());
    }
    let ways = some(from).await?;
    if !ways.contains(&WORD) {
        from.write_all(&[FIVE, NONE]).await?;
        return Err(wrong());
    }
    from.write_all(&[FIVE, WORD]).await?;
    if from.read_u8().await? != 1 {
        return Err(wrong());
    }
    let (user, said) = (some(from).await?, some(from).await?);
    let right = user == USER.as_bytes()
        && str::from_utf8(&said).is_ok_and(|said| same_hash(&key_hash(said), &key_hash(word)));
    from.write_all(&[1, u8::from(!right)]).await?;
    if !right {
        return Err(wrong());
    }
    let mut four = [0; 4];
    from.read_exact(&mut four).await?;
    let [five, command, _, kind] = four;
    if five != FIVE {
        return Err(wrong());
    }
    let host = match kind {
        1 => Host::ip(Ipv4Addr::from(from.read_u32().await?).into()),
        3 => {
            let name = String::from_utf8(some(from).await?).map_err(|_| wrong())?;
            let host = Host::name(&name);
            // A name that goes on to a proxy must bring no port and no words of its own along.
            let plain = |one: u8| one.is_ascii_alphanumeric() || matches!(one, b'-' | b'.' | b'_');
            let strange = matches!(&host, Host::Name(name) if !name.bytes().all(plain));
            if strange || host.is_no_host() {
                answer(from, NOT_ALLOWED).await?;
                return Err(wrong());
            }
            host
        }
        4 => Host::ip(Ipv6Addr::from(from.read_u128().await?).into()),
        _ => {
            answer(from, UNKNOWN_KIND).await?;
            return Err(wrong());
        }
    };
    let port = from.read_u16().await?;
    if command != 1 {
        answer(from, UNKNOWN_COMMAND).await?;
        return Err(wrong());
    }
    Ok((host, port))
}

/// Up to 255 bytes, with their number in front.
async fn some(from: &mut TcpStream) -> io::Result<Vec<u8>> {
    let mut bytes = vec![0; from.read_u8().await?.into()];
    from.read_exact(&mut bytes).await?;
    Ok(bytes)
}

/// How it went. Which address we used isn't the page's business, so there stand only zeros.
pub(super) async fn answer(to: &mut TcpStream, how: u8) -> io::Result<()> {
    to.write_all(&[FIVE, how, 0, 1, 0, 0, 0, 0, 0, 0]).await
}

/// Who a proxy is asked for: an address that we looked at, or a name that it looks up itself.
#[derive(Clone, Copy)]
pub(super) enum Target<'a> {
    Number(SocketAddr),
    Name(&'a str, u16),
}

/// What a proxy says about a target. Whatever is none of these is an error.
pub(super) enum Says {
    Yes,
    No,
    /// It goes nowhere for somebody who doesn't show a name and a password.
    SignIn,
}

/// Asks a proxy of the kind SOCKS5 to lead there.
pub(super) async fn ask_socks(proxy: &mut TcpStream, target: Target<'_>) -> io::Result<Says> {
    proxy.write_all(&[FIVE, 1, OPEN]).await?;
    let mut two = [0; 2];
    proxy.read_exact(&mut two).await?;
    match two {
        [FIVE, OPEN] => {}
        // We offered to come with nothing, and that isn't enough.
        [FIVE, WORD | NONE] => return Ok(Says::SignIn),
        _ => return Err(wrong()),
    }
    let mut words = vec![FIVE, 1, 0];
    let port = match target {
        Target::Number(at) => {
            match at.ip() {
                IpAddr::V4(four) => {
                    words.push(1);
                    words.extend(four.octets());
                }
                IpAddr::V6(six) => {
                    words.push(4);
                    words.extend(six.octets());
                }
            }
            at.port()
        }
        Target::Name(name, port) => {
            words.extend([3, u8::try_from(name.len()).map_err(|_| wrong())?]);
            words.extend(name.as_bytes());
            port
        }
    };
    words.extend(port.to_be_bytes());
    proxy.write_all(&words).await?;
    let mut four = [0; 4];
    proxy.read_exact(&mut four).await?;
    match four {
        [FIVE, WORKED, ..] => {}
        [FIVE, ..] => return Ok(Says::No),
        _ => return Err(wrong()),
    }
    // The address that it uses, which comes before the page's own words.
    let rest = match four[3] {
        1 => 4,
        3 => usize::from(proxy.read_u8().await?),
        4 => 16,
        _ => return Err(wrong()),
    };
    proxy.read_exact(&mut vec![0; rest + 2]).await?;
    Ok(Says::Yes)
}

/// The same for a proxy of the kind HTTP, with CONNECT.
pub(super) async fn ask_http(proxy: &mut TcpStream, target: Target<'_>) -> io::Result<Says> {
    let target = match target {
        Target::Number(at) => at.to_string(),
        Target::Name(name, port) => format!("{name}:{port}"),
    };
    let words = format!("CONNECT {target} HTTP/1.1\r\nHost: {target}\r\n\r\n");
    proxy.write_all(words.as_bytes()).await?;
    // One byte at a time: what comes after the empty line is the website's.
    let mut head = Vec::new();
    while !head.ends_with(b"\r\n\r\n") {
        if head.len() == HEAD {
            return Err(wrong());
        }
        head.push(proxy.read_u8().await?);
    }
    let first = head.split(|one| *one == b'\r').next().unwrap_or_default();
    let mut parts = first.split(|one| *one == b' ');
    let speaks = parts.next().is_some_and(|one| one.starts_with(b"HTTP/1."));
    let status = parts.next().unwrap_or_default();
    match status {
        _ if !speaks => Err(wrong()),
        b"407" => Ok(Says::SignIn),
        [b'2', _, _] => Ok(Says::Yes),
        [b'1'..=b'5', _, _] => Ok(Says::No),
        _ => Err(wrong()),
    }
}
