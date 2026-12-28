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
