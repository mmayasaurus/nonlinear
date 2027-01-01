//! For tries only: the app does what it is told on standard input, one line of JSON each, and
//! answers on standard output. What a person would do with the mouse and the keys is caused
//! from inside the app here, so that nobody's Mac is taken over. `tests/tries.rs` uses it.
//!
//! It is behind the feature `trial`, which an app that opens the everyday folder can't have.
//! And it runs only with a home of its own, so that no try changes anything of the owner's.
#![allow(unsafe_code)]

use std::cell::{Cell, RefCell};
use std::env;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Condvar, LazyLock, Mutex, MutexGuard, PoisonError, mpsc};
use std::thread;
use std::time::Duration;

use block2::RcBlock;
use nonlinear_core::Store;
use nonlinear_wire::MacShows;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Bool, Imp, Sel};
use objc2::{AnyThread, MainThreadMarker, Message, msg_send, sel};
use objc2_app_kit::{
    NSAppearance, NSAppearanceCustomization, NSAppearanceNameAqua, NSAppearanceNameDarkAqua,
    NSApplication, NSBitmapImageFileType, NSBitmapImageRep, NSButton, NSDeviceRGBColorSpace,
    NSEvent, NSEventModifierFlags, NSEventType, NSImage, NSMenu, NSModalResponseCancel,
    NSRunningApplication, NSStatusBarButton, NSTextField, NSView, NSWindow,
    NSWindowDidResignKeyNotification,
};
use objc2_foundation::{
    NSAppleEventDescriptor, NSAppleEventSendOptions, NSDictionary, NSError, NSHomeDirectory,
    NSNotificationCenter, NSPoint, NSString,
};
use objc2_web_kit::WKWebView;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager, WebviewWindow};

use crate::mac;
use crate::notices::{Center, Notices, Standing};
use crate::outside::Outside;
use crate::quit::{Answer, Question};
use crate::words::Card;

/// How long a window is waited for.
const LONG: Duration = Duration::from_secs(100);

/// By these words `tests/tries.rs` knows a build that takes orders, without starting it. They
/// stand in no other file here.
const FOR_TRIES: &str = "This copy of Nonlinear takes orders from tries.";

/// The page takes its key and the region before anybody else can. This notes down for a try what
/// it took, and how often: `keptKey`, `keptRegion` and `taken`. It runs after the app has put them
/// there, and changes nothing about how they are taken.
pub const WHAT_THE_PAGE_TAKES: &str = "\
window.taken = { givenKey: 0, givenRegion: 0 }
for (const [name, kept] of [['givenKey', 'keptKey'], ['givenRegion', 'keptRegion']]) {
  const given = Object.getOwnPropertyDescriptor(window, name)
  if (given) Object.defineProperty(window, name, {
    configurable: true,
    get() {
      window.taken[name] += 1
      return (window[kept] = given.get.call(window))
    },
  })
}
";

/// Try the real folder picker and the app’s permission pane with a program
/// of our own. Never take a program or a sign-in from the caller’s home.
pub fn tries_chat() -> bool {
    env::var_os("NONLINEAR_TRIAL_CHAT").is_some_and(|v| v == "1")
}

pub fn chat_program() -> io::Result<Option<(tempfile::TempDir, nonlinear_server::Places)>> {
    if !tries_chat() {
        return Ok(None);
    }
    let home = tempfile::tempdir()?;
    let places = nonlinear_server::Places::under(home.path());
    std::fs::create_dir_all(&places.search[0])?;
    nonlinear_core::testing::stand_in(
        &places.search[0].join("claude"),
        include_str!("../../server/tests/stand-ins/claude"),
    );
    nonlinear_core::testing::stand_in(
        &places.search[0].join("codex"),
        include_str!("../../server/tests/stand-ins/codex"),
    );
    Ok(Some((home, places)))
}

/// Whether the folder for test data is treated as the everyday one.
pub fn as_everyday() -> bool {
    env::var_os("NONLINEAR_TRIAL_KIND").is_some_and(|kind| kind == "everyday")
}

/// Whether a wall around the pages stands. A try can leave one out, to see what another one holds
/// alone: `NONLINEAR_TRIAL_WALLS` names those that stay.
pub fn has(wall: &str) -> bool {
    env::var("NONLINEAR_TRIAL_WALLS").map_or(true, |walls| walls.split(' ').any(|one| one == wall))
}

/// The list of what a page may load comes now, although it would take longer.
static LIST_COMES: (Mutex<bool>, Condvar) = (Mutex::new(false), Condvar::new());

/// Has that list come later, as on a Mac that is busy.
pub fn wait_for_the_list(make: impl Fn() + Send + 'static) {
    let named = env::var("NONLINEAR_TRIAL_LIST_TAKES").ok();
    let Some(long) = named.and_then(|long| long.parse().ok()) else {
        return make();
    };
    thread::spawn(move || {
        let (comes, told) = &LIST_COMES;
        let comes = comes.lock().unwrap_or_else(PoisonError::into_inner);
        let long = Duration::from_millis(long);
        drop(told.wait_timeout_while(comes, long, |comes| !*comes));
        mac::later(make);
    });
}

