//! The 24 changes in the review, then unlimited pongs before and after admission.
use super::*;
const BREAKS: [&str; 26] = [
    "a_changed_room_right_ends_the_line",
    "the_first_message_must_fit_every_door_and_origin",
    "a_writer_cannot_hear_the_room",
    "a_room_keeps_count_when_empty",
    "the_home_day_stops_only_live_writes",
    "half_the_day_slows_the_room",
    "a_room_refuses_a_bundle_larger_than_a_piece",
    "a_home_cannot_open_more_lines_than_it_names",
    "looking_ends_with_the_line",
    "a_refusal_gives_no_reason",
    "a_slow_reader_cannot_hold_up_a_room",
    "withdrawal_interrupts_a_blocked_write",
    "a_box_starts_after_the_mark_and_sends_late_steps",
    "a_ping_can_come_between_two_pieces_of_the_door_list",
    "a_full_box_gives_no_receipt",
    "a_log_hides_when_the_home_was_here",
    "an_open_limit_stays_open",
    "two_doors_of_one_person_share_the_pace_and_the_wait",
    "two_doors_of_one_person_share_the_pace_and_the_wait",
    "an_open_log_waits_for_a_gap_and_starts_at_its_door",
    "an_open_log_waits_for_a_gap_and_starts_at_its_door",
    "changing_limits_keeps_the_day",
    "closing_a_log_with_a_last_step_ends_the_line",
    "a_removed_door_leaves_the_room",
    "pongs_do_not_pile_up_before_admission",
    "pongs_do_not_pile_up_after_admission",
];

#[test]
fn every_break_has_a_check() {
    let missed: Vec<_> = BREAKS
        .iter()
        .filter(|name| !CHECKS.iter().any(|(check, _)| check == *name))
        .collect();
    assert!(missed.is_empty(), "{missed:?}");
}

// Compile one disposable copy. This keeps every deliberate fault out of the carrier
// and its normal build, including builds with all features.
fn broken_carrier(folder: &Path) -> std::path::PathBuf {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let src = folder.join("crates/carrier/src");
    fs::create_dir_all(&src).unwrap();
    for file in ["Cargo.toml", "Cargo.lock", "crates/carrier/Cargo.toml"] {
        fs::copy(root.join(file), folder.join(file)).unwrap();
    }
    let manifest = folder.join("crates/carrier/Cargo.toml");
    let text = fs::read_to_string(&manifest)
        .unwrap()
        .replace("nonlinear-carrier", "broken-carrier")
        .replace("../wire", root.join("crates/wire").to_str().unwrap());
    fs::write(manifest, text).unwrap();
    for file in fs::read_dir(root.join("crates/carrier/src")).unwrap() {
        let file = file.unwrap();
        let dest = src.join(file.file_name());
        let mut text = fs::read_to_string(file.path()).unwrap();
        let mut change = |old: &str, new: &str| {
            assert_eq!(text.matches(old).count(), 1, "update the break at {old}");
            text = text.replace(old, new);
        };
        match file.file_name().to_str().unwrap() {
            "lib.rs" => text.push_str(
                r#"
                fn broken(n: u8) -> bool {
                    std::env::var("BREAK").ok().and_then(|s| s.parse().ok()) == Some(n)
                }
            "#,
            ),
            "main.rs" => change("use nonlinear_carrier::", "use broken_carrier::"),
            "lines.rs" => {
                change(
                    ".max_write_buffer_size(most.saturating_mul(2))",
                    ".max_write_buffer_size(if crate::broken(25) || crate::broken(26) { usize::MAX } else { most.saturating_mul(2) })",
                );
                change(
                    "old.app_at == new.app_at",
                    "crate::broken(1) || old.app_at == new.app_at",
                );
                change(
                    "|| origin.is_some_and",
                    "|| (!crate::broken(2) || doors.is_empty()) && origin.is_some_and",
                );
                change(
                    "!l.doors.get(&name).is_some_and(|a| a.may.take())",
                    "!l.doors.get(&name).is_some_and(|a| crate::broken(3) || a.may.take())",
                );
                change(
                    "let (out, messages) = mpsc::channel(app.settings.queue);",
                    r#"
                    if crate::broken(4){
                        for name in doors.keys(){
                            if !self.lines.values().any(|l|l.doors.contains_key(name)){
                                self.places.get_mut(name).unwrap().number=0;
                            }
                        }
                    }
                    let (out, messages) = mpsc::channel(if crate::broken(11){1_000_000}else{app.settings.queue});"#,
                );
                change(
                    ".filter(|&n| frame.len() > n)",
                    ".filter(|&n| !crate::broken(7) && frame.len() > n)",
                );
                change(
                    "if self.limits.lines.is_some_and",
                    "if !crate::broken(8) && self.limits.lines.is_some_and",
                );
                change(
                    "app.boxes().lines.remove(&id);",
                    r#"
                    let mut boxes=app.boxes();
                    if let Some(gone)=boxes.lines.remove(&id) && crate::broken(9){
                        for (name,a) in gone.doors {
                            if a.looking && let Some(p)=boxes.places.get_mut(&name){
                                p.looking.entry(a.key).or_default().store(i64::MAX/2,std::sync::atomic::Ordering::Relaxed);
                            }
                        }
                    }"#,
                );
                change(
                    "reason: \"\".into()",
                    "reason: if crate::broken(10){\"wrong key\"}else{\"\"}.into()",
                );
                change(
                    "_ = stop => Ok(()),",
                    "_ = stop, if !crate::broken(12) => Ok(()),",
                );
                change(
                    "if next.1 {",
                    "if next.1 || crate::broken(12) && !app.boxes().lines.contains_key(&id) {",
                );
                change(
                    "ask.after, ask.after, place.arrival",
                    "if crate::broken(13){Mark::default()}else{ask.after}, ask.after, place.arrival",
                );
                change(
                    "Some(Ok(Message::Ping(_) | Message::Pong(_))) => continue,",
                    "Some(Ok(Message::Ping(_) | Message::Pong(_))) => if crate::broken(14){return Err(InvalidData.into())}else{continue},",
                );
                change(
                    "Err(No::Full) => News::Full,",
                    "Err(No::Full) => if crate::broken(15){News::Posted(nonlinear_wire::carry::Taken::New)}else{News::Full},",
                );
                change(
                    "if let Some(id) = &door.person {",
                    "if let Some(id) = &door.person && !crate::broken(18) {",
                );
                change(
                    "if place.now.kind == PlaceKind::Log",
                    "if !crate::broken(20) && place.now.kind == PlaceKind::Log",
                );
                change(
                    "let start = logs::start",
                    "let start = if crate::broken(21){std::ops::Bound::Excluded(*after)}else{logs::start",
                );
                change("get(name)?.key, *after);", "get(name)?.key, *after)};");
            }
            "rooms.rs" => {
                change(
                    "|| self.limits.per_day.is_some_and",
                    "|| !crate::broken(5) && self.limits.per_day.is_some_and",
                );
                change(
                    "ms = ms.saturating_mul(2);",
                    "if !crate::broken(6){ms = ms.saturating_mul(2);}",
                );
                change("p.wait * 2", "p.wait * if crate::broken(19){1}else{2}");
            }
            "boxes.rs" => {
                change(
                    ".filter(|_| place.now.kind == PlaceKind::Box)",
                    ".filter(|_| crate::broken(16) || place.now.kind == PlaceKind::Box)",
                );
                change(
                    "owner.live.limits = limits;",
                    r#"
                    if crate::broken(22){owner.live=Default::default();}
                    owner.live.limits=limits;
                    if crate::broken(17){owner.live.limits.per_second.get_or_insert(20);}"#,
                );
                change(
                    "self.lines.retain(|_, line| !line.doors.contains_key(name));",
                    "if last.is_none() || !crate::broken(23) {self.lines.retain(|_,line| !line.doors.contains_key(name));}",
                );
                change(
                    ".retain(|_, line| line.still_fits",
                    ".retain(|_, line| crate::broken(24) && as_it_is.kind==PlaceKind::Room || line.still_fits",
                );
            }
            _ => (),
        }
        fs::write(dest, text).unwrap();
    }
    let built = Command::new(env!("CARGO"))
        .current_dir(folder)
        .args([
            "build",
            "--offline",
            "-j",
            "4",
            "--message-format=json",
            "--bin",
            "broken-carrier",
        ])
        .output()
        .unwrap();
    let messages = String::from_utf8(built.stdout).unwrap();
    assert!(
        built.status.success(),
        "{} {}",
        String::from_utf8_lossy(&built.stderr),
        messages
            .lines()
            .rev()
            .take(3)
            .collect::<Vec<_>>()
            .join("\n")
    );
    messages
        .lines()
        .find_map(|line| {
            let msg: serde_json::Value = serde_json::from_str(line).ok()?;
            msg["executable"].as_str().map(std::path::PathBuf::from)
        })
        .unwrap()
}

