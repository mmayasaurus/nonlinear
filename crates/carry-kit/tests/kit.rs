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
        Ours::with_a_day((name == A_DAY).then_some(200))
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
            let in_memory = stringify!($name) == IN_MEMORY;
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
    a_mark_is_its_series_and_its_number,
    only_the_named_marks_are_let_go,
    a_place_keeps_its_marks_until_it_is_closed,
    a_full_place_still_knows_what_it_has,
    many_small_frames_all_come,
    everybody_who_waits_hears_of_a_frame,
    half_a_frame_is_never_kept,
    it_keeps_to_the_limits_that_it_names,
    the_app_comes_byte_for_byte_with_the_right_headers,
    a_page_from_the_named_address_gets_through_and_from_any_other_gets_the_404,
    what_was_taken_in_is_there_after_a_hard_stop,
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
fn a_liar_that_only_takes_its_time_or_says_nothing_wrong_passes() {
    // Each check with a carrier and a liar of its own, all at the same time.
    let try_one = |lies: &[Lie], often: f64, name: &str| {
        let ours = Ours::to_check(name);
        let liar = Arc::new(Liar::new(lies, often, 7));
        let (listener, at) = listen(&ours.runtime);
        let before = ours.address.clone();
        ours.runtime
            .spawn(async move { stand_before(listener, &before, liar).await });
        let address = format!("http://{at}");
        let seen = ours.try_with(&over_http(&address), &address, name);
        assert_eq!(seen, Ok(()), "{often}: {name}");
    };
    for (lies, often) in [(&Lie::ALL[..], 0.0), (&[Lie::Delay], 0.2)] {
        std::thread::scope(|scope| {
            for (name, _) in CHECKS.iter().filter(|(name, _)| *name != IN_MEMORY) {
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

/// The two finished programs. And because boxes in memory don't outlast a hard stop, this is
/// also how the check for that is seen to fail.
#[test]
fn the_programs_work_together_and_a_carrier_that_forgets_is_found_out() {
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
        (ran.status.success(), String::from_utf8(ran.stdout).unwrap())
    };
    let (fine, said) = kit(&[]);
    assert!(fine, "{said}");
    assert!(said.contains("not looked at  what was taken in"), "{said}");

    // It is stopped by the test, as soon as the kit asks for it by making a file.
    let asked = folder.path().join("asked");
    let back = folder.path().join("back");
    let quoted = |path: &Path| format!("'{}'", path.display());
    let again = format!(
        "touch {}; until test -e {}; do sleep 0.05; done",
        quoted(&asked),
        quoted(&back)
    );
    let second = std::thread::scope(|scope| {
        let restart = scope.spawn(|| {
            while !asked.exists() {
                std::thread::sleep(Duration::from_millis(20));
            }
            drop(first);
            let (second, _) = start(folder.path(), port);
            fs::write(&back, "").unwrap();
            second
        });
        let (fine, said) = kit(&["--again", &again]);
        assert!(!fine && said.contains("1 of 24 are wrong"), "{said}");
        assert!(said.contains("WRONG          what was taken in"), "{said}");
        restart.join().unwrap()
    });
    drop(second);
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
#[ignore = "waits a minute for the last frame to go"]
fn the_kit_leaves_no_place_for_thirty_days() {
    let ours = Ours::new();
    let carrier = over_http(&ours.address);
    ours.try_with(
        &carrier,
        &ours.address,
        "a_closed_place_gives_only_its_last_frame",
    )
    .unwrap();
    let now = carrier
        .exchange(&ours.home, &Default::default())
        .unwrap()
        .now;
    // The carrier uses its own clock. Check again just after the minute is over.
    std::thread::sleep(Duration::from_secs(61));
    assert!(
        carrier
            .exchange(&ours.home, &Default::default())
            .unwrap()
            .now
            >= now + 60_000
    );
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
        let all_fit = waiting >= 4096 && stored >= 12 * 1024 + 512;
        match seen {
            Ok(()) if all_fit => (),
            Err(Stop::NotLookedAt(_)) if !all_fit => (),
            other => failures.push((waiting, stored, frames, other)),
        }
    }
    assert!(failures.is_empty(), "{failures:?}");
}

#[test]
fn the_kit_leaves_room_for_its_own_last_frame() {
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