/// Says no unless `HOME` is somebody else's than the one who is logged in.
pub fn may_run() -> Result<(), String> {
    let real = PathBuf::from(NSHomeDirectory().to_string());
    let same = |home: PathBuf| home.canonicalize().ok() == real.canonicalize().ok();
    match env::home_dir() {
        Some(home) if home.is_dir() && !same(home.clone()) => Ok(()),
        _ => Err("Set HOME to a folder made for this try.".into()),
    }
}

fn say(line: &Value) {
    let mut out = io::stdout().lock();
    let _ = writeln!(out, "{line}").and_then(|()| out.flush());
}

/// How long the disk takes for each answer from now on, in milliseconds. From the beginning, if
/// `NONLINEAR_TRIAL_DISK_TAKES` says so.
static DISK: LazyLock<AtomicU64> = LazyLock::new(|| {
    let named = env::var("NONLINEAR_TRIAL_DISK_TAKES").ok();
    AtomicU64::new(named.and_then(|long| long.parse().ok()).unwrap_or(0))
});

/// A disk that sleeps, or one in the network. The app calls this where it asks for its folder.
pub fn wait_for_the_disk() {
    let long = DISK.load(Ordering::Relaxed);
    if long > 0 {
        say(&json!({ "asked": { "the_disk": long } }));
        thread::sleep(Duration::from_millis(long));
    }
}

/// How long ago somebody was at the keys, in seconds. A real Mac may have been alone all night.
static LAST_INPUT: AtomicU64 = AtomicU64::new(0);

pub fn last_input() -> Duration {
    Duration::from_secs(LAST_INPUT.load(Ordering::Relaxed))
}

/// While this is so, the Mac answers nothing about notices.
static MAC_HANGS: (Mutex<bool>, Condvar) = (Mutex::new(false), Condvar::new());

fn wait_for_the_mac() {
    let (hangs, told) = &MAC_HANGS;
    let hangs = hangs.lock().unwrap_or_else(PoisonError::into_inner);
    if *hangs {
        say(&json!({ "asked": { "a_mac_that_hangs": null } }));
        drop(told.wait_while(hangs, |hangs| *hangs));
    }
}

/// While this is so, the end of the app goes no further than to where its server is told to stop.
static END_WAITS: (Mutex<bool>, Condvar) = (Mutex::new(false), Condvar::new());

/// The app calls this in the middle of its end. The next one that somebody opens can't have the
/// folder until this lets go, however long it takes to start.
pub fn wait_at_the_end() {
    let (waits, told) = &END_WAITS;
    let waits = waits.lock().unwrap_or_else(PoisonError::into_inner);
    if *waits {
        say(&json!({ "asked": { "an_end_that_waits": null } }));
        drop(told.wait_while(waits, |waits| *waits));
    }
}

/// What takes long comes so many times sooner, if `NONLINEAR_TRIAL_SOONER` says so.
pub fn sooner(long: Duration) -> Duration {
    let named = env::var("NONLINEAR_TRIAL_SOONER").ok();
    long / named
        .and_then(|times| times.parse().ok())
        .unwrap_or(1)
        .max(1)
}

/// A click on a notice that comes while the next one is on its way.
static NEXT_CLICK: Mutex<Option<String>> = Mutex::new(None);

/// Its address, once.
pub fn next_click() -> Option<String> {
    let mut next = NEXT_CLICK.lock().unwrap_or_else(PoisonError::into_inner);
    next.take()
}

// ---- What the app would do outside of itself ----

/// Writes down what would have been done, and answers what was prepared.
#[derive(Default)]
pub struct Told {
    answers: Mutex<Value>,
    /// Those that would stand in Notification Center.
    notices: Mutex<Vec<Standing>>,
}

impl Told {
    fn answer(&self, asked: Value) -> Value {
        let name = asked
            .as_object()
            .and_then(|asked| asked.keys().next().cloned())
            .unwrap_or_default();
        say(&json!({ "asked": asked }));
        let answers = self.answers.lock().unwrap_or_else(PoisonError::into_inner);
        answers[&name].clone()
    }

    fn notices(&self) -> MutexGuard<'_, Vec<Standing>> {
        self.notices.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Also says whether the Mac would ask before it runs something of that file.
    fn file(&self, what: &str, path: &Path) -> Result<(), String> {
        let marked = crate::saved::is_marked(path).map_err(|error| error.to_string())?;
        self.answer(json!({ what: { "path": path, "marked": marked } }));
        Ok(())
    }
}

