//! The kit against the carrier of ours, over a real connection, and against liars.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::io::{BufRead, BufReader};
use std::net::SocketAddr;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::Arc;
use std::time::Duration;

use nonlinear_carrier::{AppFiles, Settings, serve};
use nonlinear_carry_kit::{CHECKS, Kit, Liar, Lie, Lying, Stop, stand_before};
use nonlinear_server::carry::{Carrier, OverHttp};
use nonlinear_wire::carry::{APP_HEADERS, DoorKey};
use tempfile::TempDir;
use tokio::net::TcpListener;
use tokio::runtime::Runtime;

/// Our carrier, on a port of its own, with small limits and a small app.
struct Ours {
    runtime: Runtime,
    address: String,
    home: DoorKey,
    app: TempDir,
}

impl Ours {
    fn new() -> Ours {
        Ours::with_a_day(None)
    }

    /// The one that this check needs: only the last of them wants a day that ends.
    fn to_check(name: &str) -> Ours {
        Ours::with_limits((name == A_DAY).then_some(200), |s| {
            if name == "a_removed_closed_box_gives_back_its_bytes" {
                s.limits.stored = Some(5000);
            }
            if name == "a_home_cannot_open_more_lines_than_it_names" {
                s.limits.lines = Some(3);
            }
        })
    }

    fn with_a_day(requests: Option<u64>) -> Ours {
        Self::with_limits(requests, |_| {})
    }

    fn with_limits(requests: Option<u64>, set: impl FnOnce(&mut Settings)) -> Ours {
        let app = TempDir::new().unwrap();
        fs::create_dir(app.path().join("assets")).unwrap();
        fs::create_dir(app.path().join(".folder")).unwrap();
        for (name, text) in [
            ("index.html", "<h1>\u{e9}</h1>"),
            ("assets/index-a1.js", "1"),
            ("assets/index-a1.css", ""),
            (".hidden", "private"),
            (".folder/index.html", "private"),
            ("assets/.hidden", "private"),
        ] {
            fs::write(app.path().join(name), text).unwrap();
        }
        let home = DoorKey::random().unwrap();
        let mut settings = Settings::new(vec![home.hash()]);
        settings.limits.places = Some(20);
        settings.requests_a_day = requests;
        settings.app = Some(AppFiles::read(app.path()).unwrap());
        set(&mut settings);
        let runtime = Runtime::new().unwrap();
        let (listener, at) = listen(&runtime);
        runtime.spawn(serve(listener, settings, std::future::pending()));
        Ours {
            runtime,
            address: format!("http://{at}"),
            home,
            app,
        }
    }

    fn try_with(&self, carrier: &dyn Carrier, address: &str, name: &str) -> Result<(), Stop> {
        let kit = Kit {
            carrier,
            home: self.home.clone(),
            address: Some(address.into()),
            app: Some(self.app.path().into()),
            again: None,
            use_up_the_day: true,
        };
        let check = CHECKS.iter().find(|(it, _)| *it == name).unwrap().1;
        check(&kit)
    }
}

fn listen(runtime: &Runtime) -> (TcpListener, SocketAddr) {
    let listener = runtime.block_on(TcpListener::bind("127.0.0.1:0")).unwrap();
    // For every connection. Left to itself, Linux takes in 2 MB for one that isn't read, and then
    // nothing waits in the carrier.
    let socket = socket2::SockRef::from(&listener);
    socket.set_send_buffer_size(256 * 1024).unwrap();
    let at = listener.local_addr().unwrap();
    (listener, at)
}

fn over_http(address: &str) -> OverHttp {
    OverHttp::new(address, Some(Duration::from_secs(60))).unwrap()
}

macro_rules! passes {
    ($($name:ident),* $(,)?) => {
        $(#[test]
        fn $name() {
            let ours = Ours::to_check(stringify!($name));
            let carrier = over_http(&ours.address);
            let seen = ours.try_with(&carrier, &ours.address, stringify!($name));
            // Its boxes are in memory, so nobody can say that they outlast a hard stop.
            let not_looked_at = matches!(seen, Err(Stop::NotLookedAt(_)));
            let in_memory = matches!(stringify!($name), IN_MEMORY | CLOSED);
            assert!(seen.is_ok() && !in_memory || not_looked_at && in_memory, "{seen:?}");
        })*

        #[test]
        fn every_check_is_run_here() {
            let all: Vec<&str> = CHECKS.iter().map(|(name, _)| *name).collect();
            assert_eq!(all, [$(stringify!($name)),*]);
        }
    };
}

const IN_MEMORY: &str = "what_was_taken_in_is_there_after_a_hard_stop";
const CLOSED: &str = "a_closed_box_stays_closed_after_a_hard_stop";
const A_DAY: &str = "a_day_that_is_used_up_is_said_with_its_end";

