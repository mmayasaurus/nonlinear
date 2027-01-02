//! Nonlinear's own window: its key, and what it asks for.

use std::fmt;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::http::{StatusCode, Uri};
use nonlinear_core::{Actor, CoreError, Ctx, new_key};
use nonlinear_wire::{ChatOp, CopyKind, GO_BACK_PAGE, Part, WindowOp, is_readable_line};
use serde_json::{Value, json};
use tokio::task;
use tokio::time::timeout;

use crate::auth::Address;
use crate::backups;
use crate::copies::{For, plain_name};
use crate::desk::{AtIt, Desk};
use crate::door::{App, blocking};
use crate::inside::Inside;
use crate::listen::Link;
use crate::programs::Places;
use crate::refusal::Refusal;
use crate::talk::own_calls;
use crate::{accounts, github, hooks, removed, usage};

/// What the window's key starts with.
pub(crate) const STARTS: &str = "nlw_";

/// The Mac uses a scrollable plain text view for this confirmation.
pub const SEND_REVIEW: &str = "Send to GitHub";

/// How long the line above a dialog can be, in characters.
const WHY: usize = 200;
/// The same for an address, in bytes.
const ADDRESS: usize = 2048;
/// How long the Mac may take to cut something out. Mostly it takes a second. The window gives up on
/// any answer after a minute, and then nobody would hear why.
const CUTTING: Duration = Duration::from_secs(45);

/// The window, for a server that has one. The key is made at each start and is only ever in
/// memory: whoever holds this gives it to the page, and nobody writes it anywhere.
#[derive(Clone)]
pub struct Window {
    pub key: String,
    /// Only for the small window. It can't ask for any of the Mac's other tools.
    pub quick_key: String,
    pub desk: Arc<dyn Desk>,
    pub tabs: Arc<crate::Tabs>,
    /// What the owner has started with Run and Test.
    pub runs: Arc<crate::Runs>,
    pub copy: CopyKind,
    pub(crate) server: Arc<std::sync::OnceLock<std::sync::Weak<App>>>,
    /// Only the build with the Linear stand-in accepts a port, always on this Mac.
    pub linear_port: Option<u16>,
    #[cfg(debug_assertions)]
    pub company_port: Option<u16>,
}

impl Window {
    /// With a new key.
    pub fn new(desk: Arc<dyn Desk>, copy: CopyKind) -> Result<Window, CoreError> {
        Ok(Window {
            key: new_key(STARTS)?,
            quick_key: new_key(STARTS)?,
            desk,
            tabs: Arc::default(),
            runs: Arc::default(),
            copy,
            server: Default::default(),
            linear_port: None,
            #[cfg(debug_assertions)]
            company_port: None,
        })
    }
}

impl fmt::Debug for Window {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.debug_struct("Window")
            .field("copy", &self.copy)
            .finish_non_exhaustive()
    }
}

// An older Quick Add draft has a plain ID. Only the one already open belongs here.
fn quick_drafts(app: &App) -> Result<impl Fn(&str) -> bool + use<>, CoreError> {
    let open = app.store.pref("quick.open")?;
    Ok(move |key: &str| {
        let Some((id, _)) = key
            .strip_prefix("draft.new-")
            .and_then(|key| key.split_once('.'))
        else {
            return false;
        };
        id.starts_with("quick-") || open.as_ref().and_then(Value::as_str) == Some(id)
    })
}

