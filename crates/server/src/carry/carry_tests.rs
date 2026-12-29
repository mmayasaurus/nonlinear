//! The pace and the count, and what comes from an address where no carrier is. What a carrier
//! does is in `crates/carry-kit`.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::io::{Read, Write};
use std::net::TcpListener;
use std::thread;

use nonlinear_wire::carry::{Allowance, CarrierLimits, Of};

use super::*;

const MONTH: Ms = 30 * 24 * 60 * 60 * 1000;
const NOW: Ms = 1_798_400_000_000;

fn month(used: Option<u64>) -> CarrierLimits {
    let allowance = |of, most| Allowance {
        of,
        most,
        used,
        ends_at: NOW + MONTH,
    };
    CarrierLimits {
        allowance: vec![
            allowance(Of::Messages, 2_000_000),
            allowance(Of::Out, 5_000_000_000),
        ],
        ..CarrierLimits::default()
    }
}

fn every(looking: u32, limits: &CarrierLimits) -> f64 {
    step_every(looking, 4096, Some(0.5), limits, NOW).as_secs_f64()
}

#[test]
fn a_month_lasts_with_the_times_of_the_table() {
    // "A month on the free plan" in the plan: people, seconds. It rounds up.
    for (people, table) in [(5, 8.0), (25, 40.0), (100, 160.0)] {
        let time = every(people, &month(Some(0)));
        assert!(time <= table && time > table * 0.9, "{people}: {time}");
    }
}

#[test]
fn it_slows_down_as_a_month_is_used_up_and_waits_once_it_is() {
    let mut last = 0.0;
    for used in [0, 500_000, 900_000] {
        let time = every(5, &month(Some(used)));
        assert!(time > last, "{used}: {time}");
        last = time;
    }
    assert_eq!(every(5, &month(Some(1_000_000))), MONTH as f64 / 1000.0);
}

#[test]
fn without_an_end_or_with_nobody_there_nothing_is_slowed_down() {
    assert_eq!(every(5, &CarrierLimits::default()), 0.0);
    assert_eq!(step_every(5, 4096, None, &month(None), NOW), Duration::ZERO);
    let over = step_every(5, 4096, Some(0.5), &month(None), NOW + MONTH);
    assert_eq!(over, Duration::ZERO);
}

#[test]
fn we_count_only_where_the_carrier_doesnt_and_anew_each_month() {
    let mut used = Used::default();
    let ours = month(None);
    used.count(Of::Messages, 6, &ours, NOW);
    used.count(Of::Messages, 6, &ours, NOW + 1);
    let of = |used: &Used, limits: &CarrierLimits| {
        let filled = used.fill_in(limits).allowance;
        filled.iter().map(|it| it.used.unwrap()).collect::<Vec<_>>()
    };
    assert_eq!(of(&used, &ours), [12, 0]);
    assert_eq!(of(&used, &month(Some(3))), [3, 3]);
    let mut next = ours;
    next.allowance[0].ends_at += MONTH;
    used.count(Of::Messages, 1, &next, NOW + MONTH);
    assert_eq!(of(&used, &next), [1, 0]);
}

/// What comes of an address where this is said to everything.
fn from(answer: &'static str) -> CarryError {
    let there = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = format!("http://{}", there.local_addr().unwrap());
    let said = thread::spawn(move || {
        let (mut stream, _) = there.accept().unwrap();
        let mut heard = Vec::new();
        while !heard.ends_with(b"\r\n\r\n") {
            let mut byte = [0];
            stream.read_exact(&mut byte).unwrap();
            heard.extend(byte);
        }
        stream.write_all(answer.as_bytes()).unwrap();
    });
    let carrier = OverHttp::new(&address, Some(PATIENCE)).unwrap();
    let error = carrier.about(&DoorKey::random().unwrap()).unwrap_err();
    said.join().unwrap();
    error
}

