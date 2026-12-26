//! For tries only: the app does what it is told on standard input, one line of JSON each, and
//! answers on standard output. What a person would do with the mouse and the keys is caused
//! from inside the app here, so that nobody's Mac is taken over. `tests/tries.rs` uses it.
//!
//! It is behind the feature `trial`, which an app that opens the everyday folder can't have.
//! And it runs only with a home of its own, so that no try changes anything of the owner's.
#![allow(unsafe_code)]

use std::cell::Cell;
use std::env;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, PoisonError, mpsc};
use std::thread;
use std::time::Duration;

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Bool, Imp, Sel};
use objc2::{AnyThread, MainThreadMarker, msg_send, sel};
use objc2_app_kit::{
    NSAppearance, NSAppearanceCustomization, NSAppearanceNameAqua, NSAppearanceNameDarkAqua,
    NSApplication, NSBitmapImageFileType, NSBitmapImageRep, NSButton, NSDeviceRGBColorSpace,
    NSEvent, NSEventModifierFlags, NSEventType, NSImage, NSMenu, NSModalResponseCancel,
    NSStatusBarButton, NSTextField, NSView, NSWindow, NSWindowDidBecomeKeyNotification,
};
use objc2_foundation::{
    NSAppleEventDescriptor, NSAppleEventSendOptions, NSDictionary, NSError, NSHomeDirectory,
    NSNotificationCenter, NSPoint, NSString,
};
use objc2_web_kit::WKWebView;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_autostart::ManagerExt;

use crate::mac;
use crate::outside::Outside;
use crate::quit::{Answer, Question};

/// How long a window is waited for.
const LONG: Duration = Duration::from_secs(100);

/// Whether the folder for test data is treated as the everyday one.
pub fn as_everyday() -> bool {
    env::var_os("NONLINEAR_TRIAL_KIND").is_some_and(|kind| kind == "everyday")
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

/// How long the disk takes for each answer from now on, in milliseconds.
static DISK: AtomicU64 = AtomicU64::new(0);

/// A disk that sleeps, or one in the network. The app calls this where it asks for its folder.
pub fn wait_for_the_disk() {
    thread::sleep(Duration::from_millis(DISK.load(Ordering::Relaxed)));
}

// ---- What the app would do outside of itself ----

/// Writes down what would have been done, and answers what was prepared.
#[derive(Default)]
pub struct Told {
    answers: Mutex<Value>,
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

    /// Also says whether the Mac would ask before it runs something of that file.
    fn file(&self, what: &str, path: &Path) -> Result<(), String> {
        let marked = crate::downloaded::is_marked(path).map_err(|error| error.to_string())?;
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
    fn run_in_terminal(&self, program: &Path) -> Result<(), String> {
        self.answer(json!({ "run_in_terminal": program }));
        Ok(())
    }
    fn choose_folder(&self, why: &str) -> Option<PathBuf> {
        let answer = self.answer(json!({ "choose_folder": why }));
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

// ---- Orders ----

/// Listens to standard input until it ends. Then the app goes on without a driver.
pub fn listen(app: &AppHandle, told: Arc<Told>, waiting: impl Fn(u32) + Send + 'static) {
    let app = app.clone();
    thread::spawn(move || {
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
                waiting(many.try_into().unwrap_or(u32::MAX));
                json!(true)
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
    match word("do").as_str() {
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
            native(&window, |window| {
                window.performClose(None);
                json!(true)
            })
        }),
        "keys" => with(window, &|window| {
            let keys = order["keys"].clone();
            native(&window, move |window| type_keys(window, &keys))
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
            let (mut texts, mut buttons) = (Vec::new(), Vec::new());
            parts_of(&window, &mut texts, &mut buttons);
            let first = buttons
                .iter()
                .find(|button| button.keyEquivalent().to_string() == "\r");
            json!({
                "texts": texts,
                "buttons": buttons.iter().map(|one| one.title().to_string()).collect::<Vec<_>>(),
                "return_presses": first.map(|button| button.title().to_string()),
            })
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
        // Through the plugin itself. It writes a file into `HOME`, which is never the owner's
        // here: see `may_run`.
        "start_at_login" => json!(app.autolaunch().enable().is_ok()),
        // The icon in the menu bar, as the Mac has it.
        "bar" => on_main(|app| {
            let Some(button) = in_the_menu_bar(app) else {
                return Value::Null;
            };
            let image = button.image();
            json!({
                "title": button.title().to_string(),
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
        "slow_disk" => {
            DISK.store(order["ms"].as_u64().unwrap_or(0), Ordering::Relaxed);
            json!(true)
        }
        "has_licenses" => json!(crate::windows::has_licenses(app)),
        "pid" => json!(std::process::id()),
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

fn native(window: &WebviewWindow, work: impl Fn(&NSWindow) -> Value + Send + 'static) -> Value {
    let Ok(at) = window.ns_window().map(|window| window as usize) else {
        return json!({ "error": "no window" });
    };
    on_main(move |app| {
        // It may be gone by now, so it is looked for and never just used.
        let windows = app.windows();
        let found = windows
            .iter()
            .find(|one| Retained::as_ptr(one) as usize == at);
        found.map_or(json!({ "error": "no window" }), |window| work(&window))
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
        _ => return None,
    };
    let text = NSString::from_str(text);
    NSEvent::keyEventWithType_location_modifierFlags_timestamp_windowNumber_context_characters_charactersIgnoringModifiers_isARepeat_keyCode(
        NSEventType::KeyDown, NSPoint::new(0.0, 0.0), flags, 0.0, window, None, &text, &text,
        false, code,
    )
}

thread_local! {
    static IS_KEY: Cell<bool> = const { Cell::new(false) };
}

extern "C-unwind" fn is_key(_: *mut AnyObject, _: Sel) -> Bool {
    Bool::new(IS_KEY.get())
}

/// Sends keys to the page. A window that isn't in front gets none, and coming to the front
/// would take the keys from whoever works at this Mac. So the window says that it is in front.
fn type_keys(window: &NSWindow, keys: &Value) -> Value {
    IS_KEY.set(true);
    let object: &AnyObject = window.as_ref();
    // SAFETY: the function has the arguments and the answer of the method that it takes the
    // place of.
    unsafe {
        let method =
            std::mem::transmute::<extern "C-unwind" fn(*mut AnyObject, Sel) -> Bool, Imp>(is_key);
        let class = std::ptr::from_ref(object.class()).cast_mut();
        objc2::ffi::class_replaceMethod(class, sel!(isKeyWindow), method, c"B@:".as_ptr());
    }
    let mut views: Vec<Retained<NSView>> = window.contentView().into_iter().collect();
    while let Some(view) = views.pop() {
        if view.downcast_ref::<WKWebView>().is_some() {
            window.makeFirstResponder(Some(&view));
            break;
        }
        views.extend(view.subviews().iter());
    }
    // WebKit goes by this too.
    let center = NSNotificationCenter::defaultCenter();
    // SAFETY: the name is AppKit's own, and it is about this window.
    unsafe {
        let name = NSWindowDidBecomeKeyNotification;
        center.postNotificationName_object(name, Some(object));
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

/// Has a view draw itself as it does on a light or a dark ground, with so many pixels for each
/// point. The ground isn't in the picture.
fn picture(view: &NSView, dark: bool, scale: f64, to: &str) -> bool {
    // SAFETY: both are names that AppKit has had since macOS 10.14.
    let name = unsafe {
        if dark {
            NSAppearanceNameDarkAqua
        } else {
            NSAppearanceNameAqua
        }
    };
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
    view.setAppearance(NSAppearance::appearanceNamed(name).as_deref());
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
