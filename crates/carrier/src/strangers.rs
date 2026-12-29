//! Bounds connections that haven't shown a key yet: both how many may wait
//! at once, and how many bytes they may hold together.
//!
//! When a limit is reached, the oldest waiting connection of the address
//! holding the most (connections or bytes) is evicted first, breaking ties by
//! age. Behind a reverse proxy or shared NAT every peer shares one address,
//! so this reduces to evicting the oldest waiting connection.

use std::collections::{BTreeMap, HashMap};
use std::net::IpAddr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use tokio::sync::oneshot;

pub(crate) struct Strangers {
    max_count: Option<usize>,
    max_bytes: Option<u64>,
    state: Mutex<State>,
}

#[derive(Default)]
struct State {
    next_id: u64,
    total_bytes: u64,
    entries: BTreeMap<u64, Entry>,
}

struct Entry {
    ip: IpAddr,
    bytes: u64,
    evicted: Arc<AtomicBool>,
    stop: Option<oneshot::Sender<()>>,
}

pub(crate) struct Ticket {
    pub(crate) id: u64,
    pub(crate) ip: IpAddr,
    pub(crate) evicted: Arc<AtomicBool>,
    pub(crate) stop: oneshot::Receiver<()>,
}

impl Strangers {
    pub(crate) fn new(max_count: Option<usize>, max_bytes: Option<u64>) -> Strangers {
        Strangers {
            max_count,
            max_bytes,
            state: Mutex::new(State::default()),
        }
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn evict(state: &mut State, id: u64) {
        if let Some(mut entry) = state.entries.remove(&id) {
            state.total_bytes = state.total_bytes.saturating_sub(entry.bytes);
            entry.evicted.store(true, Ordering::Release);
            if let Some(stop) = entry.stop.take() {
                let _ = stop.send(());
            }
        }
    }

    pub(crate) fn register(&self, ip: IpAddr) -> Ticket {
        let mut guard = self.lock();
        let state = &mut *guard;
        let id = state.next_id;
        state.next_id += 1;
        let evicted = Arc::new(AtomicBool::new(false));
        let (tx, rx) = oneshot::channel();
        if let Some(max) = self.max_count {
            if max == 0 {
                evicted.store(true, Ordering::Release);
                let _ = tx.send(());
                return Ticket {
                    id,
                    ip,
                    evicted,
                    stop: rx,
                };
            }
            while state.entries.len() >= max {
                let Some(victim) = busiest_by_count(&state.entries) else {
                    break;
                };
                Self::evict(state, victim);
            }
        }
        state.entries.insert(
            id,
            Entry {
                ip,
                bytes: 0,
                evicted: evicted.clone(),
                stop: Some(tx),
            },
        );
        Ticket {
            id,
            ip,
            evicted,
            stop: rx,
        }
    }

    /// Moves a waiting HTTP connection into the WebSocket line phase with its
    /// header bytes cleared and a fresh eviction receiver for `lines::run`.
    pub(crate) fn upgrade_line(
        &self,
        id: u64,
        ip: IpAddr,
        evicted: &Arc<AtomicBool>,
    ) -> oneshot::Receiver<()> {
        let mut guard = self.lock();
        let state = &mut *guard;
        let (tx, rx) = oneshot::channel();
        if let Some(entry) = state.entries.get_mut(&id) {
            state.total_bytes = state.total_bytes.saturating_sub(entry.bytes);
            entry.bytes = 0;
            // Dropping the old sender without sending tells HTTP reads it was not evicted.
            entry.stop = Some(tx);
            return rx;
        }
        // If evicted in the tiny gap after HTTP headers finished, re-enter the waiting pool.
        if let Some(max) = self.max_count {
            if max == 0 {
                evicted.store(true, Ordering::Release);
                let _ = tx.send(());
                return rx;
            }
            while state.entries.len() >= max {
                let Some(victim) = busiest_by_count(&state.entries) else {
                    break;
                };
                Self::evict(state, victim);
            }
        }
        evicted.store(false, Ordering::Release);
        state.entries.insert(
            id,
            Entry {
                ip,
                bytes: 0,
                evicted: evicted.clone(),
                stop: Some(tx),
            },
        );
        rx
    }

    /// Charges `add` buffered bytes to `id`. Returns `false` if `id` itself had to be evicted.
    pub(crate) fn charge(&self, id: u64, add: u64) -> bool {
        let mut guard = self.lock();
        let state = &mut *guard;
        let Some(current) = state.entries.get(&id).map(|e| e.bytes) else {
            return false;
        };
        if let Some(max) = self.max_bytes {
            // Do not evict other waiting connections if this one alone exceeds the ceiling.
            if current.saturating_add(add) > max {
                Self::evict(state, id);
                return false;
            }
            while state.total_bytes.saturating_add(add) > max {
                let Some(victim) = busiest_by_bytes(&state.entries, id) else {
                    Self::evict(state, id);
                    return false;
                };
                Self::evict(state, victim);
            }
        }
        if let Some(entry) = state.entries.get_mut(&id) {
            entry.bytes = entry.bytes.saturating_add(add);
            state.total_bytes = state.total_bytes.saturating_add(add);
            true
        } else {
            false
        }
    }

    pub(crate) fn reset_bytes(&self, id: u64) {
        let mut guard = self.lock();
        let state = &mut *guard;
        if let Some(entry) = state.entries.get_mut(&id) {
            state.total_bytes = state.total_bytes.saturating_sub(entry.bytes);
            entry.bytes = 0;
        }
    }

    pub(crate) fn evict_self(&self, id: u64) {
        let mut state = self.lock();
        Self::evict(&mut state, id);
    }

    pub(crate) fn release(&self, id: u64) {
        let mut state = self.lock();
        if let Some(entry) = state.entries.remove(&id) {
            state.total_bytes = state.total_bytes.saturating_sub(entry.bytes);
        }
    }
}

fn busiest_by_count(entries: &BTreeMap<u64, Entry>) -> Option<u64> {
    let mut by_ip: HashMap<IpAddr, (usize, u64)> = HashMap::new();
    for (&id, entry) in entries {
        by_ip
            .entry(entry.ip)
            .and_modify(|(n, _)| *n += 1)
            .or_insert((1, id));
    }
    by_ip
        .into_values()
        .max_by(|a, b| a.0.cmp(&b.0).then_with(|| b.1.cmp(&a.1)))
        .map(|(_, oldest)| oldest)
}

fn busiest_by_bytes(entries: &BTreeMap<u64, Entry>, skip: u64) -> Option<u64> {
    let mut by_ip: HashMap<IpAddr, (u64, u64)> = HashMap::new();
    for (&id, entry) in entries {
        if id == skip || entry.bytes == 0 {
            continue;
        }
        by_ip
            .entry(entry.ip)
            .and_modify(|(bytes, _)| *bytes = bytes.saturating_add(entry.bytes))
            .or_insert((entry.bytes, id));
    }
    by_ip
        .into_values()
        .max_by(|a, b| a.0.cmp(&b.0).then_with(|| b.1.cmp(&a.1)))
        .map(|(_, oldest)| oldest)
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;
    use std::net::Ipv4Addr;

    #[test]
    fn a_flooding_address_evicts_itself_before_an_honest_address() {
        let strangers = Strangers::new(Some(3), None);
        let attacker = IpAddr::V4(Ipv4Addr::new(10, 0, 0, 1));
        let honest = IpAddr::V4(Ipv4Addr::new(10, 0, 0, 2));

        let mut a1 = strangers.register(attacker);
        let mut h = strangers.register(honest);
        let mut a2 = strangers.register(attacker);
        // Fourth connection from attacker must evict a1 (busiest IP), sparing honest h.
        let mut a3 = strangers.register(attacker);
        assert_eq!(a1.stop.try_recv(), Ok(()));
        assert!(a1.evicted.load(Ordering::Acquire));
        assert!(h.stop.try_recv().is_err());
        assert!(!h.evicted.load(Ordering::Acquire));
        assert!(a2.stop.try_recv().is_err());
        assert!(a3.stop.try_recv().is_err());

        // Fifth from attacker evicts a2, still sparing h.
        let _a4 = strangers.register(attacker);
        assert_eq!(a2.stop.try_recv(), Ok(()));
        assert!(h.stop.try_recv().is_err());
    }

    #[test]
    fn shared_address_evicts_the_oldest_so_a_new_peer_gets_in() {
        let strangers = Strangers::new(Some(2), Some(1000));
        let proxy = IpAddr::V4(Ipv4Addr::LOCALHOST);

        let mut first = strangers.register(proxy);
        assert!(strangers.charge(first.id, 600));
        let mut second = strangers.register(proxy);
        assert!(strangers.charge(second.id, 400));

        // Third connection evicts first (oldest), freeing 600 bytes too.
        let third = strangers.register(proxy);
        assert_eq!(first.stop.try_recv(), Ok(()));
        assert!(second.stop.try_recv().is_err());
        assert!(strangers.charge(third.id, 600));
        assert!(second.stop.try_recv().is_err());

        // Charging 100 more on third evicts second (oldest byte holder).
        assert!(strangers.charge(third.id, 100));
        assert_eq!(second.stop.try_recv(), Ok(()));
    }

    #[test]
    fn one_oversized_stranger_refuses_itself_without_evicting_others() {
        let strangers = Strangers::new(Some(4), Some(1000));
        let honest = IpAddr::V4(Ipv4Addr::new(10, 0, 0, 2));
        let attacker = IpAddr::V4(Ipv4Addr::new(10, 0, 0, 1));

        let mut h = strangers.register(honest);
        assert!(strangers.charge(h.id, 200));
        let mut a = strangers.register(attacker);
        assert!(!strangers.charge(a.id, 1001));
        assert_eq!(a.stop.try_recv(), Ok(()));
        assert!(h.stop.try_recv().is_err());
        assert!(!h.evicted.load(Ordering::Acquire));
    }

    #[test]
    fn releasing_an_admitted_peer_frees_both_slot_and_bytes() {
        let strangers = Strangers::new(Some(1), Some(1000));
        let ip = IpAddr::V4(Ipv4Addr::LOCALHOST);

        let mut admitted = strangers.register(ip);
        assert!(strangers.charge(admitted.id, 900));
        strangers.release(admitted.id);
        // Dropping stop without sending yields Closed, not Ok(()).
        assert!(matches!(
            admitted.stop.try_recv(),
            Err(oneshot::error::TryRecvError::Closed)
        ));
        assert!(!admitted.evicted.load(Ordering::Acquire));

        let next = strangers.register(ip);
        assert!(strangers.charge(next.id, 1000));
    }
}
