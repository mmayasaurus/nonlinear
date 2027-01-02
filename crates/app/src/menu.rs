//! The app's own menus, and the small icon in the Mac's menu bar.
//!
//! "Quit" is the Mac's own entry in both, because that one goes the way on which the owner is
//! asked: see `mac.rs`.

use tauri::image::Image;
use tauri::menu::{
    AboutMetadata, HELP_SUBMENU_ID, Menu, MenuBuilder, MenuItem, SubmenuBuilder, WINDOW_SUBMENU_ID,
};
use tauri::tray::{TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, include_image};

use crate::quit::AtWork;

/// The event that tells the window in front to open or close the guide.
pub const GUIDE: &str = "nonlinear:guide";

/// What our own entries do.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Entry {
    Open,
    NewTab,
    CloseTab,
    CloseWindow,
    NewIssue,
    QuickAdd,
    Waiting,
    StopAll,
    BuiltInLook,
    Guide,
    Settings,
    Licenses,
    LinkToNon,
}

impl Entry {
    #[cfg(test)]
    const ALL: [Entry; 13] = [
        Entry::NewTab,
        Entry::CloseTab,
        Entry::CloseWindow,
        Entry::Open,
        Entry::NewIssue,
        Entry::QuickAdd,
        Entry::Waiting,
        Entry::StopAll,
        Entry::BuiltInLook,
        Entry::Guide,
        Entry::Settings,
        Entry::Licenses,
        Entry::LinkToNon,
    ];

    pub fn id(self) -> &'static str {
        match self {
            Entry::NewTab => "new-tab",
            Entry::CloseTab => "close-tab",
            Entry::CloseWindow => "close-window",
            Entry::Open => "open",
            Entry::QuickAdd => "quick-add",
            Entry::NewIssue => "new-issue",
            Entry::Waiting => "waiting",
            Entry::StopAll => "stop-all",
            Entry::BuiltInLook => "built-in-look",
            Entry::Guide => "guide",
            Entry::Settings => "settings",
            Entry::Licenses => "licenses",
            Entry::LinkToNon => "link-to-non",
        }
    }

    pub fn of(id: &str) -> Option<Entry> {
        Some(match id {
            "new-tab" => Entry::NewTab,
            "close-tab" => Entry::CloseTab,
            "close-window" => Entry::CloseWindow,
            "open" => Entry::Open,
            "quick-add" => Entry::QuickAdd,
            "new-issue" => Entry::NewIssue,
            "waiting" => Entry::Waiting,
            "stop-all" => Entry::StopAll,
            "built-in-look" => Entry::BuiltInLook,
            "guide" => Entry::Guide,
            "settings" => Entry::Settings,
            "licenses" => Entry::Licenses,
            "link-to-non" => Entry::LinkToNon,
            _ => return None,
        })
    }
}

/// What stands in the menu bar. The Mac puts its own search field into a menu of this name.
pub const HELP: &str = "Help";

/// Tells the window in front to open or close the guide (`false` = toggle). If no window is in
/// front or its page doesn't listen yet, opens a window first and keeps asking it to open
/// (`true`) until the page takes it or `tries` runs out. `is_latest` is asked before each of
/// these: a window can take seconds, and somebody may have asked again and closed the guide since.
pub fn open_guide(
    mut tell: impl FnMut(&str, bool) -> bool,
    open_window: impl FnOnce(),
    is_latest: impl Fn() -> bool,
    mut wait: impl FnMut(),
    tries: usize,
) -> bool {
    if tell(GUIDE, false) {
        return true;
    }
    open_window();
    for _ in 0..tries {
        if !is_latest() {
            return false;
        }
        if tell(GUIDE, true) {
            return true;
        }
        wait();
    }
    false
}

