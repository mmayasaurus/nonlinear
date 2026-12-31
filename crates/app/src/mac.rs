//! The few things that Tauri doesn't offer, and that the app asks of the Mac itself. Together
//! with `cut_out.rs`, `notice_center.rs` and `trial.rs`, these are the only files here that may use `unsafe`.
//!
//! **Quitting.** AppKit asks an app whether it may end, with `applicationShouldTerminate:`. It
//! does so at ⌘Q, at "Quit" in the Dock and when the owner logs out. tao, which runs the app
//! for Tauri, has no such method in its delegate (`AppDelegate` in its
//! `platform_impl/macos/app_delegate.rs`, version 0.38): it only hears that the app ends, when
//! nobody can stop it any more, and so does Tauri's `prevent_exit`. So the method is added to
//! that delegate here. If tao ever gets one of its own, `ask_before_quitting` fails and says so.
#![allow(unsafe_code)]

use std::cell::{Cell, RefCell};
use std::collections::BTreeSet;
use std::fs;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::{Mutex, PoisonError, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use block2::RcBlock;
use nonlinear_core::Ms;
use nonlinear_server::{AskFor, Log, NotTyped, Secret};
use objc2::rc::{Retained, autoreleasepool};
use objc2::runtime::{AnyClass, AnyObject, Imp, NSObjectProtocol, ProtocolObject, Sel};
use objc2::{ClassType, MainThreadMarker, MainThreadOnly, define_class, msg_send, sel};
use objc2_app_kit::{
    NSAlert, NSAlertFirstButtonReturn, NSAlertSecondButtonReturn, NSApplication, NSControl,
    NSEventModifierFlags, NSSecureTextField, NSTextField, NSView,
    NSWindowDidExitFullScreenNotification,
};
use objc2_core_foundation::{CFRunLoop, CFString, kCFRunLoopCommonModes};
use objc2_core_graphics::{CGEventSource, CGEventSourceStateID, CGEventType};
use objc2_foundation::{
    NSArray, NSDate, NSDateFormatter, NSDateFormatterStyle, NSError, NSFileManager, NSLocale,
    NSNotificationCenter, NSObject, NSPoint, NSRect, NSSize, NSString, NSURL,
};
use objc2_web_kit::{
    WKContentRuleList, WKContentRuleListStore, WKPreferences, WKUserContentController, WKWebView,
};
use tauri::WebviewWindow;

use crate::quit::{Answer, Question};
use crate::region::Region;

/// What a page may load: from the server, which is on this Mac, and from no other address. With
/// `https` it is never the server, and nothing of ours calls over a WebSocket. WebKit asks this
/// list before it looks up a name or connects ahead of time, which it does without asking the
/// page's policy or us.
///
/// It compares the whole text of an address. So ours goes up to the slash behind the port: in
/// `http://127.0.0.1:1@example.org/` everything before the `@` is a name and a password, and the
/// computer is another one.
///
/// It doesn't hold everything: a link that a script clicks still connects ahead. That is what the
/// switches below are for.
const LIST: &str = r#"[
  { "trigger": { "url-filter": "^https?://" }, "action": { "type": "block" } },
  { "trigger": { "url-filter": "^wss?://" }, "action": { "type": "block" } },
  { "trigger": { "url-filter": "^http://127\\.0\\.0\\.1:[0-9]+/" }, "action": { "type": "ignore-previous-rules" } }
]"#;

thread_local! {
    /// The same as WebKit wants it. It is there from `make_the_list` on, on the main thread.
    static MADE: RefCell<Option<Retained<WKContentRuleList>>> = const { RefCell::new(None) };
}