impl Outside for Told {
    fn open_link(&self, url: &str) -> Result<(), String> {
        self.answer(json!({ "open_link": url }));
        Ok(())
    }
    fn open_file(&self, path: &Path) -> Result<(), String> {
        self.file("open_file", path)
    }
    fn show_in_finder(&self, path: &Path) -> Result<(), String> {
        self.file("show_in_finder", path)
    }
    fn show_inside(&self, folder: &Path) -> Result<(), String> {
        self.answer(json!({ "show_inside": folder }));
        Ok(())
    }
    fn to_the_trash(&self, folder: &Path) -> Result<(), String> {
        self.answer(json!({ "to_the_trash": folder }));
        Ok(())
    }
    fn open_notice_settings(&self) -> Result<(), String> {
        self.answer(json!({ "open_notice_settings": crate::bundle::notice_settings() }));
        Ok(())
    }
    fn run_in_terminal(&self, program: &Path) -> Result<(), String> {
        self.answer(json!({ "run_in_terminal": program }));
        Ok(())
    }
    fn choose_folder(&self, why: &str) -> Option<PathBuf> {
        let answer = self.answer(json!({ "choose_folder": why }));
        if tries_chat() && answer.is_null() {
            return crate::outside::pick_folder(why);
        }
        answer.as_str().map(PathBuf::from)
    }
    fn choose_file(&self, why: &str) -> Option<PathBuf> {
        let answer = self.answer(json!({ "choose_file": why }));
        answer.as_str().map(PathBuf::from)
    }
    fn choose_place(&self, name: &str) -> Option<PathBuf> {
        let answer = self.answer(json!({ "choose_place": name }));
        answer.as_str().map(PathBuf::from)
    }
    fn at_login(&self, on: Option<bool>) -> Result<bool, String> {
        self.answer(json!({ "at_login": on }));
        Ok(on.unwrap_or(false))
    }
    /// The real dialog. A button of it is pressed with `press`.
    fn ask(&self, question: &Question) -> Option<Answer> {
        say(&json!({ "asked": { "ask": question.title } }));
        mac::ask(question)
    }
}

/// A Mac that shows nothing on anybody's screen. What it says about notices is prepared as
/// `mac_shows`, and what the owner answers when they are asked as `owner_says`.
impl Center for Told {
    fn says(&self) -> Result<MacShows, String> {
        wait_for_the_mac();
        let answers = self.answers.lock().unwrap_or_else(PoisonError::into_inner);
        let says = serde_json::from_value(answers["mac_shows"].clone());
        Ok(says.unwrap_or(MacShows::Unable))
    }
    fn ask(&self) -> Result<(), String> {
        self.answer(json!({ "ask_for_notices": null }));
        let mut answers = self.answers.lock().unwrap_or_else(PoisonError::into_inner);
        answers["mac_shows"] = answers["owner_says"].clone();
        Ok(())
    }
    fn show(&self, card: &Card) -> Result<(), String> {
        self.answer(json!({ "notice": {
            "name": card.name, "lines": card.lines, "title": card.title, "above": card.above, "text": card.text,
            "address": card.address,
        } }));
        let mut there = self.notices();
        there.retain(|one| one.name != card.name);
        there.push(Standing {
            name: card.name.clone(),
            lines: card.lines.clone(),
        });
        drop(there);
        Ok(())
    }
    fn there(&self) -> Result<Vec<Standing>, String> {
        Ok(self.notices().clone())
    }
    fn take_away(&self, names: &[String]) {
        self.notices().retain(|one| !names.contains(&one.name));
    }
}

// ---- Orders ----

/// Listens to standard input until it ends. Then the app goes on without a driver. `store` gives
/// what the server works with, as long as anybody has it.
pub fn listen(
    app: &AppHandle,
    told: Arc<Told>,
    notices: Arc<Notices>,
    clicked: impl Fn(Option<String>) + Send + 'static,
    waiting: impl Fn(u32, Option<u64>) + Send + 'static,
    store: impl Fn() -> Option<Arc<Store>> + Send + 'static,
) {
    say(&json!({ "told": FOR_TRIES }));
    let app = app.clone();
    thread::spawn(move || {
        let mut held = None;
        for line in io::stdin().lock().lines() {
            let Ok(order) = line
                .map_err(drop)
                .and_then(|line| serde_json::from_str::<Value>(&line).map_err(drop))
            else {
                continue;
            };
            let answer = if let Some(answers) = order.get("answers") {
                *told.answers.lock().unwrap_or_else(PoisonError::into_inner) = answers.clone();
                json!(true)
            } else if let Some(many) = order["waiting"].as_u64() {
                let many = many.try_into().unwrap_or(u32::MAX);
                waiting(many, order["of_start"].as_u64());
                json!(true)
            } else if let Some(notice) = order.get("tell") {
                // As the server does it.
                let notice = serde_json::from_value(notice.clone()).map_err(|e| e.to_string());
                let notices = Arc::clone(&notices);
                let tell = move || notice.and_then(|notice| notices.tell(&notice));
                if order["dont_wait"] == json!(true) {
                    thread::spawn(tell);
                    json!(true)
                } else {
                    json!(tell())
                }
            } else if let Some(hangs) = order["mac_hangs"].as_bool() {
                *MAC_HANGS.0.lock().unwrap_or_else(PoisonError::into_inner) = hangs;
                MAC_HANGS.1.notify_all();
                json!(true)
            } else if let Some(waits) = order["hold_the_end"].as_bool() {
                *END_WAITS.0.lock().unwrap_or_else(PoisonError::into_inner) = waits;
                END_WAITS.1.notify_all();
                json!(true)
            } else if let Some(lines) = order.get("over") {
                notices
                    .over(&serde_json::from_value::<Vec<i64>>(lines.clone()).unwrap_or_default());
                json!(notices.there())
            } else if let Some(address) = order.get("click_notice") {
                *NEXT_CLICK.lock().unwrap_or_else(PoisonError::into_inner) =
                    order["then"].as_str().map(str::to_owned);
                clicked(address.as_str().map(str::to_owned));
                json!(true)
            } else if let Some(hold) = order["hold_the_store"].as_bool() {
                // As a job does that waits for the disk while the server ends.
                drop(held.take());
                if hold {
                    held = store();
                }
                json!(held.is_some())
            } else {
                obey(&app, &order)
            };
            say(&json!({ "answer": answer, "to": order["id"] }));
        }
    });
}

