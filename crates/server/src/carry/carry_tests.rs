//! The pace and the count, and what comes from an address where no carrier is. What a carrier
//! does is in `crates/carry-kit`.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::io::{Read, Write};
use std::net::TcpListener;
use std::thread;

use nonlinear_core::{Clock, SystemClock};
use nonlinear_wire::carry::{Allowance, CarrierLimits, Of};

use super::*;

const MONTH: Ms = 30 * 24 * 60 * 60 * 1000;
const NOW: Ms = 1_798_400_000_000;

fn reply_at(now: Ms) -> Down {
    Down {
        now,
        ..Down::default()
    }
}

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
    step_every(looking, 4096, Some(0.5), limits, &reply_at(NOW)).as_secs_f64()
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
fn the_carrier_sets_the_pace_even_when_the_mac_is_an_hour_out() {
    for offset in [-3_600_000, 3_600_000] {
        let reply = reply_at(NOW + offset);
        let mut limits = month(Some(1_000_000));
        limits.allowance.truncate(1);
        limits.allowance[0].ends_at = reply.now + 30_000;
        assert_eq!(
            step_every(5, 4096, Some(0.5), &limits, &reply),
            Duration::from_secs(30)
        );
    }
}

#[test]
fn the_carriers_day_counts_even_when_the_mac_is_an_hour_out() {
    for offset in [-3_600_000, 3_600_000] {
        let reply = reply_at(NOW + offset);
        let mut limits = month(None);
        limits.allowance[0].ends_at = reply.now + 30_000;
        limits.allowance[1].ends_at = reply.now;
        let mut used = Used::default();
        used.count(Of::Messages, 1, &limits, &reply);
        used.count(Of::Out, 10, &limits, &reply);
        let filled = used.fill_in(&limits);
        assert_eq!(filled.allowance[0].used, Some(1));
        assert_eq!(filled.allowance[1].used, Some(10));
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
    assert_eq!(every(5, &month(Some(1_000_000))), 3600.0);
}

#[test]
fn even_one_step_left_never_puts_off_the_next_check_for_more_than_an_hour() {
    assert_eq!(every(5, &month(Some(999_994))), 3600.0);
    let mut far = month(Some(1_000_000));
    far.allowance[0].ends_at = Ms::MAX;
    assert_eq!(every(5, &far), 3600.0);
}

#[test]
fn without_an_end_or_with_nobody_there_nothing_is_slowed_down() {
    assert_eq!(every(5, &CarrierLimits::default()), 0.0);
    assert_eq!(
        step_every(5, 4096, None, &month(None), &reply_at(NOW)),
        Duration::ZERO
    );
    let over = step_every(5, 4096, Some(0.5), &month(None), &reply_at(NOW + MONTH));
    assert_eq!(over, Duration::from_secs(5));
}

#[test]
fn we_count_only_where_the_carrier_doesnt_and_anew_each_month() {
    let mut used = Used::default();
    let ours = month(None);
    used.count(Of::Messages, 6, &ours, &reply_at(NOW));
    used.count(Of::Messages, 6, &ours, &reply_at(NOW + 1));
    let of = |used: &Used, limits: &CarrierLimits| {
        let filled = used.fill_in(limits).allowance;
        filled.iter().map(|it| it.used.unwrap()).collect::<Vec<_>>()
    };
    assert_eq!(of(&used, &ours), [12, 0]);
    assert_eq!(of(&used, &month(Some(3))), [3, 3]);
    let mut next = ours;
    next.allowance[0].ends_at += MONTH;
    used.count(Of::Messages, 1, &next, &reply_at(NOW + MONTH));
    assert_eq!(of(&used, &next), [1, 0]);
}

/// What comes of an address where this is said to everything.
fn answering(answer: String) -> (OverHttp, thread::JoinHandle<Vec<String>>) {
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
        String::from_utf8(heard)
            .unwrap()
            .lines()
            .filter_map(|line| {
                let (key, value) = line.split_once(':')?;
                key.eq_ignore_ascii_case("User-Agent")
                    .then(|| value.trim().to_owned())
            })
            .collect()
    });
    let carrier = OverHttp::new(&address, Some(PATIENCE)).unwrap();
    (carrier, said)
}

