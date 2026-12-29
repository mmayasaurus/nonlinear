//! Bounds connections that haven't shown a key: how many may be here at once, and how many
//! bytes they may hold together.
//!
//! Every request and every line without a key is a stranger's, also on a connection that is used
//! again. A good key takes the connection out of here until its next request.
//!
//! If there is no more room, somebody has to go. First the address that holds the most is
//! looked for, and then whoever has done the least there for the longest. Behind a proxy on the
//! same computer all have one address, so there only the second part tells them apart.

use std::cmp::Reverse;
use std::collections::{BTreeMap, HashMap};
use std::future::poll_fn;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::task::{Context, Poll};

use futures_util::task::AtomicWaker;

pub(crate) struct Strangers {
    most: Option<usize>,
    most_bytes: Option<u64>,
    here: Mutex<Here>,
}

#[derive(Default)]
struct Here {
    /// Counts up, so that whoever moved last has the highest number.
    clock: u64,
    next: u64,
    bytes: u64,
    all: BTreeMap<u64, Stranger>,
}

struct Stranger {
    guest: Arc<Guest>,
    bytes: u64,
    /// How many of those bytes bring its first message closer to its end.
    useful: u64,
    done: Done,
    moved: u64,
}

/// How far a stranger has come. Whoever is further stays longer.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Done {
    /// It has asked for nothing yet, or was refused.
    Nothing,
    /// It has asked for a file or a line.
    Asked,
    /// Some of its first message is here.
    Begun,
    /// More than half of its first message is here.
    MostlyHere,
}

/// One connection, whoever uses it at the moment.
pub(crate) struct Guest {
    id: u64,
    from: IpAddr,
    strangers: Arc<Strangers>,
    is_stranger: AtomicBool,
    is_sent_away: AtomicBool,
    /// Whether the present request came with a good key.
    pub(crate) has_shown_a_key: AtomicBool,
    /// Wakes the connection when it is sent away, and when it may read on.
    pub(crate) waker: AtomicWaker,
}

/// Which connections count as one address. One home can have 2^64 addresses of the newer kind.
fn address(ip: IpAddr) -> IpAddr {
    match ip.to_canonical() {
        ip if ip.is_loopback() => Ipv4Addr::LOCALHOST.into(),
        IpAddr::V6(ip) => Ipv6Addr::from_bits(ip.to_bits() & !u128::from(u64::MAX)).into(),
        ip => ip,
    }
}

impl Here {
    fn leave(&mut self, id: u64) -> Option<Stranger> {
        let stranger = self.all.remove(&id)?;
        self.bytes -= stranger.bytes;
        Some(stranger)
    }

    fn send_away(&mut self, id: u64) {
        if let Some(stranger) = self.leave(id) {
            let guest = stranger.guest;
            guest.is_sent_away.store(true, Ordering::Release);
            guest.waker.wake();
        }
    }

    /// Who has to go when places or bytes run out. Never whoever asks for them.
    fn who_goes(&self, asks: u64, bytes: bool) -> Option<u64> {
        let mut held: HashMap<IpAddr, u64> = HashMap::new();
        for it in self.all.values() {
            *held.entry(it.guest.from).or_default() += if bytes { it.bytes } else { 1 };
        }
        let others = self.all.iter().filter(|(id, _)| **id != asks);
        others
            .filter(|(_, it)| !bytes || it.bytes > 0)
            .min_by_key(|(_, it)| {
                let useless = if bytes { it.bytes - it.useful } else { 0 };
                (
                    Reverse(held[&it.guest.from]),
                    it.done == Done::MostlyHere,
                    Reverse(useless),
                    it.done,
                    it.moved,
                )
            })
            .map(|(id, _)| *id)
    }
}

impl Strangers {
    pub(crate) fn new(most: Option<usize>, most_bytes: Option<u64>) -> Strangers {
        Strangers {
            most,
            most_bytes,
            here: Mutex::default(),
        }
    }