passes! {
    without_a_key_with_a_wrong_one_and_with_anothers_the_answer_is_the_same,
    a_door_that_may_take_cant_put_and_the_other_way_round,
    only_the_home_opens_closes_and_exchanges,
    two_puts_of_the_same_number_leave_one,
    fifty_puts_and_exchanges_at_once_lose_none,
    fresh_takes_the_older_ones_away_only_once_its_last_piece_is_there,
    a_box_takes_no_frame_to_all_and_a_log_no_other,
    a_closed_place_gives_only_its_last_frame,
    an_unpaired_place_goes_by_itself,
    the_doors_as_they_are_now_shut_out_whoever_isnt_among_them,
    a_request_that_waits_ends_with_the_first_frame,
    nothing_it_answers_says_what_kind_of_piece_it_was,
    a_quiet_time_forgets_no_count_and_no_look,
    a_mark_is_its_series_and_its_number,
    only_the_named_marks_are_let_go,
    a_place_keeps_its_marks_until_it_is_closed,
    a_full_place_still_knows_what_it_has,
    many_small_frames_all_come,
    everybody_who_waits_hears_of_a_frame,
    half_a_frame_is_never_kept,
    a_log_begins_at_each_door_and_only_the_home_writes,
    pongs_do_not_pile_up_before_admission,
    pongs_do_not_pile_up_after_admission,
    one_line_carries_the_log_mail_and_what_is_open,
    a_line_wakes_after_twenty_breaks,
    the_first_message_must_fit_every_door_and_origin,
    a_room_remembers_no_messages_and_gives_everybody_one_order,
    two_doors_of_one_person_share_the_pace_and_the_wait,
    a_room_only_lets_a_reader_send_a_look,
    an_expiring_door_ends_a_sleeping_line,
    an_open_log_waits_for_a_gap_and_starts_at_its_door,
    a_line_hears_nothing_from_another_room,
    a_slow_reader_cannot_hold_up_a_room,
    all_rooms_share_one_second_and_each_person_keeps_their_day,
    a_ping_can_come_between_two_pieces_of_the_door_list,
    a_long_message_stops_at_the_header_or_the_next_piece,
    client_messages_need_a_mask_and_bundles_need_bytes,
    a_refusal_gives_no_reason,
    here_and_close_are_answered,
    a_pace_only_names_the_interval_and_acceptance,
    a_room_refuses_a_bundle_larger_than_a_piece,
    withdrawal_interrupts_a_blocked_write,
    a_changed_room_right_ends_the_line,
    a_removed_door_leaves_the_room,
    closing_a_log_with_a_last_step_ends_the_line,
    a_log_hides_when_the_home_was_here,
    looking_ends_with_the_line,
    a_box_starts_after_the_mark_and_sends_late_steps,
    a_home_cannot_open_more_lines_than_it_names,
    four_full_pieces_can_cross_each_way,
    a_full_box_gives_no_receipt,
    an_open_limit_stays_open,
    a_writer_cannot_hear_the_room,
    a_room_keeps_count_when_empty,
    the_home_day_stops_only_live_writes,
    half_the_day_slows_the_room,
    changing_limits_keeps_the_day,
    one_door_replaces_its_oldest_line,
    a_look_does_not_delay_writing,
    a_room_keeps_reading_after_a_large_or_early_look,
    a_removed_closed_box_gives_back_its_bytes,
    it_keeps_to_the_limits_that_it_names,
    the_app_comes_byte_for_byte_with_the_right_headers,
    a_page_from_the_named_address_gets_through_and_from_any_other_gets_the_404,
    what_was_taken_in_is_there_after_a_hard_stop,
    a_closed_box_stays_closed_after_a_hard_stop,
    a_day_that_is_used_up_is_said_with_its_end,
}

/// The checks that a lie has to make fail, if it is told each time.
fn seen_by(lie: Lie) -> Option<&'static str> {
    match lie {
        Lie::Repeat | Lie::Drop | Lie::Yesterday => Some("two_puts_of_the_same_number_leave_one"),
        Lie::Swap | Lie::Mix => Some("fifty_puts_and_exchanges_at_once_lose_none"),
        // Being slow is no lie that a kit could prove.
        Lie::Delay => None,
    }
}

#[test]
fn the_kit_sees_through_a_liar_as_a_carrier_and_as_a_program() {
    for lie in Lie::ALL {
        let Some(name) = seen_by(lie) else { continue };
        let ours = Ours::new();
        let lying = Lying {
            carrier: over_http(&ours.address),
            liar: Liar::new(&[lie], 1.0, 7),
        };
        let seen = ours.try_with(&lying, &ours.address, name);
        assert!(matches!(seen, Err(Stop::Wrong(_))), "{lie:?}: {seen:?}");
        assert!(lying.liar.told()[&lie] > 0);

        let liar = Arc::new(Liar::new(&[lie], 1.0, 7));
        let (listener, at) = listen(&ours.runtime);
        let (before, told) = (ours.address.clone(), Arc::clone(&liar));
        ours.runtime
            .spawn(async move { stand_before(listener, &before, liar).await });
        let address = format!("http://{at}");
        let seen = ours.try_with(&over_http(&address), &address, name);
        assert!(matches!(seen, Err(Stop::Wrong(_))), "{lie:?}: {seen:?}");
        assert!(told.told()[&lie] > 0);
    }
}

#[test]
fn a_bounded_write_buffer_can_hold_eight_mib_of_pongs() {
    let ours = Ours::with_limits(None, |s| s.limits.piece = Some(4 * 1024 * 1024));
    let carrier = over_http(&ours.address);
    for name in [
        "pongs_do_not_pile_up_before_admission",
        "pongs_do_not_pile_up_after_admission",
    ] {
        assert_eq!(
            ours.try_with(&carrier, &ours.address, name),
            Ok(()),
            "{name}"
        );
    }
}

