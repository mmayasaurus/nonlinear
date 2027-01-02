//! The app: what is running, which windows belong to it, and what happens when.

use std::collections::{BTreeMap, BTreeSet};
use std::env;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, OnceLock, PoisonError, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use nonlinear_core::{Clock, CoreError, GoingBack, Remains, SystemClock, what_remains};
use nonlinear_server::{Desk, Log, Opened, quiet_crashes};
use nonlinear_wire::{Quick, QuickReply};
use serde_json::{Value, json};
use tauri::{AppHandle, CloseRequestApi, Manager, RunEvent, WebviewWindow, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_window_state::{AppHandleExt, StateFlags};
use tokio::signal::unix::{SignalKind, signal};

use crate::address::Ours;
use crate::desk::{Front, Mac};
use crate::given::{Given, Wrong};
use crate::leaving::{self, All, HeldUp, How, Left, Said};
use crate::life::{Life, Now};
use crate::link::{self, Link};
use crate::mac;
use crate::menu::{self, Bar, Entry};
use crate::note::{self, Note};
use crate::notices::{Center, Later, Notices};
use crate::outside::Outside;
#[cfg(not(feature = "trial"))]
use crate::outside::TheMac;
use crate::pages::{self, COPY, MORE, PAGE, Pages, QUICK};
use crate::problem::{Problem, WayOut};
use crate::quit::{self, Answer, AtWork, Question};
use crate::reasons::{self, Place, When};
use crate::region::Region;
use crate::running::{self, Begun, Hold, Running, TO_LET_GO, TO_THE_END};
use crate::start::{self, Start};
use crate::turn::Turn;
use crate::windows::{self, Shows};
#[cfg(not(feature = "trial"))]
use crate::{notice_center::NoticeCenter, notices::NoCenter};

/// What the labels of the other windows begin with.
const PROBLEM: &str = "problem-";
const LICENSES: &str = "licenses";

/// What the Mac says to the app when it starts it at login, and nobody else does. Then no window
/// comes into sight by itself: whoever starts the Mac wants to do something else first.
const AT_LOGIN: &str = "--at-login";

/// How many windows there can be besides the first one. Each follows the changes, and the
/// server has room for 40.
const MOST: usize = 20;
/// How long is waited for a window that another thread asked for.
const A_WINDOW: Duration = Duration::from_secs(10);
/// How long the first window waits for the list of what a page may load. It takes a moment.
const A_LIST: Duration = Duration::from_secs(5);

/// Where our page shows these. The page may take over by itself: see `go`.
const STOP_ALL: &str = "/crew?stop=ask";
const WAITING_ON_YOU: &str = "/waiting";
/// Appearance takes this for the wish to have the built-in look again, and offers an undo.
const BUILT_IN_LOOK: &str = "/settings/appearance?look=built-in";

/// Where "Settings…" in the Mac's menu leads.
const SETTINGS: &str = "/settings";
const NEW_ISSUE: &str = "/new";
const INBOX: &str = "/inbox";
const AN_ISSUE: &str = "/issue/";

/// What a notice of a copy for tests says of itself.
const A_COPY: &str = "Test copy";

/// What of a window's place is remembered. Not whether it was in sight: it was hidden with the
/// red button, and has to come back all the same.
fn place() -> StateFlags {
    StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED
}

/// Everything about the app that runs.
pub struct Nonlinear {
    app: AppHandle,
    given: Result<Given, Wrong>,
    /// Asked for once, so that all windows of one run say the same.
    region: Option<Region>,
    outside: Arc<dyn Outside>,
    notices: Arc<Notices>,
    log: Log,
    /// Until a second start finds this one.
    turn: Mutex<Option<Turn>>,
    life: Mutex<Life>,
    hold: Hold,
    /// The list of what a page may load is made, or it can't be. Windows wait for that.
    list: (Mutex<bool>, Condvar),
    /// This app has seen a database in its folder. If there is none later, it is gone, and nothing
    /// new may begin in its place.
    has_had_data: AtomicBool,
    /// The same, for every later start of the app.
    note: Note,
    /// For the labels of windows.
    count: AtomicU64,
    /// How many clicks on notices there were.
    clicks: AtomicU64,
    /// How many times the Help menu asked for the guide. Only the latest wait counts.
    guide: AtomicU64,
    bar: OnceLock<Bar>,
    /// The labels of windows that leave the full screen and hide after that.
    about_to_hide: Mutex<BTreeSet<String>>,
    /// The windows on copies of backups, by their labels, and whom to tell when one is gone.
    copies: Mutex<BTreeMap<String, Gone>>,
    /// The labels of windows whose pages are asked whether they may go.
    asked: Mutex<BTreeSet<String>>,
    /// When a page last said nothing, or a backup took too long to count its files.
    silent: Mutex<BTreeMap<String, HeldUp>>,
    /// When the windows last held up a Quit.
    held_up: Mutex<HeldUp>,
}

/// Told once, when the window on a copy is gone. The copy's server and folder go then.
type Gone = Arc<dyn Fn() + Send + Sync>;

/// Runs the app until it is quit.
pub fn run() -> ExitCode {
    let log = Log::standard();
    quiet_crashes(log.clone());
    #[cfg(feature = "trial")]
    if let Err(why) = crate::trial::may_run() {
        log.line(why);
        log.finish(Instant::now() + Duration::from_secs(1));
        return ExitCode::FAILURE;
    }
    let given = Given::from_the_environment();
    let mut context = tauri::generate_context!();
    let app = context.config().identifier.clone();
    let identifier = match &given {
        Ok(given) => given.data.identifier(&app),
        Err(_) => format!("{app}.test"),
    };
    context.config_mut().identifier = identifier.clone();
    let turn = Turn::wait(&identifier);
    let at_login = env::args_os().any(|word| word == AT_LOGIN);

    let setup_log = log.clone();
    let built = tauri::Builder::default()
        // Else it takes the keys away from whatever the owner is just typing in.
        .activate_ignoring_other_apps(!at_login)
        // First, so that a second start gets no further than this. It listens at a file in /tmp,
        // and reads whatever comes there to its end. A program of the owner's can fill the memory
        // with it, or say nothing and keep every second start out of sight. Such a program could
        // just as well end the app.
        .plugin(tauri_plugin_single_instance::init(|app, words, _| {
            if !words.iter().any(|word| word == AT_LOGIN) {
                Nonlinear::of(app).show();
            }
        }))
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .app_name("Nonlinear")
                .macos_launcher(MacosLauncher::LaunchAgent)
                .arg(AT_LOGIN)
                .build(),
        )
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(place())
                .map_label(|label| if label.starts_with(PAGE) { PAGE } else { label })
                .with_filter(|label| label == PAGE)
                .build(),
        )
        .menu(menu::of_the_app)
        .on_menu_event(|app, event| {
            if let Some(entry) = Entry::of(event.id().as_ref()) {
                Nonlinear::of(app).chosen(entry);
            }
        })
        .setup(move |app| {
            mac::help_has_its_key();
            let app = app.handle();
            #[cfg(not(feature = "trial"))]
            let outside = Arc::new(TheMac { app: app.clone() });
            #[cfg(feature = "trial")]
            let outside = Arc::new(crate::trial::Told::default());
            #[cfg(not(feature = "trial"))]
            let center = the_center(app, &setup_log);
            #[cfg(feature = "trial")]
            let center = Arc::clone(&outside) as _;
            let to = (Arc::clone(&outside) as _, center);
            let me = Nonlinear::set_up(app, given, to, setup_log, turn)?;
            me.start(!at_login, false, None);
            #[cfg(feature = "trial")]
            crate::trial::listen(
                app,
                outside,
                Arc::clone(&me.notices),
                clicked(app),
                {
                    let app = app.clone();
                    move |many, number| {
                        // Of the server that runs now, or of another one.
                        let number = number.unwrap_or_else(|| Nonlinear::of(&app).life().number);
                        let app = app.clone();
                        Windows { app, number }.waiting(many);
                    }
                },
                move || me.store(),
            );
            Ok(())
        })
        .build(context);
    match built {
        Ok(app) => {
            app.run(|app, event| Nonlinear::of(app).happened(event));
            ExitCode::SUCCESS
        }
        Err(error) => {
            log.line(format!("the app couldn't start: {error}"));
            log.finish(Instant::now() + Duration::from_secs(1));
            ExitCode::FAILURE
        }
    }
}

