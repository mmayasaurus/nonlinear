//! `carry/1`: how one speaks with a carrier, the small program that passes sealed pieces on
//! and can read none. `docs/carrier.md` says all of it in words, for somebody who writes one
//! in another language. Whoever changes something here changes it there too.

use std::collections::BTreeMap;
use std::fmt;

use rand::TryRng;
use rand::rngs::SysRng;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::{Ms, hex};

/// The one version of it that there is.
pub const CARRY: u32 = 1;
/// The header of every answer. It lists the versions that the carrier speaks, such as `1, 2`.
/// An answer without it is from something else that sits at that address.
pub const CARRY_HEADER: &str = "nonlinear";
/// Seconds allowed for one message, sent with the WebSocket upgrade.
pub const MESSAGE_HEADER: &str = "nonlinear-message";
pub const MESSAGE_SECONDS: u64 = 3600;
/// Largest piece in bytes, for the wait while mail goes out.
pub const PIECE_HEADER: &str = "nonlinear-piece";
pub const PIECE_BYTES: u64 = 600 * 1024;
pub const ALLOWANCES_MOST: usize = 100;

/// An unlimited upload still ends on a socket error.
pub fn message_time(value: &str) -> Option<std::time::Duration> {
    if value == "none" {
        return Some(std::time::Duration::MAX);
    }
    value
        .parse::<u64>()
        .ok()
        .filter(|n| (1..=NUMBER_MOST).contains(n))
        .map(std::time::Duration::from_secs)
}

/// The largest answer a client reads, also the safe size for a line without a piece limit.
pub const ANSWER_MOST: u64 = 64 * 1024 * 1024;
/// The longest open head, in bytes.
pub const HEAD_MOST: usize = 1000;
/// The highest number that every language keeps exactly.
pub const NUMBER_MOST: u64 = (1 << 53) - 1;
/// So many times `piece` is the most that the frames of one exchange, or of one answer, may
/// have together.
pub const TOGETHER: u64 = 4;
/// Even an empty part costs a frame in memory and may need a refusal of its own.
pub const FRAMES_MOST: usize = 4096;
/// A place counts as looked at for so long after somebody asked with `looking=1`.
pub const LOOKED_AT: Ms = 30_000;
/// The longest that a request may be held, in seconds.
pub const WAIT_MOST: u64 = 60;

/// What goes with every file of the phone's app. The checksum is the one that the window's
/// own page has.
pub const APP_HEADERS: [(&str, &str); 5] = [
    (
        "content-security-policy",
        "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; \
         style-src 'self' 'sha256-38RhXrc7EdReTKsOm23ZPOCUgniTUUcjky8QOOrQx6o='; \
         img-src 'self' blob: data:; media-src blob:; font-src 'self'; \
         connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-src 'none'; \
         base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    ),
    ("x-content-type-options", "nosniff"),
    ("referrer-policy", "no-referrer"),
    ("x-robots-tag", "noindex"),
    (
        "permissions-policy",
        "camera=(self), microphone=(), geolocation=()",
    ),
];

/// 32 bytes, written as 64 of the letters `0` to `9` and `a` to `f`.
fn is_hex(text: &str) -> bool {
    text.len() == 64 && text.bytes().all(|c| matches!(c, b'0'..=b'9' | b'a'..=b'f'))
}

fn random() -> Result<String, String> {
    let mut random = [0; 32];
    SysRng
        .try_fill_bytes(&mut random)
        .map_err(|error| format!("The computer couldn't make a random key. Details: {error}"))?;
    Ok(hex(&random))
}

/// The name of a place. It is random, so it says nothing, not even whose it is.
#[derive(Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct PlaceId(String);

/// The fingerprint of a door key: the SHA-256 of its 64 letters.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct KeyHash(String);

/// Opens a door, and no text. It never shows itself.
#[derive(Clone, PartialEq, Eq)]
pub struct DoorKey(String);

macro_rules! letters {
    ($name:ident, $what:literal) => {
        impl TryFrom<String> for $name {
            type Error = &'static str;

            fn try_from(text: String) -> Result<Self, Self::Error> {
                if is_hex(&text) {
                    Ok($name(text))
                } else {
                    Err(concat!($what, " has 64 letters, 0 to 9 and a to f"))
                }
            }
        }

        impl From<$name> for String {
            fn from(it: $name) -> String {
                it.0
            }
        }

        impl $name {
            pub fn as_str(&self) -> &str {
                &self.0
            }
        }
    };
}
letters!(PlaceId, "The name of a place");
letters!(KeyHash, "A fingerprint");
letters!(DoorKey, "A door key");

impl PlaceId {
    pub fn random() -> Result<PlaceId, String> {
        random().map(PlaceId)
    }
}

impl DoorKey {
    pub fn random() -> Result<DoorKey, String> {
        random().map(DoorKey)
    }

    pub fn hash(&self) -> KeyHash {
        KeyHash(hex(&Sha256::digest(&self.0)))
    }
}

impl fmt::Debug for DoorKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("DoorKey(not shown)")
    }
}