#[test]
fn what_isnt_a_carrier_is_told_from_one_that_says_no() {
    let page = "HTTP/1.1 200 OK\r\nContent-Length: 14\r\n\r\n<h1>Hello</h1>";
    assert_eq!(
        from(page),
        CarryError::NotACarrier("200 <h1>Hello</h1>".into())
    );
    // Whoever sends us on to another address doesn't get the key there.
    let on = "HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1:9/\r\nContent-Length: 0\r\n\r\n";
    assert_eq!(from(on), CarryError::NotACarrier("302".into()));
    let missing = "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n";
    assert_eq!(from(missing), CarryError::NotACarrier("404".into()));
    let ours = "HTTP/1.1 404 Not Found\r\nnonlinear: 1\r\nContent-Length: 0\r\n\r\n";
    assert_eq!(from(ours), CarryError::NotOurs);
    let newer = "HTTP/1.1 404 Not Found\r\nnonlinear: 2, 3\r\nContent-Length: 0\r\n\r\n";
    assert_eq!(from(newer), CarryError::OtherVersion(vec![2, 3]));
    let day = "HTTP/1.1 429 Too Many Requests\r\nContent-Length: 0\r\n\r\n";
    assert_eq!(from(day), CarryError::UsedUp { until: None });
    let cut = "HTTP/1.1 200 OK\r\nnonlinear: 1\r\nContent-Length: 14\r\n\r\n{";
    assert_eq!(from(cut), CarryError::NotThere);
}

#[test]
fn only_a_carrier_on_this_mac_is_spoken_to() {
    for address in [
        "https://127.0.0.1:80",
        "http://carrier.example",
        "http://127.0.0.1:80@carrier.example",
        "http://127.0.0.1:80.carrier.example",
        "http://127.0.0.2:80",
    ] {
        assert!(OverHttp::new(address, None).is_err(), "{address}");
    }
    assert!(OverHttp::typed("http://carrier.example", None).is_ok());
    assert!(OverHttp::typed("http://a@carrier.example", None).is_err());
}

#[test]
fn a_day_and_a_month_can_end_together() {
    for daily in [100, 1000] {
        let mut limits = month(None);
        limits.allowance[0].most = 1000;
        let mut day = limits.allowance[0].clone();
        day.most = daily;
        day.ends_at -= 1;
        limits.allowance.push(day);
        let mut used = Used::default();
        used.count(Of::Messages, 7, &limits, NOW);
        limits.allowance[2].ends_at += 1;
        used.count(Of::Messages, 1, &limits, NOW + MONTH - 1);
        let filled = used.fill_in(&limits);
        assert_eq!(filled.allowance[0].used, Some(8));
        assert_eq!(filled.allowance[2].used, Some(1));
    }
}

#[test]
fn a_date_long_past_never_slows_a_step() {
    let mut limits = month(None);
    for allowance in &mut limits.allowance {
        allowance.ends_at = Ms::MIN;
    }
    assert_eq!(every(1, &limits), 0.0);
}

#[test]
fn a_space_in_an_address_is_reported_before_sending() {
    assert!(OverHttp::typed("http://exa mple.com", None).is_err());
}

#[test]
fn a_silent_carrier_leaves_the_shared_thread_free() {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .max_blocking_threads(1)
        .enable_all()
        .build()
        .unwrap();
    runtime.block_on(async {
        let carrier = OverHttp::new("http://127.0.0.1:1", None).unwrap();
        let reached = Arc::new(Reached::new(Arc::new(carrier)));
        let (started, start) = oneshot::channel();
        let (end, wait) = channel();
        let call = tokio::spawn(async move {
            reached
                .ask(move |_| {
                    started.send(()).unwrap();
                    wait.recv().map_err(|_| CarryError::NotThere)
                })
                .await
        });
        start.await.unwrap();
        let work = tokio::task::spawn_blocking(|| 42);
        let got = tokio::time::timeout(Duration::from_secs(1), work).await;
        end.send(()).unwrap();
        call.await.unwrap().unwrap();
        assert_eq!(got.unwrap().unwrap(), 42);
    });
}