/// The Mac's notices, if this is an app that can have some. Whoever builds it learns here why
/// there are none.
#[cfg(not(feature = "trial"))]
fn the_center(app: &AppHandle, log: &Log) -> Arc<dyn Center> {
    match NoticeCenter::new(clicked(app)) {
        Ok(center) => Arc::new(center),
        Err(why) => {
            log.line(format!(
                "this copy of Nonlinear shows no notices on the Mac, because {why}. \
                 scripts/build-app.sh makes one that does"
            ));
            Arc::new(NoCenter)
        }
    }
}

/// What a click on a notice does, with the address that the notice had. Another start of the app
/// may have shown it, or an older version. On any thread, and also before the app is set up.
fn clicked(app: &AppHandle) -> impl Fn(Option<String>) + Send + Sync + 'static {
    let app = app.clone();
    move |address| {
        let app = app.clone();
        mac::later(move || {
            let (me, address) = (Nonlinear::of(&app), address.clone());
            let click = me.clicks.fetch_add(1, Ordering::SeqCst) + 1;
            // The disk may take long.
            thread::spawn(move || {
                let address = me.still_there(address.as_deref().unwrap_or(WAITING_ON_YOU));
                // Of several clicks the last one counts, however long the disk took for each.
                if me.clicks.load(Ordering::SeqCst) == click {
                    // A try has the next click come right here, too late for that look.
                    #[cfg(feature = "trial")]
                    if let Some(next) = crate::trial::next_click() {
                        clicked(&me.app)(Some(next));
                        while me.clicks.load(Ordering::SeqCst) == click {
                            thread::sleep(Duration::from_millis(1));
                        }
                    }
                    me.go(&address, Some(click));
                }
                // Last, because it waits for the Mac if another notice is just on its way.
                me.notices.was_clicked();
            });
        });
    }
}

impl Nonlinear {
    fn of(app: &AppHandle) -> Arc<Nonlinear> {
        Arc::clone(&app.state::<Arc<Nonlinear>>())
    }

    fn set_up(
        app: &AppHandle,
        given: Result<Given, Wrong>,
        (outside, center): (Arc<dyn Outside>, Arc<dyn Center>),
        log: Log,
        turn: Option<Turn>,
    ) -> tauri::Result<Arc<Nonlinear>> {
        if let Err(wrong) = given {
            log.line(wrong);
        }
        let settings = app.path().app_config_dir().ok();
        let later: Later = Box::new(|after, work| {
            #[cfg(feature = "trial")]
            let after = crate::trial::sooner(after);
            thread::spawn(move || {
                thread::sleep(after);
                work();
            });
        });
        let is_a_copy = !given.as_ref().is_ok_and(|given| given.data.is_everyday());
        let sign = given.as_ref().map(|given| given.data.sign());
        let notices = Arc::new(Notices {
            center,
            page: Arc::new(Pages { app: app.clone() }),
            outside: Arc::clone(&outside),
            later,
            #[cfg(not(feature = "trial"))]
            last_input: {
                let log = log.clone();
                Box::new(move || mac::last_input(&log))
            },
            #[cfg(feature = "trial")]
            last_input: Box::new(crate::trial::last_input),
            offered: Note::in_the_settings(settings.clone(), note::OFFERED),
            log: log.clone(),
            // Without a folder no server runs, and nothing is told.
            sign: sign.unwrap_or_default(),
            above: is_a_copy.then_some(A_COPY),
            coming: Mutex::default(),
            known: Mutex::default(),
            looking: Mutex::default(),
        });
        let me = Arc::new(Nonlinear {
            app: app.clone(),
            notices,
            given,
            region: mac::region(),
            outside,
            log,
            turn: Mutex::new(turn),
            life: Mutex::new(Life::new()),
            hold: Hold::default(),
            list: Default::default(),
            has_had_data: AtomicBool::new(false),
            note: Note::in_the_settings(settings, note::HAD_ONE),
            count: AtomicU64::new(0),
            clicks: AtomicU64::new(0),
            guide: AtomicU64::new(0),
            bar: OnceLock::new(),
            about_to_hide: Mutex::default(),
            copies: Mutex::default(),
            asked: Mutex::default(),
            silent: Mutex::default(),
            held_up: Mutex::default(),
        });
        app.manage(Arc::clone(&me));
        if cfg!(feature = "everyday") && me.is_everyday() {
            let weak = Arc::downgrade(&me);
            if let Err(why) = crate::hotkey::start(move || {
                if let Some(me) = weak.upgrade()
                    && mac::may_open_quick()
                {
                    mac::later(move || {
                        if mac::may_open_quick() {
                            me.toggle_quick();
                        }
                    });
                }
            }) {
                me.quick_problem(why);
            }
        }
        let looked = Arc::clone(&me);
        let _ = me.bar.set(Bar::new(app, me.is_everyday(), move || {
            looked.look_who_works()
        })?);
        let asks = Arc::clone(&me);
        if let Err(why) = mac::ask_before_quitting(move || asks.may_end()) {
            me.log
                .line(format!("quitting can't be asked about first: {why}"));
        }
        me.stop_when_the_mac_says();
        me.make_the_list()?;
        Ok(me)
    }

    /// The second wall around the pages, beside WebKit's switches. Without it the windows come
    /// all the same.
    fn make_the_list(self: &Arc<Self>) -> tauri::Result<()> {
        let folder = self.app.path().app_cache_dir()?.join("list");
        let me = Arc::clone(self);
        let make = move || {
            let me = Arc::clone(&me);
            mac::make_the_list(&folder, move |made| {
                match made {
                    // One that took too long comes to the windows that didn't wait for it.
                    Ok(()) => {
                        for window in me.app.webview_windows().into_values() {
                            if let Err(why) = mac::add_the_list(&window) {
                                me.no_list(&why.to_string());
                            }
                        }
                    }
                    Err(why) => me.no_list(&why),
                }
                *me.list.0.lock().unwrap_or_else(PoisonError::into_inner) = true;
                me.list.1.notify_all();
            });
        };
        #[cfg(feature = "trial")]
        crate::trial::wait_for_the_list(make);
        #[cfg(not(feature = "trial"))]
        make();
        Ok(())
    }

    fn no_list(&self, why: &str) {
        self.log.line(format!(
            "there is no list of what a page may load, so one wall less around it: {why}"
        ));
    }

    /// Never on the main thread: that is where it is made.
    fn wait_for_the_list(&self) {
        let (is_over, tell) = &self.list;
        let is_over = is_over.lock().unwrap_or_else(PoisonError::into_inner);
        let (is_over, _) = tell
            .wait_timeout_while(is_over, A_LIST, |is_over| !*is_over)
            .unwrap_or_else(PoisonError::into_inner);
        if !*is_over {
            self.no_list("it takes too long. If it still comes, each window gets it then");
        }
    }

    /// Never ask the disk while you hold this: whatever the owner does next waits for it.
    fn life(&self) -> MutexGuard<'_, Life> {
        self.life.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// What the server works with while it runs.
    #[cfg(feature = "trial")]
    fn store(&self) -> Option<Arc<nonlinear_core::Store>> {
        match &self.life().now {
            Now::Running(running) => running.store.upgrade(),
            _ => None,
        }
    }

    // ---- Starting and ending ----

    /// Starts the server, if it doesn't run. The first window follows when it answers. It is made
    /// in any case. If it isn't `in_sight`, it is as after a click on the red button. `anew` says
    /// that the owner has been asked, and wants an empty database although there was another.
    fn start(self: &Arc<Self>, in_sight: bool, anew: bool, failed_exchange: Option<String>) {
        let Some(number) = self.life().start(in_sight) else {
            return;
        };
        let me = Arc::clone(self);
        // The disk may take long, and the main thread never waits for one.
        thread::spawn(move || {
            me.wait_for_the_list();
            let begun = me.begin(number, anew);
            if let Ok(begun) = &begun {
                for id in &begun.running.others {
                    me.count.fetch_max(u64::from(*id), Ordering::Relaxed);
                }
            }
            let is_new = begun.as_ref().is_ok_and(|begun| begun.is_new);
            let begun = begun
                .map(|begun| begun.running)
                .map_err(|problem| me.named(problem));
            let (wanted, in_sight) = {
                let mut life = me.life();
                (life.take_wanted(), life.began(begun))
            };
            me.nothing_waits_once_it_has_stopped();
            let address = wanted.map_or("/".into(), |wanted| me.still_there(&wanted));
            // A folder without any data is always shown: if there was some before, the owner has
            // to see that it is gone.
            me.show_at(&address, in_sight || is_new);
            me.end_the_turn();
            if let Some(why) = failed_exchange {
                let running = {
                    let life = me.life();
                    life.number == number && matches!(life.now, Now::Running(_))
                };
                let what_now = reasons::after_failed_exchange(running);
                me.log.line("didn't go back to the backup");
                me.say(
                    "Nonlinear couldn’t restore the backup",
                    format!("{why}\n\n{what_now}"),
                );
            }
        });
    }