#[test]
fn the_pong_sample_can_fit_when_pieces_have_no_limit() {
    let ours = Ours::with_limits(None, |s| s.limits.piece = None);
    let carrier = over_http(&ours.address);
    let seen = ours.try_with(
        &carrier,
        &ours.address,
        "pongs_do_not_pile_up_after_admission",
    );
    assert!(matches!(seen, Err(Stop::NotLookedAt(_))), "{seen:?}");
}

#[test]
fn the_slow_reader_check_does_not_use_up_the_readers_turn() {
    let ours = Ours::new();
    let carrier = over_http(&ours.address);
    for &(name, _) in CHECKS {
        if matches!(
            name,
            "a_slow_reader_cannot_hold_up_a_room" | "a_room_only_lets_a_reader_send_a_look"
        ) {
            assert_eq!(
                ours.try_with(&carrier, &ours.address, name),
                Ok(()),
                "{name}"
            );
        }
    }
}

#[test]
fn a_liar_that_only_takes_its_time_or_says_nothing_wrong_passes() {
    // Each check with a carrier and a liar of its own, all at the same time.
    let once = |lies: &[Lie], often: f64, name: &str| {
        let ours = Ours::to_check(name);
        let liar = Arc::new(Liar::new(lies, often, 7));
        let (listener, at) = listen(&ours.runtime);
        let before = ours.address.clone();
        ours.runtime
            .spawn(async move { stand_before(listener, &before, liar).await });
        let address = format!("http://{at}");
        ours.try_with(&over_http(&address), &address, name)
    };
    let try_one = |lies: &[Lie], often: f64, name: &str| {
        let mut seen = once(lies, often, name);
        // A check that was too slow on a busy computer has seen nothing, and asks to be tried again.
        for _ in 0..2 {
            if matches!(seen, Err(Stop::NotLookedAt(_))) {
                seen = once(lies, often, name);
            }
        }
        assert_eq!(seen, Ok(()), "{often}: {name}");
    };
    for (lies, often) in [(&Lie::ALL[..], 0.0), (&[Lie::Delay], 0.2)] {
        std::thread::scope(|scope| {
            for (name, _) in CHECKS
                .iter()
                .filter(|(name, _)| !matches!(*name, IN_MEMORY | CLOSED))
            {
                scope.spawn(|| try_one(lies, often, name));
            }
        });
    }
}

struct Stopped(Child);