/// What a carrier says about itself.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct About {
    pub speaks: Vec<u32>,
    pub program: String,
    pub version: String,
    pub parts: Vec<CarrierPart>,
    pub limits: CarrierLimits,
    /// Only the home sees how many calls came through each place today.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub requests_today: BTreeMap<PlaceId, u64>,
    #[serde(default)]
    pub numbered: bool,
    #[serde(default)]
    pub measured: bool,
    /// The home needs its current choices before changing them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub live: Option<LiveLimits>,
    /// Room bundles by opaque person id. Only their home sees this.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub live_today: BTreeMap<PlaceId, u64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CarrierPart {
    Box,
    App,
    Wait,
    Log,
    Line,
    Room,
    /// One of a newer carrier. It breaks no older home.
    #[serde(other)]
    Unknown,
}

/// `None` everywhere is "none that I know of".
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct CarrierLimits {
    /// The bytes of one frame, head and all.
    pub piece: Option<u64>,
    /// The bytes of mail that may wait for the home in one place.
    pub waiting: Option<u64>,
    /// A carrier can set a lower limit than the one for every bundle.
    pub frames: Option<usize>,
    pub places: Option<u64>,
    pub lines: Option<u64>,
    pub door_lines: Option<u64>,
    /// The bytes of everything that one home keeps there.
    pub stored: Option<u64>,
    pub allowance: Vec<Allowance>,
}

impl CarrierLimits {
    pub fn frame_limit(&self) -> usize {
        self.frames.unwrap_or(FRAMES_MOST).clamp(1, FRAMES_MOST)
    }

    /// The most that the frames of one exchange may have together.
    pub fn together(&self) -> Option<u64> {
        self.piece.map(|piece| piece.saturating_mul(TOGETHER))
    }
}

/// What a day or a month has.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Allowance {
    pub of: Of,
    pub most: u64,
    /// `None`: the carrier doesn't know, so the home counts.
    pub used: Option<u64>,
    pub ends_at: Ms,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Of {
    Requests,
    Rows,
    Messages,
    /// Bytes that go out.
    Out,
    #[serde(other)]
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PlaceKind {
    Box,
    Log,
    Room,
}

/// One who may come in, by the fingerprint of their key.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DoorHash {
    pub hash: KeyHash,
    pub may: May,
    /// How many messages a second an open line of theirs may send. `None`: no end.
    #[serde(default)]
    pub most: Option<f32>,
    /// First mark this door can read in a log, inclusive.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub first: Option<Mark>,
    /// The home gives all of one person's room doors the same random name.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub person: Option<PlaceId>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum May {
    Take,
    Put,
    Both,
}

impl May {
    pub fn take(self) -> bool {
        self != May::Put
    }

    pub fn put(self) -> bool {
        self != May::Take
    }
}

/// A place as it is from now on. Whoever isn't among the doors is out.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlaceNow {
    pub kind: PlaceKind,
    pub doors: Vec<DoorHash>,
    /// It goes by itself then. `None`: it stays.
    pub until: Option<Ms>,
    /// The one other address whose page may speak to this place, such as
    /// `https://app.example`.
    pub app_at: Option<String>,
}

/// Which way a frame goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub enum Way {
    ToPhone,
    ToMac,
    /// Everybody with a door. Only in a log.
    ToAll,
}

/// The open head of a frame: all that a carrier learns about it. It may hold more, and that
/// is handed on as it came.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Head {
    pub v: u8,
    pub mailbox: String,
    #[serde(deserialize_with = "way_as_text")]
    pub way: Way,
    /// Mail has series 0.
    pub series: i64,
    pub n: u64,
    /// Which piece, from 1, and of how many. Each has a number `n` of its own.
    pub piece: (u16, u16),
    /// The ones before this whole may go once all its pieces are there.
    pub fresh: bool,
}

