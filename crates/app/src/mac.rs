//! The few things that Tauri doesn't offer, and that the app asks of the Mac itself. Together
//! with `trial.rs` this is the only file here that may use `unsafe`.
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
use std::panic::{AssertUnwindSafe, catch_unwind};

use block2::RcBlock;
use nonlinear_server::Log;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, Imp, NSObjectProtocol, Sel};
use objc2::{ClassType, MainThreadMarker, msg_send, sel};
use objc2_app_kit::{NSAlert, NSAlertFirstButtonReturn, NSAlertSecondButtonReturn, NSApplication};
use objc2_core_foundation::{CFRunLoop, kCFRunLoopCommonModes};
use objc2_foundation::{NSArray, NSObject, NSString};
use objc2_web_kit::{WKPreferences, WKWebView};
use tauri::WebviewWindow;

use crate::quit::{Answer, Question};

/// What WebKit does by itself, and what could carry something out of a page to another
/// computer. It asks neither the page's policy nor us before it does it.
///
/// The first three connect ahead of time to whatever a link names. The name stands in the first
/// words of that connection, and a name has room for the window's key. The last one is WebRTC,
/// which can call any address.
///
/// **Apple documents none of these.** They are the switches behind "Feature Flags" in Safari, and
/// there is no public way to the same. So each one is asked for by its name, and used only if it
/// is there. If a later macOS doesn't know one any more, the log says so, and the try
/// `a_page_cant_send_anything_out_in_a_name` fails.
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
        let preferences = unsafe {
            let configuration = view.configuration();
            // Tauri's own entrance. Nothing here uses it, no page may, and the library below
            // Tauri ends the whole app if a page says `undefined` there. With it goes `webkit`
            // from every page and every frame.
            configuration
                .userContentController()
                .removeScriptMessageHandlerForName(&NSString::from_str("ipc"));
            let preferences = configuration.preferences();
            // The same library looks for the window's screen before it asks us about a new
            // window, and ends the app if there is none. Only a hidden window can be on no
            // screen, and there nobody clicks.
            preferences.setJavaScriptCanOpenWindowsAutomatically(false);
            preferences
        };
        for name in switch_off(&preferences) {
            log.line(format!("this macOS has no switch {name} for its web view"));
        }
    })
}

/// Gives back the ones that aren't there.
fn switch_off(preferences: &WKPreferences) -> BTreeSet<&'static str> {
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

/// Shows a question and waits for the answer. Only on the main thread. While it is open, the
/// windows go on and the server too.
pub fn ask(question: &Question) -> Option<Answer> {
    let main = MainThreadMarker::new()?;
    let alert = NSAlert::new(main);
    alert.setMessageText(&NSString::from_str(&question.title));
    alert.setInformativeText(&NSString::from_str(&question.text));
    for button in [Some(question.first), question.second]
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

#[cfg(test)]
#[path = "mac_tests.rs"]
mod mac_tests;
