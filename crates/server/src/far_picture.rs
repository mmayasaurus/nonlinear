//! A picture from the internet that somebody asked to see on a page. The window may load nothing
//! from outside, so the server gets it, once for each press. Whoever wrote the address may be an
//! agent, or somebody that it read. So it may lead to nothing on this Mac or its network, and
//! what comes back is only shown if it is a picture.
use std::io::Read;
use std::net::IpAddr;
use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use ureq::{
    Agent, Error,
    config::Config,
    http::Uri,
    tls::{RootCerts, TlsConfig, TlsProvider},
    unversioned::{
        resolver::{DefaultResolver, ResolvedSocketAddrs, Resolver},
        transport::{DefaultConnector, NextTimeout},
    },
};

const MOST: u64 = 15 * 1024 * 1024;

/// Whether an address belongs to the internet, and to no network of somebody's own.
fn is_public(ip: IpAddr) -> bool {
    match ip.to_canonical() {
        IpAddr::V4(v) => {
            let [a, b, c, _] = v.octets();
            !(v.is_loopback()
                || v.is_private()
                || v.is_link_local()
                || v.is_multicast()
                || v.is_documentation()
                || matches!(a, 0 | 240..)
                || (a == 100 && (64..128).contains(&b))
                || (a == 192 && b == 0 && c == 0)
                || (a == 198 && (b == 18 || b == 19)))
        }
        // All that is given out so far, without the ones that carry an address of the older kind.
        IpAddr::V6(v) => {
            let [a, b, ..] = v.segments();
            (0x2000..0x4000).contains(&a) && a != 0x2002 && !(a == 0x2001 && b < 0x200)
        }
    }
}

/// Looks at the addresses that the connection then uses, also after each redirect.
#[derive(Debug)]
struct OnlyPublic;

impl Resolver for OnlyPublic {
    fn resolve(
        &self,
        uri: &Uri,
        config: &Config,
        timeout: NextTimeout,
    ) -> Result<ResolvedSocketAddrs, Error> {
        let found = DefaultResolver::default().resolve(uri, config, timeout)?;
        if found.iter().all(|at| is_public(at.ip())) {
            Ok(found)
        } else {
            Err(Error::HostNotFound)
        }
    }
}

/// What a picture is, by how it begins. An SVG isn't one here: it can hold more than a picture.
fn kind(bytes: &[u8]) -> Option<&'static str> {
    match bytes {
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [0xff, 0xd8, 0xff, ..] => Some("image/jpeg"),
        [b'G', b'I', b'F', b'8', ..] => Some("image/gif"),
        [
            b'R',
            b'I',
            b'F',
            b'F',
            _,
            _,
            _,
            _,
            b'W',
            b'E',
            b'B',
            b'P',
            ..,
        ] => Some("image/webp"),
        [
            _,
            _,
            _,
            _,
            b'f',
            b't',
            b'y',
            b'p',
            b'a',
            b'v',
            b'i',
            b'f' | b's',
            ..,
        ] => Some("image/avif"),
        _ => None,
    }
}

/// `resolver`: gives the addresses that are connected to, and nothing else is.
fn agent(resolver: impl Resolver, https_only: bool) -> Agent {
    with_timeout(resolver, https_only, Duration::from_secs(20), None)
}

/// Only for the fixed, fingerprinted files in Finding.
pub(crate) fn download_agent() -> Agent {
    with_timeout(
        OnlyPublic,
        true,
        Duration::from_secs(1800),
        Some(Duration::from_secs(3)),
    )
}

fn with_timeout(
    resolver: impl Resolver,
    https_only: bool,
    timeout: Duration,
    idle: Option<Duration>,
) -> Agent {
    let config = Agent::config_builder()
        .proxy(None)
        .https_only(https_only)
        .max_redirects(3)
        .user_agent("Mozilla/5.0")
        .timeout_global(Some(timeout))
        .timeout_resolve(idle)
        .timeout_connect(idle)
        .timeout_per_read(idle)
        .timeout_per_write(idle)
        .tls_config(
            TlsConfig::builder()
                .provider(TlsProvider::NativeTls)
                .root_certs(RootCerts::PlatformVerifier)
                .build(),
        )
        .build();
    Agent::with_parts(config, DefaultConnector::new(), resolver)
}