fn obey(app: &AppHandle, order: &Value) -> Value {
    let word = |name: &str| order[name].as_str().unwrap_or_default().to_owned();
    let window = app.get_webview_window(&word("window"));
    let with = |window: Option<WebviewWindow>, work: &dyn Fn(WebviewWindow) -> Value| {
        window.map_or(json!({ "error": "no such window" }), work)
    };
    let action = word("do");
    match action.as_str() {
        "windows" => {
            let all = app.webview_windows().into_iter().map(|(label, window)| {
                let size = window
                    .inner_size()
                    .ok()
                    .map(|size| (size.width, size.height));
                let at = window.outer_position().ok().map(|at| (at.x, at.y));
                let seen = json!({
                    "visible": window.is_visible().ok(),
                    "url": window.url().ok().map(|url| url.to_string()),
                    "full_screen": window.is_fullscreen().ok(),
                    "size": size, "at": at,
                });
                (label, seen)
            });
            Value::Object(all.collect())
        }
        "js" => with(window, &|window| {
            let (say, said) = mpsc::channel();
            let asked = window.eval_with_callback(word("code"), move |answer| {
                let _ = say.send(answer);
            });
            match (asked, said.recv_timeout(LONG)) {
                (Ok(()), Ok(answer)) => serde_json::from_str(&answer).unwrap_or(json!(answer)),
                (asked, answer) => json!({ "error": format!("{asked:?} {answer:?}") }),
            }
        }),
        "minimize" => with(window, &|window| json!(window.minimize().is_ok())),
        "navigate" => with(window, &|window| match word("url").parse() {
            Ok(url) => json!(window.navigate(url).is_ok()),
            Err(_) => json!({ "error": "not an address" }),
        }),
        "full_screen" => with(window, &|window| {
            json!(window.set_fullscreen(order["on"] == json!(true)).is_ok())
        }),
        "place" => with(window, &|window| {
            let number = |name: &str| order[name].as_i64().unwrap_or(0) as i32;
            let at = tauri::PhysicalPosition::new(number("x"), number("y"));
            let size = tauri::PhysicalSize::new(number("w") as u32, number("h") as u32);
            json!(window.set_size(size).is_ok() && window.set_position(at).is_ok())
        }),
        "red" => with(window, &|window| {
            native(&window, |_, window| {
                window.performClose(None);
                json!(true)
            })
        }),
        "keys" => with(window, &|window| {
            let keys = order["keys"].clone();
            native(&window, move |app, window| type_keys(app, window, &keys))
        }),
        // As if the Mac were set to a light or a dark look, for this window alone.
        "look" => with(window, &|window| {
            let dark = order["dark"] == json!(true);
            native(&window, move |_, window| {
                window.setAppearance(NSAppearance::appearanceNamed(appearance(dark)).as_deref());
                json!(true)
            })
        }),
        "snapshot" => with(window, &|window| snapshot(&window, &word("to"))),
        // Nobody waits for these two: they may open a question, and then they come back only
        // when it is answered.
        "menu_key" => {
            let key = word("key");
            do_on_main(move |app| {
                if let Some((menu, event)) =
                    app.mainMenu()
                        .zip(key_event(&key, NSEventModifierFlags::Command, 0))
                {
                    menu.performKeyEquivalent(&event);
                }
            })
        }
        // As the owner chooses it with the mouse.
        "menu" => {
            let (menu, entry) = (word("menu"), word("entry"));
            do_on_main(move |app| {
                if let Some(menu) = app.mainMenu().and_then(|bar| inside(&bar, &menu)) {
                    choose(&menu, &entry);
                }
            })
        }
        "menus" => on_main(|app| {
            let bar = app.mainMenu();
            json!(bar.map(|bar| entries(&bar)))
        }),
        // The app's own way.
        "quit" => {
            mac::quit();
            json!(true)
        }
        // The event that "Quit" in the Dock sends, and the Mac when the owner logs out.
        "quit_event" => do_on_main(|_| {
            let us = NSAppleEventDescriptor::currentProcessDescriptor();
            let event = NSAppleEventDescriptor::appleEventWithEventClass_eventID_targetDescriptor_returnID_transactionID(
                u32::from_be_bytes(*b"aevt"), u32::from_be_bytes(*b"quit"), Some(&us), -1, 0,
            );
            let no_reply = NSAppleEventSendOptions::NoReply;
            let _ = event.sendEventWithOptions_timeout_error(no_reply, 5.0);
        }),
        "dock_click" => on_main(|app| {
            let Some(delegate) = app.delegate() else {
                return json!({ "error": "no delegate" });
            };
            let any = app.windows().iter().any(|window| window.isVisible());
            // SAFETY: tao's delegate has this method, with these arguments.
            let answer: Bool = unsafe {
                msg_send![&*delegate, applicationShouldHandleReopen: app, hasVisibleWindows: any]
            };
            json!(answer.as_bool())
        }),
        "alert" => on_main(|app| {
            let Some(window) = app.modalWindow() else {
                return Value::Null;
            };
            let gets_keys = pretend_in_front(app, &window);
            let (mut texts, mut buttons) = (Vec::new(), Vec::new());
            parts_of(&window, &mut texts, &mut buttons);
            let first = buttons
                .iter()
                .find(|button| button.keyEquivalent().to_string() == "\r");
            json!({
                "texts": texts,
                "buttons": buttons.iter().map(|one| one.title().to_string()).collect::<Vec<_>>(),
                "return_presses": first.map(|button| button.title().to_string()),
                "gets_keys": gets_keys,
            })
        }),
        // Return or Escape, in the question that is open.
        "return" | "escape" => on_main(move |app| {
            let Some(window) = app.modalWindow() else {
                return json!("there is no question");
            };
            if !pretend_in_front(app, &window) {
                return json!("the question doesn't get the keys");
            }
            let event = key_event(
                if action == "return" {
                    "Enter"
                } else {
                    "Escape"
                },
                NSEventModifierFlags::empty(),
                window.windowNumber(),
            );
            let Some(event) = event else {
                return json!("there is no such key");
            };
            if window.performKeyEquivalent(&event) {
                json!(true)
            } else {
                json!("no button of the question has that key")
            }
        }),
        // As the Mac does it when another program comes to the front.
        "the_front_goes" => on_main(|app| {
            let window = app.modalWindow().or_else(|| app.keyWindow());
            if let Some(window) = &window {
                window.resignKeyWindow();
            }
            json!(window.is_some())
        }),
        "press" => {
            let name = word("button");
            on_main(move |app| {
                let Some(window) = app.modalWindow() else {
                    return json!(false);
                };
                let (mut texts, mut buttons) = (Vec::new(), Vec::new());
                parts_of(&window, &mut texts, &mut buttons);
                let button = buttons.iter().find(|one| one.title().to_string() == name);
                if let Some(button) = button {
                    // SAFETY: a button may be pressed on the main thread, where this runs.
                    unsafe { button.performClick(None) };
                }
                json!(button.is_some())
            })
        }
        // The dialog goes away, and nobody pressed a button.
        "close_alert" => on_main(|app| {
            app.stopModalWithCode(NSModalResponseCancel);
            json!(true)
        }),
        "badge" => on_main(|app| json!(app.dockTile().badgeLabel().map(|text| text.to_string()))),
        // The real thing. It writes a file into `HOME`, which is never the owner's here: see
        // `may_run`.
        "at_login" => match crate::login::at_login(app, order["on"].as_bool()) {
            Ok(on) => json!(on),
            Err(why) => json!({ "error": why }),
        },
        // The icon in the menu bar, as the Mac has it.
        "bar" => on_main(|app| {
            let Some(button) = in_the_menu_bar(app) else {
                return Value::Null;
            };
            let image = button.image();
            json!({
                "title": button.title().to_string(),
                "says": button.toolTip().map(|text| text.to_string()),
                "size": image.as_ref().map(|image| (image.size().width, image.size().height)),
                "takes_its_color": image.is_some_and(|image| image.isTemplate()),
            })
        }),
        "bar_picture" => {
            let (to, dark) = (word("to"), order["dark"] == json!(true));
            let scale = order["scale"].as_f64().unwrap_or(2.0);
            on_main(move |app| {
                let button = in_the_menu_bar(app);
                json!(button.is_some_and(|button| picture(&button, dark, scale, &to)))
            })
        }
        // What decides who gets a key. It depends on the Mac and on what else is open there.
        "front" => on_main(|app| {
            let title = |window: Retained<NSWindow>| window.title().to_string();
            json!({
                "really_in_front": NSRunningApplication::currentApplication().isActive(),
                "says_it_is": app.isActive(),
                "keys_go_to": app.keyWindow().map(title),
                "has_a_question": app.modalWindow().is_some(),
            })
        }),
        "nobody_was_here_for" => {
            LAST_INPUT.store(order["seconds"].as_u64().unwrap_or(0), Ordering::Relaxed);
            json!(true)
        }
        "real_last_input" => {
            // Without the time limit of `last_input`: a busy Mac may take longer, and is right.
            let got = mac::ask_for_the_last_input();
            json!((got != Duration::MAX).then_some(got.as_secs_f64()))
        }
        "slow_disk" => {
            DISK.store(order["ms"].as_u64().unwrap_or(0), Ordering::Relaxed);
            json!(true)
        }
        "the_list_comes" => {
            *LIST_COMES.0.lock().unwrap_or_else(PoisonError::into_inner) = true;
            LIST_COMES.1.notify_all();
            json!(true)
        }
        "has_the_list" => on_main(|_| json!(mac::has_the_list())),
        "switched_off" => on_main(|_| json!(mac::switched_off())),
        "has_licenses" => json!(crate::windows::has_licenses(app)),
        "identifier" => json!(app.config().identifier),
        _ => json!({ "error": "no such order" }),
    }
}

