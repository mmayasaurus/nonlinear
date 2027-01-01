//! Check the actual addresses handed to the connector on every lookup.
//! In particular, a second DNS lookup must not follow a private address check.
use super::companies::{Auth, CompanyRow, company};
use crate::{App, Secret};
use nonlinear_wire::{CopyKind, KeySettings, ServiceForm};
use serde_json::Value;
use std::net::IpAddr;
use std::time::Duration;
use ureq::{
    Agent, Body, Error,
    config::Config,
    http::{HeaderValue, Request, Response, Uri},
    tls::{RootCerts, TlsConfig, TlsProvider},
    unversioned::{
        resolver::{DefaultResolver, ResolvedSocketAddrs, Resolver},
        transport::{ConnectionDetails, Connector, DefaultConnector, NextTimeout},
    },
};

pub(crate) const AWAY: &str = "Couldn't reach the service. Check your connection and try again.";
pub(crate) const BROKEN: &str = "The service sent an incomplete answer. Try again.";
pub(crate) const WRONG: &str =
    "The service didn't accept the key. Paste it again or make a new one.";
const ADDRESS: &str =
    "Enter a base address without a login, query, or fragment. Use HTTPS outside your network.";
const NO_TEST: &str = "This copy can only use a local test service.";

#[derive(Debug)]
struct Checked {
    port: u16,
}

fn allowed(ip: IpAddr, https: bool) -> bool {
    let ip = ip.to_canonical();
    if ip.is_unspecified()
        || ip.is_multicast()
        || matches!(
            ip.to_string().as_str(),
            "169.254.169.254"
                | "169.254.170.2"
                | "169.254.170.23"
                | "100.100.100.200"
                | "fd00:ec2::254"
                | "fd00:ec2::23"
                | "fd20:ce::254"
        )
    {
        return false;
    }
    match ip {
        IpAddr::V4(v) => {
            !v.is_broadcast()
                && (https
                    || v.is_loopback()
                    || v.is_private()
                    || v.is_link_local()
                    || v.octets()[0] == 100 && (64..128).contains(&v.octets()[1]))
        }
        IpAddr::V6(v) => {
            https || v.is_loopback() || v.is_unique_local() || v.is_unicast_link_local()
        }
    }
}

impl Resolver for Checked {
    fn resolve(
        &self,
        uri: &Uri,
        config: &Config,
        timeout: NextTimeout,
    ) -> Result<ResolvedSocketAddrs, Error> {
        let addresses = DefaultResolver::default()
            .resolve(uri, config, timeout)
            .map_err(|_| Error::HostNotFound)?;
        if addresses.iter().any(|a| {
            !allowed(a.ip(), uri.scheme_str() == Some("https"))
                || (a.ip().to_canonical().is_loopback() && a.port() == self.port)
        }) {
            return Err(Error::HostNotFound);
        }
        Ok(addresses)
    }
}

// A socket error during connect costs nothing. The same error while reading
// a reply can mean the service has already billed the request.
impl Connector for Checked {
    type Out = <DefaultConnector as Connector>::Out;

    fn connect(
        &self,
        details: &ConnectionDetails,
        chained: Option<()>,
    ) -> Result<Option<Self::Out>, Error> {
        DefaultConnector::new()
            .connect(details, chained)
            .map_err(|_| Error::ConnectionFailed)
    }
}

pub(crate) fn validate(address: &str) -> Result<(), &'static str> {
    let uri = address.parse::<Uri>().map_err(|_| ADDRESS)?;
    let host = uri
        .host()
        .ok_or(ADDRESS)?
        .trim_end_matches('.')
        .to_ascii_lowercase();
    if !matches!(uri.scheme_str(), Some("http" | "https"))
        || address.len() > 1024
        || address.contains(['@', '?', '#', '\\'])
        || address.chars().any(char::is_whitespace)
        || matches!(
            host.as_str(),
            "" | "metadata.google.internal" | "metadata.goog"
        )
        || host
            .trim_matches(['[', ']'])
            .parse::<IpAddr>()
            .is_ok_and(|ip| !allowed(ip, uri.scheme_str() == Some("https")))
    {
        return Err(ADDRESS);
    }
    Ok(())
}

pub(crate) fn agent(port: u16) -> Agent {
    let config = Agent::config_builder()
        .proxy(None)
        .max_redirects(0)
        .http_status_as_error(false)
        .timeout_connect(Some(Duration::from_secs(10)))
        .timeout_resolve(Some(Duration::from_secs(10)))
        .timeout_recv_response(Some(Duration::from_secs(90)))
        .timeout_per_read(Some(Duration::from_secs(90)))
        .timeout_global(Some(Duration::from_secs(600)))
        .tls_config(
            TlsConfig::builder()
                .provider(TlsProvider::NativeTls)
                .root_certs(RootCerts::PlatformVerifier)
                .build(),
        )
        .build();
    Agent::with_parts(config, Checked { port }, Checked { port })
}

