//! Only the everyday app asks for a shortcut. Keep the previous one until a second press
//! arrives from the Mac and the same Preferences window asks how it went.

use std::cell::RefCell;
use std::time::Duration;

use nonlinear_wire::{Quick, QuickReply};
use uuid::Uuid;

use crate::mac;

struct Keys {
    id: u32,
    code: String,
    caps: Vec<String>,
    _held: mac::Shortcut,
}

struct Trying {
    attempt: Uuid,
    keys: Keys,
    arrived: bool,
}

#[derive(Default)]
struct Shortcuts {
    open: Option<Box<dyn Fn()>>,
    last: u32,
    down: Option<u32>,
    current: Option<Keys>,
    trying: Option<Trying>,
}

thread_local! {
    static SHORTCUTS: RefCell<Shortcuts> = RefCell::default();
}

const FAILED: &str = "Your Mac couldn’t set the Quick Add shortcut. Choose another shortcut in Preferences under General.";
const TAKEN: &str =
    "The Quick Add shortcut is in use. Choose another shortcut in Preferences under General.";

pub fn start(open: impl Fn() + 'static) -> Result<(), String> {
    if !mac::listen_for_shortcuts() {
        return Err(FAILED.into());
    }
    SHORTCUTS.with_borrow_mut(|all| {
        all.open = Some(Box::new(open));
        if let Some(saved) = mac::saved_shortcut() {
            let (code, caps) = serde_json::from_str(&saved).map_err(|_| FAILED)?;
            all.current = Some(all.register(code, caps)?.ok_or(TAKEN)?);
        }
        Ok(())
    })
}

pub fn pressed(id: u32, down: bool) {
    SHORTCUTS.with_borrow_mut(|all| {
        if !down {
            if all.down == Some(id) {
                all.down = None;
            }
        } else if all.down.replace(id) != Some(id) {
            if let Some(test) = &mut all.trying
                && test.keys.id == id
            {
                test.arrived = true;
            } else if all.current.as_ref().is_some_and(|keys| keys.id == id)
                && let Some(open) = &all.open
            {
                open();
            }
        }
    });
}

impl Shortcuts {
    fn register(&mut self, code: String, caps: Vec<String>) -> Result<Option<Keys>, String> {
        let (place, held) = combination(&code, &caps).ok_or(FAILED)?;
        self.last = self.last.wrapping_add(1);
        let id = self.last;
        match mac::Shortcut::new(place, held, id) {
            Ok(key) => Ok(Some(Keys {
                id,
                code,
                caps,
                _held: key,
            })),
            Err(-9878) => Ok(None),
            Err(_) => Err(FAILED.into()),
        }
    }

    fn cancel(&mut self, attempt: Uuid) {
        if self
            .trying
            .as_ref()
            .is_some_and(|test| test.attempt == attempt)
        {
            self.trying = None;
        }
    }
}

pub fn answer(what: Quick) -> Result<QuickReply, String> {
    SHORTCUTS.with_borrow_mut(|all| {
        if all.open.is_none() {
            return Err(FAILED.into());
        }
        Ok(match what {
            Quick::Shortcut => all
                .current
                .as_ref()
                .map_or(QuickReply::Off, |keys| QuickReply::Works(keys.caps.clone())),
            Quick::Off => {
                all.trying = None;
                all.current = None;
                mac::save_shortcut(None);
                QuickReply::Off
            }
            Quick::Try {
                code,
                caps,
                attempt,
            } => {
                all.trying = None;
                if all
                    .current
                    .as_ref()
                    .is_some_and(|keys| keys.code == code && keys.caps == caps)
                {
                    return Ok(QuickReply::Works(caps));
                }
                let Some(keys) = all.register(code, caps)? else {
                    return Ok(QuickReply::Taken);
                };
                all.trying = Some(Trying {
                    attempt,
                    keys,
                    arrived: false,
                });
                // A closed page or a broken connection mustn't hold these keys indefinitely.
                tauri::async_runtime::spawn(async move {
                    // Leave time for the page to hear a press at the end of its 15 seconds.
                    tokio::time::sleep(Duration::from_secs(17)).await;
                    mac::later(move || SHORTCUTS.with_borrow_mut(|all| all.cancel(attempt)));
                });
                QuickReply::Waiting
            }
            Quick::Check { attempt } => {
                if let Some(test) = &all.trying
                    && test.attempt == attempt
                {
                    if !test.arrived {
                        return Ok(QuickReply::Waiting);
                    }
                    let saved = serde_json::to_string(&(&test.keys.code, &test.keys.caps))
                        .map_err(|_| FAILED)?;
                    let caps = test.keys.caps.clone();
                    mac::save_shortcut(Some(&saved));
                    all.current = all.trying.take().map(|test| test.keys);
                    QuickReply::Works(caps)
                } else {
                    QuickReply::Off
                }
            }
            Quick::Cancel { attempt } => {
                all.cancel(attempt);
                QuickReply::Done
            }
            _ => return Err(FAILED.into()),
        })
    })
}