#[test]
#[ignore = "builds a temporary carrier with deliberate faults"]
fn the_kit_notices_each_break_on_a_line() {
    let folder = TempDir::new().unwrap();
    let program = broken_carrier(folder.path());
    let home = DoorKey::random().unwrap();
    let homes = folder.path().join("homes");
    fs::write(&homes, home.hash().as_str()).unwrap();
    let mut missed = vec![];
    for (index, name) in BREAKS.iter().enumerate() {
        let number = index + 1;
        let mut cmd = Command::new(&program);
        cmd.env_clear()
            .env("CARRIER_HOMES", &homes)
            .env("BREAK", number.to_string())
            .env("CARRIER_LINES", "8")
            .stderr(Stdio::piped());
        if number == 25 {
            // Isolate the write-buffer fault from the shared pre-admission byte bound.
            cmd.env("CARRIER_STRANGER_BYTES", "none");
        }
        let mut child = Stopped(cmd.spawn().unwrap());
        let line = BufReader::new(child.0.stderr.take().unwrap())
            .lines()
            .next()
            .unwrap()
            .unwrap();
        let at = line
            .split("listening on ")
            .nth(1)
            .unwrap()
            .split(". ")
            .next()
            .unwrap();
        let address = format!("http://{at}");
        let carrier = over_http(&address);
        let kit = Kit {
            carrier: &carrier,
            home: home.clone(),
            address: Some(address),
            app: None,
            again: None,
            use_up_the_day: false,
        };
        let check = CHECKS.iter().find(|(it, _)| it == name).unwrap().1;
        let result = check(&kit);
        eprintln!("{number:02} {name}: {result:?}");
        if !matches!(result, Err(Stop::Wrong(_))) {
            missed.push(number);
        }
        carrier.about(&home).unwrap();
    }
    assert!(missed.is_empty(), "missed {missed:?}");
}
