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
use objc2::{
    ClassType, DefinedClass, MainThreadMarker, MainThreadOnly, define_class, msg_send, sel,
};
use objc2_app_kit::{
    NSAlert, NSAlertFirstButtonReturn, NSAlertSecondButtonReturn, NSApplication, NSControl,
    NSEvent, NSEventModifierFlags, NSScreen, NSSecureTextField, NSTextField, NSTextView, NSView,
    NSWindow, NSWindowCollectionBehavior, NSWindowDidExitFullScreenNotification,
};
use objc2_core_foundation::{CFRunLoop, CFString, kCFRunLoopCommonModes};
use objc2_core_graphics::{CGEventSource, CGEventSourceStateID, CGEventType};
use objc2_foundation::{
    NSArray, NSDate, NSDateFormatter, NSDateFormatterStyle, NSError, NSFileManager, NSLocale,
    NSNotificationCenter, NSObject, NSPoint, NSRect, NSSize, NSString, NSURL, NSUserDefaults,
};
use objc2_web_kit::{
    WKContentRuleList, WKContentRuleListStore, WKPreferences, WKUserContentController, WKWebView,
};
use tauri::WebviewWindow;

use crate::quit::{Answer, Question};
use crate::region::Region;

#[link(name = "PDFKit", kind = "framework")]
unsafe extern "C" {}

pub(crate) fn pdf_text(bytes: &[u8]) -> Option<String> {
    use objc2::rc::Allocated;
    use objc2_foundation::NSData;

    let data = NSData::with_bytes(bytes);
    // SAFETY: PDFDocument.h declares initWithData: and pageAtIndex: nullable,
    // with NSUInteger indices and count. PDFPage.h declares string nullable,
    // and allowsCopying and isLocked return BOOL. Never try a password.
    unsafe {
        let allocated: Allocated<AnyObject> = msg_send![AnyClass::get(c"PDFDocument")?, alloc];
        let doc: Option<Retained<AnyObject>> = msg_send![allocated, initWithData: &*data];
        let doc = doc?;
        let locked: bool = msg_send![&doc, isLocked];
        let copies: bool = msg_send![&doc, allowsCopying];
        if locked || !copies {
            return None;
        }
        let count: usize = msg_send![&doc, pageCount];
        let mut text = String::new();
        for index in 0..count {
            if index > 0 {
                text.push('\x0c');
            }
            let page: Option<Retained<AnyObject>> = msg_send![&doc, pageAtIndex: index];
            let page = page?;
            let words: Option<Retained<NSString>> = msg_send![&page, string];
            if let Some(words) = words {
                text.push_str(&words.to_string().replace('\x0c', " "));
            }
        }
        Some(text)
    }
}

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
    if question.second == Some(nonlinear_server::SEND_REVIEW) {
        let frame = NSRect::new(NSPoint::new(0., 0.), NSSize::new(480., 300.));
        let view = NSView::initWithFrame(NSView::alloc(main), frame);
        scroll_words(main, &view, frame, &question.text)?;
        alert.setAccessoryView(Some(&view));
    } else {
        alert.setInformativeText(&NSString::from_str(&question.text));
    }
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

fn scroll_words(main: MainThreadMarker, view: &NSView, frame: NSRect, words: &str) -> Option<()> {
    let scroll = NSTextView::scrollableTextView(main);
    scroll.setFrame(frame);
    let document = scroll.documentView()?;
    let text = document.downcast_ref::<NSTextView>()?;
    text.setRichText(false);
    text.setImportsGraphics(false);
    text.setAutomaticLinkDetectionEnabled(false);
    text.setEditable(false);
    text.setString(&NSString::from_str(words));
    view.addSubview(&scroll);
    Some(())
}

fn accepts_work_press(elapsed: Duration, enter: bool) -> bool {
    !enter && elapsed >= Duration::from_millis(600)
}

