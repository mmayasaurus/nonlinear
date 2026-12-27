//! The Mac's own interface for notices, `UNUserNotificationCenter`, and nothing else. Whether and
//! when one comes is decided in `notices.rs`.
//!
//! **No test and no try gets to it.** It would ask whoever sits at that Mac, a wrong answer stays,
//! and the notices would be real. So a build for tries doesn't have this file. What is in here
//! has to be tried by a person, with an app that `scripts/build-app.sh --trial` made.
#![allow(unsafe_code)]

use std::cell::RefCell;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::ptr::NonNull;
use std::sync::mpsc;
use std::time::Duration;

use block2::{DynBlock, RcBlock};
use nonlinear_wire::MacShows;
use objc2::exception;
use objc2::rc::{Retained, autoreleasepool};
use objc2::runtime::{Bool, NSObjectProtocol, ProtocolObject};
use objc2::{AnyThread, DefinedClass, MainThreadMarker, define_class, msg_send};
use objc2_foundation::{NSArray, NSBundle, NSDictionary, NSError, NSObject, NSString};
use objc2_user_notifications::{
    UNAlertStyle, UNAuthorizationOptions, UNAuthorizationStatus, UNMutableNotificationContent,
    UNNotification, UNNotificationDefaultActionIdentifier, UNNotificationPresentationOptions,
    UNNotificationRequest, UNNotificationResponse, UNNotificationSetting, UNNotificationSettings,
    UNUserNotificationCenter, UNUserNotificationCenterDelegate,
};

use crate::bundle;
use crate::notices::{Center, Standing};
use crate::words::Card;

/// The Mac's own interface for notices. Whoever holds this may use it. In a program that is no
/// app, already the first call ends the program: Apple throws there from inside of a
/// `dispatch_once`, and nothing can catch that. So `new` looks first, and it is the only way here.
pub struct NoticeCenter(());

/// How long the Mac is waited for. It answers in a few milliseconds.
const TO_ANSWER: Duration = Duration::from_secs(10);

/// Under this the address of our page is kept in a notice, for a click on it.
const ADDRESS: &str = "address";

/// The same for the numbers of its lines.
const LINES: &str = "lines";

/// What a notice of ours keeps under a name.
fn kept(notice: &UNNotification, name: &str) -> Option<String> {
    let known = notice.request().content().userInfo();
    let text = known.objectForKey(&NSString::from_str(name))?;
    Some(text.downcast::<NSString>().ok()?.to_string())
}

/// The numbers of lines as one text, which the Mac keeps beside a notice.
fn lines_out(lines: &[i64]) -> String {
    let all: Vec<_> = lines.iter().map(i64::to_string).collect();
    all.join(",")
}

/// The same numbers again. None if it isn't such a text.
fn lines_in(text: &str) -> Vec<i64> {
    let all: Option<Vec<i64>> = text.split(',').map(|one| one.parse().ok()).collect();
    all.unwrap_or_default()
}

type Clicked = Box<dyn Fn(Option<String>) + Send + Sync>;

define_class!(
    // SAFETY: `NSObject` asks nothing of whoever comes from it, and this one has no `Drop`.
    #[unsafe(super(NSObject))]
    #[name = "NonlinearNoticeListener"]
    #[ivars = Clicked]
    struct Listener;

    // SAFETY: there is nothing to keep to.
    unsafe impl NSObjectProtocol for Listener {}

    // SAFETY: both methods have the names, the arguments and the answer that Apple documents.
    unsafe impl UNUserNotificationCenterDelegate for Listener {
        /// Only while this app is in front. Then none is sent if our page is what is in front, so
        /// it is another window of ours, such as the one with the licenses.
        #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
        fn will_present(
            &self,
            _: &UNUserNotificationCenter,
            _: &UNNotification,
            done: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>,
        ) {
            let banner = UNNotificationPresentationOptions::Banner;
            done.call((banner | UNNotificationPresentationOptions::List,));
        }

        #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
        fn did_receive(
            &self,
            _: &UNUserNotificationCenter,
            response: &UNNotificationResponse,
            done: &DynBlock<dyn Fn()>,
        ) {
            // SAFETY: a name of Apple's that is always there.
            let click = unsafe { UNNotificationDefaultActionIdentifier };
            if *response.actionIdentifier() == *click {
                let address = kept(&response.notification(), ADDRESS);
                // The Mac waits for `done`, whatever happens here.
                let _ = catch_unwind(AssertUnwindSafe(|| self.ivars()(address)));
            }
            done.call(());
        }
    }
);