/// Runs something on the main thread, and doesn't wait for it.
fn do_on_main(work: impl Fn(&NSApplication) + Send + 'static) -> Value {
    mac::later(move || {
        if let Some(main) = MainThreadMarker::new() {
            work(&NSApplication::sharedApplication(main));
        }
    });
    json!(true)
}

/// Runs something on the main thread, outside of everything that Tauri does there, and waits.
fn on_main(work: impl Fn(&NSApplication) -> Value + Send + 'static) -> Value {
    let (say, said) = mpsc::channel();
    mac::later(move || {
        if let Some(main) = MainThreadMarker::new() {
            let _ = say.send(work(&NSApplication::sharedApplication(main)));
        }
    });
    said.recv_timeout(LONG)
        .unwrap_or(json!({ "error": "the main thread didn't answer" }))
}

fn native(
    window: &WebviewWindow,
    work: impl Fn(&NSApplication, &NSWindow) -> Value + Send + 'static,
) -> Value {
    let Ok(at) = window.ns_window().map(|window| window as usize) else {
        return json!({ "error": "no window" });
    };
    on_main(move |app| {
        // It may be gone by now, so it is looked for and never just used.
        let windows = app.windows();
        let found = windows
            .iter()
            .find(|one| Retained::as_ptr(one) as usize == at);
        found.map_or(json!({ "error": "no window" }), |window| work(app, &window))
    })
}