/// Has WebKit make the list, once, for all windows that come later. Those that are there already
/// need `add_the_list` then. Only on the main thread, and `made` hears there what came of it, a
/// moment later. WebKit keeps the list in this folder.
pub fn make_the_list(folder: &Path, made: impl Fn(Result<(), String>) + 'static) {
    let Some(main) = MainThreadMarker::new() else {
        return made(Err("this isn't the main thread".into()));
    };
    if let Err(error) = fs::create_dir_all(folder) {
        return made(Err(error.to_string()));
    }
    let url =
        NSURL::fileURLWithPath_isDirectory(&NSString::from_str(&folder.to_string_lossy()), true);
    // SAFETY: the address is there, which is all that this asks for.
    let Some(store) = (unsafe { WKContentRuleListStore::storeWithURL(Some(&url), main) }) else {
        return made(Err("WebKit has no place for it".into()));
    };
    let done = RcBlock::new(move |list: *mut WKContentRuleList, error: *mut NSError| {
        // SAFETY: WebKit gives one of the two, or nothing in the place of it, and both are alive
        // as long as this runs.
        let (list, error) = unsafe { (Retained::retain(list), error.as_ref()) };
        made(match (list, MainThreadMarker::new()) {
            (Some(list), Some(_)) => {
                MADE.set(Some(list));
                Ok(())
            }
            (Some(_), None) => Err("WebKit gave it to the wrong thread".into()),
            (None, _) => Err(error.map_or_else(
                || "WebKit doesn't say why".into(),
                |error| error.localizedDescription().to_string(),
            )),
        });
    });
    let (name, list) = (NSString::from_str("pages"), NSString::from_str(LIST));
    // SAFETY: all three are there, as the documentation asks. The block is copied by WebKit.
    unsafe {
        store.compileContentRuleListForIdentifier_encodedContentRuleList_completionHandler(
            Some(&name),
            Some(&list),
            Some(&done),
        );
    }
}

#[cfg(feature = "trial")]
pub fn has_the_list() -> bool {
    MADE.with_borrow(Option::is_some)
}

#[cfg(feature = "trial")]
thread_local! {
    /// The switches that `switch_off` actually turned off for the last window.
    static SWITCHED: RefCell<BTreeSet<String>> = const { RefCell::new(BTreeSet::new()) };
}

#[cfg(feature = "trial")]
pub fn switched_off() -> Vec<String> {
    SWITCHED.with_borrow(|switched| switched.iter().cloned().collect())
}

/// What WebKit does by itself, and what could carry something out of a page to another
/// computer. It asks neither the page's policy nor us before it does it.
///
/// The first three connect ahead of time to whatever a link names, or look the name up. The name
/// stands in the first words of that connection, and a name has room for the window's key. The
/// last one is WebRTC, which can call any address.
///
/// **Apple documents none of these.** They are the switches behind "Feature Flags" in Safari. So
/// each one is asked for by its name, and used only if it is there. If a macOS doesn't know one,
/// the log says so, and the try `a_page_cant_send_anything_out_in_a_name` fails. Only
/// `LinkDNSPrefetchEnabled` may be missing: later versions of WebKit look names up without a
/// switch, and ask only the list above.
const SWITCHED_OFF: [&str; 4] = [
    "LinkPreconnect",
    "LinkPreconnectEarlyHintsEnabled",
    "LinkDNSPrefetchEnabled",
    "PeerConnectionEnabled",
];

/// Closes what a page could use to reach the app or another computer. For every window, right
/// after it is made: until then its page has only been asked for.
pub fn close_off(window: &WebviewWindow, log: Log) -> tauri::Result<()> {
    window.with_webview(move |view| {
        // SAFETY: this is the web view of the window, and Tauri runs this on the main thread.
        let view = unsafe { &*(view.inner().cast::<WKWebView>()) };
        // SAFETY: all of these are WebKit's own methods with the arguments that it documents.
        let (controller, preferences) = unsafe {
            let configuration = view.configuration();
            let controller = configuration.userContentController();
            // Tauri's own entrance. Nothing here uses it, no page may, and the library below
            // Tauri ends the whole app if a page says `undefined` there. With it goes `webkit`
            // from every page and every frame.
            controller.removeScriptMessageHandlerForName(&NSString::from_str("ipc"));
            let preferences = configuration.preferences();
            // The same library looks for the window's screen before it asks us about a new
            // window, and ends the app if there is none. Only a hidden window can be on no
            // screen, and there nobody clicks.
            preferences.setJavaScriptCanOpenWindowsAutomatically(false);
            (controller, preferences)
        };
        give_the_list(&controller);
        if stands("switches") {
            for name in switch_off(&preferences) {
                log.line(format!("this macOS has no switch {name} for its web view"));
            }
        }
    })
}

/// For a window that was there before the list was. It holds at once, without loading the page
/// again.
pub fn add_the_list(window: &WebviewWindow) -> tauri::Result<()> {
    window.with_webview(|view| {
        // SAFETY: as in `close_off`.
        let controller = unsafe {
            let view = &*(view.inner().cast::<WKWebView>());
            view.configuration().userContentController()
        };
        give_the_list(&controller);
    })
}

