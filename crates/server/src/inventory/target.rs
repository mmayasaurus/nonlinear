//! Reduce a destination before it can leave a reader. The hash distinguishes
//! projects and arguments without putting either into the answer.
use std::path::Path;

use axum::http::Uri;
use nonlinear_core::look_through::keys_only;
use nonlinear_wire::{SeenWhere, hex, is_readable_line};
use serde::de::{IgnoredAny, MapAccess, SeqAccess, Visitor};
use serde::{Deserialize, Deserializer};
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

pub(super) fn mark(parts: &[&str]) -> String {
    let mut hash = Sha256::new();
    for part in parts {
        hash.update(part.len().to_le_bytes());
        hash.update(part);
    }
    hex(&hash.finalize())
}

// Keep the parts on either side of a recognized key. A rotation shouldn't
// make an owner's answer disappear, nor leave a digest of the old key.
fn without_keys(text: &str) -> Option<Zeroizing<String>> {
    let hits = keys_only(text);
    if hits.is_empty() {
        return None;
    }
    let mut clean = Zeroizing::new(String::new());
    let mut at = 0;
    for hit in hits {
        clean.push_str(&text[at..hit.from]);
        clean.push('\0');
        at = hit.to;
    }
    clean.push_str(&text[at..]);
    Some(clean)
}

pub(super) fn displayable(name: &str) -> bool {
    name.chars().nth(120).is_none()
        && !name.trim().is_empty()
        && is_readable_line(name)
        && !name.contains(['/', '\\', '?', '#', '=', ':', '·'])
        && !name
            .split_once('@')
            .is_some_and(|(_, host)| host.contains('.'))
        && keys_only(name).is_empty()
}

fn private(key: &str) -> bool {
    let key = key
        .trim_start_matches('-')
        .to_ascii_lowercase()
        .replace('-', "_");
    matches!(
        key.as_str(),
        "key"
            | "apikey"
            | "api_key"
            | "auth"
            | "authorization"
            | "signature"
            | "sig"
            | "secret"
            | "password"
            | "token"
            | "bearer"
            | "header"
            | "headers"
            | "cookie"
            | "access_token"
            | "accesstoken"
            | "client_secret"
            | "clientsecret"
            | "refresh_token"
            | "refreshtoken"
    ) || key.ends_with("_token")
        || key.ends_with("_key")
        || key.ends_with("_password")
}

/// Names something that lies in the folder it is set up in: `./server`, `node index.js`,
/// `--db=data.sqlite`, or a plug-in's own place. The same words mean another thing in another folder.
fn is_from_here(part: &str) -> bool {
    let value = part.split_once('=').map_or(part, |(_, value)| value);
    part.contains("${")
        || value.starts_with('.')
        // As in `file:./data.db`.
        || value.contains("./")
        || (!value.starts_with(['/', '~', '-', '@'])
            && !value.contains("://")
            && Path::new(value)
                .extension()
                .and_then(|end| end.to_str())
                .is_some_and(|end| {
                    [
                        "js", "mjs", "cjs", "ts", "py", "rb", "sh", "jar", "db", "sqlite",
                        "sqlite3", "json", "toml", "yaml", "yml",
                    ]
                    .contains(&end)
                }))
}

/// An option whose value is a place even without a dot or a slash, as in `--root src`.
fn names_a_place(option: &str) -> bool {
    let name = option.trim_start_matches('-').to_ascii_lowercase();
    let last = name.rsplit(['-', '_']).next().unwrap_or_default();
    [
        "dir",
        "directory",
        "folder",
        "path",
        "root",
        "cwd",
        "prefix",
        "workspace",
        "file",
        "config",
        "data",
    ]
    .contains(&last)
}

fn is_relative(place: &str) -> bool {
    !place.is_empty() && !place.starts_with(['/', '~']) && !place.contains("://")
}

pub(super) struct Target {
    pub at: SeenWhere,
    /// Whoever lists it adds the place it is set up in.
    pub is_from_here: bool,
    pub mark: String,
    pub package: Option<String>,
    pub secret: bool,
    pub version: Option<String>,
}