// ---- Menus and dialogs ----

fn inside(bar: &NSMenu, name: &str) -> Option<Retained<NSMenu>> {
    let items = bar.itemArray();
    items
        .iter()
        .filter_map(|item| item.submenu())
        .find(|menu| menu.title().to_string() == name)
}

fn entries(menu: &NSMenu) -> Value {
    let items = menu.itemArray();
    let all = items.iter().map(|item| match item.submenu() {
        Some(inner) => json!({ inner.title().to_string(): entries(&inner) }),
        None => json!(item.title().to_string()),
    });
    json!(all.collect::<Vec<_>>())
}

fn choose(menu: &NSMenu, entry: &str) {
    let at = menu.indexOfItemWithTitle(&NSString::from_str(entry));
    if at >= 0 {
        menu.performActionForItemAtIndex(at);
    }
}

fn parts_of(window: &NSWindow, texts: &mut Vec<String>, buttons: &mut Vec<Retained<NSButton>>) {
    let mut views: Vec<Retained<NSView>> = window.contentView().into_iter().collect();
    while let Some(view) = views.pop() {
        views.extend(view.subviews().iter());
        if let Some(text) = view.downcast_ref::<NSTextField>() {
            texts.push(text.stringValue().to_string());
        }
        if let Ok(button) = view.downcast::<NSButton>() {
            buttons.push(button);
        }
    }
}

// ---- Keys ----

fn key_event(name: &str, flags: NSEventModifierFlags, window: isize) -> Option<Retained<NSEvent>> {
    let (text, code) = match name {
        "Backspace" => ("\u{7f}", 51),
        "Escape" => ("\u{1b}", 53),
        "Enter" => ("\r", 36),
        "Tab" => ("\t", 48),
        "a" => ("a", 0),
        "q" => ("q", 12),
        "r" => ("r", 15),
        "w" => ("w", 13),
        "[" => ("[", 33),
        "?" => ("?", 44),
        _ => return None,
    };
    // With ⌘ the Mac gives the key as it is without Shift, and beside it the sign with Shift.
    let (says, flags) = match name {
        "?" => ("/", flags | NSEventModifierFlags::Shift),
        _ => (text, flags),
    };
    let (says, text) = (NSString::from_str(says), NSString::from_str(text));
    NSEvent::keyEventWithType_location_modifierFlags_timestamp_windowNumber_context_characters_charactersIgnoringModifiers_isARepeat_keyCode(
        NSEventType::KeyDown, NSPoint::new(0.0, 0.0), flags, 0.0, window, None, &says, &text,
        false, code,
    )
}

