//! The picker and the chat ask the same program in the same account folder.
use std::path::Path;
use std::process::Command;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use nonlinear_core::{Account, ChatToRun, is_a_models_name};
use nonlinear_wire::{ChatEngine, ChatPlace, ChatSetting, ChatStep, ModelView, SignedIn, Tuning};

use super::{Heard, Said, Talk, TalkError, TalkWith, claude, codex};
use crate::{Places, programs};

/// Only the app supplies real places. A test supplies a home of its own.
pub fn on_accounts(places: &Places) -> Arc<dyn TalkWith> {
    Arc::new(Programs {
        places: places.clone(),
        codex: Arc::default(),
    })
}

struct Programs {
    places: Places,
    codex: Arc<codex::Servers>,
}

impl std::fmt::Debug for Programs {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("AI programs")
    }
}

impl TalkWith for Programs {
    fn models(&self, account: &Account, stop: &AtomicBool) -> Result<Vec<ModelView>, TalkError> {
        if stop.load(Ordering::Relaxed) {
            return Err(TalkError::Failed);
        }
        let Some(engine) = account.program.facts().chat.filter(|_| !account.own_key) else {
            return Ok(vec![]);
        };
        match self.sign_in(account, stop) {
            Some(SignedIn::Plan) => (),
            Some(SignedIn::Unknown(_)) => return Err(TalkError::Failed),
            None | Some(SignedIn::No | SignedIn::PaidKey) => return Ok(vec![]),
        }
        match engine {
            ChatEngine::Codex => self.codex.models(&self.places, account, stop),
            ChatEngine::Claude => claude::models(&self.places, account, stop),
        }
    }

    fn sign_in(&self, account: &Account, stop: &AtomicBool) -> Option<SignedIn> {
        let path = self.places.find(account.program.facts().command)?;
        Some(programs::signed_in(&self.places, account, &path, stop))
    }

    fn start(
        &self,
        _: i64,
        folder: &Path,
        run: &ChatToRun,
        account: Option<&Account>,
        stop: &AtomicBool,
    ) -> Result<Box<dyn Talk>, TalkError> {
        let account = account
            .filter(|one| !one.own_key && place(one) == run.place)
            .ok_or(TalkError::SignIn)?;
        match account.program.facts().chat {
            Some(ChatEngine::Codex) => self.codex.start(&self.places, account, folder, run, stop),
            Some(ChatEngine::Claude) => claude::start(&self.places, account, folder, run, stop),
            None => Err(TalkError::NoProgram),
        }
    }

    fn start_work(
        &self,
        account: &Account,
        run: &ChatToRun,
        stop: &AtomicBool,
        work: Arc<crate::chats::runner::Work>,
    ) -> Result<Box<dyn Talk>, TalkError> {
        if account.own_key || place(account) != run.place {
            return Err(TalkError::SignIn);
        }
        match account.program {
            nonlinear_wire::AiProgram::Claude => {
                claude::start_work(&self.places, account, run, stop, work)
            }
            nonlinear_wire::AiProgram::Codex => {
                self.codex
                    .start_work(&self.places, account, run, stop, work)
            }
            _ => Err(TalkError::NoProgram),
        }
    }
}

fn place(account: &Account) -> ChatPlace {
    ChatPlace::Account {
        program: account.program,
        account: account.id,
    }
}

pub(super) fn command(
    places: &Places,
    account: &Account,
    args: &[&str],
) -> Result<Command, TalkError> {
    let path = places
        .find(account.program.facts().command)
        .filter(|p| p.is_absolute())
        .ok_or(TalkError::NoProgram)?;
    let folder = places.folder_of(account);
    if account.own_key
        || folder
            .as_ref()
            .is_some_and(|path| !programs::is_own_folder(path))
    {
        return Err(TalkError::SignIn);
    }
    Ok(programs::starts(
        places,
        &path,
        args,
        account.program,
        folder.as_deref(),
    ))
}

pub(super) fn model<'a>(
    account: &Account,
    name: &str,
    efforts: impl Iterator<Item = &'a str>,
    usual: Option<&str>,
) -> Option<ModelView> {
    if !is_a_models_name(name) {
        return None;
    }
    let steps: Vec<_> = efforts
        .filter(|s| !matches!(*s, "ultra" | "persistent") && is_a_models_name(s))
        .map(|s| ChatStep {
            value: s.into(),
            label: format!("{}{}", s[..1].to_ascii_uppercase(), &s[1..]),
        })
        .collect();
    let mut can = vec![];
    if let Some(first) = steps.first() {
        let usual = usual
            .filter(|s| steps.iter().any(|step| step.value == *s))
            .unwrap_or(&first.value);
        can.push(ChatSetting::Steps {
            name: "effort".into(),
            label: "Effort".into(),
            usual: usual.into(),
            steps,
        });
    }
    Some(ModelView {
        can_work: None,
        id: 0,
        name: name.into(),
        place: place(account),
        can,
        usual: Tuning::default(),
        note: None,
    })
}

pub(super) fn words(said: &Said, instructions: &str) -> Result<String, TalkError> {
    if !said.files.is_empty() {
        return Err(TalkError::Says(
            "This chat only accepts text. Paste the part you want to discuss.".into(),
        ));
    }
    Ok(if instructions.is_empty() {
        said.words.clone()
    } else {
        format!(
            "Instructions for this chat:\n{instructions}\n\n{}",
            said.words
        )
    })
}

pub(super) fn ended(error: TalkError) -> Heard {
    match error {
        TalkError::SignIn => Heard::SignedOut,
        TalkError::Says(why) => Heard::Problem(why),
        _ => Heard::Problem(crate::chats::FAILED.into()),
    }
}