/// Answers what the window asked for with its own key.
pub(crate) async fn answer(
    app: &Arc<App>,
    window: &Window,
    op: WindowOp,
    ctx: Ctx,
    link: Option<&Link>,
    newest: &mut Option<nonlinear_wire::Newest>,
    quick: bool,
) -> Result<Value, Refusal> {
    let app = Arc::clone(app);
    if app.is_practice()
        && !matches!(
            &op,
            WindowOp::ReadStyles { .. }
                | WindowOp::CanvasSince { .. }
                | WindowOp::WhoWaits { .. }
                | WindowOp::CanvasAsks
                | WindowOp::AnswerCanvasAsk { .. }
                | WindowOp::PointAt(_)
                | WindowOp::Rows(_)
                | WindowOp::FindInRooms { .. }
                | WindowOp::RoomPage { .. }
                | WindowOp::SeenRoom { .. }
                | WindowOp::ListRoom { .. }
                | WindowOp::AutomationRuns {..}
                | WindowOp::TryAutomation(_)
                | WindowOp::HouseRules
                | WindowOp::HouseRuleVersions { .. }
                | WindowOp::RulesOf { .. }
                | WindowOp::Bell(_)
                | WindowOp::SavedViews
                | WindowOp::Favorites
                | WindowOp::Snoozed
                | WindowOp::WaitingOnYou
                | WindowOp::Basics
                | WindowOp::ProjectCourse { .. }
                | WindowOp::ProjectDay { .. }
                | WindowOp::ProjectUpdates { .. }
                | WindowOp::UpdateVersions { .. }
                | WindowOp::NamedIn { .. }
                | WindowOp::PageCompare { .. }
                | WindowOp::PageSince { .. }
                | WindowOp::SawPage { .. }
                | WindowOp::PageNamedIn { .. }
                | WindowOp::PageFile { .. }
                | WindowOp::PagesMap { .. }
                | WindowOp::IssuesLines { .. }
                | WindowOp::IssuePageLinks { .. }
                | WindowOp::TextPageLinks { .. }
                | WindowOp::ProjectFiles { .. }
                | WindowOp::History { .. }
                | WindowOp::CrewTalk
                | WindowOp::Pauses
                | WindowOp::WorkStop
                | WindowOp::PreviewUndo { .. }
                | WindowOp::CanGoBack { .. }
                | WindowOp::HistoryTexts { .. }
                | WindowOp::HasEvent(_)
                | WindowOp::ChangesSince { .. }
                | WindowOp::Brain { .. }
                | WindowOp::Alike { .. }
                | WindowOp::ReadList { .. }
                // Asked before a pasted list is added.
                | WindowOp::MadeBy { .. }
                | WindowOp::InStatuses { .. }
                | WindowOp::TimeSpent { .. }
                | WindowOp::AsText { .. }
                | WindowOp::InSettings { .. }
                | WindowOp::Trash
                | WindowOp::BeforeTrash(_)
                | WindowOp::Waiting
                | WindowOp::Inbox { .. }
                | WindowOp::Numbers
                | WindowOp::AddLink { .. }
                | WindowOp::BeforeJoin { .. }
                | WindowOp::Looks
                | WindowOp::SetPref { .. }
                | WindowOp::SetDraft { .. }
                | WindowOp::Drafts
                | WindowOp::DraftsNamed { .. }
                | WindowOp::GitHub
                | WindowOp::ReposToChoose
                | WindowOp::Worktrees
                | WindowOp::Crew
                | WindowOp::WorkOf { .. }
                | WindowOp::WorkStats { .. }
                | WindowOp::OpenLink { .. }
                | WindowOp::OpenFile { .. }
                | WindowOp::ShowInFinder { .. }
                | WindowOp::SaveAs { .. }
                | WindowOp::SaveMade { .. }
                | WindowOp::ExportPages { .. }
                | WindowOp::PracticeIssueUrl { .. }
                | WindowOp::Tabs { .. }
                | WindowOp::KeepTabs { .. }
                | WindowOp::CloseCopy
        )
    {
        return Err(crate::practice::everyday_only());
    }
    match op {
        WindowOp::PracticeSaveReport { since } => {
            takes_its_time(link);
            let turn = app.busy.with_dialog("save as")?;
            ask(
                &app,
                window,
                turn,
                move |app| crate::practice::for_saving(app, since),
                |desk, (_its_folder, copy)| {
                    desk.save_as("Practice.md", &copy)
                        .map(|to| json!(to.is_some()))
                },
            )
            .await
        }
        WindowOp::PracticeTeams | WindowOp::PracticeStart { .. } => {
            takes_its_time(link);
            crate::practice::begin(&app, window, op).await
        }
        WindowOp::PracticeIssueUrl { .. }
        | WindowOp::PracticeChoose(_)
        | WindowOp::PracticeProgress
        | WindowOp::PracticeStop
        | WindowOp::PracticeReport
        | WindowOp::PracticeLook
        | WindowOp::PracticeOpen
        | WindowOp::PracticeThrowAway { .. }
        | WindowOp::PracticeDiscard
        | WindowOp::PracticeAgents { .. } => {
            takes_its_time(link);
            let desk = window.desk.clone();
            blocking(move || crate::practice::answer(&app, &desk, op)).await?
        }
        WindowOp::Chats(ChatOp::BringLook { words, more }) => {
            use crate::bring::{self, Source};
            if let Some((batch, from)) = more {
                return at_the_store(app, move |app| bring::more(app, &batch, from)).await;
            }
            takes_its_time(link);
            let source = if let Some(words) = words {
                Source::Paste(words)
            } else {
                let turn = app.busy.with_dialog("choose conversations")?;
                let path: Value = ask(&app, window, turn, nothing_first, |desk, ()| {
                    Ok(json!(desk.pick_file("Choose a conversation export or a text file.")))
                }).await?;
                let Some(path) = path.as_str() else { return Ok(Value::Null); };
                Source::File(PathBuf::from(path))
            };
            let first = at_the_store(Arc::clone(&app), move |app| bring::look(app, source, None)).await?;
            match first {
                bring::Look::Done(value) => Ok(value),
                bring::Look::Large(source, size) => {
                    let turn = app.busy.with_dialog("preview a large export")?;
                    let yes = ask(&app, window, turn, nothing_first, move |desk, ()| {
                        let mb = size.div_ceil(1_000_000);
                        Ok(desk.yes(&format!("This file contains about {mb} MB of text when opened. Reading it can take a lot of memory. Preview it anyway?"), "Preview"))
                    }).await?;
                    if !yes { return Err(own_calls::no_yes()); }
                    match at_the_store(app, move |app| bring::look(app, source, Some(size))).await? {
                        bring::Look::Done(value) => Ok(value),
                        bring::Look::Large(..) => Err(Refusal::invalid("The file changed. Choose it again.")),
                    }
                }
            }
        }
        WindowOp::Chats(ChatOp::MacUnload { model }) => {
            takes_its_time(link);
            if !matches!(window.copy, nonlinear_wire::CopyKind::Everyday | nonlinear_wire::CopyKind::Test) {
                return Err(Refusal::forbidden("Unload models in your everyday window."));
            }
            let by = ctx.clone();
            if let Some(reply) = at_the_store(Arc::clone(&app), move |app| own_calls::previous(app, &by, &ChatOp::MacUnload { model })).await? {
                return Ok(reply);
            }
            let turn = app.busy.with_dialog("unload a local model")?;
            let (row, question) = at_the_store(Arc::clone(&app), move |app| own_calls::unload_question(app, model)).await?;
            let yes = ask(&app, window, turn, nothing_first, move |desk, ()| Ok(desk.yes(&question, "Unload"))).await?;
            if !yes { return Err(own_calls::no_yes()); }
            at_the_store(app, move |app| own_calls::unload(app, &ctx, row)).await
        }
        WindowOp::Chats(ChatOp::MacDiscover { kind, address, local, model, with_key, more }) => {
            if let Some((first, from)) = more {
                return at_the_store(app, move |app| own_calls::more(app, first, from)).await;
            }
            use crate::talk::running;
            if app.settings.places.is_none() {
                return Err(Refusal::invalid("Choose a local program in your everyday window."));
            }
            let at = running::address(&address, app.here.port).map_err(Refusal::invalid)?;
            let (row, question) = blocking(move || running::identify(kind, at, local, model).map_err(Refusal::invalid)).await??;
            takes_its_time(link);
            let turn = app.busy.with_dialog("look at local models")?;
            let yes = ask(&app, window, turn, nothing_first, move |desk, ()| {
                Ok(json!(desk.yes(&question, "Look at models")))
            }).await?;
            if yes != json!(true) { return Err(own_calls::no_yes()); }
            let key = if with_key {
                if !matches!(window.copy, nonlinear_wire::CopyKind::Everyday | nonlinear_wire::CopyKind::Test) {
                    return Err(Refusal::forbidden("Enter keys in your everyday window."));
                }
                let question = own_calls::key_question(&row)?;
                let turn = app.busy.with_dialog("enter a local model key")?;
                Some(ask(&app, window, turn, nothing_first, move |desk, ()| Ok(desk.ask_secret(&question))).await?)
            } else { None };
            at_the_store(app, move |app| own_calls::discover(app, row, key)).await
        }
        WindowOp::Chats(ChatOp::MacPick { engine, what }) => {
            let by = ctx.clone();
            let previous = at_the_store(Arc::clone(&app), move |app| {
                own_calls::previous(app, &by, &ChatOp::MacPick { engine, what })
            })
            .await?;
            if let Some(reply) = previous {
                return Ok(reply);
            }
            let why = at_the_store(Arc::clone(&app), move |app| {
                own_calls::why(app, engine, what)
            })
            .await?;
            takes_its_time(link);
            let turn = app.busy.with_dialog("pick own model")?;
            let known = Arc::clone(&app);
            // The path stays in the server. The page gets a number and a name for it.
            let path: Value = ask(&app, window, turn, nothing_first, move |desk, ()| {
                Ok(json!(if own_calls::is_a_folder(what) {
                    desk.pick_folder(&why)
                } else {
                    desk.pick_file(&why)
                }))
            })
            .await?;
            let reply = if let Some(path) = path.as_str().map(PathBuf::from) {
                at_the_store(known, move |app| {
                    Ok(json!(own_calls::picked(app, engine, what, &path)?))
                })
                .await?
            } else {
                Value::Null
            };
            Ok(own_calls::remember(&app, &ctx, reply))
        }
        WindowOp::Chats(op @ (ChatOp::MacAdd { .. } | ChatOp::MacChange { .. })) => {
            let (asks, by) = (op.clone(), ctx.clone());
            let words = at_the_store(Arc::clone(&app), move |app| {
                own_calls::question(app, &by, &asks)
            })
            .await?;
            if let Some(shown) = words.as_ref().and_then(|words| words.shown.clone()) {
                takes_its_time(link);
                let turn = app.busy.with_dialog("yes to own model")?;
                let yes = ask(&app, window, turn, nothing_first, move |desk, ()| {
                    Ok(json!(desk.yes(&shown, "Allow")))
                });
                if yes.await? != json!(true) {
                    return Err(own_calls::no_yes());
                }
            }
            at_the_store(app, move |app| {
                own_calls::set(app, &ctx, op, words.as_ref())
            })
            .await
        }
        WindowOp::Chats(op @ ChatOp::Model { work: Some(_), .. }) => {
            takes_its_time(link);
            let link = link.cloned();
            blocking(move || {
                app.in_place()?;
                crate::chats::runner::switch(&app, &ctx, &op, link.as_ref())
            }).await?
        }
        WindowOp::Chats(op @ ChatOp::WorkPane { .. }) => {
            takes_its_time(link);
            let turn = app.busy.with_dialog("chat work pane")?;
            blocking(move || {
                let _turn = turn;
                crate::chats::answer(&app, &ctx, op)
            }).await?
        }
        WindowOp::Chats(op) => {
            at_the_store(app, move |app| crate::chats::answer(app, &ctx, op)).await
        }
        WindowOp::DecideFrom {
            room,
            from,
            text,
            project,
        } => {
            at_the_store(app, move |app| {
                value(app.store.decide_from(&ctx, &room, from, &text, project))
            })
            .await
        }
        WindowOp::FindInRooms { room, text } => {
            at_the_store(app, move |app| {
                value(app.store.find_in_rooms(&ctx, room.as_ref(), &text))
            })
            .await
        }
        WindowOp::ReadStyles { look, css, html } => {
            at_the_store(app, move |_| value(nonlinear_core::read_styles(&css, html.as_deref(), look.as_ref()))).await
        }
        WindowOp::CanvasSince { canvas, since } => {
            at_the_store(app, move |app| value(app.store.canvas_since(canvas, since))).await
        }
        WindowOp::WhoWaits { canvas } => {
            let crew = app.live.waits.at(canvas);
            at_the_store(app, move |app| {
                value(app.store.who_of_these_sees(canvas, &crew))
            })
            .await
        }
        WindowOp::CanvasAsks => Ok(json!(app.live.canvas_asks.open())),
        WindowOp::AnswerCanvasAsk { ask, answer } => {
            let counts = app.live.canvas_asks.answer(ask, answer);
            if counts {
                app.live.name(Part::CanvasAsks);
            }
            Ok(json!(counts))
        }
        WindowOp::PointAt(said) => {
            app.live.canvas_asks.point_at(said);
            Ok(Value::Null)
        }
        WindowOp::FinishShapes {
            canvas,
            seen,
            whole,
        } => {
            at_the_store(app, move |app| {
                value(app.store.finish_shapes(canvas, seen, whole))
            })
            .await
        }
        WindowOp::RoomPage {
            room,
            before,
            limit,
        } => {
            at_the_store(app, move |app| {
                value(app.store.room(&ctx, &room, before, limit))
            })
            .await
        }
        WindowOp::SeenRoom { room, upto } => {
            at_the_store(app, move |app| {
                value(app.store.seen_room(&ctx, &room, upto))
            })
            .await
        }
        WindowOp::ListRoom { issue, hide } => {
            at_the_store(app, move |app| {
                value(app.store.list_room(&ctx, &issue, hide))
            })
            .await
        }
        WindowOp::Rows(which) => at_the_store(app, move |app| {
            if !quick {
                return value(app.store.rows(which));
            }
            // The shared store asks for a first page. Only Alike returns matches here.
            Ok(json!({"rows": [], "gone": [], "at": app.store.newest()?.event}))
        }).await,
        WindowOp::AutomationRuns { team } => {
            at_the_store(app, move |app| value(app.store.automation_runs(&team))).await
        }
        WindowOp::TryAutomation(rule) => {
            at_the_store(app, move |app| value(app.store.try_automation(&rule))).await
        }
        WindowOp::HouseRules => at_the_store(app, move |app| value(app.store.house_rules())).await,
        WindowOp::HouseRuleVersions { id } => {
            at_the_store(app, move |app| value(app.store.house_rule_versions(id))).await
        }
        WindowOp::RulesOf { crew, project } => {
            at_the_store(app, move |app| value(app.store.rules_of(crew, project))).await
        }
        WindowOp::Bell(what) => at_the_store(app, move |app| value(app.store.bell(&what))).await,
        WindowOp::SavedViews => at_the_store(app, move |app| value(app.store.saved_views())).await,
        WindowOp::Favorites => at_the_store(app, move |app| value(app.store.favorites())).await,
        WindowOp::Snoozed => at_the_store(app, move |app| value(app.store.snoozed())).await,
        WindowOp::WaitingOnYou => {
            at_the_store(app, move |app| value(app.store.waiting_on_you())).await
        }
        WindowOp::Basics => {
            let copy = window.copy;
            at_the_store(app, move |app| {
                let mut basics = app.store.basics(copy)?;
                if quick {
                    basics.prefs.retain(|key, _| matches!(key.as_str(), "quick.open" | "new.last" | "look"));
                    basics.unread.clear();
                    basics.retired.clear();
                    basics.owner_name = None;
                    for team in &mut basics.teams {
                        team.related_by_name = false;
                        team.statuses.clear();
                        team.repos.clear();
                        team.proof_rules.clear();
                        team.who_checks.clear();
                    }
                    for project in &mut basics.projects {
                        project.priority = 0;
                        project.state.clear();
                        project.goal.clear();
                        project.agreement.clear();
                        project.lead = None;
                        project.orchestrator = None;
                        project.shown_name = None;
                        project.orchestrator_face = None;
                        project.orchestrator_model = None;
                        project.orchestrator_tuning = None;
                        project.look = None;
                        project.health = None;
                        project.starts_on = None;
                        project.due_on = None;
                        project.labels.clear();
                        project.partner_teams = None;
                    }
                    basics.crew.retain(|person| !person.teams.is_empty() || person.teams_in_trash.is_empty());
                    for person in &mut basics.crew {
                        person.teams_in_trash.clear();
                        person.on_shift = false;
                        person.strengths.clear();
                        person.account = None;
                        person.family.clear();
                    }
                }
                value(Ok(basics))
            }).await
        }
        WindowOp::ProjectCourse { project } => {
            at_the_store(app, move |app| value(app.store.project_course(project))).await
        }
        WindowOp::ProjectDay {
            project,
            day,
            which,
        } => {
            at_the_store(app, move |app| {
                value(app.store.project_day(project, &day, which))
            })
            .await
        }
        WindowOp::ProjectUpdates { project, before } => {
            at_the_store(app, move |app| {
                value(app.store.project_updates(project, before))
            })
            .await
        }
        WindowOp::UpdateVersions { update, before } => {
            at_the_store(app, move |app| {
                value(app.store.update_versions(update, before))
            })
            .await
        }
        WindowOp::NamedIn { id } => {
            at_the_store(app, move |app| value(app.store.named_in(&id))).await
        }
        WindowOp::History {
            issue,
            before,
            limit,
            by,
        } => {
            let (lines, at) = at_the_store(app, move |app| {
                Ok(app.store.history_at(issue.as_deref(), before, limit, by)?)
            })
            .await?;
            *newest = Some(at);
            value(Ok(lines))
        }
        WindowOp::CrewTalk => at_the_store(app, |app| value(app.store.crew_talk())).await,
        WindowOp::SetCrewTalk { from, to } => {
            at_the_store(app, move |app| value(app.store.set_crew_talk(&ctx, from, to))).await
        }
        WindowOp::WorkStop => blocking(move || value(app.work_stop())).await?,
        WindowOp::StopAll { after_step } => {
            takes_its_time(link);
            blocking(move || { app.stop_all(&ctx, after_step)?; Ok(Value::Null) }).await?
        }
        WindowOp::ResumeAll { event } => blocking(move || {
            app.resume_all(&ctx, event)?;
            Ok(Value::Null)
        }).await?,
        WindowOp::Pauses => at_the_store(app, move |app| value(app.store.pauses())).await,
        WindowOp::PreviewUndo {
            crew,
            since,
            before,
        } => {
            at_the_store(app, move |app| {
                value(app.store.undo_since(&ctx, crew, since, before, None))
            })
            .await
        }
        WindowOp::CanGoBack { limit } => {
            let (found, at) =
                at_the_store(app, move |app| Ok(app.store.can_go_back(limit)?)).await?;
            *newest = Some(at);
            value(Ok(found))
        }
        WindowOp::HistoryTexts { event } => {
            at_the_store(app, move |app| value(app.store.history_texts(&ctx, event))).await
        }
        WindowOp::HasEvent(seen) => {
            at_the_store(app, move |app| value(app.store.has_event(&seen))).await
        }
        WindowOp::ChangesSince { at } => {
            at_the_store(app, move |app| {
                let mut changes = app.live.since(&app.store, at)?;
                if quick {
                    crate::live::for_quick(&mut changes);
                }
                value(Ok(changes))
            }).await
        }
        // ---- What the screens read beside the rows ----
        WindowOp::Brain {
            project,
            before,
            limit,
        } => {
            at_the_store(app, move |app| {
                value(app.store.brain(project, before, limit))
            })
            .await
        }
        WindowOp::Alike {
            team,
            title,
            parent,
        } => {
            at_the_store(app, move |app| {
                let found = app.store.alike(&team, &title, parent.as_deref())?;
                if quick {
                    return Ok(found.iter().map(|row| json!({
                        "id": row.id, "title": row.title, "outside": row.outside,
                        "status_kind": row.status_kind, "claim": row.claim.as_ref().map(|claim| json!({"crew": claim.crew}))
                    })).collect());
                }
                value(Ok(found))
            })
            .await
        }
        WindowOp::ReadList { team, text } => {
            at_the_store(app, move |app| value(app.store.read_list(&team, &text))).await
        }
        WindowOp::MadeBy { requests } => {
            at_the_store(app, move |app| value(app.store.made_by(&requests))).await
        }
        WindowOp::InStatuses { id } => {
            at_the_store(app, move |app| value(app.store.in_statuses(&id))).await
        }
        WindowOp::TimeSpent { id } => {
            at_the_store(app, move |app| value(app.store.spent(&id))).await
        }
        WindowOp::AsText { id } => {
            at_the_store(app, move |app| value(app.store.as_text(&id))).await
        }
        WindowOp::InSettings { team } => {
            at_the_store(app, move |app| value(app.store.in_settings(&team))).await
        }
        WindowOp::Trash => {
            at_the_store(app, move |app| {
                let mut trash = app.store.trashed()?;
                crate::chat_folders::count(app, &mut trash);
                value(Ok(trash))
            })
            .await
        }
        WindowOp::BeforeTrash(one) => {
            at_the_store(app, move |app| {
                value(app.store.before_trash(one.kind, &one.id))
            })
            .await
        }
        WindowOp::Waiting => at_the_store(app, move |app| value(app.store.waiting())).await,
        WindowOp::Inbox {
            filter,
            before,
            limit,
        } => {
            at_the_store(app, move |app| {
                value(app.store.inbox(filter, before, limit))
            })
            .await
        }
        WindowOp::Numbers => at_the_store(app, move |app| value(app.store.numbers())).await,
        WindowOp::MacNotices => {
            at_the_store(app, move |app| value(app.store.mac_notice_kinds())).await
        }
        WindowOp::AddLink { id, url, title } => {
            at_the_store(app, move |app| {
                value(app.store.add_link(&ctx, &id, &url, &title))
            })
            .await
        }
        WindowOp::BeforeJoin { from, into } => {
            at_the_store(app, move |app| value(app.store.before_join(from, into))).await
        }
        WindowOp::Looks => at_the_store(app, move |app| {
            let mut looks = app.store.looks()?;
            if quick {
                looks.saved.clear();
            }
            value(Ok(looks))
        }).await,
        WindowOp::Finding => at_the_store(app, |app| value(Ok(app.finder.state(app)))).await,
        WindowOp::ChangeFinding(action) => at_the_store(app, move |app| {
            app.finder.change(app, &ctx, action)?;
            Ok(Value::Null)
        }).await,
        WindowOp::SetPref { key, value: to } => {
            at_the_store(app, move |app| {
                app.store.set_pref(&ctx, &key, to)?;
                if key.starts_with("finding.") {
                    app.finder.refresh(app);
                }
                Ok(Value::Null)
            }).await
        }
        WindowOp::SetDraft {
            key,
            there,
            value: to,
            copied_to,
        } => {
            at_the_store(app, move |app| {
                if quick {
                    let owns = quick_drafts(app)?;
                    if !owns(&key) || copied_to.as_ref().is_some_and(|(copy, _)| !owns(copy)) {
                        return Err(Refusal::forbidden("Open this draft in the main window."));
                    }
                }
                value(
                    app.store
                        .set_draft(&ctx, &key, there.as_deref(), to, copied_to.as_ref()),
                )
            })
            .await
        }
        WindowOp::Drafts => at_the_store(app, move |app| {
            let mut drafts = app.store.drafts()?;
            if quick {
                let owns = quick_drafts(app)?;
                drafts.retain(|draft| owns(&draft.key));
            }
            value(Ok(drafts))
        }).await,
        WindowOp::DraftsNamed { keys } => {
            at_the_store(app, move |app| {
                if quick {
                    let owns = quick_drafts(app)?;
                    if !keys.iter().all(|key| owns(key)) {
                        return Err(Refusal::forbidden("Open this draft in the main window."));
                    }
                }
                value(app.store.drafts_named(&keys))
            }).await
        }

        WindowOp::ReviewQueue {team,project,page} => at_the_store(app, move |app| value(app.store.review_queue(&team,project,&page))).await,
        WindowOp::IssueForPull {team,project,pull,head,title,anyway} => at_the_store(app, move |app| {
            let new = nonlinear_wire::NewIssue {
                team:Some(team), project, title, outside:true, ..Default::default()
            };
            value(app.store.issue_for_pull(&ctx,new,pull,head,anyway))
        }).await,
        WindowOp::SendReview(batch) => {
            takes_its_time(link);
            let turn = Arc::new(app.busy.with_dialog("send GitHub review")?);
            let pending = app.github.prepare_review(&app, batch).await?;
            if let Some(words) = pending.question() {
                let yes = ask(&app, window, Arc::clone(&turn), nothing_first,
                    move |desk, ()| Ok(desk.yes(&words, SEND_REVIEW))).await.map_err(|why| pending.stopped(why))?;
                if !yes {
                    return Err(pending.stopped(Refusal::invalid("Nothing was sent. Your unsent drafts are still here.")));
                }
            }
            app.github.send_review(&app, pending).await?;
            Ok(Value::Null)
        }
        WindowOp::PullReview {pull,head} => value_of(app.github.review(&app,pull,head).await),
        WindowOp::ReviewFile {pull,head,base,path,anyway} => value_of(app.github.review_file(&app,pull,head,base,path,anyway).await),
        WindowOp::GitHub => value(Ok(app.github.now(&app).await?)),
        WindowOp::GitWork {team,page} => at_the_store(app,move |app|value(app.store.git_work_page(&team, page.as_ref()))).await,
        WindowOp::SharedWork {issue} => at_the_store(app,move |app|value(app.store.shared_work(&issue))).await,
        WindowOp::WhereItWouldStart {issue} => {
            if app.is_only_looked_at() || app.is_practice() {return Ok(Value::Null)}
            blocking(move || {
                app.in_place()?;
                let Some((repo,mut plan))=app.store.start_place(&issue)? else {return Ok(Value::Null)};
                if !plan.started {
                    let how=&app.settings.watching;
                    let main=crate::worktrees::main_copy(how,std::path::Path::new(&plan.folder),&repo)?;
                    plan.folder=crate::worktrees::where_to_start(how,&main,&plan.branch)?.to_str()
                        .ok_or_else(||Refusal::invalid("Git couldn’t read this folder name. Check the working copy."))?.to_owned();
                }
                value(Ok(plan))
            }).await?
        }
        WindowOp::ShowFolder {issue} => {
            if app.is_only_looked_at() || app.is_practice() {return Err(Refusal::invalid("Open the issue on your working board to see its folder."))}
            let turn=app.busy.with("show work folder")?;
            let folder=move |app:&App| {
                let (repo,place)=app.store.start_place(&issue)?.filter(|(_,p)|p.started)
                    .ok_or_else(||Refusal::invalid("This claim has no work folder. Check who has the issue."))?;
                let path=PathBuf::from(place.folder);
                crate::worktrees::confirm_worktree(&app.settings.watching,&path,&repo,&place.branch)?;
                Ok(path)
            };
            ask(&app,window,turn,folder,|desk,path|desk.show_in_finder(&path).map(|()|Value::Null)).await
        }
        WindowOp::Worktrees => {
            if app.is_only_looked_at() || app.is_practice() {
                return Ok(json!([]));
            }
            takes_its_time(link);
            // Let an outstanding gh request finish even if the page closes.
            value_of(task::spawn(crate::worktrees::list(app)).await.map_err(|_|Refusal::crashed())?)
        }
        WindowOp::ReposToChoose => {
            takes_its_time(link);
            value(Ok(github::to_choose(&app).await?))
        }
        WindowOp::CodeFolders { id } => {
            if app.is_only_looked_at() {
                return Ok(json!([]));
            }
            at_the_store(app, move |app| value(app.store.code_folders(&id))).await
        }
        WindowOp::CodeLook { .. } | WindowOp::CodeFile { .. } | WindowOp::CodeTree { .. } => {
            blocking(move || {
                app.in_place()?;
                crate::code::read(&app, op)
            })
            .await?
        }
        WindowOp::OpenTool { id, folder, path } => {
            takes_its_time(link);
            let turn = app.busy.with_dialog("open tool")?;
            ask(
                &app,
                window,
                turn,
                move |app| {
                    let root = crate::code::folder(app, &id, &folder)?;
                    let item = path.map(|path| crate::code::save::for_tool(app, &root, &path).map(|file| (path, file))).transpose()?;
                    Ok((root, item))
                },
                |desk, (root, item)| match item {
                    Some((path, file)) => desk.show_docs_item(&root, &path, &file, true),
                    None => desk.open_tool(&root),
                }.map(|()| Value::Null),
            )
            .await
        }
        WindowOp::Fit { folder } => {
            let look = crate::fit::for_window(&folder, app.store.now(), &app.settings.watching);
            tokio::select! {
                answer = look => value(Ok(answer)),
                () = app.live.over() => Err(CoreError::Stopping.into()),
            }
        }
        WindowOp::Running(for_whom) => {
            at_the_store(app, move |app| value(crate::running::of(app, for_whom))).await
        }
        WindowOp::RunningCounts => {
            at_the_store(app, |app| value(crate::running::counts(app))).await
        }
        WindowOp::RunningText { id } => {
            blocking(move || {
                app.in_place()?;
                value_of(crate::running::text_of(&app, &id))
            })
            .await?
        }
        WindowOp::StopRunning { id } => {
            blocking(move || {
                app.in_place()?;
                crate::running::stop(&app, &id)?;
                Ok(Value::Null)
            })
            .await?
        }
        WindowOp::Crew => at_the_store(app, |app| value(app.store.crew_at_work())).await,
        WindowOp::WorkOf { crew } => {
            at_the_store(app, move |app| value(app.store.member_at_work(crew))).await
        }
        WindowOp::Accounts => {
            // This takes no place among the calls that are worked on: a program can take its
            // time.
            let (ask, asked) = (Arc::clone(&app), Instant::now());
            let look = blocking(move || {
                ask.in_place()?;
                Ok(json!(accounts::ask(&ask, asked)?))
            });
            tokio::select! {
                answer = look => answer?,
                () = app.live.over() => Err(CoreError::Stopping.into()),
            }
        }
        WindowOp::AddAccount(new) => {
            at_the_store(app, move |app| {
                let id = accounts::add(app, &ctx, &new)?;
                app.talks.look_again();
                Ok(json!(id))
            })
            .await
        }
        WindowOp::RenameAccount {
            account,
            from,
            label,
        } => {
            at_the_store(app, move |app| {
                value(app.store.rename_account(&ctx, account, &from, &label))
            })
            .await
        }
        WindowOp::MoveCrew { crew, account } => {
            at_the_store(app, move |app| {
                value(app.store.move_crew(&ctx, &crew, account))
            })
            .await
        }
        WindowOp::NameFolders => at_the_store(app, |app| value(app.store.name_folders())).await,
        WindowOp::AskAboutFolders { on } => {
            at_the_store(app, move |app| value(app.store.ask_about_folders(&ctx, on))).await
        }
        WindowOp::AnswerNameFolder { id, counts, seen } => {
            at_the_store(app, move |app| {
                value(app.store.answer_name_folder(&ctx, id, counts, seen))
            })
            .await
        }
        WindowOp::RemoveAccount { account, moves } => {
            // All of it in one piece of work, which goes on if nobody waits for it any more. But
            // it keeps its place among the calls only until the list has changed.
            let place = Arc::clone(&app.at_once).acquire_owned().await.ok();
            let its = Arc::clone(&app);
            let work = blocking(move || {
                its.in_place()?;
                let done = removed::from_the_list(&its, &ctx, account, &moves);
                drop(place);
                done?;
                let result = removed::clear_away(&its, account);
                its.talks.look_again();
                Ok(json!(result))
            });
            tokio::select! {
                answer = work => answer?,
                () = app.live.over() => Err(CoreError::Stopping.into()),
            }
        }
        WindowOp::Hooks => {
            at_the_store(app, |app| {
                let Some(places) = &app.settings.places else {
                    return Ok(json!([]));
                };
                value(hooks::list(
                    places,
                    &app.asked.stop,
                    &app.store,
                    data(app)?.as_deref(),
                ))
            })
            .await
        }
        WindowOp::HookChange { place, does } => {
            at_the_store(app, move |app| {
                let places = places(app)?;
                let change = hooks::show(
                    places,
                    &app.asked.stop,
                    &app.store,
                    data(app)?.as_deref(),
                    &place,
                    does,
                )?;
                Ok(json!(change))
            })
            .await
        }
        WindowOp::ChangeHooks { place, does, seen } => {
            // One at a time, also in another window.
            let turn = app.busy.with("change hooks")?;
            at_the_store(app, move |app| {
                let what = (place.as_str(), does, seen.as_str());
                hooks::change(
                    places(app)?,
                    &app.asked.stop,
                    &app.store,
                    data(app)?.as_deref(),
                    &ctx,
                    what,
                )?;
                drop(turn);
                Ok(Value::Null)
            })
            .await
        }

        // ---- Usage and stats ----
        WindowOp::Limits => at_the_store(app, |app| value(usage::limits(app))).await,
        WindowOp::RefreshLimits => at_the_store(app, |app| value(usage::refresh(app))).await,
        WindowOp::Tokens { days, range, issues } => {
            at_the_store(app, move |app| value(usage::tokens(app, days, range, issues))).await
        }
        WindowOp::SessionFolders => at_the_store(app, |app| value(usage::folders(app))).await,
        WindowOp::CountTokens { on } => {
            at_the_store(app, move |app| {
                // Where no file is ever read, the window would say for good that they are.
                if on {
                    places(app)?;
                }
                app.store.count_tokens(&ctx, on)?;
                app.counting.goes_on(on);
                Ok(Value::Null)
            })
            .await
        }
        WindowOp::WorkStats { days } => {
            at_the_store(app, move |app| {
                let store = &app.store;
                let from = usage::since(store, days)?;
                value(store.work_stats(from, store.now(), None))
            })
            .await
        }

        WindowOp::ShowDocsItem { id, path, open_in } => {
            takes_its_time(link);
            let turn = app.busy.with_dialog("show docs item")?;
            ask(
                &app,
                window,
                turn,
                move |app| crate::docs_folders::item(app, &ctx, id, path, open_in),
                move |desk, (root, path, file)| {
                    desk.show_docs_item(&root, &path, &file, open_in)
                        .map(|()| Value::Null)
                },
            )
            .await
        }
        WindowOp::PickDocsFolder { replace } => {
            if app.is_only_looked_at() {
                return Err(crate::docs_folders::missing());
            }
            takes_its_time(link);
            let turn = app.busy.with_dialog("pick docs folder")?;
            let picked = ask(&app, window, turn, nothing_first, |desk, ()| {
                Ok(json!(desk.pick_folder("Choose a folder to add to Docs")))
            })
            .await?;
            let Some(path) = picked.as_str().map(PathBuf::from) else {
                return Ok(Value::Null);
            };
            blocking(move || crate::docs_folders::picked(&app, &path, replace)).await?
        }
        WindowOp::AddDocsFolder {
            project,
            agents,
            agent_write,
            hidden,
            write,
            ..
        }
        | WindowOp::ChangeDocsFolder {
            project,
            agents,
            agent_write,
            hidden,
            write,
            ..
        } => {
            let by = ctx.clone();
            let input = op.clone();
            let previous = at_the_store(app.clone(), move |app| {
                if !app.store.has_answered(&by)? {
                    return Ok(None);
                }
                let call = if matches!(input, WindowOp::AddDocsFolder { .. }) {
                    "add_docs_folder"
                } else {
                    "change_docs_folder"
                };
                let reply: Value = app.store.write(&by, call, &input, |_| {
                    Err(nonlinear_core::CoreError::Invalid(
                        "No saved answer. Try again.".into(),
                    ))
                })?;
                Ok(Some(reply))
            })
            .await?;
            if let Some(reply) = previous {
                return Ok(reply);
            }
            let by = ctx.clone();
            let input = op.clone();
            let folder = at_the_store(app.clone(), move |app| {
                crate::docs_folders::choice(app, &by, &input)
            })
            .await?;
            let replacing = matches!(&op, WindowOp::ChangeDocsFolder { pick: Some(_), .. });
            if agent_write && !(write && agents) {
                return Err(Refusal::invalid("In Folder settings, choose Read and write for Nonlinear first."));
            }
            if write && (replacing || !folder.write || (hidden && !folder.hidden)) {
                takes_its_time(link);
                let turn = app.busy.with_dialog("write docs folder")?;
                let words = format!("Allow Nonlinear to create, edit and rename text files in this folder and move them to your Mac’s Trash? Nonlinear keeps previous text in your workspace. When it edits a file, it also leaves a hidden copy beside it. It may remove that copy after an hour if it’s unchanged and no longer in use.\n\n{}", folder.path);
                if ask(&app, window, turn, nothing_first, move |desk, ()| {
                    Ok(json!(desk.yes(&words, "Allow editing")))
                }).await? != json!(true) {
                    return Err(Refusal::invalid("Editing wasn’t allowed. Choose Read only or approve editing on your Mac."));
                }
            }
            if (replacing && agents) || (agent_write && !folder.agent_write) || folder.increases_access(project, agents, hidden) {
                takes_its_time(link);
                let turn = app.busy.with_dialog("share docs folder")?;
                let scope = if let Some(id) = project {
                    let by = ctx.clone();
                    let name = at_the_store(app.clone(), move |app| {
                        app.store
                            .projects(&by)?
                            .into_iter()
                            .find(|p| p.id == id)
                            .map(|p| p.name)
                            .ok_or_else(crate::docs_folders::missing)
                    })
                    .await?;
                    format!("Agents with access to “{name}”")
                } else {
                    "All agents".into()
                };
                let extra = if hidden {
                    " This includes hidden files."
                } else {
                    ""
                };
                let access = if agent_write { "read it and edit existing text files" } else { "read it" };
                let words = format!(
                    "Allow access to this folder? {scope} will be able to {access}.{extra} They may send what they read to their AI providers. Files that may contain passwords stay private.\n\n{}",
                    folder.path
                );
                if ask(&app, window, turn, nothing_first, move |desk, ()| {
                    Ok(json!(desk.yes(&words, "Allow access")))
                })
                .await?
                    != json!(true)
                {
                    return Err(Refusal::invalid(
                        "Access wasn’t granted. Choose No or confirm access on your Mac.",
                    ));
                }
            }
            blocking(move || {
                app.in_place()?;
                let id = app.store.save_docs_folder(
                    &ctx,
                    &folder,
                    nonlinear_core::docs_folders::DocsSettings { project, agents, agent_write, hidden, write },
                    replacing,
                    &op,
                )?;
                if folder.id == 0 || replacing {
                    let mut picked = app
                        .docs_pick
                        .lock()
                        .unwrap_or_else(std::sync::PoisonError::into_inner);
                    let token = match &op {
                        WindowOp::AddDocsFolder { pick, .. }
                        | WindowOp::ChangeDocsFolder {
                            pick: Some(pick), ..
                        } => Some(pick),
                        _ => None,
                    };
                    if picked.as_ref().map(|(key, _)| key) == token {
                        *picked = None
                    }
                }
                Ok(json!(id))
            })
            .await?
        }
        WindowOp::WriteDocsText { id, revision, edit } => {
            let save = || {
                let app = Arc::clone(&app);
                let desk = window.desk.clone();
                let ctx = ctx.clone();
                let edit = edit.clone();
                blocking(move || {
                    app.in_place()?;
                    crate::docs_folders::edit_file(&app, &ctx, id, revision, &edit, desk)
                })
            };
            match save().await?? {
                Ok(answer) => Ok(answer),
                Err(target) => {
                    confirm_save(&app, window, link, target).await?;
                    save().await??.map_err(|_| crate::docs_folders::missing())
                }
            }
        }
        WindowOp::DocsChanges { id, change, before, limit } => {
            // A preview may also ask the disk for a late edit through an old handle.
            blocking(move || {
                app.in_place()?;
                if app.is_only_looked_at() || app.is_practice() {
                    return Err(crate::docs_folders::missing());
                }
                let (total, lines) = app.store.docs_changes_part(&ctx, id, change, before, limit)?;
                Ok(if limit.is_some() { json!({ "total": total, "lines": lines }) } else { json!(lines) })
            })
            .await?
        }
        WindowOp::ReadDocsFolder { .. } => {
            blocking(move || {
                app.in_place()?;
                crate::docs_folders::for_window(&app, &ctx, op)
            })
            .await?
        }
        WindowOp::ExportPages { page } => {
            takes_its_time(link);
            let turn = app.busy.with_dialog("export pages")?;
            ask(
                &app,
                window,
                turn,
                move |app| {
                    let pages = app.store.pages_for_export(&ctx, page)?;
                    Ok(crate::page_export::find(&app.store, pages))
                },
                crate::page_export::save,
            )
            .await
        }
        WindowOp::PageCompare { page, version } => {
            at_the_store(app, move |app| {
                value(app.store.page_compare(&ctx, page, version))
            })
            .await
        }
        WindowOp::TextPageLinks { source } => {
            at_the_store(app, move |app| {
                value(app.store.text_page_links(&ctx, source))
            })
            .await
        }
        WindowOp::IssuePageLinks { id } => {
            at_the_store(app, move |app| value(app.store.issue_page_links(&ctx, &id))).await
        }
        WindowOp::PageSince { page, read } => {
            at_the_store(app, move |app| value(app.store.page_since(&ctx, page, read.as_ref()))).await
        }
        WindowOp::SawPage { page, version, places } => {
            at_the_store(app, move |app| value(app.store.saw_page(&ctx, page, version, &places))).await
        }
        WindowOp::PageNamedIn { page } => {
            at_the_store(app, move |app| value(app.store.page_named_in(&ctx, page))).await
        }
        WindowOp::FarPicture { url } => {
            // Only the everyday copy asks anything of the internet.
            if window.copy != CopyKind::Everyday {
                return Err(Refusal::invalid(
                    "This copy of Nonlinear loads no pictures from the internet. Open the link \
                     instead.",
                ));
            }
            let url = may_leave(&url)?;
            takes_its_time(link);
            tokio::task::spawn_blocking(move || crate::far_picture::fetch(&url))
                .await
                .map_err(|_| Refusal::crashed())?
                .map_err(Refusal::invalid)
        }
        WindowOp::IssuesLines {
            text,
            team,
            view,
            filter,
        } => {
            at_the_store(app, move |app| {
                value(
                    app.store
                        .issues_lines(&text, team.as_deref(), view, &filter),
                )
            })
            .await
        }
        WindowOp::PagesMap { project } => {
            at_the_store(app, move |app| value(app.store.pages_map(&ctx, project))).await
        }
        WindowOp::PageFile { id } => {
            at_the_store(app, move |app| value(app.store.page_file(&ctx, id))).await
        }
        WindowOp::ProjectFiles { project } => {
            at_the_store(app, move |app| {
                value(app.store.project_files(&ctx, project))
            })
            .await
        }
        WindowOp::PickFolder { why } => {
            let fits = !why.trim().is_empty() && why.chars().count() <= WHY;
            if !fits || !is_readable_line(&why) {
                return Err(Refusal::invalid(format!(
                    "What the owner reads above the folders has to be one line of 1 to {WHY} \
                     characters, and none of them invisible."
                )));
            }
            takes_its_time(link);
            let turn = app.busy.with_dialog("pick folder")?;
            ask(&app, window, turn, nothing_first, move |desk, ()| {
                Ok(json!(desk.pick_folder(&why)))
            })
            .await
        }
        WindowOp::SaveAs {
            id,
            version,
            as_it_is,
        } => {
            takes_its_time(link);
            let turn = app.busy.with_dialog("save as")?;
            let find = move |app: &App| {
                let file = app.store.attached_file(id, version)?;
                let kept = app.store.blob_for(Actor::Owner, &file.sha, as_it_is)?;
                Ok((plain_name(&file.name), kept.path))
            };
            ask(&app, window, turn, find, |desk, (name, from)| {
                desk.save_as(&name, &from).map(|to| json!(to))
            })
            .await
        }
        WindowOp::SaveMade { sha, name } => {
            takes_its_time(link);
            let turn = app.busy.with_dialog("save as")?;
            let find = move |app: &App| {
                // It can have come from an agent, as the name of a screen.
                let name = nonlinear_core::file_name(&name)?;
                let kept = app.store.blob_for(Actor::Owner, &sha, false)?;
                Ok((plain_name(&name), kept.path))
            };
            ask(&app, window, turn, find, |desk, (name, from)| {
                desk.save_as(&name, &from).map(|to| json!(to))
            })
            .await
        }
        WindowOp::CutOut { sha } => {
            takes_its_time(link);
            let turn = app.busy.with("cut out")?;
            let find = move |app: &App| Ok(app.store.blob_for(Actor::Owner, &sha, false)?.path);
            let keeps = Arc::clone(&app);
            let cut = ask(&app, window, turn, find, move |desk, from| {
                let cut = desk.cut_out(&from)?;
                let saved = keeps.store.save_blob(&ctx, &cut[..]);
                saved
                    .map(|(sha, _)| json!(sha))
                    .map_err(|error| error.to_string())
            });
            // Nobody can stop the Mac at it. But whoever waits gets their window back.
            timeout(CUTTING, cut).await.unwrap_or_else(|_| {
                Err(Refusal::new(
                    StatusCode::GATEWAY_TIMEOUT,
                    "Removing the background took too long, so the picture is as it was. Try \
                     again later, or make the picture smaller first.",
                ))
            })
        }
        WindowOp::CanvasesOfChat { chat } => {
            at_the_store(app, move |app| value(app.store.canvases_of_chat(chat))).await
        }
        WindowOp::CanvasWasSent {
            chat,
            canvas,
            thing,
            change,
            picture,
        } => {
            at_the_store(app, move |app| {
                value(
                    app.store
                        .canvas_was_sent(chat, canvas, thing, change, picture.as_ref()),
                )
            })
            .await
        }
        WindowOp::OpenLink { url } => {
            let url = may_leave(&url)?;
            let turn = app.busy.with("open link")?;
            ask(&app, window, turn, nothing_first, move |desk, ()| {
                desk.open_link(&url).map(|()| Value::Null)
            })
            .await
        }
        WindowOp::OpenFile {
            id,
            version,
            as_it_is,
        } => {
            let turn = app.busy.with("open file")?;
            let copy = move |app: &App| {
                app.copies
                    .of(&app.store, id, version, For::Opening, as_it_is)
            };
            ask(&app, window, turn, copy, |desk, copy| {
                desk.open_file(&copy).map(|()| Value::Null)
            })
            .await
        }
        WindowOp::ShowInFinder {
            id,
            version,
            as_it_is,
        } => {
            let turn = app.busy.with("show in finder")?;
            let copy = move |app: &App| {
                app.copies
                    .of(&app.store, id, version, For::Showing, as_it_is)
            };
            ask(&app, window, turn, copy, |desk, copy| {
                desk.show_in_finder(&copy).map(|()| Value::Null)
            })
            .await
        }
        WindowOp::Quick(what) => {
            if app.is_only_looked_at() {
                return Err(Refusal::invalid(
                    "You can only open one window for this copy. Open Quick Add from Nonlinear.",
                ));
            }
            if let nonlinear_wire::Quick::Open { issue } = &what
                && (issue.is_empty()
                    || issue.len() > 64
                    || !issue
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b == b'-'))
            {
                return Err(Refusal::invalid("Choose an issue from the list."));
            }
            let turn = app.busy.soon_with("quick add").await?;
            ask(&app, window, turn, nothing_first, move |desk, ()| {
                desk.quick(what).map(|reply| json!(reply))
            })
            .await
        }
        WindowOp::NewWindow { address } => {
            // The Mac would show that address in the Nonlinear of every day.
            if app.is_only_looked_at() {
                return Err(Refusal::invalid(
                    "You can only open one window for this copy.",
                ));
            }
            is_ours(&address)?;
            let turn = app.busy.with("new window")?;
            ask(&app, window, turn, nothing_first, move |desk, ()| {
                desk.new_window(&address).map(|()| Value::Null)
            })
            .await
        }
        WindowOp::CompanyKeys
        | WindowOp::SaveCompanyKey { .. }
        | WindowOp::AskCompanyKey { .. }
        | WindowOp::ForgetCompanyKey { .. }
        | WindowOp::AllKeysLimit { .. }
        | WindowOp::KeyModels { .. }
        | WindowOp::PickKeyModel { .. } => {
            takes_its_time(link);
            blocking(move || crate::keys::answer(&app, &ctx, op)).await?
        }
        WindowOp::AskLinearKey | WindowOp::LinearKey | WindowOp::ForgetLinearKey => {
            takes_its_time(link);
            crate::linear_key::answer(app, window, op).await
        }
        WindowOp::SignIn { to } => {
            let turn = app.busy.with("sign in")?;
            let folder = move |app: &App| accounts::folder_to_sign_in(app, to);
            ask(&app, window, turn, folder, move |desk, folder| {
                desk.sign_in(to, folder.as_deref()).map(|()| Value::Null)
            })
            .await?;
            app.talks.look_again();
            Ok(Value::Null)
        }
        WindowOp::NonLink | WindowOp::LinkNon => {
            // The window of a backup shares the everyday app's Desk.
            if window.copy != CopyKind::Everyday {
                return Err(Refusal::invalid(
                    "To check or create the link, open Settings > General in the Nonlinear you use every day.",
                ));
            }
            let make = op == WindowOp::LinkNon;
            let turn = if make {
                takes_its_time(link);
                app.busy.with_dialog("link non")?
            } else {
                app.busy.soon_with("look at non").await?
            };
            let server = Arc::downgrade(&app);
            ask(&app, window, turn, nothing_first, move |desk, ()| {
                let mut link = desk.non_link(make)?;
                if link.linked && let Some(app) = server.upgrade()
                    && let Some(places) = &app.settings.places
                    && *app.asked.non_by_name.get_or_init(|| places.non_by_name(&app.asked.stop))
                {
                    link.command = None;
                }
                Ok(json!(link))
            })
            .await
        }
        WindowOp::AtLogin { on } => {
            let turn = match on {
                Some(_) => app.busy.with("at login")?,
                // Each window may look when it opens, and nobody has to hear of the others.
                None => app.busy.soon_with("look at login").await?,
            };
            ask(&app, window, turn, nothing_first, move |desk, ()| {
                desk.at_login(on).map(|on| json!(on))
            })
            .await
        }
        WindowOp::LookInside { backup } => {
            // A large backup takes a while to copy.
            takes_its_time(link);
            let turn = app.busy.with("look inside")?;
            let desk = Arc::clone(&window.desk);
            let looked = task::spawn_blocking(move || {
                let looked = Inside::look(&app, &desk, &backup);
                drop(turn);
                looked
            });
            looked.await.map_err(|_| Refusal::crashed())??;
            Ok(Value::Null)
        }
        WindowOp::KeptInCopies => {
            only_in_a_copy(&app)?;
            at_the_store(app, |app| Ok(json!(app.copies.kept(&app.store)))).await
        }
        WindowOp::ShowKeptCopies => {
            only_in_a_copy(&app)?;
            let turn = app.busy.with("show kept copies")?;
            let folder = |app: &App| app.copies.folder_to_show();
            ask(&app, window, turn, folder, |desk, folder| {
                desk.show_in_finder(&folder).map(|()| Value::Null)
            })
            .await
        }
        WindowOp::AskToGoBack => {
            only_in_a_copy(&app)?;
            let CopyKind::Backup { of } = window.copy else {
                return Err(not_a_copy());
            };
            let turn = app.busy.with("ask to go back")?;
            ask(&app, window, turn, nothing_first, move |desk, ()| {
                desk.new_window(&format!("{GO_BACK_PAGE}{of}"))
                    .map(|()| Value::Null)
            })
            .await
        }
        WindowOp::Backups => at_the_store(app, |app| value_of(backups::view(app))).await,
        WindowOp::LookAtFolder { folder } => {
            at_the_store(app, move |app| value_of(Ok(backups::look_at(app, &folder)))).await
        }
        WindowOp::ShowBackups => {
            let turn = app.busy.with("show backups")?;
            let folder = |app: &App| Ok(app.store.dir().join("backups"));
            ask(&app, window, turn, folder, |desk, folder| {
                desk.show_in_finder(&folder).map(|()| Value::Null)
            })
            .await
        }
        WindowOp::ShowFromBefore { name } => {
            let turn = app.busy.with("show from before")?;
            let folder = move |app: &App| backups::from_before(app, &name);
            ask(&app, window, turn, folder, |desk, folder| {
                desk.show_in_finder(&folder).map(|()| Value::Null)
            })
            .await
        }
        WindowOp::TakeAwayLeftover => {
            at_the_store(app, |app| {
                let stay = app.store.take_away_what_going_back_left()?;
                app.live.name(Part::Backups);
                Ok(json!(stay.len()))
            })
            .await
        }
        WindowOp::BeforeGoingBack { backup } => {
            at_the_store(app, move |app| {
                value_of(backups::before_going_back(app, &backup))
            })
            .await
        }
        WindowOp::GoBack { backup } => {
            // A large backup takes a while to copy.
            takes_its_time(link);
            let turn = app.busy.with("go back")?;
            let desk = Arc::clone(&window.desk);
            let gone = task::spawn_blocking(move || {
                let gone = backups::go_back(&app, &desk, &backup);
                drop(turn);
                gone
            });
            gone.await.map_err(|_| Refusal::crashed())??;
            Ok(Value::Null)
        }
        WindowOp::CloseCopy => {
            if app.is_practice() {
                let port = app.here.port;
                let desk = window.desk.clone();
                blocking(move || desk.before_closing_practice(port))
                    .await?
                    .map_err(Refusal::invalid)?;
            } else {
                only_in_a_copy(&app)?;
            }
            let (desk, port) = (Arc::clone(&window.desk), app.here.port);
            // Nobody waits for it: this server ends with its window, and whoever asked gets
            // the answer first.
            task::spawn_blocking(move || desk.close_copy(port));
            Ok(Value::Null)
        }
        WindowOp::MacShows => {
            let turn = app.busy.soon_with("look at notices").await?;
            ask(&app, window, turn, nothing_first, |desk, ()| {
                desk.mac_shows().map(|says| json!(says))
            })
            .await
        }
        WindowOp::AskForNotices => {
            takes_its_time(link);
            let turn = app.busy.with_dialog("ask for notices")?;
            ask(&app, window, turn, nothing_first, |desk, ()| {
                desk.ask_for_notices().map(|says| json!(says))
            })
            .await
        }
        WindowOp::OpenNoticeSettings => {
            let turn = app.busy.with("open notice settings")?;
            ask(&app, window, turn, nothing_first, |desk, ()| {
                desk.open_notice_settings().map(|()| Value::Null)
            })
            .await
        }
        WindowOp::Tabs { window: id } => {
            let tabs = window.tabs.clone();
            at_the_store(app, move |app| Ok(tabs.get(&app.store, id))).await
        }
        WindowOp::KeepTabs { window: id, layout } => {
            let tabs = window.tabs.clone();
            at_the_store(app, move |app| {
                tabs.keep(&app.store, id, Some(layout))?;
                Ok(Value::Null)
            }).await
        }
        WindowOp::KeepLately { address } => {
            at_the_store(app, move |app| {
                app.lately.keep(&app.store, &address)?;
                app.live.name(Part::Lately);
                Ok(Value::Null)
            })
            .await
        }
        WindowOp::CodeDrafts { id, after } => {
            if app.is_only_looked_at() {
                return Err(Refusal::forbidden("Open the Code tab in your current copy."));
            }
            at_the_store(app, move |app| value(app.store.code_drafts(&id, after))).await
        }
        WindowOp::CodeDraft { id, key, seen, draft } => {
            at_the_store(app, move |app| {
                if let Some(draft) = &draft {
                    app.store.code_root(&id, &draft.folder)?;
                }
                value(app.store.code_draft(&ctx, &id, key, seen, draft.as_ref(), None))
            })
            .await
        }
        WindowOp::CodeOpen { id, folder, path, edit, older } => {
            blocking(move || {
                app.in_place()?;
                let work = crate::code::save::Work { app: &app, id: &id, n: &folder, path: &path };
                if let Some(older) = older {
                    let root = crate::code::folder(&app, &id, &folder)?;
                    let stamp = crate::code::save::stamp(&app, &root, &path)?;
                    let (version_count, versions) = app.store.code_versions(&id, &folder, &path, &stamp, Some(older))?;
                    return Ok(json!(nonlinear_wire::CodeBuffer { stamp, versions, version_count, ..Default::default() }));
                }
                work.buffer(edit.as_ref(), None).map(|(buffer, _)| json!(buffer))
            })
            .await?
        }
        WindowOp::CodeSave { id, folder, path, edit } => {
            let turn = app.busy.with("code save")?;
            let check = Arc::clone(&app);
            let (issue, n, shown, by) = (id.clone(), folder.clone(), path.clone(), ctx.clone());
            let (target, edit, turn) = match blocking(move || {
                check.in_place()?;
                let work = crate::code::save::Work { app: &check, id: &issue, n: &n, path: &shown };
                let (buffer, target) = work.save(&edit, &by)?;
                Ok::<_, Refusal>(match target {
                    Some(target) => Err((target, edit, turn)),
                    None => Ok(json!(buffer)),
                })
            }).await?? {
                Ok(answer) => return Ok(answer),
                Err(question) => question,
            };
            confirm_save(&app, window, link, target).await?;
            blocking(move || {
                let _turn = turn;
                app.in_place()?;
                let work = crate::code::save::Work { app: &app, id: &id, n: &folder, path: &path };
                let (buffer, question) = work.save(&edit, &ctx)?;
                if question.is_some() {
                    return Err(Refusal::invalid("The work folder changed. Check the file before saving again."));
                }
                Ok(json!(buffer))
            })
            .await?
        }
        WindowOp::CodeRuns { id, folder } => {
            blocking(move || {
                app.in_place()?;
                crate::code::runs::look(&app, &id, &folder).map(|runs| json!(runs))
            })
            .await?
        }
        WindowOp::CodeRunText { run } => Ok(json!(crate::code::runs::text(&app, run)?)),
        WindowOp::CodeRunPane { id, folder, kind, write } => {
            takes_its_time(link);
            let turn = app.busy.with_dialog("run pane")?;
            blocking(move || {
                let _turn = turn;
                app.in_place()?;
                crate::code::runs::pane(&app, &id, &folder, kind, write).map(|()| Value::Null)
            })
            .await?
        }
        WindowOp::CodeRunStop { run } => {
            crate::code::runs::stop(&app, run)?;
            Ok(Value::Null)
        }
        WindowOp::CodeRunLast { run } => Ok(json!(crate::code::runs::last(&app, run)?)),
        WindowOp::CodeRunSend { id, run, shown, say } => {
            at_the_store(app, move |app| {
                Ok(json!(crate::code::runs::send(app, &ctx, &id, run, shown, &say)?))
            })
            .await
        }
        WindowOp::CodeFind { id, folder, query, next, offset } => {
            blocking(move || {
                app.in_place()?;
                app.find_code.part(&app, id, folder, query, next, offset)
            })
            .await?
        }
        WindowOp::Lately => {
            let copy = window.copy;
            at_the_store(app, move |app| value(app.lately.list(&app.store, copy))).await
        }
        WindowOp::Tools => {
            let ask = Arc::clone(&app);
            let look = blocking(move || {
                ask.in_place()?;
                let _folders = ask.asked.using_folder();
                value(crate::inventory::inventory(&ask.store, ask.settings.places.as_ref()))
            });
            tokio::select! {
                answer = look => answer?,
                () = app.live.over() => Err(CoreError::Stopping.into()),
            }
        }
        WindowOp::SetChatContext { key, from, to } => {
            takes_its_time(link);
            let link = link.cloned();
            blocking(move || {
                app.in_place()?;
                if !app.store.has_answered(&ctx)? && let Some(question) = app.store.permission_question(&key, &from, &to)? {
                    crate::chats::runner::confirm_permissions(&app, question, key == nonlinear_core::permissions::APPLY)?;
                    still_waiting(&app, link.as_ref())?;
                }
                app.in_place()?;
                value(app.store.set_chat_context(&ctx, &key, &from, &to))
            }).await?
        }
        WindowOp::SameTool { pair, same } => {
            at_the_store(app, move |app| value(app.store.same_tool(&ctx, &pair, same))).await
        }
    }
}