#[tokio::test]
async fn timed_out_waits_dont_pile_up() {
    let carrier = OverHttp::new("http://127.0.0.1:1", None).unwrap();
    let reached = Reached::new(Arc::new(carrier));
    // Leave the first question unanswered and see what reaches the thread.
    let (send, questions) = channel();
    *reached.long.waits.lock().unwrap() = Some(send);
    let key = DoorKey::random().unwrap();
    let place = PlaceId::random().unwrap();
    for _ in 0..10 {
        let call = reached.wait_for(
            key.clone(),
            place.clone(),
            Mark::default(),
            Asking::default(),
        );
        assert!(
            tokio::time::timeout(Duration::from_millis(1), call)
                .await
                .is_err()
        );
    }
    let _first = questions.try_recv().unwrap();
    assert!(questions.try_recv().is_err());
}

#[test]
fn removing_an_earlier_allowance_keeps_the_later_count() {
    let mut limits = month(None);
    let mut day = limits.allowance[0].clone();
    day.ends_at -= 1;
    limits.allowance.insert(0, day);
    let mut used = Used::default();
    used.count(Of::Messages, 7, &limits, NOW);
    limits.allowance.remove(0);
    assert_eq!(used.fill_in(&limits).allowance[0].used, Some(7));
    used.count(Of::Messages, 1, &limits, NOW + MONTH - 1);
    assert_eq!(used.fill_in(&limits).allowance[0].used, Some(8));
}

/// Answers one request with status 200 and a line of the request itself, as a small server for
/// trying things out does. Before it come so many other letters.
fn sends_back(before: usize) -> (String, thread::JoinHandle<()>) {
    let there = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = format!("http://{}", there.local_addr().unwrap());
    let echo = thread::spawn(move || {
        let (mut stream, _) = there.accept().unwrap();
        let mut heard = Vec::new();
        while !heard.ends_with(b"\r\n\r\n") {
            let mut byte = [0];
            stream.read_exact(&mut byte).unwrap();
            heard.extend(byte);
        }
        let heard = String::from_utf8(heard).unwrap();
        let is_it = |line: &&str| line.to_ascii_lowercase().starts_with("authorization");
        let line = heard.lines().find(is_it).unwrap();
        let body = format!("{}{line}", "x".repeat(before));
        let head = format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n", body.len());
        stream.write_all((head + &body).as_bytes()).unwrap();
    });
    (address, echo)
}

/// Something else can listen at the address, and send back whatever it gets. What is shown of
/// that never has the key in it, and no half of it either where the text is cut.
#[test]
fn what_sends_our_words_back_never_shows_the_key() {
    for before in [0, 240] {
        let (address, echo) = sends_back(before);
        let key = DoorKey::random().unwrap();
        let carrier = OverHttp::new(&address, Some(PATIENCE)).unwrap();
        let error = carrier.about(&key).unwrap_err();
        echo.join().unwrap();
        assert!(matches!(error, CarryError::NotACarrier(_)));
        let shown = format!("{error} {error:?}");
        assert!(shown.contains("Bearer (the key)"), "{before}");
        assert!(!shown.contains(&key.as_str()[..8]), "{before}");
    }
}

/// Whoever made the mistake hears of it, and the next call has its turn.
#[tokio::test]
async fn a_call_that_crashes_isnt_the_last_one() {
    let carrier = OverHttp::new("http://127.0.0.1:1", None).unwrap();
    let reached = Reached::new(Arc::new(carrier));
    let crashed = reached.ask(|_| -> Result<u8, CarryError> { panic!("a mistake of ours") });
    assert_eq!(crashed.await, Err(CarryError::NotThere));
    assert_eq!(reached.ask(|_| Ok(42)).await, Ok(42));
}