impl Target {
    pub fn address(text: &str) -> Option<Self> {
        if text.contains("${") {
            return None;
        }
        let uri = text.parse::<Uri>().ok()?;
        let original_host = uri.host()?;
        let hidden_host = without_keys(original_host);
        let host = hidden_host
            .as_deref()
            .map_or(original_host, String::as_str)
            .to_ascii_lowercase();
        let scheme = uri.scheme_str()?;
        let usual = match scheme {
            "https" => 443,
            "http" => 80,
            _ => return None,
        };
        let port = uri.port_u16().unwrap_or(usual);
        let path = without_keys(uri.path());
        let mut secret = uri.authority()?.as_str().contains('@') || path.is_some();
        let mut hash = Sha256::new();
        hash.update(mark(&[
            "address",
            scheme,
            &host,
            &port.to_string(),
            path.as_deref().map_or(uri.path(), String::as_str),
        ]));
        for chunk in uri
            .query()
            .unwrap_or_default()
            .split('&')
            .filter(|s| !s.is_empty())
        {
            let key = chunk.split_once('=').map_or(chunk, |(key, _)| key);
            if private(key) || !keys_only(chunk).is_empty() {
                secret = true;
            } else {
                hash.update(mark(&[chunk]));
            }
        }
        let at = if (hidden_host.is_none() && displayable(&host))
            || host
                .trim_matches(['[', ']'])
                .parse::<std::net::IpAddr>()
                .is_ok()
        {
            SeenWhere::Address { host, port }
        } else {
            secret = true;
            SeenWhere::NotSaid
        };
        Some(Self {
            at,
            is_from_here: false,
            mark: hex(&hash.finalize()),
            secret,
            version: None,
            package: None,
        })
    }
}

#[derive(Default)]
pub(super) struct Arguments {
    hash: Sha256,
    package_hash: Sha256,
    secret: bool,
    skip: bool,
    place_next: bool,
    is_from_here: bool,
    /// The same without the name of the package, which comes from elsewhere.
    rest_is_from_here: bool,
    package: Option<(String, Option<String>)>,
}

impl Arguments {
    pub fn push(&mut self, part: &str) {
        let is_place = std::mem::take(&mut self.place_next) && !part.starts_with('-');
        if self.skip {
            self.skip = false;
            return;
        }
        // Only an option or an assignment names what it holds. A database that is
        // called "token" is a place of its own.
        let key = match part.split_once('=') {
            Some((key, _)) => key,
            None if part.starts_with('-') => part,
            None => "",
        };
        if private(key) || key == "-H" || !keys_only(part).is_empty() {
            self.secret = true;
            self.skip = part.starts_with('-') && !part.contains('=');
            return;
        }
        self.hash.update(mark(&[part]));
        let here = is_from_here(part)
            || match part.split_once('=') {
                Some((key, value)) => {
                    key.starts_with('-')
                        && is_relative(value)
                        && (value.contains('/') || names_a_place(key))
                }
                None => is_place && is_relative(part),
            };
        self.place_next = part.starts_with('-') && !part.contains('=') && names_a_place(part);
        self.is_from_here |= here;
        if self.package.is_none() && !is_place && !part.starts_with('-') {
            let (name, version) = part
                .rsplit_once('@')
                .filter(|(name, _)| !name.is_empty())
                .map_or((part, None), |(name, v)| (name, Some(v)));
            if !name.is_empty()
                && !name.starts_with(['.', '/'])
                && name
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-_./@".contains(&b))
                && (!name.contains('/') || name.starts_with('@'))
            {
                let version = version.filter(|v| {
                    !v.is_empty()
                        && v.len() <= 40
                        && v.bytes().all(|b| b.is_ascii_digit() || b == b'.')
                });
                self.package = Some((mark(&["package", name]), version.map(str::to_owned)));
                self.package_hash.update(mark(&["package", name]));
                return;
            }
        }
        self.rest_is_from_here |= here;
        self.package_hash.update(mark(&[part]));
    }
}

impl<'de> Deserialize<'de> for Arguments {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct Read;
        impl<'de> Visitor<'de> for Read {
            type Value = Arguments;
            fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                f.write_str("a list of arguments")
            }
            fn visit_seq<S: SeqAccess<'de>>(self, mut seq: S) -> Result<Arguments, S::Error> {
                let mut args = Arguments::default();
                while let Some(arg) = seq.next_element::<String>()? {
                    args.push(&Zeroizing::new(arg));
                }
                Ok(args)
            }
        }
        d.deserialize_seq(Read)
    }
}