/// Refuses what only the window of a backup can ask for.
fn only_in_a_copy(app: &App) -> Result<(), Refusal> {
    if app.is_only_looked_at() {
        return Ok(());
    }
    Err(not_a_copy())
}

fn not_a_copy() -> Refusal {
    Refusal::invalid("This action requires a backup preview window. Nothing changed.")
}

fn value_of<T: serde::Serialize>(result: Result<T, Refusal>) -> Result<Value, Refusal> {
    Ok(serde_json::to_value(result?).map_err(CoreError::from)?)
}

/// Where the AI programs and their settings are, for whoever changes something there.
fn places(app: &App) -> Result<&Places, Refusal> {
    let places = app.settings.places.as_ref();
    places.ok_or_else(|| Refusal::invalid(accounts::NOT_HERE))
}

/// The data folder, if the `non` that hooks run doesn't find it by itself. The one that
/// comes with the app goes to the everyday folder.
fn data(app: &App) -> Result<Option<String>, Refusal> {
    let window = app.settings.window.as_ref();
    if window.is_some_and(|window| window.copy == CopyKind::Everyday) {
        return Ok(None);
    }
    let folder = app.store.dir().to_str().map(str::to_owned);
    let folder = folder.filter(|folder| is_readable_line(folder));
    folder.map(Some).ok_or_else(|| {
        Refusal::invalid(
            "The data folder path contains characters that can't be used in a command. Choose \
             another folder.",
        )
    })
}