impl Drop for Stopped {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// 2 says that nothing was found wrong. A command that nobody can read has found nothing at all.
#[test]
fn a_command_that_cant_be_read_is_a_failure() {
    for (words, code) in [
        (&["--again"][..], 1),
        (&["--use-up-day", "http://127.0.0.1:1"], 1),
        (&[], 1),
        (&["--help"], 0),
    ] {
        let ran = Command::new(env!("CARGO_BIN_EXE_carry-kit"))
            .args(words)
            .output()
            .unwrap();
        assert_eq!(ran.status.code(), Some(code), "{words:?}");
        assert_eq!(ran.stdout.is_empty(), code == 1, "{words:?}");
    }
}

#[test]
fn an_unknown_option_cannot_hide_letters_in_the_terminal() {
    let ran = Command::new(env!("CARGO_BIN_EXE_carry-kit"))
        .arg("--my\u{200b}option")
        .output()
        .unwrap();
    let why = String::from_utf8(ran.stderr).unwrap();
    assert!(why.contains("--my�option"), "{why:?}");
}

fn start(folder: &Path, port: u16) -> (Stopped, String) {
    let mut child = Command::new(env!("CARGO_BIN_EXE_kit-carrier"))
        .env_clear()
        .env("CARRIER_HOMES", folder.join("homes"))
        .env("CARRIER_PORT", port.to_string())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let mut line = String::new();
    let mut said = BufReader::new(child.stderr.take().unwrap());
    said.read_line(&mut line).unwrap();
    let at = line.split("listening on ").nth(1).expect(&line);
    let at = at.split(". ").next().unwrap().to_owned();
    (Stopped(child), at)
}

#[test]
fn the_kit_says_when_it_cannot_try_a_restart() {
    run_programs(false);
}

// Our in-memory carrier forgets both waiting mail and a closed box on a hard stop.
#[test]
fn the_programs_work_together_and_a_carrier_that_forgets_is_found_out() {
    run_programs(true);
}

fn run_programs(try_restarts: bool) {
    let folder = TempDir::new().unwrap();
    let home = DoorKey::random().unwrap();
    fs::write(
        folder.path().join("homes"),
        String::from(home.hash()) + "\n",
    )
    .unwrap();
    let (first, at) = start(folder.path(), 0);
    let port = at.rsplit(':').next().unwrap().parse().unwrap();
    let kit = |more: &[&str]| {
        let ran = Command::new(env!("CARGO_BIN_EXE_carry-kit"))
            .arg(format!("http://{at}"))
            .args(more)
            .env("CARRY_KIT_HOME", home.as_str())
            .output()
            .unwrap();
        let said = String::from_utf8(ran.stdout).unwrap();
        let skipped = said
            .lines()
            .filter(|line| line.starts_with("not looked at  "))
            .count();
        (ran.status.code(), skipped, said)
    };
    if !try_restarts {
        let (code, skipped, said) = kit(&[]);
        assert_eq!(code, Some(2), "{said}");
        assert!(
            said.ends_with(&format!(
                "{skipped} of {} checks skipped. See the reasons above and try again.\n",
                CHECKS.len()
            )),
            "{said}"
        );
        assert!(said.contains("not looked at  what was taken in"), "{said}");
        assert!(
            said.contains("not looked at  a closed box stays closed"),
            "{said}"
        );
        return;
    }

    // It is stopped by the test, as soon as the kit asks for it by making a file.
    let asked = folder.path().join("asked");
    let again = format!(
        "touch '{0}'; while test -e '{0}'; do sleep 0.05; done",
        asked.display()
    );
    std::thread::scope(|scope| {
        let restart = scope.spawn(|| {
            let mut running = first;
            for n in 1..=2 {
                let start_wait = std::time::Instant::now();
                while !asked.exists() {
                    assert!(
                        start_wait.elapsed() < Duration::from_secs(90),
                        "no request to restart"
                    );
                    std::thread::sleep(Duration::from_millis(20));
                }
                drop(running);
                (running, _) = start(folder.path(), port);
                fs::rename(&asked, folder.path().join(format!("back-{n}"))).unwrap();
            }
            running
        });
        let (code, skipped, said) = kit(&["--again", &again]);
        assert_eq!(code, Some(1), "{said}");
        assert!(
            said.ends_with(&format!(
                "2 of {} checks failed. {skipped} skipped. See the reasons above.\n",
                CHECKS.len()
            )),
            "{said}"
        );
        assert!(said.contains("WRONG          what was taken in"), "{said}");
        assert!(
            said.contains("WRONG          a closed box stays closed"),
            "{said}"
        );
        assert!(said.contains("the last frame after a stop"), "{said}");
        drop(restart.join().unwrap());
    });
}

#[test]
fn the_page_about_carriers_has_the_headers_that_the_kit_asks_for() {
    let page = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../docs/carrier.md");
    let page = fs::read_to_string(page).unwrap();
    for (name, value) in APP_HEADERS {
        let line = format!("\n{name}: {value}\n");
        assert!(page.contains(&line), "{line}");
    }
}

#[test]
fn files_with_a_dot_stay_private() {
    let ours = Ours::new();
    let http: ureq::Agent = ureq::Agent::config_builder()
        .proxy(None)
        .max_redirects(0)
        .build()
        .into();
    for path in ["/.hidden", "/assets/.hidden", "/.folder/index.html"] {
        let answer = http.get(format!("{}{path}", ours.address)).call();
        assert!(
            matches!(answer, Err(ureq::Error::StatusCode(404))),
            "{path}"
        );
    }
}

#[test]
fn the_kit_removes_its_closed_place_at_once() {
    let ours = Ours::new();
    let carrier = over_http(&ours.address);
    ours.try_with(
        &carrier,
        &ours.address,
        "a_closed_place_gives_only_its_last_frame",
    )
    .unwrap();
    let place: nonlinear_wire::carry::PlaceNow =
        serde_json::from_str(r#"{"kind":"box","doors":[]}"#).unwrap();
    for _ in 0..20 {
        carrier
            .place(
                &ours.home,
                &nonlinear_wire::carry::PlaceId::random().unwrap(),
                &place,
            )
            .unwrap();
    }
}

#[test]
fn one_door_doesnt_stop_another_from_looking() {
    use nonlinear_server::carry::Asking;
    use nonlinear_wire::carry::*;
    let ours = Ours::new();
    let carrier = over_http(&ours.address);
    let (a, b) = (DoorKey::random().unwrap(), DoorKey::random().unwrap());
    let name = PlaceId::random().unwrap();
    let doors = [&a, &b]
        .map(|key| DoorHash {
            hash: key.hash(),
            may: May::Take,
            most: None,
            first: None,
            person: None,
        })
        .to_vec();
    carrier
        .place(
            &ours.home,
            &name,
            &PlaceNow {
                kind: PlaceKind::Box,
                doors,
                until: None,
                app_at: None,
            },
        )
        .unwrap();
    for (key, looking) in [(&a, true), (&b, false)] {
        carrier
            .after(key, &name, Mark::default(), &Asking { looking, wait: 0 })
            .unwrap();
    }

    assert_eq!(
        carrier.about(&ours.home).unwrap().requests_today.get(&name),
        Some(&2)
    );
    assert_eq!(
        carrier
            .exchange(&ours.home, &Up::default())
            .unwrap()
            .looking,
        [name]
    );
    assert!(carrier.about(&a).unwrap().requests_today.is_empty());
}

#[test]
fn our_home_can_find_and_shut_a_busy_door_after_the_day_runs_out() {
    use nonlinear_server::carry::{Asking, CarryError};
    use nonlinear_wire::carry::{DoorHash, Mark, May, PlaceId, PlaceKind, PlaceNow};

    let ours = Ours::with_a_day(Some(2));
    let carrier = over_http(&ours.address);
    let key = DoorKey::random().unwrap();
    let name = PlaceId::random().unwrap();
    let mut place = PlaceNow {
        kind: PlaceKind::Box,
        doors: [&key, &ours.home]
            .map(|key| DoorHash {
                hash: key.hash(),
                may: May::Both,
                most: None,
                first: None,
                person: None,
            })
            .to_vec(),
        until: None,
        app_at: None,
    };
    carrier.place(&ours.home, &name, &place).unwrap();
    carrier.about(&key).unwrap();
    let about = carrier.about(&ours.home).unwrap();
    assert_eq!(about.requests_today[&name], 1);
    assert_eq!(about.limits.allowance[0].used, Some(3));
    let used = CarryError::UsedUp {
        until: Some(about.limits.allowance[0].ends_at),
    };
    assert_eq!(carrier.about(&key), Err(used.clone()));
    assert_eq!(
        carrier.exchange(&ours.home, &Default::default()),
        Err(used.clone())
    );
    assert_eq!(
        carrier.after(&ours.home, &name, Mark::default(), &Asking::default()),
        Err(used)
    );
    place.doors.clear();
    carrier.place(&ours.home, &name, &place).unwrap();
    assert_eq!(carrier.about(&key), Err(CarryError::NotOurs));
    carrier.empty(&ours.home, &name, None).unwrap();
    let about = carrier.about(&ours.home).unwrap();
    assert!(about.requests_today.is_empty());
    assert_eq!(about.limits.allowance[0].used, Some(6));
}

#[test]
fn the_new_checks_respect_small_boxes_and_short_answers() {
    for (piece, waiting, stored, frames) in [
        (512, 1024, 2048, 1),
        (256, 256, 256, 2),
        (1024, 8192, 8192, 3),
    ] {
        let ours = Ours::with_limits(None, |settings| {
            settings.limits.piece = Some(piece);
            settings.limits.waiting = Some(waiting);
            settings.limits.stored = Some(stored);
            settings.limits.frames = Some(frames);
            settings.limits.places = Some(1);
        });
        let carrier = over_http(&ours.address);
        let mut failures = Vec::new();
        for &(name, check) in CHECKS {
            if !matches!(
                name,
                "a_mark_is_its_series_and_its_number"
                    | "only_the_named_marks_are_let_go"
                    | "a_place_keeps_its_marks_until_it_is_closed"
                    | "a_full_place_still_knows_what_it_has"
                    | "many_small_frames_all_come"
                    | "everybody_who_waits_hears_of_a_frame"
                    | "half_a_frame_is_never_kept"
                    | IN_MEMORY
                    | CLOSED
            ) {
                continue;
            }
            let kit = Kit {
                carrier: &carrier,
                home: ours.home.clone(),
                address: Some(ours.address.clone()),
                app: None,
                again: Some(&|| Ok(())),
                use_up_the_day: false,
            };
            if let Err(Stop::Wrong(why)) = check(&kit) {
                failures.push((name, why));
            }
        }
        assert!(failures.is_empty(), "{piece}: {failures:?}");
    }
}

#[path = "kit/breaks.rs"]
mod breaks;
#[path = "kit/sockets.rs"]
mod sockets;
#[path = "kit/strangers.rs"]
mod strangers;

#[test]
fn a_missing_place_name_passes_through_the_liar() {
    let ours = Ours::new();
    let liar = Arc::new(Liar::new(&[Lie::Drop], 1.0, 7));
    let (listener, at) = listen(&ours.runtime);
    let address = ours.address.clone();
    ours.runtime
        .spawn(async move { stand_before(listener, &address, liar).await });
    let http: ureq::Agent = ureq::Agent::config_builder().proxy(None).build().into();
    for path in ["/v1/place", "/v1/place/", "/v1/place/bad"] {
        let answer = http.post(format!("http://{at}{path}")).send("mail");
        assert!(
            matches!(answer, Err(ureq::Error::StatusCode(404))),
            "{path}"
        );
    }
}

#[test]
fn the_expiry_check_respects_a_small_piece_limit() {
    for piece in [256, 32] {
        let ours = Ours::with_limits(None, |s| s.limits.piece = Some(piece));
        let carrier = over_http(&ours.address);
        let seen = ours.try_with(&carrier, &ours.address, "an_unpaired_place_goes_by_itself");
        if piece == 256 {
            seen.unwrap();
        } else {
            assert!(matches!(seen, Err(Stop::NotLookedAt(_))), "{seen:?}");
        }
    }
}

#[test]
fn the_kit_uses_the_last_available_place() {
    let ours = Ours::with_limits(None, |s| s.limits.places = Some(1));
    let carrier = over_http(&ours.address);
    for check in [
        "a_closed_place_gives_only_its_last_frame",
        "closing_a_log_with_a_last_step_ends_the_line",
    ] {
        ours.try_with(&carrier, &ours.address, check).unwrap();
    }
}

#[test]
fn the_limits_can_be_smaller_than_one_another() {
    let mut failures = Vec::new();
    for (waiting, stored, frames) in [
        (4096, 16384, 1),
        (4096, 16384, 3),
        (512, 16384, 4),
        (4096, 512, 4),
        (4096, 4096, 4),
        (8192, 8704, 4),
        (4096, 10000, 4),
        (4096, 12288, 4),
    ] {
        let ours = Ours::with_limits(None, |settings| {
            settings.limits.piece = Some(1024);
            settings.limits.waiting = Some(waiting);
            settings.limits.stored = Some(stored);
            settings.limits.frames = Some(frames);
        });
        let carrier = over_http(&ours.address);
        let seen = ours.try_with(
            &carrier,
            &ours.address,
            "it_keeps_to_the_limits_that_it_names",
        );
        let all_fit = waiting >= 4096 && stored >= 12 * 1024;
        match seen {
            Ok(()) if all_fit => (),
            Err(Stop::NotLookedAt(_)) if !all_fit => (),
            other => failures.push((waiting, stored, frames, other)),
        }
    }
    assert!(failures.is_empty(), "{failures:?}");
}

#[test]
fn the_next_check_can_use_the_space_of_the_last_frame() {
    let mut failures = Vec::new();
    for (piece, waiting, stored, check) in [
        (1024, 4096, 3072, "a_mark_is_its_series_and_its_number"),
        (1024, 4096, 4096, "a_full_place_still_knows_what_it_has"),
        (1024, 4096, 5120, "a_full_place_still_knows_what_it_has"),
        (1024, 40400, 40400, "many_small_frames_all_come"),
        (4096, 4096, 4096, "half_a_frame_is_never_kept"),
    ] {
        let ours = Ours::with_limits(None, |settings| {
            settings.limits.piece = Some(piece);
            settings.limits.waiting = Some(waiting);
            settings.limits.stored = Some(stored);
        });
        let carrier = over_http(&ours.address);
        ours.try_with(
            &carrier,
            &ours.address,
            "a_closed_place_gives_only_its_last_frame",
        )
        .unwrap();
        if let Err(Stop::Wrong(why)) = ours.try_with(&carrier, &ours.address, check) {
            failures.push((stored, check, why));
        }
    }
    assert!(failures.is_empty(), "{failures:?}");
}

#[test]
fn concurrent_mail_can_come_in_several_answers() {
    for (piece, frames) in [(1024, 4096), (8192, 1), (512, 4)] {
        let ours = Ours::with_limits(None, |settings| {
            settings.limits.piece = Some(piece);
            settings.limits.frames = Some(frames);
            settings.limits.places = Some(5);
            settings.limits.waiting = Some(50 * 512);
            settings.limits.stored = Some(100 * 512);
        });
        let carrier = over_http(&ours.address);
        let got = ours.try_with(
            &carrier,
            &ours.address,
            "fifty_puts_and_exchanges_at_once_lose_none",
        );
        assert_eq!(got, Ok(()), "{piece} bytes, {frames} frames");
    }
}

#[test]
fn the_day_can_end_while_checking_a_full_place() {
    let ours = Ours::with_limits(Some(5), |settings| {
        settings.limits.piece = Some(512);
        settings.limits.waiting = Some(1024);
    });
    let carrier = over_http(&ours.address);
    let seen = ours.try_with(
        &carrier,
        &ours.address,
        "a_full_place_still_knows_what_it_has",
    );
    assert!(matches!(seen, Err(Stop::NotLookedAt(_))), "{seen:?}");
    assert_eq!(ours.try_with(&carrier, &ours.address, A_DAY), Ok(()));
}

#[test]
fn a_log_keeps_one_copy_for_a_hundred_readers() {
    use nonlinear_server::carry::Asking;
    use nonlinear_wire::carry::*;
    let ours = Ours::with_limits(None, |s| s.limits.stored = Some(512));
    let carrier = over_http(&ours.address);
    let name = PlaceId::random().unwrap();
    let keys: Vec<_> = (0..100).map(|_| DoorKey::random().unwrap()).collect();
    let doors: Vec<_> = keys
        .iter()
        .map(|key| serde_json::json!({"hash":key.hash(),"may":"take"}))
        .collect();
    let log = serde_json::from_value(serde_json::json!({"kind":"log","doors":doors})).unwrap();
    carrier.place(&ours.home, &name, &log).unwrap();
    let frame = Frame::new(
        &Head {
            v: 1,
            mailbox: name.as_str().into(),
            way: Way::ToAll,
            series: 1,
            n: 1,
            piece: (1, 1),
            fresh: false,
        },
        &[1; 300],
    )
    .unwrap();
    let up = Up {
        frames: vec![frame.clone(), frame.clone()],
        ..Default::default()
    };
    assert!(
        carrier
            .exchange(&ours.home, &up)
            .unwrap()
            .not_taken
            .is_empty()
    );
    for key in keys {
        let got = carrier
            .after(&key, &name, Mark::default(), &Asking::default())
            .unwrap();
        assert_eq!(got.frames, std::slice::from_ref(&frame));
    }
}

#[test]
fn a_door_never_hears_how_much_of_the_day_others_used() {
    let ours = Ours::with_a_day(Some(100));
    let carrier = over_http(&ours.address);
    let key = DoorKey::random().unwrap();
    let place = serde_json::from_value(
        serde_json::json!({"kind":"box","doors":[{"hash":key.hash(),"may":"take"}]}),
    )
    .unwrap();
    carrier
        .place(
            &ours.home,
            &nonlinear_wire::carry::PlaceId::random().unwrap(),
            &place,
        )
        .unwrap();
    assert_eq!(carrier.about(&key).unwrap().limits.allowance[0].used, None);
}

#[test]
fn the_line_opens_before_any_place_or_key_is_sent() {
    use std::io::Write;
    let ours = Ours::new();
    let host = ours.address.strip_prefix("http://").unwrap();
    let mut stream = std::net::TcpStream::connect(host).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(2)))
        .unwrap();
    write!(stream,"GET /v1/line HTTP/1.1\r\nHost: {host}\r\nConnection: keep-alive, Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n").unwrap();
    let mut lines = BufReader::new(stream).lines().map(Result::unwrap);
    assert!(lines.next().unwrap().starts_with("HTTP/1.1 101 "));
    assert!(
        lines
            .take_while(|s| !s.is_empty())
            .any(|s| s.eq_ignore_ascii_case("sec-websocket-accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo="))
    );
}