fn call(answer: &'static str) -> (CarryError, Vec<String>) {
    let (carrier, said) = answering(answer.into());
    let error = carrier.about(&DoorKey::random().unwrap()).unwrap_err();
    (error, said.join().unwrap())
}

fn from(answer: &'static str) -> CarryError {
    call(answer).0
}

#[test]
fn the_user_agent_names_only_the_program_version_and_repository() {
    let (_, agents) = call("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
    assert_eq!(
        agents,
        [concat!(
            "Nonlinear/",
            env!("CARGO_PKG_VERSION"),
            " (+https://github.com/mmayasaurus/nonlinear)"
        )]
    );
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
    let fault = "HTTP/1.1 503 Service Unavailable\r\nnonlinear: 1\r\nContent-Length: 2\r\n\r\n{}";
    assert_eq!(from(fault), CarryError::NotThere);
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
        used.count(Of::Messages, 7, &limits, &reply_at(NOW));
        limits.allowance[2].ends_at += 1;
        used.count(Of::Messages, 1, &limits, &reply_at(NOW + MONTH - 1));
        let filled = used.fill_in(&limits);
        assert_eq!(filled.allowance[0].used, Some(8));
        assert_eq!(filled.allowance[2].used, Some(1));
    }
}

#[test]
fn even_the_oldest_end_leaves_time_between_checks() {
    let mut limits = month(None);
    for allowance in &mut limits.allowance {
        allowance.ends_at = Ms::MIN;
    }
    assert_eq!(every(1, &limits), 5.0);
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
    used.count(Of::Messages, 7, &limits, &reply_at(NOW));
    limits.allowance.remove(0);
    assert_eq!(used.fill_in(&limits).allowance[0].used, Some(7));
    used.count(Of::Messages, 1, &limits, &reply_at(NOW + MONTH - 1));
    assert_eq!(used.fill_in(&limits).allowance[0].used, Some(8));
}

#[tokio::test]
async fn a_line_never_holds_up_a_short_call() {
    let carrier = OverHttp::new("http://127.0.0.1:1", None).unwrap();
    let reached = Arc::new(Reached::new(Arc::new(carrier)));
    let line = reached.clone();
    let (started, start) = oneshot::channel();
    let (end, wait) = channel();
    let task = tokio::spawn(async move {
        line.line(move |_| {
            started.send(()).unwrap();
            wait.recv().map_err(|_| CarryError::NotThere)
        })
        .await
    });
    start.await.unwrap();
    let result = tokio::time::timeout(Duration::from_secs(1), reached.ask(|_| Ok(()))).await;
    end.send(()).unwrap();
    task.await.unwrap().unwrap();
    assert_eq!(result.unwrap(), Ok(()));
}

#[test]
fn the_end_of_a_day_never_starts_a_busy_loop() {
    let end = NOW + MONTH;
    for now in [end, end + 86_400_000, Ms::MAX, 0, end - 86_400_000] {
        for used in [Some(500_000), Some(1_000_000)] {
            let wait = step_every(5, 4096, Some(0.5), &month(used), &reply_at(now));
            assert!(
                wait > Duration::ZERO && wait <= Duration::from_secs(3600),
                "{now}: {wait:?}"
            );
            if now >= end {
                assert_eq!(wait, Duration::from_secs(5));
            }
        }
    }
}

#[test]
fn one_wrong_now_cannot_spend_a_day_twice() {
    let mut limits = month(None);
    let mut used = Used::default();
    let end = SystemClock.now() + 1000;
    limits.allowance[0].ends_at = end;
    used.count(Of::Messages, 60_000, &limits, &reply_at(end - 1));
    for now in [end + 86_400_000, end - 1, end, 0, Ms::MAX, end - 86_400_000] {
        used.count(Of::Messages, 1, &limits, &reply_at(now));
    }
    assert_eq!(used.fill_in(&limits).allowance[0].used, Some(60_006));
}

fn about_with(limits: &CarrierLimits) -> OverHttp {
    let body = serde_json::json!({
        "speaks":[1], "program":"test", "version":"1", "parts":[], "limits":limits
    })
    .to_string();
    answering(format!(
        "HTTP/1.1 200 OK\r\nnonlinear: 1\r\nContent-Length: {}\r\n\r\n{body}",
        body.len()
    ))
    .0
}

