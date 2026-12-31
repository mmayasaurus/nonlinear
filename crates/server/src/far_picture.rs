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

/// Gets the picture as a `data:` address. `Err` says why not.
pub(crate) fn fetch(url: &str) -> Result<Value, String> {
    if !url.starts_with("https://") {
        return Err(
            "Only pictures at an https address can be shown here. Open the link instead.".into(),
        );
    }
    let config = Agent::config_builder()
        .proxy(None)
        .https_only(true)
        .max_redirects(3)
        .user_agent("Mozilla/5.0")
        .timeout_global(Some(Duration::from_secs(20)))
        .tls_config(
            TlsConfig::builder()
                .provider(TlsProvider::NativeTls)
                .root_certs(RootCerts::PlatformVerifier)
                .build(),
        )
        .build();
    let agent = Agent::with_parts(config, DefaultConnector::new(), OnlyPublic);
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
    use super::{fetch, is_public};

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
        for url in [
            "http://example.com/a.png",
            "https://127.0.0.1/a.png",
            "https://localhost/a.png",
        ] {
            assert!(fetch(url).is_err(), "{url}");
        }
    }
}