/// Nothing if there is none yet.
fn give_the_list(controller: &WKUserContentController) {
    if let Some(list) = MADE.with_borrow(Clone::clone).filter(|_| stands("list")) {
        // SAFETY: this is WebKit's own method, and the list is one that WebKit made.
        unsafe { controller.addContentRuleList(&list) };
    }
}

/// Does this once, when the window has left the full screen. Only on the main thread.
///
/// Tauri says that a window has left as soon as it is asked to. The Mac moves it for about half a
/// second more, and shows it at the end, even if it was hidden meanwhile.
pub fn once_out_of_full_screen(
    window: &WebviewWindow,
    work: impl Fn() + 'static,
) -> tauri::Result<()> {
    let window = window.ns_window()?.cast::<AnyObject>();
    let listener = Rc::new(Cell::new(None));
    let itself = Rc::clone(&listener);
    let block = RcBlock::new(move |_| {
        if let Some(listener) = itself.take() {
            let listener: Retained<ProtocolObject<dyn NSObjectProtocol>> = listener;
            // SAFETY: this is what the center gave for this block.
            unsafe { NSNotificationCenter::defaultCenter().removeObserver(listener.as_ref()) };
        }
        work();
    });
    // SAFETY: the window is there, and is only compared. AppKit says this on the main thread, and
    // without a queue the block runs right there.
    listener.set(Some(unsafe {
        NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(
            Some(NSWindowDidExitFullScreenNotification),
            window.as_ref(),
            None,
            &block,
        )
    }));
    Ok(())
}

/// Shows how many things wait for the owner on the icon in the Dock, and nothing if none does. Only
/// on the main thread. Tauri asks a window for this, and there may be none.
pub fn show_on_the_icon(waiting: u32) {
    if let Some(main) = MainThreadMarker::new() {
        let label = (waiting > 0).then(|| NSString::from_str(&waiting.to_string()));
        let icon = NSApplication::sharedApplication(main).dockTile();
        icon.setBadgeLabel(label.as_deref());
    }
}

/// The first line of the Help menu gets ⌘ with the sign `?`, wherever a keyboard has it, as Apple's
/// own apps have it. Tauri can only name a key by its place, and with Shift the Mac takes the one
/// beside it for `?` and not for `/`, so nothing would happen. Only on the main thread.
pub fn help_has_its_key() {
    let first = MainThreadMarker::new()
        .and_then(|main| NSApplication::sharedApplication(main).mainMenu())
        .and_then(|bar| bar.itemWithTitle(&NSString::from_str(crate::menu::HELP)))
        .and_then(|help| help.submenu())
        .and_then(|help| help.itemAtIndex(0));
    if let Some(first) = first {
        first.setKeyEquivalent(&NSString::from_str("?"));
        first.setKeyEquivalentModifierMask(NSEventModifierFlags::Command);
    }
}

/// Puts a file or a folder into the Trash of whoever uses this Mac, and gives back where it is
/// now. That is Apple's own call for it, from Foundation: `trashItemAtURL:resultingItemURL:error:`
/// of `NSFileManager`. Its shared manager may be asked on any thread (Apple, "FileManager",
/// `default`). If it can't be done, the thing stays where it is.
#[cfg_attr(
    all(feature = "trial", not(test)),
    expect(dead_code, reason = "a try only writes it down")
)]
pub fn to_the_trash(path: &Path) -> Result<PathBuf, String> {
    autoreleasepool(|_| {
        let url = NSURL::from_file_path(path).ok_or("Its path can't be read.")?;
        let mut there = None;
        NSFileManager::defaultManager()
            .trashItemAtURL_resultingItemURL_error(&url, Some(&mut there))
            .map_err(|error| error.localizedDescription().to_string())?;
        let there = there.and_then(|url| url.to_file_path());
        there.ok_or_else(|| "The Mac doesn't say where it is now.".into())
    })
}

/// How long ago somebody used a key, the mouse or a tablet, as the Mac itself counts it. This
/// says when, and never what. Apple names no permission for it, and nobody is asked.
///
/// Only what comes from a real keyboard or mouse counts, and nothing that a program types. If the
/// Mac doesn't say, it was longer ago than anything: then the Mac shows a notice, which does less
/// harm than one that nobody sees.
#[cfg_attr(feature = "trial", allow(dead_code, reason = "a try says this itself"))]
pub fn last_input(log: &Log) -> Duration {
    static SILENT: Mutex<Option<Instant>> = Mutex::new(None);
    let answer = if_it_answers(&SILENT, Instant::now(), log, ask_for_the_last_input);
    answer.unwrap_or(Duration::MAX)
}