// AppKit draws the whole question in a separate, immovable window. There is no
// web view, page key, Tauri command, or address at which a press can be sent.
define_class!(
    // SAFETY: An ordinary NSObject used only for the lifetime of the modal loop.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "NonlinearWorkPress"]
    #[ivars = Cell<(Instant, Option<isize>)>]
    struct WorkPress;

    impl WorkPress {
        #[unsafe(method(choose:))]
        fn choose(&self, sender: &NSControl) {
            let app = NSApplication::sharedApplication(self.mtm());
            let (shown, _) = self.ivars().get();
            let code = sender.tag();
            if code != 0 {
                let enter = app.currentEvent().is_some_and(|event| {
                    matches!(event.r#type(), objc2_app_kit::NSEventType::KeyDown | objc2_app_kit::NSEventType::KeyUp)
                        && matches!(event.keyCode(), 36 | 76) // Return or keypad Enter
                });
                if !accepts_work_press(shown.elapsed(), enter) {
                    return;
                }
            }
            self.ivars().set((shown, Some(code)));
            app.stopModalWithCode(code);
        }
    }
);

/// The Mac can make another character of two hyphens, a quotation mark or three dots while somebody
/// types, and another word of one that it doesn't know. In a command each of these counts. A window
/// has one editor for all its fields, and it is ours only.
fn takes_words_as_typed(window: &NSWindow, field: &NSTextField) -> bool {
    // SAFETY: The field is an ordinary object of this window, and both live through the question.
    let editor = unsafe { window.fieldEditor_forObject(true, Some(field)) };
    let Some(editor) = editor
        .as_deref()
        .and_then(|editor| editor.downcast_ref::<NSTextView>())
    else {
        return false;
    };
    editor.setAutomaticDashSubstitutionEnabled(false);
    editor.setAutomaticQuoteSubstitutionEnabled(false);
    editor.setAutomaticTextReplacementEnabled(false);
    editor.setAutomaticSpellingCorrectionEnabled(false);
    !(editor.isAutomaticDashSubstitutionEnabled()
        || editor.isAutomaticQuoteSubstitutionEnabled()
        || editor.isAutomaticTextReplacementEnabled()
        || editor.isAutomaticSpellingCorrectionEnabled())
}

/// With `write` there is a field that has these words in it at first.
pub fn work_pane(
    pane: &nonlinear_server::WorkPane,
    write: Option<&str>,
) -> Result<Option<nonlinear_server::WorkAnswer>, &'static str> {
    use nonlinear_server::{WorkAnswer, WorkChoice};

    const CANNOT_OPEN: &str = "The question couldn’t open. Try again.";
    let main = MainThreadMarker::new().ok_or(CANNOT_OPEN)?;
    let app = NSApplication::sharedApplication(main);
    if app.modalWindow().is_some() {
        return Err("Another question is open. Close it and try again.");
    }
    if !app.windows().iter().any(|w| w.isVisible()) {
        return Err("No window is visible. Open Nonlinear and try again.");
    }
    let alert = NSAlert::new(main);
    alert.setMessageText(&NSString::from_str(pane.title));
    alert.setInformativeText(&NSString::from_str("Nonlinear asks you · Test copy"));
    let suppress = if pane.choices == [WorkChoice::Switch] {
        alert.setShowsSuppressionButton(true);
        let button = alert.suppressionButton().ok_or(CANNOT_OPEN)?;
        button.setTitle(&NSString::from_str(
            "Don’t ask again when I switch AIs or accounts",
        ));
        Some(button)
    } else {
        None
    };
    let deny = pane.choices.contains(&WorkChoice::Deny);
    let frame = |y, height| NSRect::new(NSPoint::new(0., y), NSSize::new(460., height));
    let view = NSView::initWithFrame(NSView::alloc(main), frame(0., 260.));
    let area = if deny || write.is_some() {
        frame(36., 224.)
    } else {
        frame(0., 260.)
    };
    scroll_words(main, &view, area, &pane.text).ok_or(CANNOT_OPEN)?;
    let field = NSTextField::initWithFrame(NSTextField::alloc(main), frame(0., 26.));
    if deny {
        field.setPlaceholderString(Some(&NSString::from_str(
            "Reason if you don’t allow it (optional)",
        )));
        view.addSubview(&field);
    }
    if let Some(words) = write {
        field.setPlaceholderString(Some(&NSString::from_str("Type a command")));
        field.setStringValue(&NSString::from_str(words));
        // A long command moves along in its line, and none of it goes out of sight below.
        field.setUsesSingleLineMode(true);
        if let Some(cell) = field.cell() {
            cell.setScrollable(true);
        }
        view.addSubview(&field);
    }
    alert.setAccessoryView(Some(&view));
    let target = WorkPress::alloc(main).set_ivars(Cell::new((Instant::now(), None)));
    // SAFETY: Standard NSObject initialization. The target outlives the buttons.
    let target: Retained<WorkPress> = unsafe { msg_send![super(target), init] };
    // For a memory, Escape is the refusal. Keep the tag of each choice the same.
    let memory = pane.choices.contains(&WorkChoice::SkipMemory);
    let mut buttons = Vec::new();
    if !memory {
        buttons.push(alert.addButtonWithTitle(&NSString::from_str("Cancel")));
    }
    for choice in &pane.choices {
        let label = match choice {
            WorkChoice::MoreRules(n) => format!("Show {n} more"),
            _ => choice.label().to_owned(),
        };
        buttons.push(alert.addButtonWithTitle(&NSString::from_str(&label)));
    }
    alert.layout();
    let window = alert.window();
    window.setMovable(false);
    for (index, button) in buttons.iter().enumerate() {
        button.setTag((index + usize::from(memory)) as isize);
        button.setKeyEquivalent(&NSString::from_str(if index == 0 { "\x1b" } else { "" }));
        // SAFETY: Only buttons in this alert send choose: with themselves as NSControl.
        unsafe {
            button.setTarget(Some(&target));
            button.setAction(Some(sel!(choose:)));
        }
    }
    window.setInitialFirstResponder(Some(&buttons[0]));
    if cfg!(not(feature = "trial")) {
        app.activate();
    }
    window.makeKeyAndOrderFront(None);
    if write.is_some() && !takes_words_as_typed(&window, &field) {
        window.orderOut(None);
        return Err(CANNOT_OPEN);
    }
    target.ivars().set((Instant::now(), None));
    let pressed = app.runModalForWindow(&window);
    window.orderOut(None);
    // A window closing, or another modal loop ending, cannot stand in for a button.
    if target.ivars().get().1 != Some(pressed) || pressed == 0 {
        return Ok(None);
    }
    let index = usize::try_from(pressed)
        .ok()
        .and_then(|i| i.checked_sub(1))
        .ok_or(CANNOT_OPEN)?;
    let choice = *pane.choices.get(index).ok_or(CANNOT_OPEN)?;
    let reason = if choice == WorkChoice::Deny || write.is_some() {
        field.stringValue().to_string()
    } else {
        String::new()
    };
    let suppress =
        suppress.is_some_and(|button| button.state() == objc2_app_kit::NSControlStateValueOn);
    Ok(Some(WorkAnswer {
        choice,
        reason,
        suppress,
    }))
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

/// On opening, center on the screen with the pointer. As the list grows stay on that screen,
/// even if the pointer moves to another one.
pub fn place_quick(window: &WebviewWindow, height: Option<u16>) -> tauri::Result<()> {
    let Some(main) = MainThreadMarker::new() else {
        return Ok(());
    };
    // SAFETY: Tauri's live window, used only on the main thread, until this call returns.
    let native = unsafe { &*window.ns_window()?.cast::<NSWindow>() };
    let screen = if height.is_none() {
        use NSWindowCollectionBehavior as Behavior;
        native.setCollectionBehavior(
            Behavior::CanJoinAllSpaces
                | Behavior::FullScreenAuxiliary
                | Behavior::CanJoinAllApplications
                | Behavior::Transient
                | Behavior::IgnoresCycle,
        );
        let point = NSEvent::mouseLocation();
        NSScreen::screens(main)
            .iter()
            .find(|screen| {
                let frame = screen.frame();
                (frame.min().x..=frame.max().x).contains(&point.x)
                    && (frame.min().y..=frame.max().y).contains(&point.y)
            })
            .or_else(|| NSScreen::mainScreen(main))
    } else {
        native.screen()
    };
    if let Some(screen) = screen {
        let room = screen.visibleFrame();
        let middle = room.mid();
        let height = height.map_or(native.frame().size.height, f64::from);
        let size = NSSize::new(
            640_f64.min(room.size.width),
            height.max(80.).min(room.size.height),
        );
        let start = NSPoint::new(
            (middle.x - size.width / 2.).round(),
            (middle.y - size.height / 2.).round(),
        );
        native.setFrame_display(NSRect::new(start, size), true);
    }
    // bring_into_sight activates the app only after this window is on the right screen.
    Ok(())
}

// Register just this shortcut. A tap on the keyboard would ask for permission to listen to
// everything. The Mac delivers our presses to the application's event target on the main thread.
use std::ffi::c_void;
use std::ptr::null_mut;

#[repr(C)]
struct HotKeyId {
    signature: u32,
    id: u32,
}

#[repr(C)]
struct EventType {
    class: u32,
    kind: u32,
}

const OURS: u32 = u32::from_be_bytes(*b"NLQA");

#[link(name = "Carbon", kind = "framework")]
unsafe extern "C" {
    fn IsSecureEventInputEnabled() -> u8;
    fn GetApplicationEventTarget() -> *mut c_void;
    fn InstallEventHandler(
        target: *mut c_void,
        handler: extern "C" fn(*mut c_void, *mut c_void, *mut c_void) -> i32,
        count: usize,
        list: *const EventType,
        data: *mut c_void,
        out: *mut *mut c_void,
    ) -> i32;
    fn GetEventParameter(
        event: *mut c_void,
        name: u32,
        kind: u32,
        actual: *mut u32,
        size: usize,
        used: *mut usize,
        out: *mut c_void,
    ) -> i32;
    fn GetEventKind(event: *mut c_void) -> u32;
    fn RegisterEventHotKey(
        code: u32,
        modifiers: u32,
        id: HotKeyId,
        target: *mut c_void,
        options: u32,
        out: *mut *mut c_void,
    ) -> i32;
    fn UnregisterEventHotKey(key: *mut c_void) -> i32;
}

extern "C" fn shortcut_event(_: *mut c_void, event: *mut c_void, _: *mut c_void) -> i32 {
    const PASS: i32 = -9874;
    let mut key = HotKeyId {
        signature: 0,
        id: 0,
    };
    // SAFETY: Carbon supplies this event for the duration of the callback. Read only its
    // EventHotKeyID into a buffer of exactly that type.
    let status = unsafe {
        GetEventParameter(
            event,
            u32::from_be_bytes(*b"----"),
            u32::from_be_bytes(*b"hkid"),
            null_mut(),
            size_of::<HotKeyId>(),
            null_mut(),
            (&raw mut key).cast(),
        )
    };
    if status != 0 || key.signature != OURS {
        return PASS;
    }
    // SAFETY: the same live event. 5 is a press and 6 a release.
    let down = unsafe { GetEventKind(event) } == 5;
    let _ = catch_unwind(AssertUnwindSafe(|| crate::hotkey::pressed(key.id, down)));
    0
}

pub fn may_open_quick() -> bool {
    let Some(main) = MainThreadMarker::new() else {
        return false;
    };
    let app = NSApplication::sharedApplication(main);
    if ASKING.get()
        || app.modalWindow().is_some()
        || app
            .windows()
            .iter()
            .any(|window| window.attachedSheet().is_some())
    {
        return false;
    }
    // SAFETY: on the main thread. Secure input can belong to another app.
    !app.isActive() || unsafe { IsSecureEventInputEnabled() == 0 }
}

pub fn listen_for_shortcuts() -> bool {
    let events = [5, 6].map(|kind| EventType {
        class: u32::from_be_bytes(*b"keyb"),
        kind,
    });
    // SAFETY: called once on the main thread. Carbon copies the event list and keeps the
    // function, which lives as long as the application and needs no data pointer.
    unsafe {
        InstallEventHandler(
            GetApplicationEventTarget(),
            shortcut_event,
            events.len(),
            events.as_ptr(),
            null_mut(),
            null_mut(),
        ) == 0
    }
}

pub struct Shortcut(*mut c_void);

impl Shortcut {
    pub fn new(code: u32, modifiers: u32, id: u32) -> Result<Self, i32> {
        let mut out = null_mut();
        let key = HotKeyId {
            signature: OURS,
            id,
        };
        // SAFETY: only on the main thread, with a live target and room for one reference.
        // kEventHotKeyExclusive makes the Mac refuse a shortcut already in use.
        let status = unsafe {
            RegisterEventHotKey(
                code,
                modifiers,
                key,
                GetApplicationEventTarget(),
                1,
                &mut out,
            )
        };
        if status == 0 {
            Ok(Self(out))
        } else {
            Err(status)
        }
    }
}

impl Drop for Shortcut {
    fn drop(&mut self) {
        // SAFETY: a successful registration, returned once, on the same main thread.
        unsafe {
            UnregisterEventHotKey(self.0);
        }
    }
}

const SHORTCUT: &str = "QuickAddShortcut";

pub fn saved_shortcut() -> Option<String> {
    NSUserDefaults::standardUserDefaults()
        .stringForKey(&NSString::from_str(SHORTCUT))
        .map(|s| s.to_string())
}

pub fn save_shortcut(value: Option<&str>) {
    let defaults = NSUserDefaults::standardUserDefaults();
    let name = NSString::from_str(SHORTCUT);
    if let Some(value) = value {
        // SAFETY: a string is a property list object.
        unsafe {
            defaults.setObject_forKey(Some(&NSString::from_str(value)), &name);
        }
    } else {
        defaults.removeObjectForKey(&name);
    }
}