    fn here(&self) -> MutexGuard<'_, Here> {
        self.here.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl Guest {
    /// Somebody new, and so a stranger.
    pub(crate) fn new(strangers: Arc<Strangers>, ip: IpAddr) -> Arc<Guest> {
        let id = {
            let mut here = strangers.here();
            here.next += 1;
            here.next
        };
        let guest = Arc::new(Guest {
            id,
            from: address(ip),
            strangers,
            is_stranger: AtomicBool::new(false),
            is_sent_away: AtomicBool::new(false),
            has_shown_a_key: AtomicBool::new(false),
            waker: AtomicWaker::new(),
        });
        guest.is_a_stranger_again();
        guest
    }

    pub(crate) fn is_stranger(&self) -> bool {
        self.is_stranger.load(Ordering::Acquire)
    }

    pub(crate) fn is_sent_away(&self) -> bool {
        self.is_sent_away.load(Ordering::Acquire)
    }

    pub(crate) async fn sent_away(&self) {
        poll_fn(|cx: &mut Context<'_>| {
            self.waker.register(cx.waker());
            if self.is_sent_away() {
                Poll::Ready(())
            } else {
                Poll::Pending
            }
        })
        .await;
    }

    /// Somebody uses it who hasn't shown a key.
    pub(crate) fn is_a_stranger_again(self: &Arc<Self>) {
        let mut here = self.strangers.here();
        if self.is_stranger() {
            return;
        }
        while self.strangers.most.is_some_and(|n| here.all.len() >= n) {
            let Some(goes) = here.who_goes(self.id, false) else {
                break;
            };
            here.send_away(goes);
        }
        here.clock += 1;
        let stranger = Stranger {
            guest: self.clone(),
            bytes: 0,
            useful: 0,
            done: Done::Nothing,
            moved: here.clock,
        };
        here.all.insert(self.id, stranger);
        self.is_stranger.store(true, Ordering::Release);
    }

    /// It has shown a good key, so nothing here is about it any more.
    pub(crate) fn is_known(&self) {
        let mut here = self.strangers.here();
        here.leave(self.id);
        self.has_shown_a_key.store(true, Ordering::Release);
        self.is_stranger.store(false, Ordering::Release);
        self.is_sent_away.store(false, Ordering::Release);
    }

    /// The connection is gone, and all that it held with it.
    pub(crate) fn is_gone(&self) {
        self.strangers.here().leave(self.id);
    }

    pub(crate) fn send_away(&self) {
        self.strangers.here().send_away(self.id);
    }

    /// Counts what a stranger makes the carrier hold. If that is too much for all of them
    /// together, others go. If it is too much for one alone, it goes itself: `false`.
    pub(crate) fn holds(&self, more: u64) -> bool {
        let mut here = self.strangers.here();
        let Some(has) = here.all.get(&self.id).map(|it| it.bytes) else {
            return false;
        };
        if let Some(most) = self.strangers.most_bytes {
            if has.saturating_add(more) > most {
                here.send_away(self.id);
                return false;
            }
            while here.bytes.saturating_add(more) > most {
                let Some(goes) = here.who_goes(self.id, true) else {
                    break;
                };
                here.send_away(goes);
            }
        }
        // Without a limit somebody can claim 2^64 - 1 more than once.
        let more = more.min(u64::MAX - here.bytes);
        here.bytes += more;
        if let Some(it) = here.all.get_mut(&self.id) {
            it.bytes += more;
        }
        true
    }

    /// What it held until now is really gone.
    pub(crate) fn holds_nothing(&self) {
        let mut here = self.strangers.here();
        let Some(it) = here.all.get_mut(&self.id) else {
            return;
        };
        it.useful = 0;
        let bytes = std::mem::take(&mut it.bytes);
        here.bytes -= bytes;
    }