/// Does something with the store, as one of the calls that are worked on.
async fn at_the_store<T: Send + 'static>(
    app: Arc<App>,
    work: impl FnOnce(&Arc<App>) -> Result<T, Refusal> + Send + 'static,
) -> Result<T, Refusal> {
    let place = Arc::clone(&app.at_once).acquire_owned().await.ok();
    blocking(move || {
        app.in_place()?;
        let answer = work(&app);
        drop(place);
        answer
    })
    .await?
}

async fn confirm_save(
    app: &Arc<App>,
    window: &Window,
    link: Option<&Link>,
    target: crate::code::save::Target,
) -> Result<(), Refusal> {
    let name = target
        .0
        .to_str()
        .filter(|name| is_readable_line(name))
        .ok_or_else(|| Refusal::invalid("Check the file name before saving."))?;
    takes_its_time(link);
    let dialog = app.busy.with_dialog("confirm code save")?;
    let words = format!(
        "This file can change what runs on this Mac. Allow saves until you quit Nonlinear?\n{name}"
    );
    let yes = ask(
        app,
        window,
        dialog,
        move |_| Ok(words),
        |desk, words| Ok(json!(desk.yes(&words, "Save file"))),
    )
    .await?
        == true;
    app.code_answers
        .lock()
        .map_err(|_| Refusal::crashed())?
        .insert(target, yes);
    if !yes {
        return Err(crate::code::save::declined());
    }
    Ok(())
}