// Serde would also accept a direction written as an object.
fn way_as_text<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Way, D::Error> {
    use serde::de::IntoDeserializer;
    Way::deserialize(String::deserialize(d)?.into_deserializer())
}

/// 2 bytes with the length of the head, the higher one first, then the head as JSON, then
/// what is sealed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Frame(pub Vec<u8>);

impl Frame {
    /// `None` if the head is too long, which only a `mailbox` that is no name of a place can be.
    pub fn new(head: &Head, sealed: &[u8]) -> Option<Frame> {
        let head = serde_json::to_vec(head).ok()?;
        let length = u16::try_from(head.len()).ok()?;
        (head.len() <= HEAD_MOST)
            .then(|| Frame([&length.to_be_bytes()[..], head.as_slice(), sealed].concat()))
    }

    /// `None` if this can't be a frame, by its shape alone.
    pub fn head(&self) -> Option<Head> {
        self.head_any_version().filter(|h| h.v == 1)
    }

    /// Only after opening the seal can we tell the reader to update.
    pub fn head_any_version(&self) -> Option<Head> {
        let (length, rest) = self.0.split_first_chunk::<2>()?;
        let length = usize::from(u16::from_be_bytes(*length));
        let json = rest.get(..length)?;
        // Serde also reads a struct from a list in field order. The page
        // and the carrier need an object with the fields named.
        if length > HEAD_MOST || !json.trim_ascii_start().starts_with(b"{") {
            return None;
        }
        let head: Head = serde_json::from_str(std::str::from_utf8(json).ok()?).ok()?;
        let (piece, of) = head.piece;
        let fits = is_hex(&head.mailbox)
            && (1..=NUMBER_MOST).contains(&head.n)
            && u64::try_from(head.series).is_ok_and(|series| series <= NUMBER_MOST)
            && (1..=of).contains(&piece)
            && u64::from(piece) <= head.n;
        fits.then_some(head)
    }

    pub fn len(&self) -> u64 {
        self.0.len() as u64
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

/// How far somebody has come. The series counts first, then the number.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[cfg_attr(feature = "types", derive(ts_rs::TS), ts(export))]
pub struct Mark {
    pub series: i64,
    pub n: u64,
}

impl From<&Head> for Mark {
    fn from(head: &Head) -> Mark {
        Mark {
            series: head.series,
            n: head.n,
        }
    }
}

/// A mark in the mail of one place.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MailMark {
    pub place: PlaceId,
    #[serde(flatten)]
    pub mark: Mark,
}

/// What the home sends in one exchange.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Up {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub live: Option<LiveLimits>,
    #[serde(default)]
    pub taken: Vec<MailMark>,
    /// Release just these frames. A gap is not an acknowledgement.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub send_again: Vec<MailMark>,
    #[serde(skip)]
    pub frames: Vec<Frame>,
}

/// What it gets back.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Down {
    /// By the carrier's clock.
    pub now: Ms,
    /// The places that somebody is looking at.
    pub looking: Vec<PlaceId>,
    /// How many were sent away since the carrier last started. So it can begin at 0 again.
    pub strangers: u64,
    /// The frames that it didn't take. All the others are kept.
    pub not_taken: Vec<NotTaken>,
    /// There is more mail than this.
    pub more: bool,
    #[serde(skip)]
    pub mail: Vec<Frame>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NotTaken {
    /// Which one, counted from 0 in the order in which they were sent.
    pub frame: usize,
    pub why: WhyNot,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WhyNot {
    /// There is no such place, or it is closed.
    NoPlace,
    /// It is no frame, or it goes the wrong way for that place.
    Misfit,
    TooBig,
    Full,
    #[serde(other)]
    Unknown,
}

/// What somebody at a door gets.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Frames {
    /// By the carrier's clock, as `home_at` is.
    pub now: Ms,
    /// When the home was last here.
    pub home_at: Option<Ms>,
    /// There are more frames than these.
    pub more: bool,
    #[serde(skip)]
    pub frames: Vec<Frame>,
}

/// What became of a frame that somebody put into a place.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Taken {
    New,
    /// One with that number is there, or the home has had it. This one wasn't kept.
    Before,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PutAnswer {
    pub taken: Taken,
}