pub(super) struct Command {
    file: Option<String>,
    mark: String,
    is_from_here: bool,
}

impl Command {
    pub fn new(line: &str) -> Self {
        let hidden = without_keys(line);
        let file = Path::new(line)
            .file_name()
            .and_then(|s| s.to_str())
            .filter(|name| {
                hidden.is_none() && displayable(name) && !line.contains(char::is_whitespace)
            })
            .map(str::to_owned);
        Self {
            file,
            mark: mark(&["command", hidden.as_deref().map_or(line, String::as_str)]),
            is_from_here: is_from_here(line)
                || (line.contains('/') && !line.starts_with(['/', '~'])),
        }
    }
}

impl<'de> Deserialize<'de> for Command {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        Ok(Self::new(&Zeroizing::new(String::deserialize(d)?)))
    }
}

// Keep an invalid address distinct from a missing one. In particular it
// mustn't cause a command on the same entry to be used as a fallback.
pub(super) struct Address(pub Option<Target>);

impl<'de> Deserialize<'de> for Address {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let text = Zeroizing::new(String::deserialize(d)?);
        Ok(Self(Target::address(&text)))
    }
}

/// Whether something stands there. Claude Code writes an empty `env` for each of its
/// servers, and that hides nothing.
#[derive(Default)]
struct Filled(bool);

impl<'de> Deserialize<'de> for Filled {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct Read;
        impl<'de> Visitor<'de> for Read {
            type Value = Filled;
            fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                f.write_str("a setting")
            }
            fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<Filled, M::Error> {
                let mut any = false;
                while map.next_entry::<IgnoredAny, IgnoredAny>()?.is_some() {
                    any = true;
                }
                Ok(Filled(any))
            }
            fn visit_seq<S: SeqAccess<'de>>(self, mut seq: S) -> Result<Filled, S::Error> {
                let mut any = false;
                while seq.next_element::<IgnoredAny>()?.is_some() {
                    any = true;
                }
                Ok(Filled(any))
            }
            fn visit_str<E>(self, text: &str) -> Result<Filled, E> {
                Ok(Filled(!text.is_empty()))
            }
            fn visit_unit<E>(self) -> Result<Filled, E> {
                Ok(Filled(false))
            }
            fn visit_bool<E>(self, _: bool) -> Result<Filled, E> {
                Ok(Filled(true))
            }
            fn visit_u64<E>(self, _: u64) -> Result<Filled, E> {
                Ok(Filled(true))
            }
            fn visit_i64<E>(self, _: i64) -> Result<Filled, E> {
                Ok(Filled(true))
            }
            fn visit_f64<E>(self, _: f64) -> Result<Filled, E> {
                Ok(Filled(true))
            }
        }
        d.deserialize_any(Read)
    }
}

/// What a program is told besides its arguments. An address or a database there makes it
/// another tool. What could be a key is left out, name and all: only that it is there counts.
#[derive(Default)]
pub(super) struct Env {
    is_filled: bool,
    is_from_here: bool,
    marks: Vec<String>,
}