/// How long the Mac isn't asked any more after it didn't answer.
const LEFT_ALONE: Duration = Duration::from_secs(5 * 60);

/// Where a program has no way to the screen, such as in a command sandbox, the Mac was seen to never
/// come back from this one. And one that just woke up may be slow once. So nobody waits longer than
/// a second, and then not again for five minutes. If it never comes back, a thread hangs each time,
/// and nothing else. `silent` says since when it is like that.
fn if_it_answers<T: Send + 'static>(
    silent: &Mutex<Option<Instant>>,
    now: Instant,
    log: &Log,
    ask: impl FnOnce() -> T + Send + 'static,
) -> Option<T> {
    let mut silent = silent.lock().unwrap_or_else(PoisonError::into_inner);
    if silent.is_some_and(|since| now.saturating_duration_since(since) < LEFT_ALONE) {
        return None;
    }
    let (say, said) = mpsc::channel();
    thread::spawn(move || say.send(ask()));
    let answer = said.recv_timeout(Duration::from_secs(1)).ok();
    if answer.is_none() && silent.is_none() {
        log.line(
            "the Mac doesn't say when somebody was there last, so it shows each notice itself, \
             also while Nonlinear is in front. It is asked again every five minutes",
        );
    }
    *silent = answer.is_none().then_some(now);
    answer
}

pub(crate) fn ask_for_the_last_input() -> Duration {
    // `kCGAnyInputEventType` in Apple's `CGEventTypes.h`. It has no name in the package.
    const ANY: CGEventType = CGEventType(!0);
    let real = CGEventSourceStateID::HIDSystemState;
    ago(CGEventSource::seconds_since_last_event_type(real, ANY))
}

fn ago(seconds: f64) -> Duration {
    Duration::try_from_secs_f64(seconds).unwrap_or(Duration::MAX)
}

/// The region that is set on this Mac, also if somebody chose one that doesn't go with the
/// language. Nothing if there is none.
pub fn region() -> Option<Region> {
    let region = NSLocale::currentLocale().regionCode()?;
    Region::of(&region.to_string())
}

/// A time of the day as the clock of this Mac shows it: with 12 or 24 hours, as the owner has set it.
pub fn clock_time(at: Ms) -> String {
    let date = NSDate::dateWithTimeIntervalSince1970(at as f64 / 1000.0);
    let (no_day, short) = (
        NSDateFormatterStyle::NoStyle,
        NSDateFormatterStyle::ShortStyle,
    );
    NSDateFormatter::localizedStringFromDate_dateStyle_timeStyle(&date, no_day, short).to_string()
}

/// Always, except in a try that wants to see what another wall holds alone.
pub fn stands(_wall: &str) -> bool {
    #[cfg(feature = "trial")]
    return crate::trial::has(_wall);
    #[cfg(not(feature = "trial"))]
    true
}

/// Gives back the ones that aren't there.
fn switch_off(preferences: &WKPreferences) -> BTreeSet<&'static str> {
    #[cfg(feature = "trial")]
    SWITCHED.with_borrow_mut(BTreeSet::clear);
    let mut missing = BTreeSet::from(SWITCHED_OFF);
    let class = WKPreferences::class();
    let set = sel!(_setEnabled:forFeature:);
    if class.class_method(sel!(_features)).is_none() || !preferences.respondsToSelector(set) {
        return missing;
    }
    // SAFETY: both methods are there, and these are their arguments and answers in WebKit's
    // source (WKPreferencesPrivate.h): a list of objects that have a `key`, and nothing.
    unsafe {
        let all: Option<Retained<NSArray<NSObject>>> = msg_send![class, _features];
        for switch in all.iter().flatten() {
            if !switch.respondsToSelector(sel!(key)) {
                continue;
            }
            let key: Option<Retained<NSString>> = msg_send![&switch, key];
            let key = key.map(|key| key.to_string()).unwrap_or_default();
            if missing.remove(&*key) {
                let () = msg_send![preferences, _setEnabled: false, forFeature: &*switch];
                #[cfg(feature = "trial")]
                SWITCHED.with_borrow_mut(|switched| {
                    switched.insert(key);
                });
            }
        }
    }
    missing
}