thread_local! {
    /// The window that says it is in front.
    static IN_FRONT: RefCell<Option<Retained<NSWindow>>> = const { RefCell::new(None) };
    /// The Mac has told a window since then that it isn't in front any more.
    static WAS_TOLD: Cell<Option<bool>> = const { Cell::new(None) };
}

/// As long as it is on the screen. A question that was answered isn't.
fn in_front() -> *mut AnyObject {
    IN_FRONT.with_borrow(|window| {
        let window = window.as_ref().filter(|window| window.isVisible());
        window.map_or(std::ptr::null_mut(), |window| {
            Retained::as_ptr(window).cast_mut().cast()
        })
    })
}

extern "C-unwind" fn is_in_front(window: *mut AnyObject, _: Sel) -> Bool {
    Bool::new(in_front() == window)
}

extern "C-unwind" fn is_active(_: *mut AnyObject, _: Sel) -> Bool {
    Bool::YES
}

extern "C-unwind" fn the_one_in_front(_: *mut AnyObject, _: Sel) -> *mut AnyObject {
    in_front()
}

/// Notes from now on when the Mac says to a window that it isn't in front.
fn hear_what_windows_are_told() {
    let center = NSNotificationCenter::defaultCenter();
    let note = RcBlock::new(|_| WAS_TOLD.set(Some(true)));
    // SAFETY: AppKit says this on the main thread, and without a queue the block runs right there.
    // Nobody stops listening as long as the app runs.
    let listener = unsafe {
        let name = Some(NSWindowDidResignKeyNotification);
        center.addObserverForName_object_queue_usingBlock(name, None, None, &note)
    };
    std::mem::forget(listener);
}

/// A window that isn't in front gets no keys. Whether the app comes to the front is up to the
/// Mac: it doesn't while a dialog of the Mac's own is open, for one. And it would take the keys
/// from whoever works there. So the app only says that it is in front, with this window.
///
/// Gives back whether the window gets the keys now.
fn pretend_in_front(app: &NSApplication, window: &NSWindow) -> bool {
    type Asks = extern "C-unwind" fn(*mut AnyObject, Sel) -> Bool;
    type Gives = extern "C-unwind" fn(*mut AnyObject, Sel) -> *mut AnyObject;
    let object: &AnyObject = window.as_ref();
    // Another program may have come to the front meanwhile. A window that hears that lets go of its
    // keys, and a question gives Return to its first button only when it hears the contrary.
    if WAS_TOLD.get().is_none() {
        hear_what_windows_are_told();
    }
    let was_told = WAS_TOLD.replace(Some(false)) == Some(true);
    if !was_told && in_front() == std::ptr::from_ref(object).cast_mut() {
        return true;
    }
    IN_FRONT.set(Some(window.retain()));
    let (of_the_app, of_the_window) = (app.as_ref() as &AnyObject, object);
    // SAFETY: each function has the arguments and the answer of the method that it takes the
    // place of. The window is held as long as it may be given out.
    unsafe {
        let asks = |object: &AnyObject, name, function: Asks| {
            let class = std::ptr::from_ref(object.class()).cast_mut();
            let method = std::mem::transmute::<Asks, Imp>(function);
            objc2::ffi::class_replaceMethod(class, name, method, c"B@:".as_ptr());
        };
        let gives = |name, function: Gives| {
            let class = std::ptr::from_ref(of_the_app.class()).cast_mut();
            let method = std::mem::transmute::<Gives, Imp>(function);
            objc2::ffi::class_replaceMethod(class, name, method, c"@@:".as_ptr());
        };
        asks(of_the_window, sel!(isKeyWindow), is_in_front);
        asks(of_the_window, sel!(isMainWindow), is_in_front);
        asks(of_the_app, sel!(isActive), is_active);
        gives(sel!(keyWindow), the_one_in_front);
        gives(sel!(mainWindow), the_one_in_front);
    }
    // Tells the window and whoever listens, WebKit for one. A question gives Return to its first
    // button only now.
    window.becomeKeyWindow();
    let keys_go_to = app.keyWindow();
    app.isActive() && keys_go_to.is_some_and(|one| std::ptr::eq(&*one, window))
}