    /// From here on a second start finds this one, or that there is none.
    fn end_the_turn(&self) {
        let mut turn = self.turn.lock().unwrap_or_else(PoisonError::into_inner);
        drop(turn.take());
    }

    fn begin(self: &Arc<Self>, number: u64, anew: bool) -> Result<Begun, Problem> {
        let given = self.given.as_ref().map_err(reasons::wrongly_started)?;
        // Else this one would find the folder held, and say that another copy has it. It comes
        // before anything that asks the disk, because the disk may be what is waited for.
        let Some(held) = self.hold.take(TO_LET_GO) else {
            return Err(reasons::still_finishing());
        };
        if !self.life().got_the_folder() {
            // The app ends meanwhile, and nobody reads this.
            return Err(reasons::still_finishing());
        }
        let folder = given.data.folder().unwrap_or_default();
        #[cfg(feature = "trial")]
        crate::trial::wait_for_the_disk();
        if !given.data.is_allowed() {
            return Err(reasons::not_for_tests(&folder));
        }
        // Before anything is opened, because opening makes what isn't there.
        let had_one = self.has_had_one();
        let start = start::look(&folder, had_one, anew);
        match &start {
            Start::Go => self.there_is_one(&folder),
            Start::Gone(gone) => {
                return Err(self.explain(|at| reasons::gone(gone, at, When::AtTheStart)));
            }
            Start::New | Start::LetTheCoreSay => {}
        }
        let may_begin = start.may_begin(&folder, had_one);
        let desk = |data: &Path| -> Arc<dyn Desk> {
            Arc::new(Mac {
                outside: Arc::clone(&self.outside),
                front: Arc::new(Windows {
                    app: self.app.clone(),
                    number,
                }),
                notices: Arc::clone(&self.notices),
                everyday: given.data.is_everyday(),
                data: data.to_owned(),
            })
        };
        let me = Arc::clone(self);
        let log = self.log.clone();
        let begun = running::begin(given, held, may_begin, desk, log, move |why| {
            me.ended(number, why);
        });
        let begun = begun.map_err(|why| {
            self.explain(|at| reasons::after_a_refusal(&why, at, self.has_had_one(), anew))
        })?;
        self.there_is_one(&folder);
        Ok(begun)
    }

    /// Whether there was a database in the data folder, as far as anybody knows.
    fn has_had_one(&self) -> bool {
        self.has_had_data.load(Ordering::Relaxed) || self.note.says_so()
    }

    /// From here on nothing new begins there by itself, in no later start either.
    fn there_is_one(&self, folder: &Path) {
        self.has_had_data.store(true, Ordering::Relaxed);
        if let Err(error) = self.note.keep(&note::had_one_in(folder)) {
            // Without the error's own words, which may have a path in them.
            self.log.line(format!(
                "couldn't note that there is a database, so if it is ever gone, the next start \
                 can't tell that ({})",
                error.kind()
            ));
        }
    }

    /// The server ended by itself.
    fn ended(&self, number: u64, why: CoreError) {
        let problem = self.explain(|at| reasons::after_it_ran(&why, at));
        let problem = self.named(problem);
        if self.life().ended(number, problem) {
            self.nothing_waits_once_it_has_stopped();
            let label = format!("{QUICK}{number}");
            if let Some(window) = self.app.get_webview_window(&label) {
                let me = Nonlinear::of(&self.app);
                tauri::async_runtime::spawn(async move {
                    if !matches!(me.ask_the_page(&label, true).await, Left::Done)
                        || window.destroy().is_err()
                    {
                        let _ = window.eval(leaving::script(How::Stayed, true));
                    }
                });
            }
            self.show();
        }
    }

    /// The number on the icon is what the server said last, and nobody answers any of it now.
    fn nothing_waits_once_it_has_stopped(&self) {
        Nonlinear::of(&self.app).on_main(|me| {
            let has_stopped = matches!(me.life().now, Now::Stopped(_));
            if has_stopped {
                me.show_waiting(0);
            }
        });
    }

    /// So many things wait for the owner. Only on the main thread.
    fn show_waiting(&self, waiting: u32) {
        if let Some(bar) = self.bar.get() {
            let _ = bar.show_waiting(waiting);
        }
        mac::show_on_the_icon(waiting);
    }

    /// The last thing that the app does. Nothing that was said yes to is lost after this.
    fn end(&self) {
        // It can take some seconds. Whoever opens Nonlinear meanwhile isn't sent to this one any
        // more, which shows nothing.
        tauri_plugin_single_instance::destroy(&self.app);
        self.end_the_turn();
        Turn::tidy(&self.app.config().identifier);
        #[cfg(feature = "trial")]
        crate::trial::wait_at_the_end();
        let now = std::mem::replace(&mut self.life().now, Now::NotYet);
        let (is_over, to_let_go) = match now {
            Now::Running(running) => (running.stop(), TO_LET_GO),
            // It stops as soon as it is there. Nobody hears when that is, so both come in one.
            Now::Starting {
                has_folder: true, ..
            } => (true, TO_THE_END + TO_LET_GO),
            // A start that still waits for the last server gives up at once.
            Now::Starting { .. } | Now::Stopped(_) | Now::NotYet => (true, TO_LET_GO),
        };
        // A server closes its database last. That goes for one that ended by itself too.
        let within = if is_over { to_let_go } else { Duration::ZERO };
        if !(self.hold.end(within) && is_over) {
            self.log
                .line("ended without waiting any longer for the disk");
        }
        // The server has told its last by now.
        self.notices.the_app_ends();
        self.log.finish(Instant::now() + Duration::from_secs(1));
    }

    /// Whether the app may end now. Asks the owner if somebody would be left alone, and then
    /// each page whether everything in it is saved. Only on the main thread.
    ///
    /// A second Quit right after one that the windows held up goes through, whatever they say:
    /// the Mac must be able to shut down, and the owner to get out. The pages are asked once
    /// more first, as at any Quit: what held the first one up may be saved by now, and
    /// something else may be on its way. If they aren't all done after that, every text that
    /// isn't saved is put into its draft, as far as the server still takes it.
    fn may_end(&self) -> bool {
        let now = Instant::now();
        if lock(&self.held_up).was_right_before(now) {
            let said = self.pages_say(How::Begin, leaving::LONGEST, leaving::said);
            if leaving::all(said.values().copied()) != All::Done {
                self.pages_say(How::Last, leaving::LAST, leaving::said);
            }
            return true;
        }
        let may = match quit::before_quitting(self.at_work(), &self.runs_now(), self.is_everyday())
        {
            None => true,
            // If it can't be asked, the answer isn't yes.
            Some(question) => self.outside.ask(&question) == Some(Answer::Second),
        };
        if !may {
            return false;
        }
        let said = self.pages_say(How::Begin, leaving::LONGEST, leaving::said);
        if leaving::all(said.values().copied()) == All::Done {
            return true;
        }
        // From when the windows are back, not from when the owner asked.
        lock(&self.held_up).note(Instant::now());
        for (label, window) in self.pages() {
            match said.get(&label).copied().flatten() {
                Some(Said::Done) => continue,
                Some(Said::NeedsYou) => {}
                Some(Said::Saving) | None => {
                    let _ = window.eval(leaving::script(How::Stayed, false));
                }
            }
            let _ = self.bring_into_sight(&window);
        }
        false
    }

    /// Every window with our page, also one that is hidden.
    fn pages(&self) -> Vec<(String, WebviewWindow)> {
        let all = self.app.webview_windows().into_iter();
        all.filter(|(label, _)| pages::can_edit(label)).collect()
    }

    /// The server can still answer a page while the main thread asks it to save.
    fn check_pages(self: &Arc<Self>, allowed: Vec<String>) -> Result<Vec<String>, String> {
        let (say, said) = mpsc::channel();
        let me = Arc::clone(self);
        let began = Instant::now();
        mac::later(move || {
            if began.elapsed() + leaving::LONGEST >= A_WINDOW {
                return;
            }
            let answers = me.pages_say(How::Begin, leaving::LONGEST, leaving::from_store);
            let saved = leaving::before_going_back(
                &answers,
                &mut lock(&me.silent),
                &allowed,
                Instant::now(),
            );
            if saved.is_err() {
                let needs = leaving::all(answers.values().copied()) == All::NeedsYou;
                for (label, answer) in &answers {
                    if let Some(window) = me.app.get_webview_window(label) {
                        let _ = window.eval(leaving::script(How::Stayed, false));
                        if *answer == Some(Said::NeedsYou)
                            || (!needs && *answer != Some(Said::Done))
                        {
                            let _ = me.bring_into_sight(&window);
                        }
                    }
                }
            }
            let _ = say.send(saved);
        });
        said.recv_timeout(A_WINDOW).unwrap_or_else(|_| {
            Err("Nonlinear couldn't check the windows in time. Try again in a moment.".into())
        })
    }