/// What `applicationShouldTerminate:` answers.
const STAY: usize = 0;
const END: usize = 1;

thread_local! {
    static MAY_END: RefCell<Option<Box<dyn Fn() -> bool>>> = const { RefCell::new(None) };
    /// The dialog is open.
    static ASKING: Cell<bool> = const { Cell::new(false) };
}

/// Has `may_end` decide each time when the app is about to end. It runs on the main thread, and
/// it may show a dialog. Call this once, on the main thread, when the app runs.
pub fn ask_before_quitting(may_end: impl Fn() -> bool + 'static) -> Result<(), &'static str> {
    let main = MainThreadMarker::new().ok_or("this isn't the main thread")?;
    let app = NSApplication::sharedApplication(main);
    let delegate = app.delegate().ok_or("the app has no delegate")?;
    let object: &AnyObject = (*delegate).as_ref();
    let class: &AnyClass = object.class();
    let name = sel!(applicationShouldTerminate:);
    if class.instance_method(name).is_some() {
        return Err("the app is asked before it ends already");
    }
    MAY_END.with(|asks| *asks.borrow_mut() = Some(Box::new(may_end)));
    // SAFETY: the function has the arguments and the answer that the letters behind it name
    // (NSUInteger, self, the name of the method, one object), which are those that AppKit
    // documents for this method. A class that is in use can get new methods.
    let added = unsafe {
        let method = std::mem::transmute::<
            extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject) -> usize,
            Imp,
        >(should_terminate);
        let class = std::ptr::from_ref(class).cast_mut();
        objc2::ffi::class_addMethod(class, name, method, c"Q@:@".as_ptr())
    };
    if !added.as_bool() {
        return Err("the method couldn't be added");
    }
    // AppKit looks only once which methods a delegate has.
    app.setDelegate(None);
    app.setDelegate(Some(&delegate));
    Ok(())
}

extern "C-unwind" fn should_terminate(_: *mut AnyObject, _: Sel, _: *mut AnyObject) -> usize {
    decide(|| MAY_END.with(|asks| asks.borrow().as_ref().is_none_or(|may_end| may_end())))
}

fn decide(may_end: impl FnOnce() -> bool) -> usize {
    // While the question is there, the answer to a second one is the first.
    if ASKING.replace(true) {
        return STAY;
    }
    // If this fails, it is better to stay: the owner can still end the app by force.
    let may_end = catch_unwind(AssertUnwindSafe(may_end));
    ASKING.set(false);
    if may_end.unwrap_or(false) { END } else { STAY }
}

/// Asks the Mac to end the app, as ⌘Q does. So the owner is asked first if there is a reason.
///
/// Not while that question is open. AppKit holds back a second ⌘Q and a second "Quit" in the
/// Dock then, but a second call from the app itself would end it without the answer.
pub fn quit() {
    later(|| {
        if let Some(main) = MainThreadMarker::new()
            && !ASKING.get()
        {
            NSApplication::sharedApplication(main).terminate(None);
        }
    });
}

/// Does something on the main thread a moment later, outside of everything that Tauri is just
/// doing there. Also while a dialog or a menu is open.
pub fn later(work: impl Fn() + Send + 'static) {
    let Some(main) = CFRunLoop::main() else {
        return;
    };
    let block = RcBlock::new(work);
    // SAFETY: the mode is one of the Mac's own, and the block is only ever run on the main
    // thread, where it was allowed to be sent.
    unsafe {
        let mode = kCFRunLoopCommonModes.map(|mode| mode.as_ref());
        main.perform_block(mode, Some(&block));
    }
    main.wake_up();
}

/// Lets the Mac's loop run for a moment, in the way it runs while a question is open: what the
/// windows and the server do goes on, and nothing that the owner presses is taken. Only on the
/// main thread, and not inside of something that Tauri is doing there.
pub fn wait(long: Duration) {
    let mode = CFString::from_static_str("NSModalPanelRunLoopMode");
    CFRunLoop::run_in_mode(Some(&mode), long.as_secs_f64(), false);
}