// KeyboardEvent.code names the physical key, even when Option changes the letter.
// The numbers and modifier bits are from HIToolbox/Events.h. No media or sound keys.
fn combination(code: &str, caps: &[String]) -> Option<(u32, u32)> {
    let (last, held) = caps.split_last()?;
    if last.is_empty() || last.len() > 32 || held.len() > 4 {
        return None;
    }
    let mut bits = 0;
    for key in held {
        let bit = match key.as_str() {
            "⌘" => 1 << 8,
            "⇧" => 1 << 9,
            "⌥" => 1 << 11,
            "⌃" => 1 << 12,
            _ => return None,
        };
        if bits & bit != 0 {
            return None;
        }
        bits |= bit;
    }
    if bits & (1 << 8 | 1 << 12) == 0 {
        return None;
    }
    let place = match code {
        "KeyA" => 0x00,
        "KeyS" => 0x01,
        "KeyD" => 0x02,
        "KeyF" => 0x03,
        "KeyH" => 0x04,
        "KeyG" => 0x05,
        "KeyZ" => 0x06,
        "KeyX" => 0x07,
        "KeyC" => 0x08,
        "KeyV" => 0x09,
        "KeyB" => 0x0B,
        "KeyQ" => 0x0C,
        "KeyW" => 0x0D,
        "KeyE" => 0x0E,
        "KeyR" => 0x0F,
        "KeyY" => 0x10,
        "KeyT" => 0x11,
        "Digit1" => 0x12,
        "Digit2" => 0x13,
        "Digit3" => 0x14,
        "Digit4" => 0x15,
        "Digit6" => 0x16,
        "Digit5" => 0x17,
        "Equal" => 0x18,
        "Digit9" => 0x19,
        "Digit7" => 0x1A,
        "Minus" => 0x1B,
        "Digit8" => 0x1C,
        "Digit0" => 0x1D,
        "BracketRight" => 0x1E,
        "KeyO" => 0x1F,
        "KeyU" => 0x20,
        "BracketLeft" => 0x21,
        "KeyI" => 0x22,
        "KeyP" => 0x23,
        "KeyL" => 0x25,
        "KeyJ" => 0x26,
        "Quote" => 0x27,
        "KeyK" => 0x28,
        "Semicolon" => 0x29,
        "Backslash" => 0x2A,
        "Comma" => 0x2B,
        "Slash" => 0x2C,
        "KeyN" => 0x2D,
        "KeyM" => 0x2E,
        "Period" => 0x2F,
        "Backquote" => 0x32,
        "NumpadDecimal" => 0x41,
        "NumpadMultiply" => 0x43,
        "NumpadAdd" => 0x45,
        "NumLock" => 0x47,
        "NumpadDivide" => 0x4B,
        "NumpadEnter" => 0x4C,
        "NumpadSubtract" => 0x4E,
        "NumpadEqual" => 0x51,
        "Numpad0" => 0x52,
        "Numpad1" => 0x53,
        "Numpad2" => 0x54,
        "Numpad3" => 0x55,
        "Numpad4" => 0x56,
        "Numpad5" => 0x57,
        "Numpad6" => 0x58,
        "Numpad7" => 0x59,
        "Numpad8" => 0x5B,
        "Numpad9" => 0x5C,
        "Enter" => 0x24,
        "Tab" => 0x30,
        "Space" => 0x31,
        "Backspace" => 0x33,
        "Escape" => 0x35,
        "F17" => 0x40,
        "F18" => 0x4F,
        "F19" => 0x50,
        "F20" => 0x5A,
        "F5" => 0x60,
        "F6" => 0x61,
        "F7" => 0x62,
        "F3" => 0x63,
        "F8" => 0x64,
        "F9" => 0x65,
        "F11" => 0x67,
        "F13" => 0x69,
        "F16" => 0x6A,
        "F14" => 0x6B,
        "F10" => 0x6D,
        "F12" => 0x6F,
        "F15" => 0x71,
        "Home" => 0x73,
        "PageUp" => 0x74,
        "Delete" => 0x75,
        "F4" => 0x76,
        "End" => 0x77,
        "F2" => 0x78,
        "PageDown" => 0x79,
        "F1" => 0x7A,
        "ArrowLeft" => 0x7B,
        "ArrowRight" => 0x7C,
        "ArrowDown" => 0x7D,
        "ArrowUp" => 0x7E,
        "IntlBackslash" => 0x0A,
        _ => return None,
    };
    Some((place, bits))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_cannot_take_typing_or_sound_keys_from_other_apps() {
        let keys = |code, caps: &[&str]| {
            combination(
                code,
                &caps.iter().map(|s| s.to_string()).collect::<Vec<_>>(),
            )
        };
        assert_eq!(keys("KeyN", &["⇧", "⌥", "⌘", "N"]), Some((0x2d, 0xb00)));
        assert_eq!(keys("BracketLeft", &["⇧", "⌃", "["]), Some((0x21, 0x1200)));
        assert_eq!(keys("KeyN", &["⌥", "N"]), None);
        assert_eq!(keys("KeyN", &["⌘"]), None);
        assert_eq!(keys("MediaPlayPause", &["⌘", "⏯"]), None);
    }
}