    /// Tells each page, and asks until all are done, one needs somebody, or it took too long.
    /// The Mac's own loop runs meanwhile, as it does while a question is open, so the answers
    /// can arrive. Gives back what each one said last. Only on the main thread.
    fn pages_say(
        &self,
        first: How,
        longest: Duration,
        read: fn(&str) -> Option<Said>,
    ) -> BTreeMap<String, Option<Said>> {
        let pages = self.pages();
        let said: Arc<Mutex<BTreeMap<String, Said>>> = Arc::default();
        let now = |said: &Mutex<BTreeMap<String, Said>>| -> BTreeMap<String, Option<Said>> {
            let said = lock(said);
            let of = |(label, _): &(String, _)| (label.clone(), said.get(label).copied());
            pages.iter().map(of).collect()
        };
        let began = Instant::now();
        let mut how = first;
        loop {
            let so_far = now(&said);
            for (label, window) in &pages {
                if so_far[label] == Some(Said::Done) {
                    continue;
                }
                let (said, label) = (Arc::clone(&said), label.clone());
                let _ = window.eval_with_callback(leaving::script(how, false), move |answer| {
                    if let Some(answer) = read(&answer) {
                        lock(&said).insert(label.clone(), answer);
                    }
                });
            }
            mac::wait(leaving::AGAIN);
            let so_far = now(&said);
            let together = leaving::all(so_far.values().copied());
            if together != All::NotYet || began.elapsed() >= longest {
                return so_far;
            }
            // Whoever is asked to do the last things goes on with those.
            if first != How::Last {
                how = How::Ask;
            }
        }
    }

    fn at_work(&self) -> AtWork {
        let store = match &self.life().now {
            Now::Running(running) => running.store.clone(),
            // They may have issues from before.
            Now::NotYet | Now::Starting { .. } => return AtWork::Unknown,
            // They hear nothing from Nonlinear as it is.
            Now::Stopped(_) => return AtWork::Agents(0),
        };
        running::at_work(&store)
    }

    fn runs_now(&self) -> Vec<String> {
        match &self.life().now {
            Now::Running(running) => running.runs.names(),
            _ => Vec::new(),
        }
    }

    /// Nobody can see any more what Run and Test have started, so it ends. One that is minimized
    /// is still there, and so is everything while the whole app is hidden. A window that outlived
    /// its server shows nothing of what runs now.
    fn no_window_is_left(&self, gone: &str) {
        let going = self.about_to_hide().clone();
        let number = self.life().number;
        let first = format!("{PAGE}{number}");
        let is_left = self.app.webview_windows().iter().any(|(label, window)| {
            label != gone
                && !going.contains(label)
                && (*label == first
                    || pages::more_window(label).is_some_and(|(life, _)| life == number))
                && (window.is_visible().unwrap_or(true) || window.is_minimized().unwrap_or(true))
        });
        if !is_left && let Now::Running(running) = &self.life().now {
            running.runs.stop_all();
        }
    }

    /// When the Mac shuts down, or somebody stops the process in an orderly way. There is
    /// nobody then who could be asked.
    fn stop_when_the_mac_says(self: &Arc<Self>) {
        let app = self.app.clone();
        tauri::async_runtime::spawn(async move {
            let (Ok(mut terminate), Ok(mut interrupt), Ok(mut hangup)) = (
                signal(SignalKind::terminate()),
                signal(SignalKind::interrupt()),
                // The Terminal that it was started from was closed.
                signal(SignalKind::hangup()),
            ) else {
                return;
            };
            tokio::select! {
                _ = terminate.recv() => {}
                _ = interrupt.recv() => {}
                _ = hangup.recv() => {}
            }
            // The only way out that asks nobody.
            app.exit(0);
        });
    }

    // ---- Windows ----

    /// Does something with windows, which only the main thread may.
    fn on_main(self: &Arc<Self>, work: impl FnOnce(&Arc<Self>) + Send + 'static) {
        let me = Arc::clone(self);
        let _ = self.app.run_on_main_thread(move || work(&me));
    }

    /// Brings Nonlinear into sight, whatever there is to show.
    fn show(&self) {
        self.show_at("/", true);
    }

    fn show_at(&self, address: &str, in_sight: bool) {
        Nonlinear::of(&self.app).on_main({
            let address = address.to_owned();
            move |me| {
                if let Err(error) = me.first_window(&address, in_sight) {
                    me.log.line(format!("a window couldn't be opened: {error}"));
                }
            }
        });
    }

    // At login the first window stays hidden until the owner asks to see it.
    fn reopen_others(&self) {
        let (number, others) = {
            let mut life = self.life();
            let number = life.number;
            let Now::Running(running) = &mut life.now else {
                return;
            };
            (number, std::mem::take(&mut running.others))
        };
        if others.is_empty() {
            return;
        }
        let open = self
            .app
            .webview_windows()
            .keys()
            .filter(|name| name.starts_with(MORE))
            .count();
        for id in others.into_iter().take(MOST.saturating_sub(open)) {
            let shows = {
                let life = self.life();
                let Now::Running(running) = &life.now else {
                    return;
                };
                if life.number != number {
                    return;
                }
                self.page(running, "/")
            };
            if let Some(shows) = shows {
                let label = pages::more_label(number, id);
                if let Err(error) = windows::build(&self.app, &label, shows, &self.log)
                    .and_then(|window| self.bring_into_sight(&window))
                {
                    self.log
                        .line(format!("a window couldn’t be reopened: {error}"));
                }
            }
        }
    }

    /// Whether the owner could see any window of ours, and will still see it in a moment.
    fn is_in_sight(&self) -> bool {
        // One whose page is still asked whether it may go counts as going, too.
        let mut going = self.about_to_hide().clone();
        going.extend(lock(&self.asked).iter().cloned());
        self.app.webview_windows().iter().any(|(label, window)| {
            window.is_visible().unwrap_or(false)
                && !window.is_minimized().unwrap_or(false)
                && !going.contains(label)
        })
    }

