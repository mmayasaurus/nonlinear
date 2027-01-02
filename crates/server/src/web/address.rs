//! Which computer an address means: this Mac, one in its network, or one on the internet.

use std::fmt;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

/// Where clouds hand out their own sign-ins to whoever asks from inside. No page is there, so
/// these stay closed whatever the owner allows. Each has its line in `docs/addresses.txt`.
pub const CLOUDS: [&str; 9] = [
    "100.100.100.200",
    "168.63.129.16",
    "169.254.169.254",
    "169.254.170.2",
    "169.254.170.23",
    "192.0.0.192",
    "fd00:ec2::23",
    "fd00:ec2::254",
    "fd20:ce::254",
];

/// A computer as a page names it. Two ways to write the same one are equal.
#[derive(Clone, PartialEq, Eq, Hash)]
pub enum Host {
    /// In small letters, without a dot at its end.
    Name(String),
    Ip(IpAddr),
}

/// Not the name itself, so that it can't get into a log by accident.
impl fmt::Debug for Host {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Host::Name(_) => "Name(…)",
            Host::Ip(_) => "Ip(…)",
        })
    }
}

impl Host {
    /// Also takes the old ways to write a number, such as `127.1` or `0x7f000001`. One dot at the end
    /// is an ordinary way to write any of them, and goes first. Whoever takes a name from a page asks
    /// `is_no_host` too.
    pub fn name(text: &str) -> Host {
        let text = text.strip_suffix('.').unwrap_or(text);
        let inner = text
            .strip_prefix('[')
            .and_then(|text| text.strip_suffix(']'));
        if let Ok(ip) = inner.unwrap_or(text).parse() {
            return Host::ip(ip);
        }
        match old_number(text) {
            Some(ip) => Host::ip(ip.into()),
            None => Host::Name(text.to_ascii_lowercase()),
        }
    }

    pub fn ip(ip: IpAddr) -> Host {
        Host::Ip(plain(ip))
    }

    /// Whether nobody can have such a name, though one program may read it as an address and the next
    /// one doesn't. That is so if there is nothing between two dots, as in `localhost..`. And if the
    /// last part is a number: the URL standard (<https://url.spec.whatwg.org/#host-parsing>, "ends in
    /// a number") takes that for an address or for a mistake, and never for a name.
    pub(super) fn is_no_host(&self) -> bool {
        let Host::Name(name) = self else {
            return false;
        };
        let last = name.rsplit('.').next().unwrap_or_default();
        let sixteens = last.strip_prefix("0x");
        name.split('.').any(str::is_empty)
            || last.bytes().all(|one| one.is_ascii_digit())
            || sixteens.is_some_and(|rest| rest.bytes().all(|one| one.is_ascii_hexdigit()))
    }

    /// Names that always mean this Mac.
    pub(super) fn is_localhost(&self) -> bool {
        matches!(self, Host::Name(name) if name == "localhost" || name.ends_with(".localhost"))
    }

    /// Names that only mean something at home: on this Mac, in its network or inside a cloud. A
    /// proxy may know another computer by them, so they are never handed on.
    pub(super) fn is_of_home(&self) -> bool {
        const ENDS: [&str; 4] = [".localhost", ".local", ".internal", ".home.arpa"];
        match self {
            Host::Name(name) => !name.contains('.') || ENDS.iter().any(|end| name.ends_with(end)),
            Host::Ip(_) => false,
        }
    }
}

/// One to four parts, each in tens, in eights with a `0` in front, or in sixteens with `0x`. The
/// last part fills up what is left. Every browser and the Mac itself read it that way.
fn old_number(text: &str) -> Option<Ipv4Addr> {
    let parts: Vec<u32> = text.split('.').map(old_part).collect::<Option<_>>()?;
    let (last, first) = parts.split_last()?;
    if first.len() > 3 || first.iter().any(|part| *part > 255) {
        return None;
    }
    let left = 32 - 8 * u32::try_from(first.len()).ok()?;
    if u64::from(*last) >= 1 << left {
        return None;
    }
    let high = first
        .iter()
        .fold(0_u64, |all, part| (all << 8) | u64::from(*part));
    u32::try_from((high << left) | u64::from(*last))
        .ok()
        .map(Ipv4Addr::from)
}