/// What comes with a refusal. Each status uses one of them.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct No {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub most: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub until: Option<Ms>,
}

/// Several things in one body: each has 4 bytes with its length, the highest first. The first
/// is JSON, and all others are frames.
pub fn bundle<T: Serialize>(first: &T, frames: &[Frame]) -> serde_json::Result<Vec<u8>> {
    let first = serde_json::to_vec(first)?;
    let mut all = Vec::with_capacity(
        first.len() + 4 + frames.iter().map(|one| one.0.len() + 4).sum::<usize>(),
    );
    for part in std::iter::once(&first).chain(frames.iter().map(|frame| &frame.0)) {
        let length = u32::try_from(part.len())
            .map_err(|_| serde::ser::Error::custom("a part of 4 GB or more"))?;
        all.extend(length.to_be_bytes());
        all.extend(part);
    }
    Ok(all)
}

/// The other way round. `None` if it isn't one, or was cut off.
pub fn unbundle<T: DeserializeOwned>(mut all: &[u8]) -> Option<(T, Vec<Frame>)> {
    let mut next = || -> Option<&[u8]> {
        let (length, rest) = all.split_first_chunk::<4>()?;
        let length = usize::try_from(u32::from_be_bytes(*length)).ok()?;
        let (part, rest) = rest.split_at_checked(length)?;
        all = rest;
        Some(part)
    };
    let first = serde_json::from_slice(next()?).ok()?;
    let mut frames = Vec::new();
    while let Some(part) = next() {
        if frames.len() == FRAMES_MOST {
            return None;
        }
        frames.push(Frame(part.to_vec()));
    }
    all.is_empty().then_some((first, frames))
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AtDoor {
    pub place: PlaceId,
    #[serde(with = "line_key")]
    pub key: DoorKey,
    #[serde(default)]
    pub after: Mark,
    #[serde(default)]
    pub looking: bool,
}

// Only the first message of a line may write a door key into JSON.
mod line_key {
    use super::*;
    pub fn serialize<S: serde::Serializer>(key: &DoorKey, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(key.as_str())
    }
    pub fn deserialize<'de, D: serde::Deserializer<'de>>(d: D) -> Result<DoorKey, D::Error> {
        DoorKey::try_from(String::deserialize(d)?).map_err(serde::de::Error::custom)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct LiveLimits {
    pub per_second: Option<u64>,
    pub per_day: Option<u64>,
    pub person_day: Option<u64>,
    pub early_wait: Option<u64>,
    pub look_ms: Option<u64>,
    pub most_bytes: Option<u64>,
}
impl Default for LiveLimits {
    fn default() -> Self {
        Self {
            per_second: Some(20),
            per_day: Some(2_000_000),
            person_day: Some(100_000),
            early_wait: Some(1000),
            look_ms: Some(1000),
            most_bytes: Some(65536),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Say {
    /// For a carrier without numbered rooms. The same question keeps its number.
    First {
        place: PlaceId,
        id: PlaceId,
    },
    Looking {
        place: PlaceId,
        yes: bool,
    },
    Mail,
    Live,
    Look,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum News {
    First(u64),
    UsedUp {
        until: Ms,
    },
    Open,
    Step,
    Looking,
    Posted(Taken),
    Full,
    Live {
        number: Option<u64>,
        look: bool,
    },
    Pace {
        ms: u64,
        accepted: bool,
    },
    Wait {
        ms: u64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        place: Option<PlaceId>,
    },
    TooBig {
        place: PlaceId,
        most: u64,
    },
}

/// A bad field in a familiar message should end the line. Only a new kind
/// can safely be skipped, including the frames that belong to it.
pub fn unknown_line_message(data: &[u8]) -> bool {
    use serde_json::Value;
    let Some((value, _)) = unbundle::<Value>(data) else {
        return false;
    };
    let name = match &value {
        Value::String(name) => name,
        Value::Object(map) if map.len() == 1 => match map.keys().next() {
            Some(name) => name,
            None => return false,
        },
        _ => return false,
    };
    !matches!(
        name.as_str(),
        "first"
            | "looking"
            | "mail"
            | "live"
            | "look"
            | "used_up"
            | "open"
            | "step"
            | "posted"
            | "full"
            | "pace"
            | "wait"
            | "too_big"
    )
}