    fn about_to_hide(&self) -> MutexGuard<'_, BTreeSet<String>> {
        let windows = self.about_to_hide.lock();
        windows.unwrap_or_else(PoisonError::into_inner)
    }

    /// Whoever wants to see a window that is about to hide keeps it. That goes for one whose
    /// page is still asked whether it may go, too: its answer comes too late.
    fn bring_into_sight(&self, window: &WebviewWindow) -> tauri::Result<()> {
        self.about_to_hide().remove(window.label());
        if lock(&self.asked).remove(window.label()) && window.label().starts_with(QUICK) {
            let _ = window.eval(leaving::script(How::Stayed, true));
        }
        windows::mend_its_size(window)?;
        window.show()?;
        window.unminimize()?;
        window.set_focus()
    }

    /// The window that is there as long as Nonlinear is, made if it isn't. One that is there
    /// keeps showing what it shows.
    fn first_window(self: &Arc<Self>, address: &str, in_sight: bool) -> tauri::Result<()> {
        let (label, shows) = {
            let mut life = self.life();
            let number = life.number;
            match &mut life.now {
                Now::NotYet => return Ok(()),
                // It comes by itself, and in sight now if it wouldn't have.
                Now::Starting {
                    in_sight: then,
                    wanted,
                    ..
                } => {
                    *then |= in_sight;
                    if address != "/" {
                        *wanted = Some(address.to_owned());
                    }
                    return Ok(());
                }
                Now::Running(running) => {
                    let label = format!("{PAGE}{number}");
                    (label, self.page(running, address))
                }
                Now::Stopped(problem) => {
                    let label = format!("{PROBLEM}{number}");
                    let me = Arc::clone(self);
                    let shows = Shows::Problem {
                        problem: problem.clone(),
                        pressed: Box::new(move |way| me.pressed(number, way)),
                    };
                    (label, Some(shows))
                }
            }
        };
        let window = match (self.app.get_webview_window(&label), shows) {
            (Some(window), _) => window,
            (None, Some(shows)) => {
                let window = windows::build(&self.app, &label, shows, &self.log)?;
                self.close_old_problems(&label);
                window
            }
            (None, None) => return Ok(()),
        };
        if in_sight {
            self.reopen_others();
            self.bring_into_sight(&window)?;
        }
        Ok(())
    }

    /// Our page at this address, if it is one of ours.
    fn page(&self, running: &Running, address: &str) -> Option<Shows> {
        let url = running.ours.page(address)?;
        let key = if windows::is_quick(&url) {
            &running.quick_key
        } else {
            &running.key
        };
        Some(Shows::Page {
            ours: running.ours,
            key: key.clone(),
            region: self.region.clone(),
            url,
        })
    }

    /// A window about a problem that is over goes. One with our page stays until the owner
    /// closes it, because something may be written in it that isn't saved.
    fn close_old_problems(&self, but: &str) {
        for (label, window) in self.app.webview_windows() {
            if label.starts_with(PROBLEM) && label != but {
                let _ = window.destroy();
            }
        }
    }

    fn quick_problem(self: &Arc<Self>, why: String) {
        let me = Arc::clone(self);
        thread::spawn(move || me.say("Quick Add", why));
    }

    fn quick_window(&self) -> Option<WebviewWindow> {
        self.app
            .webview_windows()
            .into_iter()
            .find(|(label, _)| label.starts_with(QUICK))
            .map(|(_, window)| window)
    }

    fn toggle_quick(self: &Arc<Self>) {
        let open = self
            .quick_window()
            .is_some_and(|window| window.is_visible().unwrap_or(false));
        if let Err(why) = self.quick(if open { Quick::Hide } else { Quick::Show }) {
            self.quick_problem(why);
        }
    }

    /// A stopped server can leave words that are only in this window. Keep using it
    /// until the owner has dealt with them.
    fn quick(self: &Arc<Self>, what: Quick) -> Result<QuickReply, String> {
        let failed =
            |error| format!("Your Mac couldn’t show Quick Add. Try again. Details: {error}");
        let there = self.quick_window();
        match what {
            Quick::Show => {
                self.outside.remember_front();
                let window = if let Some(window) = there {
                    window
                        .eval("window.dispatchEvent(new Event('nonlinear:quick'))")
                        .map_err(failed)?;
                    window
                } else {
                    let (label, shows) = {
                        let life = self.life();
                        let Now::Running(running) = &life.now else {
                            return Err(
                                "Nonlinear isn’t running yet. Try Quick Add again in a moment."
                                    .into(),
                            );
                        };
                        (
                            format!("{QUICK}{}", life.number),
                            self.page(running, "/quick"),
                        )
                    };
                    let shows = shows.ok_or("Quick Add couldn’t open. Try again in a moment.")?;
                    windows::build(&self.app, &label, shows, &self.log).map_err(failed)?
                };
                mac::place_quick(&window, None).map_err(failed)?;
                self.bring_into_sight(&window).map_err(failed)?;
            }
            Quick::Fit { height } => {
                if let Some(window) = there
                    && window.label() == format!("{QUICK}{}", self.life().number)
                {
                    mac::place_quick(&window, Some(height)).map_err(failed)?;
                }
            }
            Quick::Hide | Quick::Open { .. } => {
                if let Quick::Open { issue } = what {
                    self.outside.forget_front();
                    self.go(&format!("{AN_ISSUE}{issue}"), None);
                }
                if let Some(window) = there {
                    window.close().map_err(|error| {
                        format!("Quick Add couldn’t close. Try again. Details: {error}")
                    })?;
                }
            }
            _ if cfg!(feature = "everyday") && self.is_everyday() => {
                return crate::hotkey::answer(what);
            }
            _ => return Ok(QuickReply::Unavailable),
        }
        Ok(QuickReply::Done)
    }

    /// Another window of our page. A chat stands in one place only, so if there is a window with
    /// that chat already, it comes into sight. An issue or a list can be open several times.
    fn another(self: &Arc<Self>, address: &str) -> Result<(), String> {
        let (number, shows) = {
            let life = self.life();
            let shows = match &life.now {
                Now::Running(running) => self.page(running, address),
                _ => None,
            };
            (life.number, shows)
        };
        let shows = shows.ok_or("That page isn’t part of Nonlinear. No window opened.")?;
        if matches!(&shows, Shows::Page { url, .. } if windows::is_quick(url)) {
            return self.quick(Quick::Show).map(|_| ());
        }
        let there = self.app.webview_windows();
        if let Shows::Page { ours, url, .. } = &shows
            && let Some(window) = there.values().find(|one| {
                one.url()
                    .is_ok_and(|at| windows::is_same_chat(*ours, url, &at))
            })
        {
            return self.bring_into_sight(window).map_err(|error| {
                format!("The window with this chat couldn't be shown. Try again. Details: {error}")
            });
        }
        if there.keys().filter(|label| label.starts_with(MORE)).count() >= MOST {
            return Err(format!(
                "There are {MOST} more windows already. Close one of them, then try again."
            ));
        }
        let id = u32::try_from(self.count.fetch_add(1, Ordering::Relaxed))
            .ok()
            .and_then(|n| n.checked_add(1))
            .filter(|&n| n < u32::MAX)
            .ok_or("No more window numbers are available.")?;
        let label = pages::more_label(number, id);
        windows::build(&self.app, &label, shows, &self.log)
            .and_then(|window| self.bring_into_sight(&window))
            .map_err(|error| format!("The window couldn't be opened. Try again. Details: {error}"))
    }

    /// A window on a copy of a backup, which a server of its own shows. Only on the main
    /// thread.
    fn look_into(self: &Arc<Self>, copy: Opened) -> Result<(), String> {
        let ours = Ours::on(copy.port);
        let prefix = if copy.practice { pages::PRACTICE } else { COPY };
        let label = format!("{prefix}{}", copy.port);
        let shows = ours.page("/").map(|url| Shows::Page {
            ours,
            key: copy.key,
            region: self.region.clone(),
            url,
        });
        let shows = shows.ok_or("The copy has no page to show, so no window was opened.")?;
        // Before the window is there, so that one that goes at once is noticed too.
        self.copies().insert(label.clone(), copy.closed);
        let built = windows::build(&self.app, &label, shows, &self.log)
            .and_then(|window| self.bring_into_sight(&window));
        built.map_err(|error| {
            // Whoever asked for it hears that there is none, and ends the copy.
            self.copies().remove(&label);
            if let Some(window) = self.app.get_webview_window(&label) {
                let _ = window.destroy();
            }
            format!("The window couldn't be opened. Try again. Details: {error}")
        })
    }

    /// Closes the window on the copy that the server at this port shows.
    fn close_the_copy(&self, port: u16) {
        let practice = format!("{}{port}", pages::PRACTICE);
        let label = if self.copies().contains_key(&practice) {
            practice
        } else {
            format!("{COPY}{port}")
        };
        if let Some(window) = self.app.get_webview_window(&label) {
            let _ = window.destroy();
        }
        // If the window says nothing when it goes like this.
        self.copy_is_gone(&label);
    }

    /// Goes back to a backup, for which everything is ready: stops the server of this start,
    /// puts the copy in the place of the data folder, and starts again, whatever came of
    /// that. Never on the main thread.
    fn go_back_to(self: &Arc<Self>, number: u64, ready: GoingBack, silent: Vec<String>) {
        // Somebody may have typed while the copy was being made.
        let silent = match self.check_pages(silent) {
            Ok(silent) => silent,
            Err(why) => {
                ready.give_up();
                self.say("Nonlinear couldn’t restore the backup", why);
                return;
            }
        };
        let running = self.life().take_to_start_again(number);
        let Some(running) = running else {
            // Another start counts by now, and this one's folder isn't ours to change.
            ready.give_up();
            return;
        };
        let stopped = running.stop();
        let went = self.change_places(ready, stopped);
        // The windows of the server that has stopped show what is no longer so. Before the next
        // start, so that none of its windows is among them.
        self.close_the_windows_of(number, &silent);
        self.start(true, false, went.err());
    }

    /// Puts the copy that is ready in the place of the data folder, once nothing of the
    /// server holds that any more. In words for the owner, if nothing came of it.
    fn change_places(&self, ready: GoingBack, stopped: bool) -> Result<(), String> {
        let unchanged = "Nothing was changed.";
        let held = stopped.then(|| self.hold.take(TO_LET_GO)).flatten();
        let (Some(held), Ok(given)) = (held, &self.given) else {
            ready.give_up();
            return Err(format!(
                "Nonlinear didn’t stop in time to restore the backup. \
                 {unchanged} Try again."
            ));
        };
        let went = match given.data.open() {
            Ok(home) => nonlinear_core::go_back(ready, home).map_err(|why| why.to_string()),
            Err(why) => {
                ready.give_up();
                Err(format!("{why}\n\n{unchanged}"))
            }
        };
        // Only now may the next start have the folder.
        drop(held);
        went.map(drop)
    }

    /// Closes the windows that show the page of a server that has stopped for good. Stopping can
    /// take a while, and somebody can have written something since the pages were asked. So each
    /// is asked once more, and one that isn't done stays until the owner closes it, as after a
    /// server that ended by itself. `silent` are those that may go without an answer. Never on
    /// the main thread.
    fn close_the_windows_of(self: &Arc<Self>, number: u64, silent: &[String]) {
        let first = format!("{PAGE}{number}");
        let all = self.app.webview_windows().into_iter();
        let quick = format!("{QUICK}{number}");
        let its =
            all.filter(|(label, _)| *label == first || *label == quick || label.starts_with(MORE));
        let asked = its
            .map(|(label, window)| {
                let me = Arc::clone(self);
                let may_be_silent = silent.contains(&label);
                let ask = async move { me.ask_the_page(&label, true).await };
                ((window, may_be_silent), ask)
            })
            .collect();
        let me = Arc::clone(self);
        let ends = move |(window, may_be_silent): (WebviewWindow, bool), left| {
            let goes = match left {
                Left::Done => true,
                Left::Silent => may_be_silent,
                Left::NeedsYou | Left::TooLong => false,
            };
            // It may be hidden, and nobody would know that something is in it.
            me.on_main(move |me| {
                if !goes || window.destroy().is_err() {
                    let _ = window.eval(leaving::script(How::Stayed, true));
                    let _ = me.bring_into_sight(&window);
                }
            });
        };
        tauri::async_runtime::block_on(leaving::each_by_itself(asked, ends));
    }

    /// The window with this label is gone. If it was one on a copy, that copy goes too.
    fn copy_is_gone(&self, label: &str) {
        lock(&self.silent).remove(label);
        let gone = self.copies().remove(label);
        if let Some(gone) = gone {
            gone();
        }
    }

    fn copies(&self) -> MutexGuard<'_, BTreeMap<String, Gone>> {
        self.copies.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn show_licenses(self: &Arc<Self>) {
        if !windows::has_licenses(&self.app) {
            let me = Arc::clone(self);
            thread::spawn(move || {
                me.say(
                    "Licenses",
                    "This test build doesn’t include licenses. Run scripts/build-app.sh to build \
                     the app with licenses.",
                );
            });
            return;
        }
        let window = match self.app.get_webview_window(LICENSES) {
            Some(window) => Ok(window),
            None => windows::build(&self.app, LICENSES, Shows::Licenses, &self.log),
        };
        if let Err(error) = window.and_then(|window| self.bring_into_sight(&window)) {
            self.log
                .line(format!("the licenses couldn't be shown: {error}"));
        }
    }

    /// Shows one of our pages in the first window. The page there hears of it as an event, and
    /// changes to it by itself, or stays if something in it isn't saved yet. If it doesn't know
    /// the event, the address is loaded. `click` is the number of the click that leads there, if one
    /// does.
    fn go(self: &Arc<Self>, address: &str, click: Option<u64>) {
        let address = address.to_owned();
        // In one step, so that no window is made meanwhile that shows something else.
        self.on_main(move |me| {
            // Clicks are counted on the main thread, so none comes between this and the window.
            if click.is_some_and(|click| me.clicks.load(Ordering::SeqCst) != click) {
                return;
            }
            let label = {
                let life = me.life();
                matches!(life.now, Now::Running(_)).then(|| format!("{PAGE}{}", life.number))
            };
            let window = label.and_then(|label| me.app.get_webview_window(&label));
            if let Err(error) = me.first_window(&address, true) {
                me.log.line(format!("a window couldn't be opened: {error}"));
            }
            if let Some(window) = window {
                let event = json!({ "cancelable": true, "detail": address });
                let _ = window.eval(format!(
                    "if (window.dispatchEvent(new CustomEvent('nonlinear:go', {event}))) \
                     location.assign({})",
                    json!(address)
                ));
            }
        });
    }

    /// The same address, or "Waiting on you" if it leads nowhere any more: the issue is in the
    /// trash, or it was never an address of ours. This asks the disk. While Nonlinear starts,
    /// nobody can say whether an issue is there, and it is asked again once it runs.
    fn still_there(&self, address: &str) -> String {
        let id = address.strip_prefix(AN_ISSUE);
        let is_plain = |id: &&str| {
            !id.is_empty() && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        };
        let leads_there = match id.filter(is_plain) {
            None => {
                [
                    "/",
                    WAITING_ON_YOU,
                    STOP_ALL,
                    INBOX,
                    NEW_ISSUE,
                    BUILT_IN_LOOK,
                    SETTINGS,
                ]
                .contains(&address)
                    || crate::words::opens_account(address)
                    || address
                        .strip_prefix("/waiting?open=ask-")
                        .is_some_and(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit()))
            }
            Some(id) => {
                let store = match &self.life().now {
                    Now::Running(running) => Some(running.store.clone()),
                    _ => None,
                };
                // If nobody can say it, the page does.
                store.and_then(|store| running::has_issue(&store, id)) != Some(false)
            }
        };
        if leads_there { address } else { WAITING_ON_YOU }.to_owned()
    }

    /// The red button and ⌘W hide what belongs to the app, and close every other window. A
    /// window with our page is asked first, and it only goes when nothing in it is unsaved.
    fn close_requested(self: &Arc<Self>, label: &str, api: &CloseRequestApi) {
        let hides = {
            let life = self.life();
            let number = life.number;
            match life.now {
                Now::Running(_) => {
                    label == format!("{PAGE}{number}") || label == format!("{QUICK}{number}")
                }
                Now::Stopped(_) => label == format!("{PROBLEM}{number}"),
                // No window belongs to the app now. But one of the server before can still be
                // there, and have something in it that is nowhere else.
                Now::NotYet | Now::Starting { .. } => false,
            }
        };
        if !hides && !pages::has_our_page(label) {
            return;
        }
        // Whatever comes of it, the app decides, and not at this moment.
        api.prevent_close();
        let Some(window) = self.app.get_webview_window(label) else {
            return;
        };
        if !pages::has_our_page(label) {
            self.let_go(window, hides);
        } else if lock(&self.asked).insert(label.to_owned()) {
            let (me, label) = (Arc::clone(self), label.to_owned());
            tauri::async_runtime::spawn(async move {
                let left = me
                    .ask_the_page(&label, !hides && label.starts_with(QUICK))
                    .await;
                Nonlinear::of(&me.app).on_main(move |me| me.has_answered(&label, &left, hides));
            });
        }
    }

    /// Asks a page whether its window may go, and again until it is done, needs somebody, or
    /// took too long.
    async fn ask_the_page(self: &Arc<Self>, label: &str, closing: bool) -> Left {
        let (say, mut said) = tokio::sync::mpsc::unbounded_channel::<String>();
        let until = tokio::time::Instant::now() + leaving::LONGEST;
        let mut how = How::Begin;
        let mut has_spoken = false;
        let copy = label.starts_with(COPY);
        loop {
            let now = tokio::time::Instant::now();
            let last = copy && now >= until;
            if last && !has_spoken {
                return Left::Silent;
            }
            let (say, of) = (say.clone(), label.to_owned());
            self.on_main(move |me| {
                if let Some(window) = me.app.get_webview_window(&of) {
                    let script = if copy {
                        leaving::copy_script(how)
                    } else {
                        leaving::script(how, closing)
                    };
                    let _ = window.eval_with_callback(script, move |answer| {
                        let _ = say.send(answer);
                    });
                }
            });
            // A backup's question may have opened during the last sleep, even on a second try.
            let by = if last { now + leaving::AGAIN } else { until };
            let answer = tokio::time::timeout_at(by, said.recv()).await;
            let read = if copy {
                leaving::from_store
            } else {
                leaving::said
            };
            match answer.ok().flatten().as_deref().map(read) {
                Some(Some(Said::Done)) => return Left::Done,
                Some(Some(Said::NeedsYou)) => return Left::NeedsYou,
                _ if last => return Left::TooLong,
                Some(Some(Said::Saving)) => has_spoken = true,
                // Something that nobody can read is as good as nothing.
                Some(None) => {}
                None if has_spoken => return Left::TooLong,
                None => return Left::Silent,
            }
            // A backup may still be loading. Begin once its bar can hear us.
            if !copy || has_spoken {
                how = How::Ask;
            }
            tokio::time::sleep(leaving::AGAIN).await;
        }
    }

    /// A page has said whether its window may go. Only on the main thread.
    fn has_answered(self: &Arc<Self>, label: &str, left: &Left, hides: bool) {
        // Somebody wanted to see the window meanwhile, so nobody wants it gone any more.
        if !lock(&self.asked).remove(label) {
            return;
        }
        let Some(window) = self.app.get_webview_window(label) else {
            return;
        };
        if label.starts_with(COPY) {
            if left.close_copy(&mut lock(&self.silent), label, Instant::now()) {
                self.let_go(window, false);
            } else {
                let _ = self.bring_into_sight(&window);
            }
            return;
        }
        if label.starts_with(QUICK) && !matches!(left, Left::Done) {
            let _ = window.eval(leaving::script(How::Stayed, true));
            if leaving::silent_twice(&mut lock(&self.silent), label, true, Instant::now()) {
                // Hiding keeps the page and its unsaved words, even across a restart.
                self.let_go(window, true);
            } else {
                let _ = self.bring_into_sight(&window);
                let _ = window.eval("window.dispatchEvent(new Event('nonlinear:quick-stayed'))");
            }
            return;
        }
        // A page that said nothing the last time is asked again all the same: it may have been
        // busy then, and have something unsaved by now. Only one that says nothing twice in a
        // row within a minute goes without an answer.
        let was_silent = leaving::silent_twice(
            &mut lock(&self.silent),
            label,
            matches!(left, Left::Silent),
            Instant::now(),
        );
        match left {
            Left::Silent if was_silent => self.let_go(window, hides),
            Left::Done => self.let_go(window, hides),
            Left::NeedsYou => {
                let _ = self.bring_into_sight(&window);
            }
            Left::TooLong => {
                let _ = window.eval(leaving::script(How::Stayed, false));
                let _ = self.bring_into_sight(&window);
            }
            Left::Silent => {}
        }
    }

    /// The first window hides, and every other one is gone for good.
    fn let_go(self: &Arc<Self>, window: WebviewWindow, hides: bool) {
        if pages::is_ours(window.label()) && !window.label().starts_with(QUICK) {
            self.no_window_is_left(window.label());
        }
        if hides && window.label().starts_with(QUICK) {
            let front = window.is_focused().unwrap_or(false);
            self.hide(window);
            if front {
                self.outside.return_front();
            }
        } else if hides {
            let _ = self.app.save_window_state(place());
            self.hide(window);
        } else {
            lock(&self.silent).remove(window.label());
            if let Some((number, id)) = pages::more_window(window.label())
                && let life = self.life()
                && number == life.number
                && let Now::Running(running) = &life.now
                && let Some(store) = running.store.upgrade()
            {
                let tabs = running.tabs.clone();
                let log = self.log.clone();
                thread::spawn(move || {
                    if let Err(why) = tabs.closed(&store, id) {
                        log.line(why);
                    }
                });
            }
            let _ = window.destroy();
        }
    }

    /// Hides a window. One that fills the screen leaves it first, or a black screen would stay.
    /// That takes a moment, and whoever brings the window into sight meanwhile wins.
    fn hide(self: &Arc<Self>, window: WebviewWindow) {
        if !window.is_fullscreen().unwrap_or(false) {
            let _ = window.hide();
            return;
        }
        self.about_to_hide().insert(window.label().to_owned());
        let me = Arc::clone(self);
        let leaving = window.clone();
        let _ = mac::once_out_of_full_screen(&window, move || {
            if me.about_to_hide().remove(leaving.label()) {
                let _ = leaving.hide();
            }
        });
        let _ = window.set_fullscreen(false);
    }

    // ---- What happens ----

    fn happened(self: &Arc<Self>, event: RunEvent) {
        match event {
            // The last window was closed. The app goes on without one. When it is told to end
            // there is a code.
            RunEvent::ExitRequested {
                code: None, api, ..
            } => api.prevent_exit(),
            RunEvent::Exit => self.end(),
            // A click on the icon in the Dock. What the Mac says about visible windows counts
            // the icon in the menu bar too, so the app looks for itself.
            RunEvent::Reopen { .. } if !self.is_in_sight() => self.show(),
            RunEvent::WindowEvent {
                label,
                event: WindowEvent::CloseRequested { api, .. },
                ..
            } => self.close_requested(&label, &api),
            RunEvent::WindowEvent {
                label,
                event: WindowEvent::Destroyed,
                ..
            } => self.copy_is_gone(&label),
            RunEvent::WindowEvent {
                label,
                event: WindowEvent::Focused(true),
                ..
            } if pages::is_ours(&label) => {
                let notices = Arc::clone(&self.notices);
                thread::spawn(move || notices.came_to_the_front());
            }
            _ => {}
        }
    }

    fn chosen(self: &Arc<Self>, entry: Entry) {
        match entry {
            Entry::Open => self.show(),
            Entry::NewTab | Entry::CloseTab | Entry::CloseWindow => {
                let Some(window) = self
                    .app
                    .webview_windows()
                    .into_values()
                    .find(|one| one.is_focused().unwrap_or(false))
                else {
                    return;
                };
                if entry == Entry::CloseWindow
                    || !pages::has_our_page(window.label())
                    || window.label().starts_with(QUICK)
                {
                    if entry != Entry::NewTab {
                        let _ = window.close();
                    }
                } else if entry == Entry::CloseTab {
                    // A web view that stopped loading may never call back.
                    let say_tab = pages::saying("nonlinear:tab", &json!(entry.id()));
                    // A late script must not also close a tab after the window was asked to close.
                    let until = i128::from(SystemClock.now())
                        + i128::from(pages::TO_TAKE_IT.as_secs()) * 1000;
                    let script = format!("Date.now() < {until} && ({say_tab})");
                    let (say, mut said) = tokio::sync::mpsc::unbounded_channel();
                    let _ = window.eval_with_callback(script, move |answer| {
                        let _ = say.send(answer);
                    });
                    tauri::async_runtime::spawn(async move {
                        let handled = tokio::time::timeout(pages::TO_TAKE_IT, said.recv()).await;
                        if !matches!(handled, Ok(Some(answer)) if answer == "true") {
                            let _ = window.close();
                        }
                    });
                } else if let Err(error) =
                    window.eval(pages::saying("nonlinear:tab", &json!(entry.id())))
                {
                    self.log
                        .line(format!("the window didn’t get the tab command: {error}"));
                }
            }
            Entry::QuickAdd => self.on_main(Self::toggle_quick),
            Entry::NewIssue => self.go(NEW_ISSUE, None),
            Entry::Waiting => self.go(WAITING_ON_YOU, None),
            Entry::StopAll => self.go(STOP_ALL, None),
            Entry::BuiltInLook => self.go(BUILT_IN_LOOK, None),
            Entry::Settings => self.go(SETTINGS, None),
            Entry::Guide => self.open_guide(),
            Entry::Licenses => {
                let me = Arc::clone(self);
                thread::spawn(move || {
                    me.wait_for_the_list();
                    me.on_main(Self::show_licenses);
                });
            }
            Entry::LinkToNon => {
                let me = Arc::clone(self);
                thread::spawn(move || me.offer_the_link());
            }
        }
    }

    /// Tells the window in front to open or close the guide. If none is in front yet, opens the
    /// first window and waits until its page hears the event to open the guide.
    fn open_guide(self: &Arc<Self>) {
        let turn = self.guide.fetch_add(1, Ordering::SeqCst) + 1;
        let me = Arc::clone(self);
        thread::spawn(move || {
            let pages = Pages {
                app: me.app.clone(),
            };
            let tell = |event: &str, open: bool| {
                let detail = if open {
                    json!({ "open": true })
                } else {
                    Value::Null
                };
                pages.tell_any_in_front(event, &detail)
            };
            let open = || {
                let (done, waited) = mpsc::channel();
                me.on_main(move |me| {
                    if let Err(error) = me.first_window("/", true) {
                        me.log.line(format!("a window couldn't be opened: {error}"));
                    }
                    let _ = done.send(());
                });
                let _ = waited.recv_timeout(A_WINDOW);
            };
            let is_latest = || {
                me.guide.load(Ordering::SeqCst) == turn
                    && matches!(me.life().now, Now::Starting { .. } | Now::Running(_))
            };
            let wait = || thread::sleep(Duration::from_millis(50));
            menu::open_guide(tell, open, is_latest, wait, 200);
        });
    }

    /// Whether the page about this start's problem is the one that counts, and has such a button.
    fn is_offered(&self, number: u64, way: WayOut) -> bool {
        let life = self.life();
        life.number == number && matches!(&life.now, Now::Stopped(problem) if problem.offers(way))
    }

    /// A button on the page about the problem of this start.
    fn pressed(self: &Arc<Self>, number: u64, way: WayOut) {
        if !self.is_offered(number, way) {
            return;
        }
        match way {
            WayOut::TryAgain => self.start(true, false, None),
            WayOut::BeginAnew => {
                let me = Arc::clone(self);
                thread::spawn(move || {
                    let question = reasons::before_beginning_anew(me.is_everyday());
                    // If it can't be asked, the answer isn't yes. And it is only about the page
                    // that it was asked for.
                    if me.ask(question) == Some(Answer::Second)
                        && me.is_offered(number, WayOut::BeginAnew)
                    {
                        me.start(true, true, None);
                    }
                });
            }
            WayOut::Quit => mac::quit(),
            WayOut::ShowFolder => {
                let me = Arc::clone(self);
                thread::spawn(move || {
                    if let Some(folder) = me.folder() {
                        let _ = me.outside.show_in_finder(&folder);
                    }
                });
            }
            // If this can't be done, the page says how to get there by hand.
            WayOut::ShowPlace => {
                let me = Arc::clone(self);
                thread::spawn(move || {
                    let given = me.given.as_ref().ok();
                    let folder = given.and_then(|given| given.data.folder());
                    if let Some(place) = folder.as_deref().and_then(start::where_it_was) {
                        let _ = me.outside.show_inside(&place);
                    }
                });
            }
        }
    }

    fn look_who_works(self: &Arc<Self>) {
        let me = Arc::clone(self);
        thread::spawn(move || {
            let stopped = matches!(&me.life().now, Now::Running(running) if running.store.upgrade().is_some_and(|store| store.work_stopped()));
            let at_work = me.at_work();
            if let Some(bar) = me.bar.get() {
                let _ = bar.show_at_work(at_work, stopped);
            }
        });
    }

    /// The data folder, if there is one to show. This asks the disk, so never on the main thread.
    fn folder(&self) -> Option<PathBuf> {
        #[cfg(feature = "trial")]
        crate::trial::wait_for_the_disk();
        let folder = self.given.as_ref().ok()?.data.folder()?;
        folder.is_dir().then_some(folder)
    }

    /// What the owner uses every day, and not a copy for tests.
    fn is_everyday(&self) -> bool {
        match &self.given {
            Ok(given) => given.data.is_everyday(),
            // Then only the port can be wrong.
            Err(_) => cfg!(feature = "everyday"),
        }
    }

    /// Puts what is known about the data folder into words. This asks the disk.
    fn explain(&self, words: impl FnOnce(&Place) -> Problem) -> Problem {
        let there = self.folder();
        let given = self.given.as_ref().ok();
        let folder = given.and_then(|given| given.data.folder());
        let where_it_was = match &there {
            Some(_) => None,
            None => folder.as_deref().and_then(start::where_it_was),
        };
        let remains = there.as_deref().map_or(Remains::default(), what_remains);
        words(&Place {
            folder: &folder.unwrap_or_default(),
            is_there: there.is_some(),
            where_it_was: where_it_was.as_deref(),
            remains: &remains,
            is_everyday: self.is_everyday(),
            now: SystemClock.now(),
            clock_time: mac::clock_time,
        })
    }

    /// Says which Nonlinear it is about.
    fn named(&self, problem: Problem) -> Problem {
        if self.is_everyday() {
            problem
        } else {
            problem.of_a_copy()
        }
    }

    // ---- The link to `non` ----

    /// Offers to put a link to `non` where agents find it. Only from the menu: at the first start
    /// the page asks, together with the first agent.
    fn offer_the_link(self: &Arc<Self>) {
        let told = match (self.is_everyday(), env::home_dir(), link::program()) {
            (true, Some(user), Some(non)) => match link::look(&user, &non) {
                Link::There => Some(format!(
                    "The link at {} already points to this copy of Nonlinear. There’s nothing to do.",
                    link::SHOWN
                )),
                _ => {
                    let made = self.ask(link::question()) == Some(Answer::First);
                    made.then(|| link::make(&user, &non).err()).flatten()
                }
            },
            (false, ..) => Some(
                "This is a test copy. Only the app you use every day can link non for your agents."
                    .into(),
            ),
            _ => None,
        };
        if let Some(text) = told {
            self.say("Link non", text);
        }
    }

    /// Tells the owner something, from any thread but the main one.
    fn say(self: &Arc<Self>, title: &str, text: impl Into<String>) {
        self.ask(Question {
            title: title.into(),
            text: text.into(),
            first: "OK".into(),
            second: None,
        });
    }

    /// Asks the owner, from any thread but the main one.
    fn ask(self: &Arc<Self>, question: Question) -> Option<Answer> {
        let (say, said) = mpsc::channel();
        let outside = Arc::clone(&self.outside);
        mac::later(move || {
            let _ = say.send(outside.ask(&question));
        });
        said.recv().ok().flatten()
    }
}