pub(crate) struct Service {
    pub row: &'static CompanyRow,
    base: String,
    pub auth: Auth,
    pub key: Option<Secret>,
}

impl Service {
    pub fn new(
        app: &App,
        settings: &KeySettings,
        key: Option<Secret>,
    ) -> Result<Self, &'static str> {
        let row = company(settings)?;
        let mut auth = row.auth;
        let base = if let Some(service) = &settings.service {
            validate(&service.address)?;
            if service.form == ServiceForm::Messages {
                auth = Auth::Versioned;
            }
            service
                .address
                .trim_end_matches('/')
                .strip_suffix("/v1")
                .unwrap_or(service.address.trim_end_matches('/'))
                .to_owned()
        } else {
            format!("https://{}", row.host)
        };
        Self::at(app, row, base, auth, key)
    }

    pub fn public_models(app: &App) -> Result<Self, &'static str> {
        let row = super::companies::ALL
            .iter()
            .find(|row| row.id == "openrouter")
            .ok_or(BROKEN)?;
        Self::at(app, row, format!("https://{}", row.host), row.auth, None)
    }

    fn at(
        app: &App,
        row: &'static CompanyRow,
        base: String,
        auth: Auth,
        key: Option<Secret>,
    ) -> Result<Self, &'static str> {
        let window = app.settings.window.as_ref().ok_or(NO_TEST)?;
        let base = match window.copy {
            CopyKind::Everyday if app.safe.is_keychain() => base,
            #[cfg(debug_assertions)]
            CopyKind::Test => {
                let port = window.company_port.ok_or(NO_TEST)?;
                format!("http://127.0.0.1:{port}")
            }
            _ => return Err(NO_TEST),
        };
        Ok(Self {
            row,
            base,
            auth,
            key,
        })
    }

    pub fn request(
        &self,
        agent: &Agent,
        path: &str,
        body: Option<(&[u8], &mut bool)>,
        public: bool,
    ) -> Result<Response<Body>, &'static str> {
        if log::STATIC_MAX_LEVEL > log::LevelFilter::Info {
            return Err("Turn off detailed network logging before using a key.");
        }
        let url = format!("{}{path}", self.base);
        let mut req = if body.is_some() {
            Request::post(&url).header("content-type", "application/json")
        } else {
            Request::get(&url)
        };
        if self.auth == Auth::Versioned {
            let (name, version) = super::companies::VERSION;
            req = req.header(name, version);
        }
        if let Some(key) = self.key.as_ref().filter(|_| !public) {
            let (name, value) = match self.auth {
                Auth::NativeList if body.is_none() => {
                    ("x-goog-api-key", HeaderValue::from_bytes(key.open()))
                }
                Auth::Versioned => ("x-api-key", HeaderValue::from_bytes(key.open())),
                _ => {
                    let mut bytes =
                        zeroize::Zeroizing::new(Vec::with_capacity(7 + key.open().len()));
                    bytes.extend_from_slice(b"Bearer ");
                    bytes.extend_from_slice(key.open());
                    ("authorization", HeaderValue::from_bytes(&bytes))
                }
            };
            let mut value = value.map_err(|_| WRONG)?;
            value.set_sensitive(true);
            req = req.header(name, value);
        }
        match body {
            Some((bytes, sent)) => {
                let response = agent.run(req.body(bytes).map_err(|_| ADDRESS)?);
                *sent = match &response {
                    Ok(reply) => reply.status().is_success(),
                    Err(
                        Error::HostNotFound
                        | Error::ConnectionFailed
                        | Error::BadUri(_)
                        | Error::Http(_),
                    ) => false,
                    Err(_) => true,
                };
                response
            }
            None => agent.run(req.body(()).map_err(|_| ADDRESS)?),
        }
        .map_err(|_| AWAY)
    }

    pub fn get(&self, agent: &Agent, path: &str, public: bool) -> Result<Value, &'static str> {
        let mut response = self.request(agent, path, None, public)?;
        let status = response.status().as_u16();
        if !(200..300).contains(&status) {
            return Err(refused(status));
        }
        read_json(&mut response)
    }
}

pub(crate) fn read_json(response: &mut Response<Body>) -> Result<Value, &'static str> {
    let bytes = response
        .body_mut()
        .with_config()
        .limit(16 << 20)
        .read_to_vec()
        .map_err(|_| BROKEN)?;
    serde_json::from_slice(&bytes).map_err(|_| BROKEN)
}

pub(crate) fn refused(status: u16) -> &'static str {
    match status {
        401 => WRONG,
        402 => "You're out of credit. Check your balance with the service.",
        403 => "This key doesn't have access. Check its permissions and spending limits.",
        404 | 410 => "The service couldn't find that page. Check the service address.",
        429 => "The service is busy. Try again in a moment.",
        300..=399 => "The service redirected the request. Check the address.",
        400 | 422 => "The service couldn't use this request. Check your settings and try again.",
        _ => "The service couldn't answer. Try again later.",
    }
}