/// Gets the picture as a `data:` address. `Err` says why not.
pub(crate) fn fetch(url: &str) -> Result<Value, String> {
    if !url.starts_with("https://") {
        return Err(
            "Only pictures at an https address can be shown here. Open the link instead.".into(),
        );
    }
    let agent = agent(OnlyPublic, true);
    let away = || "This picture couldn’t be loaded. Open the link instead.".to_owned();
    let mut response = agent
        .get(url)
        .header(
            "Accept",
            "image/avif,image/webp,image/png,image/jpeg,image/gif",
        )
        .call()
        .map_err(|_| away())?;
    let mut bytes = Vec::new();
    response
        .body_mut()
        .as_reader()
        .take(MOST + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| away())?;
    if bytes.len() as u64 > MOST {
        return Err("This picture is too large to show here. Open the link instead.".into());
    }
    let kind = kind(&bytes)
        .ok_or("There is no picture at this address. Open the link to see what is there.")?;
    Ok(json!(format!(
        "data:{kind};base64,{}",
        STANDARD.encode(&bytes)
    )))
}

#[cfg(test)]
mod tests {
    use std::io::Write as _;
    use std::net::{SocketAddr, TcpListener};
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::{Arc, Mutex};

    use super::*;

    /// Lets the first address through to this Mac, as if it were on the internet.
    #[derive(Debug)]
    struct Begins(Mutex<Option<SocketAddr>>);

    impl Resolver for Begins {
        fn resolve(
            &self,
            uri: &Uri,
            config: &Config,
            timeout: NextTimeout,
        ) -> Result<ResolvedSocketAddrs, Error> {
            let Some(first) = self.0.lock().unwrap().take() else {
                return OnlyPublic.resolve(uri, config, timeout);
            };
            let mut found = self.empty();
            found.push(first);
            Ok(found)
        }
    }

    /// Answers each connection with this, and counts them.
    fn listen(answer: String) -> (SocketAddr, Arc<AtomicUsize>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let (at, count) = (
            listener.local_addr().unwrap(),
            Arc::new(AtomicUsize::new(0)),
        );
        let counts = count.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                counts.fetch_add(1, Ordering::SeqCst);
                let mut stream = stream.unwrap();
                let _ = stream.read(&mut [0; 4096]);
                let _ = stream.write_all(answer.as_bytes());
            }
        });
        (at, count)
    }

    #[test]
    fn nothing_on_this_mac_is_even_connected_to() {
        let (home, count) = listen("HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n".into());
        let port = home.port();
        let at_home = [
            "127.0.0.1",
            "localhost",
            "[::ffff:127.0.0.1]",
            "2130706433",
            "127.1",
        ];
        for host in at_home {
            for scheme in ["https", "http"] {
                let url = format!("{scheme}://{host}:{port}/a.png");
                assert!(fetch(&url).is_err(), "{url}");
                assert!(agent(OnlyPublic, false).get(&url).call().is_err(), "{url}");

                // The same behind a redirect of somebody on the internet.
                let moved = format!(
                    "HTTP/1.1 302 Found\r\nLocation: {url}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                );
                let (first, asked) = listen(moved);
                let agent = agent(Begins(Mutex::new(Some(first))), false);
                assert!(
                    agent.get("http://pictures.example/a.png").call().is_err(),
                    "{url}"
                );
                assert_eq!(asked.load(Ordering::SeqCst), 1, "{url}");
            }
        }
        assert_eq!(count.load(Ordering::SeqCst), 0);
        // And the listener does count.
        let through = agent(Begins(Mutex::new(Some(home))), false);
        assert!(through.get("http://pictures.example/a.png").call().is_ok());
        assert_eq!(count.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn a_picture_on_a_page_reaches_nothing_at_home() {
        for home in [
            "127.0.0.1",
            "10.1.2.3",
            "192.168.1.1",
            "172.16.0.1",
            "169.254.169.254",
            "0.0.0.0",
            "100.100.100.200",
            "::1",
            "::",
            "fe80::1",
            "fd00:ec2::254",
            "::ffff:127.0.0.1",
            "64:ff9b::7f00:1",
            "2002:7f00:1::",
        ] {
            assert!(!is_public(home.parse().unwrap()), "{home}");
        }
        assert!(is_public("93.184.215.14".parse().unwrap()));
        assert!(is_public(
            "2606:2800:21f:cb07:6820:80da:af6b:8b2c".parse().unwrap()
        ));
        assert!(fetch("http://example.com/a.png").is_err());
    }
}