    /// It has come this far, with so many bytes of its first message.
    pub(crate) fn has_done(&self, done: Done, useful: u64) {
        let mut here = self.strangers.here();
        here.clock += 1;
        let now = here.clock;
        if let Some(it) = here.all.get_mut(&self.id) {
            it.useful = useful.min(it.bytes);
            it.done = done;
            it.moved = now;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PROXY: [u8; 4] = [127, 0, 0, 1];
    const CROWD: [u8; 4] = [10, 0, 0, 1];
    const HONEST: [u8; 4] = [10, 0, 0, 2];

    fn at_most(places: usize, bytes: u64) -> Arc<Strangers> {
        Arc::new(Strangers::new(Some(places), Some(bytes)))
    }

    fn from(strangers: &Arc<Strangers>, ip: [u8; 4]) -> Arc<Guest> {
        Guest::new(strangers.clone(), ip.into())
    }

    /// A line that has sent so much of a message.
    fn line(strangers: &Arc<Strangers>, ip: [u8; 4], here: u64, of: u64) -> Arc<Guest> {
        let guest = from(strangers, ip);
        assert!(guest.holds(of));
        let done = if here * 2 > of {
            Done::MostlyHere
        } else {
            Done::Begun
        };
        guest.has_done(done, here);
        guest
    }

    #[test]
    fn a_crowded_address_sends_away_its_own() {
        let strangers = at_most(3, 1000);
        let first = from(&strangers, CROWD);
        let honest = from(&strangers, HONEST);
        // However far they have come.
        let crowd: Vec<_> = (0..5).map(|_| line(&strangers, CROWD, 9, 10)).collect();
        assert!(first.is_sent_away());
        assert!(!honest.is_sent_away());
        assert_eq!(crowd.iter().filter(|g| !g.is_sent_away()).count(), 2);
    }

    #[test]
    fn whoever_did_the_least_for_the_longest_goes_first() {
        let strangers = at_most(5, 1000);
        let mostly = line(&strangers, PROXY, 60, 100);
        let begun = line(&strangers, PROXY, 40, 100);
        let asked = from(&strangers, PROXY);
        asked.has_done(Done::Asked, 0);
        let first = from(&strangers, PROXY);
        let second = from(&strangers, PROXY);
        for goes in [&first, &second] {
            assert!(!goes.is_sent_away());
            line(&strangers, PROXY, 3, 4);
            assert!(goes.is_sent_away());
        }
        for goes in [&asked, &begun, &mostly] {
            assert!(!goes.is_sent_away());
            // These come further than all before them, so nobody else is left to go.
            line(&strangers, PROXY, 3, 4);
            assert!(goes.is_sent_away());
        }
    }

    #[test]
    fn whoever_claims_the_most_and_sends_the_least_gives_its_bytes_back() {
        let strangers = at_most(10, 1000);
        let phone = line(&strangers, PROXY, 60, 200);
        let honest = line(&strangers, PROXY, 300, 400);
        let claims = line(&strangers, PROXY, 0, 350);
        let asks = from(&strangers, PROXY);
        assert!(asks.holds(100));
        assert!(claims.is_sent_away());
        assert!(!phone.is_sent_away() && !honest.is_sent_away());
        // Now only these two are left. The one with more than half stays.
        assert!(asks.holds(400));
        assert!(phone.is_sent_away());
        assert!(!honest.is_sent_away());
    }

    #[test]
    fn too_much_for_one_alone_sends_nobody_else_away() {
        let strangers = at_most(4, 1000);
        let other = line(&strangers, HONEST, 1, 200);
        let greedy = from(&strangers, CROWD);
        assert!(!greedy.holds(1001));
        assert!(greedy.is_sent_away());
        assert!(!other.is_sent_away());
    }

    #[test]
    fn a_good_key_gives_back_place_and_bytes_until_the_next_request() {
        let strangers = at_most(1, 1000);
        let known = from(&strangers, PROXY);
        assert!(known.holds(900));
        known.is_known();
        let other = from(&strangers, PROXY);
        assert!(other.holds(1000));
        assert!(!known.is_sent_away() && !other.is_sent_away());
        known.is_a_stranger_again();
        assert!(other.is_sent_away());
        assert!(known.holds(1000));
        // A key that comes at the last moment still counts.
        let next = from(&strangers, PROXY);
        assert!(known.is_sent_away());
        known.is_known();
        assert!(!known.is_sent_away() && !next.is_sent_away());
    }

    #[test]
    fn bytes_come_back_once_and_only_when_they_are_gone() {
        let strangers = at_most(10, 1000);
        let one = from(&strangers, PROXY);
        assert!(one.holds(600));
        one.has_done(Done::Begun, 100);
        assert_eq!(strangers.here().bytes, 600);
        one.holds_nothing();
        one.is_gone();
        one.is_gone();
        assert_eq!(strangers.here().bytes, 0);
        assert!(strangers.here().all.is_empty());
        let endless = Arc::new(Strangers::new(None, None));
        let (a, b) = (from(&endless, PROXY), from(&endless, PROXY));
        assert!(a.holds(u64::MAX) && b.holds(u64::MAX) && a.holds(u64::MAX));
        a.is_gone();
        b.is_gone();
        assert_eq!(endless.here().bytes, 0);
    }

    #[test]
    fn one_home_counts_as_one_address() {
        let same = |a: &str, b: &str| {
            let of = |text: &str| text.parse().map(address);
            of(a) == of(b)
        };
        assert!(same("2001:db8::1", "2001:db8::ffff:1"));
        assert!(!same("2001:db8::1", "2001:db8:0:1::1"));
        assert!(same("::ffff:10.0.0.1", "10.0.0.1"));
        assert!(same("::1", "127.0.0.1"));
        assert!(!same("10.0.0.1", "10.0.0.2"));
    }
}