/// Sends keys to the page.
fn type_keys(app: &NSApplication, window: &NSWindow, keys: &Value) -> Value {
    if !pretend_in_front(app, window) {
        return json!({ "error": "the window doesn't get the keys" });
    }
    let mut views: Vec<Retained<NSView>> = window.contentView().into_iter().collect();
    while let Some(view) = views.pop() {
        if view.downcast_ref::<WKWebView>().is_some() {
            window.makeFirstResponder(Some(&view));
            break;
        }
        views.extend(view.subviews().iter());
    }
    let mut sent = 0;
    for key in keys.as_array().into_iter().flatten() {
        let name = key.as_str().unwrap_or_default();
        let (name, flags) = match name.strip_prefix("cmd+") {
            Some(name) => (name, NSEventModifierFlags::Command),
            None => (name, NSEventModifierFlags::empty()),
        };
        if let Some(event) = key_event(name, flags, window.windowNumber()) {
            if flags.is_empty() {
                window.sendEvent(&event);
            } else if !window.performKeyEquivalent(&event) {
                continue;
            }
            sent += 1;
        }
    }
    json!(sent)
}

fn in_the_menu_bar(app: &NSApplication) -> Option<Retained<NSStatusBarButton>> {
    let windows = app.windows();
    let mut views: Vec<_> = windows.iter().filter_map(|one| one.contentView()).collect();
    while let Some(view) = views.pop() {
        views.extend(view.subviews().iter());
        if let Ok(button) = view.downcast::<NSStatusBarButton>() {
            return Some(button);
        }
    }
    None
}

// ---- Pictures ----

fn appearance(dark: bool) -> &'static NSString {
    // SAFETY: both are names that AppKit has had since macOS 10.14.
    unsafe {
        if dark {
            NSAppearanceNameDarkAqua
        } else {
            NSAppearanceNameAqua
        }
    }
}

/// Has a view draw itself as it does on a light or a dark ground, with so many pixels for each
/// point. The ground isn't in the picture.
fn picture(view: &NSView, dark: bool, scale: f64, to: &str) -> bool {
    let rect = view.bounds();
    let pixels = |points: f64| (points * scale).round() as isize;
    // SAFETY: AppKit makes the memory for the picture itself, and 4 parts of 8 bits each are a
    // kind that it knows.
    let bitmap = unsafe {
        NSBitmapImageRep::initWithBitmapDataPlanes_pixelsWide_pixelsHigh_bitsPerSample_samplesPerPixel_hasAlpha_isPlanar_colorSpaceName_bytesPerRow_bitsPerPixel(
            NSBitmapImageRep::alloc(),
            std::ptr::null_mut(),
            pixels(rect.size.width),
            pixels(rect.size.height),
            8,
            4,
            true,
            false,
            NSDeviceRGBColorSpace,
            0,
            0,
        )
    };
    let Some(bitmap) = bitmap else {
        return false;
    };
    bitmap.setSize(rect.size);
    view.setAppearance(NSAppearance::appearanceNamed(appearance(dark)).as_deref());
    view.cacheDisplayInRect_toBitmapImageRep(rect, &bitmap);
    view.setAppearance(None);
    // SAFETY: there are no properties that could be of a wrong kind.
    let png = unsafe {
        bitmap.representationUsingType_properties(NSBitmapImageFileType::PNG, &NSDictionary::new())
    };
    png.is_some_and(|png| std::fs::write(to, png.to_vec()).is_ok())
}

/// A picture of what the window shows, as a PNG.
fn snapshot(window: &WebviewWindow, to: &str) -> Value {
    let (say, said) = mpsc::channel::<Result<(), String>>();
    let to = PathBuf::from(to);
    let asked = window.with_webview(move |view| {
        // SAFETY: this is the web view of the window, and it runs on the main thread.
        let view = unsafe { &*(view.inner().cast::<WKWebView>()) };
        let done = RcBlock::new(move |image: *mut NSImage, _: *mut NSError| {
            // SAFETY: WebKit gives a picture that lives as long as this runs, or none.
            let image = unsafe { image.as_ref() };
            let png = image
                .and_then(|image| image.TIFFRepresentation())
                .and_then(|data| NSBitmapImageRep::initWithData(NSBitmapImageRep::alloc(), &data))
                .and_then(|picture| {
                    let kind = NSBitmapImageFileType::PNG;
                    // SAFETY: there are no properties that could be of a wrong kind.
                    unsafe {
                        picture.representationUsingType_properties(kind, &NSDictionary::new())
                    }
                });
            let saved = png
                .ok_or_else(|| "no picture".to_owned())
                .and_then(|png| std::fs::write(&to, png.to_vec()).map_err(|e| e.to_string()));
            let _ = say.send(saved);
        });
        // SAFETY: the block is of the kind that WebKit expects.
        unsafe { view.takeSnapshotWithConfiguration_completionHandler(None, &done) };
    });
    match (asked, said.recv_timeout(LONG)) {
        (Ok(()), Ok(Ok(()))) => json!(true),
        (asked, saved) => json!({ "error": format!("{asked:?} {saved:?}") }),
    }
}