thread_local! {
    /// The Mac doesn't keep it. It is there from `notices` on, on the main thread.
    static LISTENER: RefCell<Option<Retained<Listener>>> = const { RefCell::new(None) };
}

/// Whether this program may get to Apple's notices at all. It only reads what the program is, and
/// touches nothing of them.
fn may_ask_apple() -> Result<(), String> {
    let me = bundle::identifier().ok_or("it isn't an app that is signed as a whole")?;
    // Somebody may have started it through a link from another folder. Then the Mac takes that
    // folder for the app.
    let main = NSBundle::mainBundle().bundleIdentifier();
    if main.is_none_or(|main| main.to_string() != me) {
        return Err("it wasn't started as an app".into());
    }
    Ok(())
}

impl NoticeCenter {
    /// An error if this isn't an app that is signed as a whole, see `bundle.rs`. Only on the main
    /// thread, and before the app has finished starting: a click may be what started it, and the
    /// Mac says so right after that. `clicked` gets what the notice had for an address. It may be
    /// called on any thread.
    pub fn new(
        clicked: impl Fn(Option<String>) + Send + Sync + 'static,
    ) -> Result<NoticeCenter, String> {
        may_ask_apple()?;
        MainThreadMarker::new().ok_or("this isn't the main thread")?;
        let listener = Listener::alloc().set_ivars(Box::new(clicked) as Clicked);
        // SAFETY: this is how each `NSObject` is made.
        let listener: Retained<Listener> = unsafe { msg_send![super(listener), init] };
        guarded(|center| center.setDelegate(Some(ProtocolObject::from_ref(&*listener))))?;
        LISTENER.set(Some(listener));
        Ok(NoticeCenter(()))
    }

    /// Asks for something that the Mac answers later, on a thread of its own.
    fn answer<T: Send + 'static>(
        &self,
        ask: impl FnOnce(&UNUserNotificationCenter, mpsc::Sender<T>),
        within: Option<Duration>,
    ) -> Result<T, String> {
        let (say, said) = mpsc::channel();
        guarded(|center| ask(center, say))?;
        let answer = match within {
            Some(within) => said.recv_timeout(within).ok(),
            None => said.recv().ok(),
        };
        answer.ok_or_else(|| "The Mac didn't answer. Try again in a moment.".into())
    }
}

/// Only for `NoticeCenter`. What Apple throws here is an error, besides the one said there.
fn guarded<T>(work: impl FnOnce(&UNUserNotificationCenter) -> T) -> Result<T, String> {
    let work = || work(&UNUserNotificationCenter::currentNotificationCenter());
    let done = autoreleasepool(|_| exception::catch(AssertUnwindSafe(work)));
    done.map_err(|why| why.map_or("The Mac doesn't say why.".into(), |why| why.to_string()))
}

/// Nothing if nothing went wrong.
///
/// # Safety
/// It has to be an error of the Mac's that is alive, or null.
unsafe fn in_words(error: *mut NSError) -> Result<(), String> {
    // SAFETY: as said above.
    match unsafe { error.as_ref() } {
        None => Ok(()),
        Some(error) => Err(format!(
            "{} ({} {})",
            error.localizedDescription(),
            error.domain(),
            error.code()
        )),
    }
}

/// Notices are also off if the owner allows them, and has turned off each place where they
/// could be seen.
fn shows(
    status: UNAuthorizationStatus,
    style: UNAlertStyle,
    places: [UNNotificationSetting; 2],
) -> MacShows {
    let is_seen = style != UNAlertStyle::None || places.contains(&UNNotificationSetting::Enabled);
    match status {
        UNAuthorizationStatus::NotDetermined => MacShows::Unasked,
        UNAuthorizationStatus::Denied => MacShows::Off,
        _ if is_seen => MacShows::Allowed,
        _ => MacShows::Off,
    }
}