/// Our own windows, for whoever is asked by the server of this start.
struct Windows {
    app: AppHandle,
    number: u64,
}

impl Front for Windows {
    fn asks(&self, question: Question) -> Option<Answer> {
        Nonlinear::of(&self.app).ask(question)
    }

    fn quick(&self, what: Quick) -> Result<QuickReply, String> {
        let (say, said) = mpsc::channel();
        let number = self.number;
        Nonlinear::of(&self.app).on_main(move |me| {
            let current = me.life().number == number;
            let targets_old = matches!(what, Quick::Hide)
                && me
                    .app
                    .get_webview_window(&format!("{QUICK}{number}"))
                    .is_some();
            let _ = say.send(if current || targets_old {
                me.quick(what)
            } else {
                Err("Nonlinear restarted. Open Quick Add again.".into())
            });
        });
        said.recv_timeout(A_WINDOW)
            .unwrap_or_else(|_| Err("Quick Add didn’t answer in time. Try again.".into()))
    }

    fn new_window(&self, address: &str) -> Result<(), String> {
        let (say, said) = mpsc::channel();
        let address = address.to_owned();
        Nonlinear::of(&self.app).on_main(move |me| {
            let _ = say.send(me.another(&address));
        });
        said.recv_timeout(A_WINDOW)
            .unwrap_or_else(|_| Err("The window didn't open in time. Try again.".into()))
    }