fn old_part(part: &str) -> Option<u32> {
    let (digits, base) = match part.as_bytes() {
        [b'0', b'x' | b'X'] => return Some(0),
        [b'0', b'x' | b'X', ..] => (&part[2..], 16),
        [b'0', _, ..] => (&part[1..], 8),
        _ => (part, 10),
    };
    // `from_str_radix` would take a sign, too.
    let plain = digits.bytes().all(|one| one.is_ascii_hexdigit());
    plain
        .then(|| u32::from_str_radix(digits, base).ok())
        .flatten()
}

/// The address that is really meant. An address of the newer kind can carry one of the older kind:
/// `::ffff:127.0.0.1`, `::127.0.0.1`, and `64:ff9b::` in networks that only have the newer kind.
fn plain(ip: IpAddr) -> IpAddr {
    let IpAddr::V6(six) = ip.to_canonical() else {
        return ip.to_canonical();
    };
    let [a, b, c, d, e, f, g, h] = six.segments();
    let carries = match [a, b, c, d, e, f] {
        [0, 0, 0, 0, 0, 0] => !matches!((g, h), (0, 0 | 1)),
        [0x64, 0xff9b, 0, 0, 0, 0] => true,
        _ => false,
    };
    if carries {
        Ipv4Addr::from((u32::from(g) << 16) | u32::from(h)).into()
    } else {
        six.into()
    }
}

/// Whether this means this Mac by the address that every computer has for itself, in any form.
pub(super) fn is_loopback(ip: IpAddr) -> bool {
    plain(ip).is_loopback()
}

/// An address of this Mac, and how many of its first bits all in the same network have.
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Network {
    pub mine: IpAddr,
    pub bits: u8,
}

impl fmt::Debug for Network {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "Network(…/{})", self.bits)
    }
}

impl Network {
    /// Whether a computer with this address stands in the same network. A network so wide that it
    /// would be half the internet says nothing about that: some VPNs name one.
    fn has(&self, ip: IpAddr) -> bool {
        let bits = u32::from(self.bits);
        match (self.mine, ip) {
            (IpAddr::V4(mine), IpAddr::V4(ip)) => {
                (8..=32).contains(&bits)
                    && (u32::from(mine) ^ u32::from(ip)).leading_zeros() >= bits
            }
            (IpAddr::V6(mine), IpAddr::V6(ip)) => {
                (32..=128).contains(&bits)
                    && (u128::from(mine) ^ u128::from(ip)).leading_zeros() >= bits
            }
            _ => false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Place {
    ThisMac,
    /// Another computer in a network of this Mac.
    Near,
    Cloud,
    Web,
    /// No single computer, or nobody's yet.
    Nowhere,
}

pub(super) fn place(ip: IpAddr, networks: &[Network]) -> Place {
    let ip = plain(ip);
    if CLOUDS.iter().any(|cloud| cloud.parse() == Ok(ip)) {
        return Place::Cloud;
    }
    // Connecting to `0.0.0.0` or `::` leads to this Mac.
    let here = ip.is_loopback() || ip.is_unspecified() || networks.iter().any(|one| one.mine == ip);
    if here || matches!(ip, IpAddr::V4(four) if four.octets()[0] == 0) {
        return Place::ThisMac;
    }
    if ip.is_multicast() || matches!(ip, IpAddr::V4(four) if four.octets()[0] >= 240) {
        return Place::Nowhere;
    }
    if networks.iter().any(|one| one.has(ip)) || is_for_networks(ip) {
        return Place::Near;
    }
    if is_public(ip) {
        Place::Web
    } else {
        Place::Nowhere
    }
}

/// The addresses that are set aside for networks of somebody's own.
fn is_for_networks(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(four) => {
            let [a, b, ..] = four.octets();
            four.is_private() || four.is_link_local() || (a == 100 && (64..128).contains(&b))
        }
        // `fec0::` is the old way.
        IpAddr::V6(six) => {
            six.is_unique_local() || six.is_unicast_link_local() || is_old_local(six)
        }
    }
}

fn is_old_local(six: Ipv6Addr) -> bool {
    six.segments()[0] & 0xffc0 == 0xfec0
}

/// Whether an address belongs to the internet, and to no network of somebody's own.
pub(crate) fn is_public(ip: IpAddr) -> bool {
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
        // All that is given out so far, without the ones that carry an address of the older kind, and
        // without the two ranges that only stand in examples.
        IpAddr::V6(v) => {
            let [a, b, ..] = v.segments();
            let is_example = (a == 0x2001 && b == 0xdb8) || (a == 0x3fff && b < 0x1000);
            (0x2000..0x4000).contains(&a)
                && a != 0x2002
                && !(a == 0x2001 && b < 0x200)
                && !is_example
        }
    }
}