/// Shows a question and waits for the answer. Only on the main thread. While it is open, the
/// windows go on and the server too.
pub fn ask(question: &Question) -> Option<Answer> {
    let main = MainThreadMarker::new()?;
    let alert = NSAlert::new(main);
    alert.setMessageText(&NSString::from_str(&question.title));
    alert.setInformativeText(&NSString::from_str(&question.text));
    for button in [Some(question.first.as_str()), question.second]
        .into_iter()
        .flatten()
    {
        alert.addButtonWithTitle(&NSString::from_str(button));
    }
    // It can be asked while another program is in front. In a try nobody is disturbed.
    if cfg!(not(feature = "trial")) {
        NSApplication::sharedApplication(main).activate();
    }
    let pressed = alert.runModal();
    if pressed == NSAlertFirstButtonReturn {
        Some(Answer::First)
    } else if pressed == NSAlertSecondButtonReturn {
        Some(Answer::Second)
    } else {
        // The Mac closed it. Nobody has answered.
        None
    }
}

// Stop the loop ourselves so the field can be cleared before the window goes away.
define_class!(
    // SAFETY: NSObject asks nothing of subclasses. Only the main thread uses this one.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "NonlinearSecretAnswer"]
    struct SecretAnswer;

    impl SecretAnswer {
        #[unsafe(method(answer:))]
        fn answer(&self, sender: &NSControl) {
            NSApplication::sharedApplication(self.mtm()).stopModalWithCode(sender.tag());
        }
    }
);

pub fn ask_secret(words: &AskFor) -> Result<Secret, NotTyped> {
    let main = MainThreadMarker::new()
        .ok_or_else(|| NotTyped::NotShown("The window couldn't open. Try again.".into()))?;
    let app = NSApplication::sharedApplication(main);
    // Like the other questions this is over the app, not a sheet of a particular page.
    // The main window can be nil while another app is in front.
    if !app.windows().iter().any(|window| window.isVisible()) {
        return Err(NotTyped::NotShown(
            "Open a Nonlinear window and try again.".into(),
        ));
    }
    if app.modalWindow().is_some() {
        return Err(NotTyped::NotShown(
            "Finish the open dialog and try again.".into(),
        ));
    }

    let alert = NSAlert::new(main);
    alert.setMessageText(&NSString::from_str(&words.title));
    alert.setInformativeText(&NSString::from_str(&words.why));
    let frame = |y, height| NSRect::new(NSPoint::new(0., y), NSSize::new(320., height));
    let view = NSView::initWithFrame(NSView::alloc(main), frame(0., 72.));
    let field = NSSecureTextField::initWithFrame(NSSecureTextField::alloc(main), frame(48., 24.));
    let note = NSTextField::wrappingLabelWithString(&NSString::from_str(&words.below), main);
    note.setFrame(frame(0., 40.));
    view.addSubview(&field);
    view.addSubview(&note);
    alert.setAccessoryView(Some(&view));
    let save = alert.addButtonWithTitle(&NSString::from_str(words.button));
    let cancel = alert.addButtonWithTitle(&NSString::from_str("Cancel"));
    alert.layout();
    let window = alert.window();
    window.setInitialFirstResponder(Some(&field));
    save.setKeyEquivalent(&NSString::from_str("\r"));
    cancel.setKeyEquivalent(&NSString::from_str("\x1b"));
    // Leaving the field isn't an answer: a press on Cancel or Tab leaves it too.
    if let Some(cell) = field.cell() {
        cell.setSendsActionOnEndEditing(false);
    }
    // SAFETY: Ordinary NSObject initialization. The target lives through the modal loop.
    let target: Retained<SecretAnswer> = unsafe { msg_send![SecretAnswer::alloc(main), init] };
    for (control, code) in [
        (&**save as &NSControl, NSAlertFirstButtonReturn),
        (&**cancel, NSAlertSecondButtonReturn),
        (&**field, NSAlertFirstButtonReturn),
    ] {
        control.setTag(code);
        // SAFETY: Only these controls send answer:, with themselves as the argument.
        unsafe {
            control.setTarget(Some(&target));
            control.setAction(Some(sel!(answer:)));
        }
    }
    if cfg!(not(feature = "trial")) {
        app.activate();
    }
    let pressed = app.runModalForWindow(&window);
    let typed = (pressed == NSAlertFirstButtonReturn)
        .then(|| Secret::new(field.stringValue().to_string().into_bytes()));
    field.setStringValue(&NSString::from_str(""));
    window.orderOut(None);
    typed.ok_or(NotTyped::Cancelled)?.trimmed()
}

#[cfg(test)]
#[path = "mac_tests.rs"]
mod mac_tests;