#[test]
fn a_line_doesnt_drop_mail_while_steps_are_coming() {
    use nonlinear_wire::carry::*;
    let ours = Ours::new();
    let carrier = over_http(&ours.address);
    let key = DoorKey::random().unwrap();
    let place = PlaceId::random().unwrap();
    let now = serde_json::from_value(
        serde_json::json!({"kind":"box","doors":[{"hash":key.hash(),"may":"both"}]}),
    )
    .unwrap();
    carrier.place(&ours.home, &place, &now).unwrap();
    let frame = |way, n| {
        Frame::new(
            &Head {
                mailbox: place.as_str().into(),
                way,
                v: 1,
                series: 1,
                n,
                piece: (1, 1),
                fresh: false,
            },
            if way == Way::ToMac {
                &[3; 32]
            } else {
                &[3; 8192]
            },
        )
        .unwrap()
    };
    let frames = (1..=200).map(|n| frame(Way::ToPhone, n)).collect();
    carrier
        .exchange(
            &ours.home,
            &Up {
                frames,
                ..Default::default()
            },
        )
        .unwrap();
    let mut line = carrier
        .line(
            &[AtDoor {
                key,
                place: place.clone(),
                looking: false,
                after: Mark::default(),
            }],
            None,
        )
        .unwrap();
    for n in 1..=100 {
        line.send(&Say::Mail, Some(&frame(Way::ToMac, n))).unwrap();
    }
    let mut receipts = 0;
    let mut steps = 0;
    while let Some((news, _)) = line.receive(Duration::from_millis(500)).unwrap() {
        match news {
            News::Posted(Taken::New) => receipts += 1,
            News::Step => steps += 1,
            _ => panic!(),
        }
        if receipts + steps == 300 {
            break;
        }
    }
    assert_eq!((receipts, steps), (100, 200));
}

