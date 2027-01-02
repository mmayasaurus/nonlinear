//! Only the window asks for a row. The Mac collects the key itself.
pub(crate) mod companies;
pub(crate) mod count;
pub(crate) mod hosts;
pub(crate) mod http;
mod models;
pub(crate) use models::public_prices;

use crate::{App, AskFor, NotTyped, Secret, refusal::Refusal};
use companies::{ALL, Check, company};
use http::{Service, WRONG};
use nonlinear_core::{CoreError, Ctx, Store, company_keys::CompanyKey};
use nonlinear_wire::{
    ChatPlace, ChatSetting, ChatStep, CopyKind, KeyLimit, KeyState, ModelView, Part, WindowOp,
};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, PoisonError, Weak};
const MISSING: &str = "The key isn't available. Open Settings and enter it again.";
const FIRST: &str = "Saved. The first answer will show whether this key works.";

pub(crate) fn offered(store: &Store) -> Result<Vec<ModelView>, CoreError> {
    let mut all = Vec::new();
    for (id, name, settings) in store.key_picks()? {
        let Ok(row) = company(&settings) else {
            continue;
        };
        let mut can = Vec::new();
        if row.chat(&settings).0 == crate::talk::forms::Form::Messages {
            can.push(crate::talk::forms::longest_answer());
        }
        if !row.levels.is_empty() {
            let steps = std::iter::once(ChatStep {
                value: "default".into(),
                label: "Default".into(),
            })
            .chain(row.levels.iter().map(|s| {
                ChatStep {
                    value: (*s).into(),
                    label: match *s {
                        "low" => "Low",
                        "medium" => "Medium",
                        "high" => "High",
                        "max" => "Maximum",
                        other => other,
                    }
                    .into(),
                }
            }))
            .collect();
            can.push(ChatSetting::Steps {
                name: "effort".into(),
                label: "Effort".into(),
                steps,
                usual: "default".into(),
            });
        }
        all.push(ModelView {
            can_work: None,
            id: 0,
            place: ChatPlace::Key { id },
            name,
            can,
            usual: Default::default(),
            note: Some(settings.name),
        });
    }
    Ok(all)
}

fn seen_key(app: &App, id: i64, seen: i64) -> Result<CompanyKey, Refusal> {
    let key = app.store.company_key(id)?;
    if key.row.changed_at != seen || key.row.state == KeyState::Removed {
        return Err(Refusal::invalid(
            "These settings changed. Review them and try again.",
        ));
    }
    Ok(key)
}

fn keyless(key: &CompanyKey) -> bool {
    key.row
        .settings
        .service
        .as_ref()
        .is_some_and(|s| !s.needs_key)
}

pub(crate) fn service(app: &App, key: &CompanyKey) -> Result<Service, String> {
    if key.row.state != KeyState::Saved {
        return Err(MISSING.into());
    }
    let saved = app
        .safe
        .get(&key.item)
        .map_err(|e| e.to_string())?
        .ok_or(MISSING)?;
    Service::new(app, &key.row.settings, (!keyless(key)).then_some(saved)).map_err(String::from)
}