impl Env {
    pub fn push(&mut self, name: &str, value: &str) {
        self.is_filled = true;
        let secret = |text: &str| {
            let text = text.to_ascii_lowercase();
            text == "pat"
                || text.ends_with("_pat")
                || text.ends_with("pw")
                || [
                    "key", "token", "secret", "pass", "pwd", "auth", "cred", "cookie", "session",
                ]
                .iter()
                .any(|word| text.contains(word))
        };
        // The same on every Mac, or of no weight for where it leads.
        if matches!(name, "PATH" | "HOME" | "NODE_ENV" | "DEBUG" | "LOG_LEVEL") || secret(name) {
            return;
        }
        let place = match value.split_once("://") {
            Some((scheme, rest)) => {
                // Who signs in there goes first: a password can hold a "?" or a "#".
                let (who, _) = rest.split_once('/').unwrap_or((rest, ""));
                let rest = &rest[who.rfind('@').map_or(0, |at| at + 1)..];
                let rest = rest.split('#').next().unwrap_or_default();
                let (place, query) = rest.split_once('?').unwrap_or((rest, ""));
                if !keys_only(place).is_empty() {
                    return;
                }
                let mut parts = vec!["env", name, scheme, place];
                // As for an address: which project, but never a password.
                parts.extend(query.split('&').filter(|chunk| {
                    let key = chunk.split_once('=').map_or(*chunk, |(key, _)| key);
                    !chunk.is_empty()
                        && !secret(key)
                        && !private(key)
                        && keys_only(chunk).is_empty()
                }));
                mark(&parts)
            }
            // A plain word is a place, even "token". Something that names a key and then says
            // it, such as "token: …", isn't.
            None if !keys_only(value).is_empty()
                || (secret(value)
                    && value.contains(|c: char| c.is_whitespace() || "=:\"'".contains(c))) =>
            {
                return;
            }
            None => mark(&["env", name, value]),
        };
        self.is_from_here |= is_from_here(value) || (names_a_place(name) && is_relative(value));
        self.marks.push(place);
    }
}

impl<'de> Deserialize<'de> for Env {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct Read;
        impl<'de> Visitor<'de> for Read {
            type Value = Env;
            fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                f.write_str("names with their values")
            }
            fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<Env, M::Error> {
                let mut env = Env::default();
                while let Some((name, value)) = map.next_entry::<String, String>()? {
                    env.push(&name, &Zeroizing::new(value));
                }
                Ok(env)
            }
            fn visit_unit<E>(self) -> Result<Env, E> {
                Ok(Env::default())
            }
        }
        d.deserialize_any(Read)
    }
}

#[derive(Default, Deserialize)]
#[serde(default)]
pub(super) struct Tool {
    #[serde(alias = "serverUrl", alias = "httpUrl")]
    pub url: Option<Address>,
    pub command: Option<Command>,
    pub args: Arguments,
    /// The folder it is started in.
    pub cwd: Option<String>,
    pub enabled: Option<bool>,
    pub disabled: bool,
    #[serde(alias = "http_headers")]
    headers: Filled,
    pub env: Env,
    #[serde(alias = "bearer_token_env_var", alias = "bearerTokenEnvVar")]
    token: Filled,
    #[serde(alias = "apiKey")]
    api_key: Filled,
    #[serde(rename = "secret")]
    other_secret: Filled,
    variables: Filled,
    oauth: Filled,
    #[serde(skip)]
    pub secret: bool,
}

impl Tool {
    pub fn target(mut self) -> Option<Target> {
        let mut target = match (self.url, self.command) {
            (Some(Address(url)), None) => url?,
            (None, Some(command)) => {
                let is_package = matches!(command.file.as_deref(), Some("npx" | "uvx" | "bunx"));
                let package = self.args.package.filter(|_| is_package);
                let hash = if package.is_some() {
                    self.args.package_hash
                } else {
                    self.args.hash
                };
                let (package, version) = match package {
                    Some((id, v)) => (Some(id), v),
                    None => (None, None),
                };
                let at = match command.file {
                    Some(file) => SeenWhere::Program { file },
                    None => SeenWhere::NotSaid,
                };
                self.env.marks.sort();
                let args = hex(&hash.finalize());
                let mut marks = vec![command.mark.as_str(), args.as_str()];
                marks.extend(self.env.marks.iter().map(String::as_str));
                let folder = self.cwd.as_deref().map(|one| mark(&["cwd", one]));
                marks.extend(folder.as_deref());
                Target {
                    mark: mark(&marks),
                    is_from_here: self.env.is_from_here
                        || self.cwd.as_deref().is_some_and(is_relative)
                        || if package.is_some() {
                            self.args.rest_is_from_here
                        } else {
                            command.is_from_here || self.args.is_from_here
                        },
                    package,
                    secret: self.args.secret || matches!(at, SeenWhere::NotSaid),
                    at,
                    version,
                }
            }
            _ => return None,
        };
        target.secret |= self.secret
            || self.env.is_filled
            || [
                self.headers,
                self.token,
                self.api_key,
                self.variables,
                self.oauth,
                self.other_secret,
            ]
            .iter()
            .any(|Filled(it)| *it);
        Some(target)
    }
}