#[test]
fn opening_lines_and_sending_mail_cannot_bypass_the_day() {
    use nonlinear_wire::carry::*;
    let ours = Ours::with_a_day(Some(3));
    let carrier = over_http(&ours.address);
    let key = DoorKey::random().unwrap();
    let place = PlaceId::random().unwrap();
    let info = serde_json::from_value(
        serde_json::json!({"kind":"box","doors":[{"hash":key.hash(),"may":"both"}]}),
    )
    .unwrap();
    carrier.place(&ours.home, &place, &info).unwrap();
    let door = AtDoor {
        place: place.clone(),
        key,
        after: Mark::default(),
        looking: false,
    };
    let mut line = carrier.line(std::slice::from_ref(&door), None).unwrap();
    for n in 1..=2 {
        let mail = Frame::new(
            &Head {
                mailbox: place.as_str().into(),
                way: Way::ToMac,
                v: 1,
                n,
                series: 0,
                piece: (1, 1),
                fresh: false,
            },
            &[1],
        )
        .unwrap();
        line.send(&Say::Mail, Some(&mail)).unwrap();
        let got = line.receive(Duration::from_secs(1));
        if n == 1 {
            assert_eq!(got, Ok(Some((News::Posted(Taken::New), vec![]))));
        } else {
            assert!(
                matches!(got, Err(nonlinear_server::carry::CarryError::UsedUp { .. })),
                "{got:?}"
            );
        }
    }
    assert!(matches!(
        carrier.line(&[door], None),
        Err(nonlinear_server::carry::CarryError::UsedUp { .. })
    ));
    assert_eq!(carrier.about(&ours.home).unwrap().requests_today[&place], 2);
}