enum CheckedKey {
    Accepted(Option<i64>),
    Rejected(&'static str),
}

fn check(port: u16, service: &Service) -> Result<CheckedKey, Refusal> {
    let test = service.row.check;
    let path = match test {
        Check::None => return Ok(CheckedKey::Accepted(None)),
        Check::List => service
            .row
            .list
            .ok_or_else(|| Refusal::invalid(http::BROKEN))?,
        Check::Rights(path) | Check::Balance(path, _) | Check::Dollars(path) => path,
    };
    let agent = http::agent(port);
    let mut reply = service
        .request(&agent, path, None, false)
        .map_err(Refusal::invalid)?;
    let status = reply.status().as_u16();
    let invalid = status == 400
        && (matches!(test, Check::Rights(_))
            || (service.auth == companies::Auth::NativeList
                && http::read_json(&mut reply).is_ok_and(|v| {
                    v["error"]["details"].as_array().is_some_and(|details| {
                        details.iter().any(|d| d["reason"] == "API_KEY_INVALID")
                    })
                })));
    if status == 401 || invalid {
        return Ok(CheckedKey::Rejected(WRONG));
    }
    if status == 403 && matches!(test, Check::List) {
        return Ok(CheckedKey::Accepted(None));
    }
    if !reply.status().is_success() {
        return Err(Refusal::invalid(http::refused(status)));
    }
    if matches!(test, Check::List) {
        return Ok(CheckedKey::Accepted(None));
    }
    let value = http::read_json(&mut reply).map_err(Refusal::invalid)?;
    let balance = match test {
        Check::Rights(_) if value["team_blocked"] == true || value["api_key_blocked"] == true => {
            return Ok(CheckedKey::Rejected(
                "Access is blocked. Check your account with the service.",
            ));
        }
        Check::Balance(_, field) => value["data"][field].as_f64(),
        Check::Dollars(_) => value["balance_infos"]
            .as_array()
            .and_then(|list| list.iter().find(|e| e["currency"] == "USD"))
            .and_then(|d| d["total_balance"].as_str()?.parse::<f64>().ok()),
        _ => None,
    };
    Ok(CheckedKey::Accepted(
        balance
            .filter(|n| n.is_finite() && n.abs() <= 9e9)
            .map(|n| (n * 1e6).round() as i64),
    ))
}

/// When each key was last asked for its balance, also if nothing came of it. In elapsed
/// milliseconds, which no change of the clock moves.
#[derive(Default)]
pub(crate) struct Asked(Mutex<BTreeMap<i64, i64>>);

/// After an answer, so that a notice about the money that is left has something to go by.
/// Most companies don't report it. Nobody waits for this, and the app can end meanwhile.
pub(crate) fn balance_again(app: &Weak<App>, id: i64) {
    const OFTEN_ENOUGH: i64 = 10 * 60_000;
    let (port, seen, asked, service) = {
        let Some(app) = app.upgrade() else { return };
        let Ok(key) = app.store.company_key(id) else {
            return;
        };
        let reports = company(&key.row.settings)
            .is_ok_and(|row| matches!(row.check, Check::Balance(..) | Check::Dollars(_)));
        let recent = key
            .row
            .left_there
            .is_some_and(|(_, at)| (0..OFTEN_ENOUGH).contains(&(app.store.now() - at)));
        if !reports || recent || app.store.work_stopped() {
            return;
        }
        let Ok(service) = service(&app, &key) else {
            return;
        };
        let now = app.store.elapsed().1;
        {
            let mut all = app
                .balances
                .0
                .lock()
                .unwrap_or_else(PoisonError::into_inner);
            if all.get(&id).is_some_and(|at| now - at < OFTEN_ENOUGH) {
                return;
            }
            all.insert(id, now);
        }
        (app.here.port, key.row.changed_at, app.store.now(), service)
    };
    if let Ok(CheckedKey::Accepted(Some(left))) = check(port, &service)
        && let Some(app) = app.upgrade()
        && matches!(
            app.store.company_key_balance(id, seen, asked, left),
            Ok(true)
        )
    {
        // Whoever shows a key goes by the chats.
        app.live.name(Part::Chats);
        app.live.name(Part::Usage);
        app.talks
            .reconsider_limit(&app, nonlinear_wire::ChatPlace::Key { id });
    }
}

fn amount(limit: KeyLimit) -> String {
    match limit {
        KeyLimit::No => "No limit".into(),
        KeyLimit::Cents(c) if c % 100 == 0 => format!("${}", c / 100),
        KeyLimit::Cents(c) => format!("${}.{:02}", c / 100, c % 100),
    }
}

fn key_label(row: &nonlinear_wire::KeyRow) -> String {
    match &row.ends_in {
        Some(end) => format!("{} · Ends in {end}", row.settings.name),
        None => row.settings.name.clone(),
    }
}

fn larger(old: KeyLimit, new: KeyLimit) -> bool {
    matches!((old, new), (KeyLimit::Cents(_), KeyLimit::No))
        || matches!((old,new),(KeyLimit::Cents(a),KeyLimit::Cents(b)) if b>a)
}

pub(crate) fn answer(app: &Arc<App>, ctx: &Ctx, op: WindowOp) -> Result<Value, Refusal> {
    let window = app
        .settings
        .window
        .as_ref()
        .filter(|w| {
            matches!(w.copy, CopyKind::Everyday | CopyKind::Test)
                || (matches!(w.copy, CopyKind::Backup { .. })
                    && matches!(
                        op,
                        WindowOp::CompanyKeys | WindowOp::KeyModels { refresh: false, .. }
                    ))
        })
        .ok_or_else(|| Refusal::forbidden("Manage keys in your everyday window."))?;
    let store = &app.store;
    match op {
        WindowOp::CompanyKeys => {
            let mut all = store.company_keys()?;
            all.companies = ALL.iter().map(|c| c.view()).collect();
            return Ok(json!(all));
        }
        WindowOp::KeyModels { id, refresh } => return models::list(app, id, refresh),
        WindowOp::PickKeyModel { id, ref name } => {
            let name = store.pick_key_model(ctx, id, name)?;
            return Ok(json!(app.talks.picked(app, id, &name)?));
        }
        _ => {}
    }
    let _turn = app.busy.with_dialog("company keys")?;
    let desk = &window.desk;
    let cancelled = || Refusal::invalid("No settings changed.");
    let answer = match op {
        WindowOp::SaveCompanyKey { id, settings, seen } => {
            let row = company(&settings).map_err(Refusal::invalid)?;
            if let Some(s) = &settings.service {
                http::validate(&s.address).map_err(Refusal::invalid)?;
            }
            let old = match (id, seen) {
                (Some(id), Some(seen)) => Some(seen_key(app, id, seen)?.row),
                (None, None) => None,
                _ => return Err(Refusal::invalid("Review the key settings and try again.")),
            };
            let limits = settings.limits;
            let changes_access = old.as_ref().is_some_and(|old| {
                let was = old.settings.limits;
                larger(was.day, limits.day)
                    || larger(was.month, limits.month)
                    || was.month_day != limits.month_day
                    || old.settings.hosts != settings.hosts
                    || old.settings.service != settings.service
            });
            let no_key = settings.service.as_ref().is_some_and(|s| !s.needs_key);
            if changes_access || no_key {
                let destination = settings
                    .service
                    .as_ref()
                    .map_or(row.name, |s| s.address.as_str());
                let mut keep = "Cancel".to_owned();
                let mut use_it = "Save settings";
                let mut words = format!("Use these settings for {destination}?");
                if let Some(previous) = &old {
                    let was = previous.settings.limits;
                    let spent = previous.spent as f64 / 1_000_000.0;
                    words.push_str(&format!(
                        "\n{}\nNow: {} per day, {} per month\n${spent:.2} spent this month",
                        key_label(previous),
                        amount(was.day),
                        amount(was.month)
                    ));
                    let day = larger(was.day, limits.day);
                    let month = larger(was.month, limits.month);
                    if day || month {
                        use_it = if day && limits.day == KeyLimit::No
                            || month && limits.month == KeyLimit::No
                        {
                            "Use no limit"
                        } else {
                            "Raise limit"
                        };
                        if day != month {
                            keep =
                                format!("Keep {}", amount(if day { was.day } else { was.month }));
                        }
                    }
                }
                words.push_str(&format!(
                    "\nAfter: {} per day, {} per month\nMonthly reset day: {}",
                    amount(limits.day),
                    amount(limits.month),
                    limits.month_day
                ));
                if !desk.confirm(&words, &keep, use_it) {
                    return Err(cancelled());
                }
            }
            app.in_place()?;
            let id = store.save_company_key(ctx, id, &settings, seen)?;
            if no_key {
                let key = store.company_key(id)?;
                // A removable grant for a service with no password. Restoring a database
                // alone must never bring that permission back.
                app.safe
                    .put(&key.item, &Secret::new(vec![1]))
                    .map_err(crate::linear_key::keychain)?;
                store.company_key_state(
                    &Ctx {
                        request_id: None,
                        ..ctx.clone()
                    },
                    id,
                    key.row.changed_at,
                    false,
                    None,
                    None,
                )?;
            }
            app.talks
                .reconsider_limit(app, nonlinear_wire::ChatPlace::Key { id });
            json!(id)
        }
        WindowOp::AskCompanyKey { id, seen } => {
            let key = seen_key(app, id, seen)?;
            if keyless(&key) {
                return Err(Refusal::invalid("This service doesn't need a key."));
            }
            let settings = &key.row.settings;
            let row = company(settings).map_err(Refusal::invalid)?;
            let destination = settings
                .service
                .as_ref()
                .map_or(row.host, |s| s.address.as_str());
            // A previous attempt may have saved the item just before the app stopped.
            let mut saved = if key.row.state == KeyState::Waiting {
                app.safe
                    .get(&key.item)
                    .map_err(crate::linear_key::keychain)?
            } else {
                None
            };
            let (service, balance, ending) = loop {
                let recovering = saved.is_some();
                let secret = if let Some(secret) = saved.take() {
                    secret
                } else {
                    let typed = desk
                        .ask_secret(&AskFor {
                            title: format!("Enter the key for {}", row.name),
                            why: format!(
                                "{}\nSend this key only to {destination}.\nDay: {}\nMonth: {}",
                                settings.name,
                                amount(settings.limits.day),
                                amount(settings.limits.month)
                            ),
                            below:
                                "Your key stays in Keychain. Chats using this key can cost money."
                                    .into(),
                            button: "Save key",
                        })
                        .and_then(Secret::trimmed);
                    match typed {
                        Ok(s) if s.open().iter().all(u8::is_ascii_graphic) => s,
                        Err(NotTyped::Cancelled) => return Ok(Value::Null),
                        Err(NotTyped::NotShown(why)) => return Err(Refusal::invalid(why)),
                        Err(NotTyped::Empty) => {
                            return Err(Refusal::invalid(
                                "Nothing was entered. Paste the whole key and try again.",
                            ));
                        }
                        _ => {
                            return Err(Refusal::invalid(
                                "Paste the entire key without spaces or line breaks.",
                            ));
                        }
                    }
                };
                // Only record a suffix while the owner is entering a new key.
                let bytes = secret.open();
                let ending = (!recovering && bytes.len() > 4)
                    .then(|| String::from_utf8_lossy(&bytes[bytes.len() - 4..]).into_owned());
                let service =
                    Service::new(app, settings, Some(secret)).map_err(Refusal::invalid)?;
                match check(app.here.port, &service)? {
                    CheckedKey::Accepted(balance) => break (service, balance, ending),
                    CheckedKey::Rejected(why) if !recovering => return Err(Refusal::invalid(why)),
                    CheckedKey::Rejected(_) => {
                        // Only a definite rejection invalidates an interrupted save.
                        app.in_place()?;
                        store.takes_changes()?;
                        app.safe
                            .take_away(&key.item)
                            .map_err(crate::linear_key::keychain)?;
                    }
                }
            };
            app.in_place()?;
            store.takes_changes()?;
            if app.live.is_over() {
                return Err(CoreError::Stopping.into());
            }
            app.safe
                .put(
                    &key.item,
                    service
                        .key
                        .as_ref()
                        .ok_or_else(|| Refusal::invalid(MISSING))?,
                )
                .map_err(crate::linear_key::keychain)?;
            store.company_key_state(ctx, id, seen, false, balance, ending.as_deref())?;
            app.talks
                .reconsider_limit(app, nonlinear_wire::ChatPlace::Key { id });
            json!(FIRST)
        }
        WindowOp::ForgetCompanyKey { id, seen } => {
            let key = seen_key(app, id, seen)?;
            let what = if keyless(&key) { "service" } else { "key" };
            if !desk.yes(&format!("Remove this {what} from Nonlinear?\n{}\nActive requests will stop. Spending history will stay.", key_label(&key.row)), if keyless(&key) { "Remove service" } else { "Remove key" }) {
                return Err(Refusal::invalid("Nothing was removed."));
            }
            app.in_place()?;
            store.takes_changes()?;
            // Remove access first. Even a crash before the commit leaves no usable key.
            app.key_turns.stop(id);
            app.safe
                .take_away(&key.item)
                .map_err(crate::linear_key::keychain)?;
            store.company_key_state(ctx, id, seen, true, None, None)?;
            // A turn may have read the item while the Mac was removing it.
            app.key_turns.stop(id);
            Value::Null
        }
        WindowOp::AllKeysLimit { month, seen } => {
            let all = store.company_keys()?;
            if larger(all.month, month) {
                let now = amount(all.month);
                let spent = all.spent as f64 / 1_000_000.0;
                if !desk.confirm(
                    &format!("Change the monthly spending limit for all keys?\nNow: {now} · ${spent:.2} spent this month\nAfter: {}", amount(month)),
                    &format!("Keep {now}"),
                    if month == KeyLimit::No { "Use no limit" } else { "Raise limit" },
                ) {
                    return Err(cancelled());
                }
                app.in_place()?;
            }
            store.limit_all_keys(ctx, month, seen)?;
            Value::Null
        }
        _ => unreachable!(),
    };
    app.talks.look_again();
    Ok(answer)
}

pub(crate) fn price(
    settings: &nonlinear_wire::KeySettings,
    name: &str,
) -> Option<nonlinear_wire::ModelPrice> {
    if let Some(other) = &settings.service {
        return other.price;
    }
    let row = company(settings).ok()?;
    if row.auth == companies::Auth::Versioned {
        return nonlinear_core::message_price(name);
    }
    Some(row.price(name, 0)?.rate)
}