#[tokio::test(start_paused = true)]
async fn a_day_ahead_for_both_now_and_about_keeps_the_count() {
    check_wrong_day(86_400_000, 60_000, 3600).await;
}

#[tokio::test(start_paused = true)]
async fn a_day_back_in_about_keeps_the_count() {
    check_wrong_day(-86_400_000, 40_000, 5).await;
}

async fn check_wrong_day(offset: Ms, count: u64, seconds: u64) {
    let home = DoorKey::random().unwrap();
    let now = SystemClock.now();
    let mut today = month(None);
    today.allowance.truncate(1);
    today.allowance[0].ends_at = now + 7_200_000;
    let mut wrong = today.clone();
    wrong.allowance[0].ends_at += offset;
    let mut used = Used::default();
    let mut limits = today.clone();
    used.count(Of::Messages, count, &limits, &reply_at(now));
    let when = if offset > 0 {
        now + offset
    } else {
        today.allowance[0].ends_at
    };
    used.refresh(&about_with(&wrong), &home, &mut limits, &reply_at(when))
        .unwrap();
    assert_eq!(limits, wrong);
    used.count(Of::Messages, 1, &limits, &reply_at(now));
    assert_eq!(used.fill_in(&today).allowance[0].used, Some(count));
    tokio::time::advance(Duration::from_secs(seconds)).await;
    used.refresh(&about_with(&today), &home, &mut limits, &reply_at(now))
        .unwrap();
    assert_eq!(limits, today);
    used.count(Of::Messages, 1, &limits, &reply_at(now));
    assert_eq!(used.fill_in(&limits).allowance[0].used, Some(count + 1));
}

#[tokio::test(start_paused = true)]
async fn about_is_checked_hourly_even_without_an_end() {
    let mut used = Used::default();
    let home = DoorKey::random().unwrap();
    let mut empty = CarrierLimits::default();
    let carrier = about_with(&month(None));
    let reply = reply_at(0);
    used.refresh(&carrier, &home, &mut empty, &reply).unwrap();
    tokio::time::advance(Duration::from_secs(3599)).await;
    used.refresh(&carrier, &home, &mut empty, &reply).unwrap();
    assert!(empty.allowance.is_empty());
    tokio::time::advance(Duration::from_secs(1)).await;
    used.refresh(&carrier, &home, &mut empty, &reply).unwrap();
    assert_eq!(empty, month(None));
}

#[test]
fn a_day_is_forgotten_only_when_both_clocks_are_a_day_past_it() {
    let mut limits = month(None);
    let end = SystemClock.now() - 86_401_000;
    limits.allowance[0].ends_at = end;
    let mut used = Used::default();
    used.count(Of::Messages, 1, &limits, &reply_at(end + 86_399_999));
    assert_eq!(used.fill_in(&limits).allowance[0].used, Some(1));
    used.count(Of::Messages, 1, &limits, &reply_at(end + 86_400_000));
    assert_eq!(used.fill_in(&limits).allowance[0].used, Some(0));
}

#[test]
fn too_many_allowances_keep_the_previous_limits() {
    let home = DoorKey::random().unwrap();
    let mut limits = month(None);
    let before = limits.clone();
    let mut new = limits.clone();
    new.allowance.resize(100, limits.allowance[0].clone());
    assert_eq!(about_with(&new).about(&home).unwrap().limits, new);
    new.allowance.push(limits.allowance[0].clone());
    let result = Used::default().refresh(
        &about_with(&new),
        &home,
        &mut limits,
        &reply_at(NOW + MONTH),
    );
    assert!(matches!(result, Err(CarryError::NotACarrier(_))));
    assert_eq!(limits, before);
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

#[test]
fn even_a_piece_of_the_key_stays_out_of_errors() {
    let key = DoorKey::random().unwrap();
    for piece in [
        &key.as_str()[..8],
        &key.as_str()[17..30],
        &key.as_str()[48..],
    ] {
        for status in [200, 400] {
            let mut headers = ureq::http::HeaderMap::new();
            if status == 400 {
                headers.insert("nonlinear", "1".parse().unwrap());
            }
            let body = format!(r#"{{"why":"unknown key ending in {piece}"}}"#);
            let error = over_http::response(status, &headers, body.into_bytes(), false, Some(&key))
                .unwrap_err();
            assert!(!format!("{error} {error:?}").contains(piece), "{status}");
        }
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