/// The owner may take as long as they like, and the connection stays for that.
pub(crate) fn takes_its_time(link: Option<&Link>) {
    if let Some(link) = link {
        link.takes_its_time();
    }
}

// The call runs on after a disconnected window, including while the Mac
// waits for the owner. A late yes cannot authorize a change in that case.
pub(crate) fn still_waiting(app: &App, link: Option<&Link>) -> Result<(), Refusal> {
    if app.live.is_over() {
        return Err(CoreError::Stopping.into());
    }
    if link.is_some_and(Link::disconnected) {
        return Err(Refusal::cut_off());
    }
    Ok(())
}

pub(crate) async fn ask_pause(
    app: &Arc<App>,
    window: &Window,
    link: Option<&Link>,
    request_id: uuid::Uuid,
    what: nonlinear_wire::PauseWhat,
    until: Option<i64>,
    resume: bool,
) -> Result<Value, Refusal> {
    takes_its_time(link);
    let ctx = Ctx {
        actor: Actor::Owner,
        session: None,
        request_id: Some(request_id),
    };
    // Keep the turn until the reply is saved, so a retry cannot open a second dialog.
    let turn = Arc::new(app.busy.with_dialog("change new claims")?);
    let (by, asked) = (ctx.clone(), what.clone());
    let target = at_the_store(Arc::clone(app), move |app| {
        if app.store.has_answered(&by)? {
            return Ok(None);
        }
        Ok(Some(app.store.pause_target(&asked, until)?))
    })
    .await?;
    let mut confirmed = None;
    if let Some((key, name)) = target {
        if !is_readable_line(&name) {
            return Err(Refusal::invalid("Choose the agent in Crew."));
        }
        let button = if resume { "Resume" } else { "Pause" };
        let end = if resume {
            String::new()
        } else {
            until.map_or_else(
                || " until you resume".into(),
                |at| format!(" until {}", nonlinear_wire::Times::here().at(at)),
            )
        };
        let words =
            format!("A command asked to change new claims. {button} new claims for {name}{end}?");
        let yes = ask(
            app,
            window,
            Arc::clone(&turn),
            nothing_first,
            move |desk, ()| Ok(json!(desk.yes(&words, button))),
        )
        .await?;
        if yes == json!(true) {
            confirmed = Some((key, name));
        }
    }
    at_the_store(Arc::clone(app), move |app| {
        let answer = app
            .store
            .answer_pause(&ctx, &what, until, resume, confirmed)?;
        drop(turn);
        answer
            .map(|events| json!(events))
            .ok_or_else(|| Refusal::forbidden("The change wasn’t confirmed. Nothing changed."))
    })
    .await
}