#[test]
fn a_room_door_cannot_have_two_people_or_two_paces() {
    use nonlinear_wire::carry::*;
    let ours = Ours::new();
    let carrier = over_http(&ours.address);
    let key = DoorKey::random().unwrap();
    let place = PlaceId::random().unwrap();
    let now=serde_json::from_value(serde_json::json!({"kind":"room","doors":[{"hash":key.hash(),"may":"take","most":null},{"hash":key.hash(),"may":"both","most":1,"person":PlaceId::random().unwrap()}]})).unwrap();
    assert!(matches!(
        carrier.place(&ours.home, &place, &now),
        Err(nonlinear_server::carry::CarryError::Refused(_))
    ));
}

#[test]
fn the_program_takes_line_limits_from_the_owner() {
    let folder = TempDir::new().unwrap();
    let home = DoorKey::random().unwrap();
    fs::write(folder.path().join("homes"), home.hash().as_str()).unwrap();
    for (setting, want) in [("2", Some(2)), ("none", None)] {
        let mut child = Stopped(
            Command::new(env!("CARGO_BIN_EXE_kit-carrier"))
                .env_clear()
                .env("CARRIER_HOMES", folder.path().join("homes"))
                .env("CARRIER_LINES", setting)
                .env("CARRIER_QUEUE", "4")
                .env("CARRIER_DOOR_LINES", setting)
                .env("CARRIER_PIECE", setting)
                .env("CARRIER_PLACES", setting)
                .env("CARRIER_WAITING", setting)
                .env("CARRIER_FRAMES", setting)
                .env("CARRIER_STORED", setting)
                .env("CARRIER_REQUESTS_A_DAY", setting)
                .env(
                    "CARRIER_ALLOWANCE",
                    r#"[{"of":"rows","most":700,"used":null,"ends_at":1800000000000}]"#,
                )
                .env("CARRIER_SLOW", "none")
                .env("CARRIER_QUIET", "none")
                .env("CARRIER_PATIENCE", "none")
                .env("CARRIER_STRANGERS", setting)
                .env(
                    "CARRIER_STRANGER_BYTES",
                    if setting == "none" { "none" } else { "65536" },
                )
                .stderr(Stdio::piped())
                .spawn()
                .unwrap(),
        );
        let line = BufReader::new(child.0.stderr.take().unwrap())
            .lines()
            .next()
            .unwrap()
            .unwrap();
        let at = line
            .split("listening on ")
            .nth(1)
            .expect(&line)
            .split(". ")
            .next()
            .unwrap();
        let carrier = over_http(&format!("http://{at}"));
        let got = carrier.about(&home).unwrap().limits;
        assert!(
            got.allowance
                .iter()
                .any(|a| a.of == nonlinear_wire::carry::Of::Rows && a.most == 700)
        );
        for n in [
            got.lines,
            got.door_lines,
            got.piece,
            got.places,
            got.waiting,
            got.stored,
            got.frames.map(|n| n as u64),
            got.allowance
                .iter()
                .find(|a| a.of == nonlinear_wire::carry::Of::Requests)
                .map(|a| a.most),
        ] {
            assert_eq!(n, want);
        }
    }
}