    fn waiting(&self, waiting: u32) {
        let number = self.number;
        Nonlinear::of(&self.app).on_main(move |me| {
            // One that has stopped may still say something, also when the next one runs.
            let counts = me.life().is_served_by(number);
            if counts {
                me.show_waiting(waiting);
            }
        });
    }

    fn quit(&self) {
        mac::quit();
    }

    fn look_inside(&self, copy: Opened) -> Result<(), String> {
        let (say, said) = mpsc::channel();
        Nonlinear::of(&self.app).on_main(move |me| {
            let _ = say.send(me.look_into(copy));
        });
        said.recv_timeout(A_WINDOW)
            .unwrap_or_else(|_| Err("The window didn't open in time. Try again.".into()))
    }

    fn before_closing_practice(&self, port: u16) -> Result<(), String> {
        let me = Nonlinear::of(&self.app);
        let label = format!("{}{port}", pages::PRACTICE);
        if !me.copies().contains_key(&label) {
            return Ok(());
        }
        let left = tauri::async_runtime::block_on(me.ask_the_page(&label, true));
        if matches!(left, Left::Done) {
            return Ok(());
        }
        me.on_main(move |me| {
            if let Some(window) = me.app.get_webview_window(&label) {
                let _ = window.eval(leaving::script(How::Stayed, true));
                let _ = me.bring_into_sight(&window);
            }
        });
        Err("Practice still has work to save. Check its window and try again.".into())
    }

    fn close_copy(&self, port: u16) {
        Nonlinear::of(&self.app).on_main(move |me| me.close_the_copy(port));
    }

    fn before_going_back(&self) -> Result<Vec<String>, String> {
        Nonlinear::of(&self.app).check_pages(Vec::new())
    }

    fn go_back(&self, ready: GoingBack, silent: Vec<String>) -> Result<(), String> {
        let (me, number) = (Nonlinear::of(&self.app), self.number);
        // The disk may take long, and the server that asked is the one that stops.
        let begun = thread::Builder::new()
            .name("go-back".into())
            .spawn(move || me.go_back_to(number, ready, silent));
        // Whatever was prepared went with the thread that never began, and the next start
        // says that it is there.
        begun.map(drop).map_err(|error| {
            format!(
                "Nonlinear couldn’t start restoring the backup. Nothing changed. Details: {error}"
            )
        })
    }
}

fn lock<T>(of: &Mutex<T>) -> MutexGuard<'_, T> {
    of.lock().unwrap_or_else(PoisonError::into_inner)
}