fn nothing_first(_: &App) -> Result<(), Refusal> {
    Ok(())
}

/// Asks the Mac for something, once `first` has what is needed for that. This takes no place
/// among the calls that are worked on, and whatever hangs holds nothing of the server's: not
/// the data folder, and not the end.
async fn ask<T: Send + 'static, R: Send + 'static>(
    app: &Arc<App>,
    window: &Window,
    turn: impl Into<Arc<AtIt>>,
    first: impl FnOnce(&App) -> Result<T, Refusal> + Send + 'static,
    then: impl FnOnce(&dyn Desk, T) -> Result<R, String> + Send + 'static,
) -> Result<R, Refusal> {
    let known = {
        let app = Arc::clone(app);
        blocking(move || {
            app.in_place()?;
            first(&app)
        })
        .await??
    };
    let turn = turn.into();
    let desk = Arc::clone(&window.desk);
    let asked = task::spawn_blocking(move || {
        let answer = then(&*desk, known);
        // Not before it is done, whether or not anybody still waits for it.
        drop(turn);
        answer
    });
    tokio::select! {
        answer = asked => match answer {
            Ok(Ok(answer)) => Ok(answer),
            // In words of the app's, which may name a file. So the log doesn't get them.
            Ok(Err(why)) => Err(Refusal::new(StatusCode::BAD_GATEWAY, why)),
            Err(_) => Err(Refusal::crashed()),
        },
        () = app.live.over() => Err(CoreError::Stopping.into()),
    }
}