impl Center for NoticeCenter {
    fn says(&self) -> Result<MacShows, String> {
        let look = |center: &UNUserNotificationCenter, say: mpsc::Sender<MacShows>| {
            center.getNotificationSettingsWithCompletionHandler(&RcBlock::new(
                move |settings: NonNull<UNNotificationSettings>| {
                    // SAFETY: the Mac gives settings that live as long as this runs.
                    let settings = unsafe { settings.as_ref() };
                    let places = [
                        settings.notificationCenterSetting(),
                        settings.lockScreenSetting(),
                    ];
                    let status = settings.authorizationStatus();
                    let _ = say.send(shows(status, settings.alertStyle(), places));
                },
            ));
        };
        self.answer(look, Some(TO_ANSWER))
    }

    fn ask(&self) -> Result<(), String> {
        // As it was tried. No notice has a sound yet, but the Mac asks only once.
        let what = UNAuthorizationOptions::Alert
            | UNAuthorizationOptions::Badge
            | UNAuthorizationOptions::Sound;
        let ask = |center: &UNUserNotificationCenter, say: mpsc::Sender<_>| {
            let block = RcBlock::new(move |_: Bool, error: *mut NSError| {
                // SAFETY: the Mac gives an error that lives as long as this runs, or none.
                let _ = say.send(unsafe { in_words(error) });
            });
            center.requestAuthorizationWithOptions_completionHandler(what, &block);
        };
        self.answer(ask, None)?
    }

    fn show(&self, card: &Card) -> Result<(), String> {
        let show = |center: &UNUserNotificationCenter, say: mpsc::Sender<_>| {
            let words = UNMutableNotificationContent::new();
            words.setTitle(&NSString::from_str(&card.title));
            words.setBody(&NSString::from_str(&card.text));
            if let Some(above) = card.above {
                words.setSubtitle(&NSString::from_str(above));
            }
            let names = [ADDRESS, LINES].map(NSString::from_str);
            let texts = [&*card.address, &*lines_out(&card.lines)].map(NSString::from_str);
            let known = NSDictionary::<NSString, NSString>::from_slices(
                &[&*names[0], &*names[1]],
                &[&*texts[0], &*texts[1]],
            );
            // SAFETY: a text under a text is something that the Mac can keep in a file, which is
            // all that it asks for.
            unsafe { words.setUserInfo(known.cast_unchecked()) };
            // Without a time it comes at once.
            let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
                &NSString::from_str(&card.name),
                &words,
                None,
            );
            let block = RcBlock::new(move |error: *mut NSError| {
                // SAFETY: as in `ask`.
                let _ = say.send(unsafe { in_words(error) });
            });
            center.addNotificationRequest_withCompletionHandler(&request, Some(&block));
        };
        self.answer(show, Some(TO_ANSWER))?
    }

    fn there(&self) -> Result<Vec<Standing>, String> {
        let look = |center: &UNUserNotificationCenter, say: mpsc::Sender<_>| {
            center.getDeliveredNotificationsWithCompletionHandler(&RcBlock::new(
                move |all: NonNull<NSArray<UNNotification>>| {
                    // SAFETY: as in `says`.
                    let all = unsafe { all.as_ref() };
                    let standing = |one: Retained<UNNotification>| Standing {
                        name: one.request().identifier().to_string(),
                        lines: lines_in(&kept(&one, LINES).unwrap_or_default()),
                    };
                    let _ = say.send(all.iter().map(standing).collect());
                },
            ));
        };
        self.answer(look, Some(TO_ANSWER))
    }

    fn take_away(&self, names: &[String]) {
        let names: Vec<_> = names.iter().map(|name| NSString::from_str(name)).collect();
        let names = NSArray::from_retained_slice(&names);
        // One that was added a moment ago may not be delivered yet. Apple's page for the first
        // call says that it passes by a request whose time to come is here already, and ours
        // have no time to wait for. So it may not reach every one.
        let _ = guarded(|center| {
            center.removePendingNotificationRequestsWithIdentifiers(&names);
            center.removeDeliveredNotificationsWithIdentifiers(&names);
        });
    }
}

#[cfg(test)]
#[path = "notice_center_tests.rs"]
mod notice_center_tests;