/// The menus at the top of the screen while Nonlinear is in front. Without "Edit" the usual
/// keys for text would do nothing in the window.
pub fn of_the_app(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let about = AboutMetadata {
        name: Some("Nonlinear".into()),
        version: Some(env!("CARGO_PKG_VERSION").into()),
        license: Some("MIT".into()),
        ..AboutMetadata::default()
    };
    let first = SubmenuBuilder::new(app, "Nonlinear")
        .about_with_text("About Nonlinear", Some(about))
        .text(Entry::Licenses.id(), "Licenses")
        .separator()
        .item(&MenuItem::with_id(
            app,
            Entry::Settings.id(),
            "Settings…",
            true,
            Some("CmdOrCtrl+,"),
        )?)
        .separator()
        .text(Entry::LinkToNon.id(), "Link non…")
        .separator()
        .hide_with_text("Hide Nonlinear")
        .hide_others_with_text("Hide others")
        .show_all_with_text("Show all")
        .separator()
        .quit_with_text("Quit Nonlinear")
        .build()?;
    let file = SubmenuBuilder::new(app, "File")
        .text(Entry::NewIssue.id(), "New issue")
        .text(Entry::QuickAdd.id(), "Quick Add")
        .separator()
        .item(&MenuItem::with_id(
            app,
            Entry::NewTab.id(),
            "New tab",
            true,
            Some("CmdOrCtrl+T"),
        )?)
        .item(&MenuItem::with_id(
            app,
            Entry::CloseTab.id(),
            "Close tab",
            true,
            Some("CmdOrCtrl+W"),
        )?)
        .text(Entry::CloseWindow.id(), "Close window")
        .build()?;
    let edit = SubmenuBuilder::new(app, "Edit")
        .undo_with_text("Undo")
        .redo_with_text("Redo")
        .separator()
        .cut_with_text("Cut")
        .copy_with_text("Copy")
        .paste_with_text("Paste")
        .select_all_with_text("Select all")
        .build()?;
    let view = SubmenuBuilder::new(app, "View")
        .text(Entry::Waiting.id(), "Waiting on you")
        .text(Entry::StopAll.id(), "Stop everything…")
        .separator()
        // Here and not only on the page: with colors of one's own nobody may be able to read that.
        .text(Entry::BuiltInLook.id(), "Use the built-in look")
        .separator()
        .fullscreen_with_text("Full screen")
        .build()?;
    let window = SubmenuBuilder::with_id(app, WINDOW_SUBMENU_ID, "Window")
        .text(Entry::Open.id(), "Open Nonlinear")
        .separator()
        .minimize_with_text("Minimize")
        .maximize_with_text("Zoom")
        .build()?;
    // Its key is ⌘?, which Tauri 2.13 can't say: see `mac::help_has_its_key`.
    let help = SubmenuBuilder::with_id(app, HELP_SUBMENU_ID, HELP)
        .text(Entry::Guide.id(), "Open guide")
        .build()?;
    MenuBuilder::new(app)
        .items(&[&first, &file, &edit, &view, &window, &help])
        .build()
}

/// What stands in the menu bar. Tauri shows it at most 22 points high, and takes each pixel for a
/// point. So a picture of twice that is made exactly half as big, and has one
/// pixel for each one of a sharp screen.
fn sign() -> Image<'static> {
    include_image!("icons/menu-bar.png")
}

/// The icon in the menu bar. It is there as long as Nonlinear runs, also without a window.
pub struct Bar {
    icon: TrayIcon,
    working: MenuItem<tauri::Wry>,
    waiting: MenuItem<tauri::Wry>,
}

impl Bar {
    /// `looked_at` is called when the owner is about to open the menu.
    pub fn new(
        app: &AppHandle,
        is_everyday: bool,
        looked_at: impl Fn() + Send + Sync + 'static,
    ) -> tauri::Result<Bar> {
        let none = None::<&str>;
        let working = MenuItem::new(app, working(AtWork::Agents(0)), false, none)?;
        let waiting = MenuItem::with_id(app, Entry::Waiting.id(), waiting(0), true, none)?;
        let menu = MenuBuilder::new(app)
            .item(&working)
            .separator()
            .item(&waiting)
            .text(Entry::StopAll.id(), "Stop everything…")
            .text(Entry::NewIssue.id(), "New issue")
            .text(Entry::QuickAdd.id(), "Quick Add")
            .text(Entry::Open.id(), "Open Nonlinear")
            .separator()
            .quit_with_text("Quit Nonlinear")
            .build()?;
        let icon = TrayIconBuilder::with_id("nonlinear")
            // The Mac gives it the color that can be seen there.
            .icon_templated(sign())
            // Shown when the mouse rests there. Two icons that look the same may be there.
            .tooltip(if is_everyday {
                "Nonlinear"
            } else {
                "Nonlinear, test copy"
            })
            .menu(&menu)
            .on_tray_icon_event(move |_, event| {
                if matches!(
                    event,
                    TrayIconEvent::Enter { .. } | TrayIconEvent::Click { .. }
                ) {
                    looked_at();
                }
            })
            .build(app)?;
        Ok(Bar {
            icon,
            working,
            waiting,
        })
    }

    pub fn show_at_work(&self, at_work: AtWork, stopped: bool) -> tauri::Result<()> {
        self.working.set_text(if stopped {
            "Everything is stopped".into()
        } else {
            working(at_work)
        })
    }

    /// So many things wait for the owner.
    pub fn show_waiting(&self, many: u32) -> tauri::Result<()> {
        self.waiting.set_text(waiting(many))?;
        self.icon.set_title(beside_the_icon(many))
    }
}

fn working(at_work: AtWork) -> String {
    match at_work {
        AtWork::Agents(0) => "No agent is working".into(),
        AtWork::Agents(1) => "1 agent is working".into(),
        AtWork::Agents(many) => format!("{many} agents are working"),
        AtWork::Unknown => "Agent activity unavailable".into(),
    }
}

fn waiting(many: u32) -> String {
    match many {
        0 => "Waiting on you".into(),
        _ => format!("Waiting on you ({many})"),
    }
}

fn beside_the_icon(many: u32) -> Option<String> {
    (many > 0).then(|| many.to_string())
}

#[cfg(test)]
#[path = "menu_tests.rs"]
mod menu_tests;