/// The address on the web that the Mac may open for this one. Everything else is refused: the
/// Mac opens other addresses with other programs, and some of those do what the address says.
pub(crate) fn may_leave(url: &str) -> Result<String, Refusal> {
    if url.len() > ADDRESS {
        return Err(Refusal::invalid(format!(
            "That address is too long, so nothing was opened. Nonlinear opens addresses of up to \
             {ADDRESS} characters. Copy it, and open it in your browser yourself."
        )));
    }
    // A browser gives an address in plain ASCII, without spaces. Anything else could be read
    // differently by whoever gets it next. It leaves two signs as they are behind the first
    // "?" or "#", and there they can be written in the way that is read the same everywhere.
    let (before, behind) = url.split_at(url.find(['?', '#']).unwrap_or(url.len()));
    let url = before.to_owned() + &behind.replace('\\', "%5C").replace('`', "%60");
    let plain = url
        .bytes()
        .all(|b| b.is_ascii_graphic() && !matches!(b, b'"' | b'\\' | b'<' | b'>' | b'`'));
    let read: Option<Uri> = plain.then(|| url.parse().ok()).flatten();
    let fine = read.is_some_and(|url| {
        let web = matches!(url.scheme_str(), Some("http" | "https"));
        // A name before the host is there to look like another host.
        let host = url
            .authority()
            .is_some_and(|at| !at.host().is_empty() && !at.as_str().contains('@'));
        web && host
    });
    if fine {
        return Ok(url);
    }
    Err(Refusal::invalid(
        "Nonlinear opens only addresses on the web, which begin with http:// or https://. This \
         one is something else, so nothing was opened.",
    ))
}

/// Refuses whatever isn't an address in our own page.
fn is_ours(address: &str) -> Result<(), Refusal> {
    let path = address.split(['?', '#']).next().unwrap_or_default();
    let plain = address.len() <= ADDRESS && address.bytes().all(|b| b.is_ascii_graphic());
    if plain && !address.contains('\\') && Address::of(path, true) == Address::Page {
        return Ok(());
    }
    Err(Refusal::invalid(
        "New windows can only show Nonlinear pages, such as \"/issues/ABC-12\". No window opened.",
    ))
}

fn value<T: serde::Serialize>(result: Result<T, CoreError>) -> Result<Value, Refusal> {
    let value = serde_json::to_value(result?).map_err(CoreError::from)?;
    Ok(value)
}

#[cfg(test)]
#[path = "window_tests.rs"]
mod window_tests;