#[test]
fn room_checks_allow_for_small_pieces() {
    for (piece, stored) in [(180, 65536), (512, 2560)] {
        let ours = Ours::with_limits(None, |s| {
            s.limits.piece = Some(piece);
            s.limits.stored = Some(stored);
        });
        let carrier = over_http(&ours.address);
        if piece >= 512 {
            ours.try_with(
                &carrier,
                &ours.address,
                "a_closed_place_gives_only_its_last_frame",
            )
            .unwrap();
        }
        let mut faults = Vec::new();
        for name in [
            "a_log_begins_at_each_door_and_only_the_home_writes",
            "a_room_remembers_no_messages_and_gives_everybody_one_order",
            "a_line_hears_nothing_from_another_room",
            "two_doors_of_one_person_share_the_pace_and_the_wait",
        ] {
            if let Err(Stop::Wrong(why)) = ours.try_with(&carrier, &ours.address, name) {
                faults.push((name, why));
            }
        }
        assert!(faults.is_empty(), "{faults:?}");
    }
}

#[test]
fn stopping_the_carrier_ends_a_sleeping_line() {
    use nonlinear_wire::carry::*;
    let runtime = Runtime::new().unwrap();
    let (listener, at) = listen(&runtime);
    let home = DoorKey::random().unwrap();
    let (stop, stopped) = tokio::sync::oneshot::channel::<()>();
    let server = runtime.spawn(serve(listener, Settings::new(vec![home.hash()]), async {
        let _ = stopped.await;
    }));
    let carrier = over_http(&format!("http://{at}"));
    let key = DoorKey::random().unwrap();
    let place = PlaceId::random().unwrap();
    let info = serde_json::from_value(
        serde_json::json!({"kind":"box","doors":[{"hash":key.hash(),"may":"take"}]}),
    )
    .unwrap();
    carrier.place(&home, &place, &info).unwrap();
    let door = AtDoor {
        place,
        key,
        after: Mark::default(),
        looking: false,
    };
    let mut line = carrier.line(&[door], None).unwrap();
    stop.send(()).unwrap();
    runtime.block_on(server).unwrap().unwrap();
    assert_eq!(
        line.receive(Duration::from_secs(1)),
        Err(nonlinear_server::carry::CarryError::NotThere)
    );
}

#[path = "kit/review.rs"]
mod review;

#[path = "kit/line_breaks.rs"]
mod line_breaks;

#[test]
fn the_kit_accepts_a_version_list_and_refuses_other_versions() {
    let ours = Ours::new();
    let proxy = |value: Option<&str>| {
        let liar = Arc::new(Liar::new(&[], 0.0, 1).with_nonlinear(value));
        let (listener, at) = listen(&ours.runtime);
        let before = ours.address.clone();
        ours.runtime
            .spawn(async move { stand_before(listener, &before, liar).await });
        format!("http://{at}")
    };

    let mut failures = Vec::new();
    for value in ["1, 2", "2, 1"] {
        let address = proxy(Some(value));
        let carrier = over_http(&address);
        for check in [
            "without_a_key_with_a_wrong_one_and_with_anothers_the_answer_is_the_same",
            "here_and_close_are_answered",
            "a_page_from_the_named_address_gets_through_and_from_any_other_gets_the_404",
        ] {
            if let Err(seen) = ours.try_with(&carrier, &address, check) {
                failures.push((value, check, seen));
            }
        }
    }
    assert!(failures.is_empty(), "{failures:?}");

    // Use the honest carrier for setup calls so `boxes` and `sockets` directly inspect the header.
    let honest = over_http(&ours.address);
    for value in [Some("2"), Some("11"), Some(""), Some("1, two"), None] {
        let address = proxy(value);
        for check in [
            "without_a_key_with_a_wrong_one_and_with_anothers_the_answer_is_the_same",
            "here_and_close_are_answered",
        ] {
            let seen = ours.try_with(&honest, &address, check);
            assert!(
                matches!(seen, Err(Stop::Wrong(_))),
                "{value:?}: {check} -> {seen:?}"
            );
        }
    }
}
