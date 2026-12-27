use nonlinear_wire::MacShows;
use objc2_user_notifications::{UNAlertStyle, UNAuthorizationStatus, UNNotificationSetting};

use super::{NoticeCenter, lines_in, lines_out, shows};

/// What the owner can set. Nobody asks the real Mac here.
#[test]
fn notices_that_nobody_can_see_are_off() {
    use UNAuthorizationStatus as Status;
    let (on, off) = (
        UNNotificationSetting::Enabled,
        UNNotificationSetting::Disabled,
    );
    let (none, banner) = (UNAlertStyle::None, UNAlertStyle::Banner);
    for (status, style, places, says) in [
        (Status::NotDetermined, none, [off, off], MacShows::Unasked),
        (Status::NotDetermined, banner, [on, on], MacShows::Unasked),
        (Status::Denied, banner, [on, on], MacShows::Off),
        (Status::Authorized, banner, [on, on], MacShows::Allowed),
        (Status::Authorized, banner, [off, off], MacShows::Allowed),
        (Status::Authorized, none, [on, off], MacShows::Allowed),
        (Status::Authorized, none, [off, on], MacShows::Allowed),
        (Status::Authorized, none, [off, off], MacShows::Off),
        (Status::Provisional, none, [on, off], MacShows::Allowed),
    ] {
        let named = format!("{status:?} {style:?} {places:?}");
        assert_eq!(shows(status, style, places), says, "{named}");
    }
}

/// This program is no app. If `new` asked Apple all the same, all of these tests would end here.
#[test]
fn a_program_that_is_no_app_never_gets_to_apples_notices() {
    let why = NoticeCenter::new(|_| ()).err();
    assert_eq!(
        why.as_deref(),
        Some("it isn't an app that is signed as a whole")
    );
}

/// The Mac keeps them beside the notice, for a later start.
#[test]
fn the_lines_come_back_as_they_were_written() {
    for lines in [&[4][..], &[4, 15, 7], &[i64::MAX]] {
        assert_eq!(lines_in(&lines_out(lines)), lines);
    }
    for other in ["", ",", "4,", "4,x", "one", "4 5"] {
        assert_eq!(lines_in(other), [0; 0], "{other}");
    }
}
