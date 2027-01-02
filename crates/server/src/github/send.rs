//! One question on the Mac, followed by individual GitHub mutations. There is no
//! transaction across GitHub and our database. Reserve each action before asking
//! gh, so a lost answer, another window or a restart can't post the words twice.
use super::{
    ACCESS, App, GitHub, INVALID, LIMIT, Ms, NotSent, Question, Refusal, SIGN_IN, blocking,
    details, lock, review, sleep,
};
use crate::gh::ReviewQuery;
use nonlinear_core::{Actor, Ctx, Store};
use nonlinear_wire::{PullReview, ReviewBatch, ReviewThread, is_readable_line};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::sync::Arc;
use std::time::Duration;
use uuid::Uuid;

use review::refresh;

const UNKNOWN: &str = "GitHub didn’t confirm whether this went through. Check the pull request on GitHub before trying again. This draft is still here. Nonlinear won’t resend this draft while its status is unknown.";

pub(crate) struct Pending {
    pull: i64,
    repo: String,
    github_id: i64,
    number: u32,
    review: PullReview,
    updated: Ms,
    actions: Vec<Action>,
    completed: Vec<Expected>,
    uncertain: Vec<String>,
    replies: std::collections::HashMap<String, ReplyBeforeResolve>,
}

struct ReplyBeforeResolve {
    choice: String,
    body: String,
    posted: Option<String>,
}

struct Action {
    label: String,
    mutation: Question,
    receipt: Receipt,
    expected: Expected,
}

#[derive(serde::Serialize)]
#[serde(tag = "kind", content = "thread", rename_all = "snake_case")]
enum Expected {
    Reply(String),
    Resolved(String),
    Comment,
}

impl Expected {
    fn accepted(&self, data: &Value) -> bool {
        let wrote = |post: &Value, state: &str| {
            post["viewerDidAuthor"] == true && post["state"] == state && post["id"].is_string()
        };
        match self {
            Self::Reply(_) => wrote(
                &data["addPullRequestReviewThreadReply"]["comment"],
                "SUBMITTED",
            ),
            Self::Comment => wrote(
                &data["addPullRequestReview"]["pullRequestReview"],
                "COMMENTED",
            ),
            Self::Resolved(id) => {
                let thread = &data["resolveReviewThread"]["thread"];
                thread["id"] == *id && thread["isResolved"] == true
            }
        }
    }
}

// The same request journal used by mac_once. No words or third-party data in it.
// Only a definite refusal permits a fresh attempt with identical words.
struct Receipt {
    key: [u8; 32],
    attempt: u64,
    matches: usize,
}

enum Attempt {
    New(Receipt),
    Done,
    Unconfirmed,
}

impl Receipt {
    // A partial send puts the reply draft away. Keep only a digest tying the
    // exact acknowledged reply to the resolution that was in the same batch.
    fn reply_for(review: &PullReview, thread: &str, choice: &str, id: &str, body: &str) -> Self {
        let identity = json!([
            "reply_before_resolve",
            review.viewer,
            review.id,
            thread,
            choice,
            id,
            body
        ]);
        Self {
            key: Sha256::digest(identity.to_string()).into(),
            attempt: 0,
            matches: 0,
        }
    }

    fn ctx(&self, stage: &str) -> Ctx {
        let digest = Sha256::new()
            .chain_update(self.key)
            .chain_update(self.attempt.to_be_bytes())
            .chain_update(stage)
            .finalize();
        let mut id = [0; 16];
        id.copy_from_slice(&digest[..16]);
        Ctx {
            actor: Actor::Owner,
            session: None,
            request_id: Some(Uuid::from_bytes(id)),
        }
    }

    fn note(&self, store: &Store, stage: &str) -> Result<(bool, usize), Refusal> {
        let mut first = false;
        let previously = store.write(&self.ctx(stage), "github_review", &(), |_| {
            first = true;
            Ok(self.matches)
        })?;
        Ok((first, previously))
    }

    fn pending(
        store: &Store,
        identity: Value,
        matches: usize,
        resolving: bool,
    ) -> Result<Attempt, Refusal> {
        let mut receipt = Self {
            key: Sha256::digest(identity.to_string()).into(),
            attempt: 0,
            matches,
        };
        loop {
            if store.has_answered(&receipt.ctx("refused"))? {
                receipt.attempt += 1;
                continue;
            }
            if !store.has_answered(&receipt.ctx("asked"))? {
                return Ok(Attempt::New(receipt));
            }
            if store.has_answered(&receipt.ctx("sent"))? {
                return Ok(Attempt::Done);
            }
            // The fresh snapshot shows an open thread. A new confirmation
            // can offer to resolve it, without posting any words a second time.
            if resolving {
                receipt.attempt += 1;
                continue;
            }
            if matches > 0
                && let Ok((false, before)) = receipt.note(store, "asked")
                && matches > before
            {
                receipt.note(store, "sent")?;
                return Ok(Attempt::Done);
            }
            return Ok(Attempt::Unconfirmed);
        }
    }
}

fn quoted(body: &str) -> Result<String, Refusal> {
    if body.trim().is_empty()
        || !body
            .split('\n')
            .all(|line| line.split('\t').all(is_readable_line))
    {
        return Err(Refusal::invalid(
            "Check your replies and review comment for empty text or hidden characters. Edit the text and try again.",
        ));
    }
    // A heading in the message cannot look like the next action.
    Ok(format!("│ {}", body.replace('\n', "\n│ ")))
}

fn location(thread: &ReviewThread) -> Result<String, Refusal> {
    if !is_readable_line(&thread.path) || !is_readable_line(&thread.id) {
        return Err(refresh());
    }
    let line = match (thread.from, thread.to) {
        (Some(a), Some(b)) if a != b => format!(", lines {a} to {b}"),
        (_, Some(b)) => format!(", line {b}"),
        _ => String::new(),
    };
    let when = if thread.outdated { " (outdated)" } else { "" };
    let resolved = if thread.resolved { " (resolved)" } else { "" };
    Ok(format!(
        "{}{line}{when}{resolved} · {}",
        thread.path, thread.id
    ))
}

fn changed_thread(thread: &ReviewThread) -> Refusal {
    match location(thread) {
        Ok(at) => Refusal::invalid(format!(
            "The thread at {at} changed. Refresh the review and read it before resolving."
        )),
        Err(why) => why,
    }
}

fn check_shown(
    store: &Store,
    review: &PullReview,
    thread: &ReviewThread,
    choice: &nonlinear_wire::ReviewResolution,
) -> Result<(), Refusal> {
    let mut count = thread.comments.len();
    while review::thread_version(thread, count)? != choice.version {
        let Some(post) = thread.comments[..count].last().filter(|p| p.mine) else {
            return Err(changed_thread(thread));
        };
        let reply = Receipt::reply_for(review, &thread.id, &choice.from, &post.id, &post.body);
        if !store.has_answered(&reply.ctx("sent"))? {
            return Err(changed_thread(thread));
        }
        count -= 1;
    }
    Ok(())
}

impl Pending {
    pub(crate) fn stopped(&self, mut why: Refusal) -> Refusal {
        why.detail = json!({"completed":self.completed});
        if !self.uncertain.is_empty() {
            if !why.message.is_empty() {
                why.message.push('\n');
            }
            why.message.push_str("GitHub didn’t confirm these earlier posts. Nonlinear left them out. Check them on GitHub and refresh the review.");
            for name in &self.uncertain {
                why.message.push('\n');
                why.message.push_str(name);
            }
        }
        why
    }

    pub(crate) fn question(&self) -> Option<String> {
        if self.actions.is_empty() {
            return None;
        }
        let audience = if self.review.private {
            "This repository is private. People with access can read the review."
        } else {
            "This repository is public. Anyone can read the review."
        };
        let mut words = format!(
            "Send these changes to GitHub for {} #{} as @{}?\n{audience}\nCommit {}\nThis won’t approve the pull request.",
            self.repo, self.number, self.review.viewer, self.review.head,
        );
        for action in &self.actions {
            words.push_str("\n\n");
            if action.receipt.matches > 0 {
                words.push_str("You already posted these words here.\n");
            }
            words.push_str(&action.label);
        }
        if !self.uncertain.is_empty() {
            words.push_str("\n\nLeft out because GitHub didn’t confirm an earlier post\n");
            words.push_str(&self.uncertain.join("\n"));
        }
        Some(words)
    }

    fn collect(&mut self, store: &Store, batch: ReviewBatch) -> Result<(), Refusal> {
        let review = &self.review;
        if review.viewer != batch.viewer
            || review.base != batch.base
            || !is_readable_line(&review.viewer)
            || !is_readable_line(&self.repo)
        {
            return Err(refresh());
        }
        if review
            .reviews
            .iter()
            .any(|p| p.mine && p.state.as_deref() == Some("PENDING"))
        {
            return Err(Refusal::invalid(
                "You have a pending review on GitHub. Finish it there first, then refresh here.",
            ));
        }
        let thread = |id: &str| {
            review
                .threads
                .iter()
                .find(|t| t.id == id)
                .ok_or_else(refresh)
        };
        let identity = |kind: &str, id: &str, text: &str, draft: &str| {
            json!([
                "github_review",
                review.viewer,
                review.id,
                kind,
                id,
                text,
                draft
            ])
        };
        for (id, draft) in batch.replies {
            let body = draft.text;
            let target = thread(&id)?;
            let seen = target
                .comments
                .iter()
                .filter(|p| p.mine && p.body == body)
                .count();
            let name = format!("Reply at {}", location(target)?);
            match Receipt::pending(
                store,
                identity("reply", &id, &body, &draft.from),
                seen,
                false,
            )? {
                Attempt::New(receipt) => {
                    if let Some(choice) = batch.resolve.get(&id) {
                        self.replies.insert(
                            id.clone(),
                            ReplyBeforeResolve {
                                choice: choice.from.clone(),
                                body: body.clone(),
                                posted: None,
                            },
                        );
                    }
                    self.actions.push(Action {
                        label: format!("{name}\n{}", quoted(&body)?),
                        mutation: Question::review(
                            ReviewQuery::Reply,
                            json!({"id":id,"body":body}),
                        ),
                        receipt,
                        expected: Expected::Reply(id),
                    });
                }
                Attempt::Done => self.completed.push(Expected::Reply(id)),
                Attempt::Unconfirmed => self.uncertain.push(name),
            }
        }
        for (id, choice) in batch.resolve {
            let target = thread(&id)?;
            if !target.resolved
                && let Attempt::New(receipt) =
                    Receipt::pending(store, identity("resolve", &id, "", &choice.from), 0, true)?
            {
                check_shown(store, review, target, &choice)?;
                self.actions.push(Action {
                    label: format!("Resolve the thread at {}", location(target)?),
                    mutation: Question::review(ReviewQuery::Resolve, json!({"id":id})),
                    receipt,
                    expected: Expected::Resolved(id),
                });
            } else {
                self.completed.push(Expected::Resolved(id));
            }
        }
        let Some(draft) = batch.body.filter(|draft| !draft.text.is_empty()) else {
            return Ok(());
        };
        let body = draft.text;
        let seen = review
            .reviews
            .iter()
            .filter(|p| p.mine && p.body == body && p.state.as_deref() == Some("COMMENTED"))
            .count();
        match Receipt::pending(
            store,
            identity("comment", &review.id, &body, &draft.from),
            seen,
            false,
        )? {
            Attempt::New(receipt) => self.actions.push(Action {
                label: format!("Review comment\n{}", quoted(&body)?),
                // Never submit a pending review containing drafts from GitHub.
                mutation: Question::review(
                    ReviewQuery::Comment,
                    json!({"id":review.id,"head":review.head,"body":body}),
                ),
                receipt,
                expected: Expected::Comment,
            }),
            Attempt::Done => self.completed.push(Expected::Comment),
            Attempt::Unconfirmed => self.uncertain.push("Review comment".into()),
        }
        Ok(())
    }
}

impl GitHub {
    pub(crate) async fn prepare_review(
        &self,
        app: &Arc<App>,
        batch: ReviewBatch,
    ) -> Result<Pending, Refusal> {
        let pull = batch.pull;
        let (repo, github_id, number) = review::target(app, pull, &batch.head).await?;
        let (review, _, updated) = self
            .details(app, &repo, github_id, number, &batch.head)
            .await
            .map_err(|why| self.review_error(app, why))?;
        let store = Arc::clone(&app.store);
        blocking(move || {
            let mut pending = Pending {
                pull,
                repo,
                github_id,
                number,
                review,
                updated,
                actions: vec![],
                completed: vec![],
                uncertain: vec![],
                replies: Default::default(),
            };
            pending
                .collect(&store, batch)
                .map_err(|why| pending.stopped(why))?;
            Ok(pending)
        })
        .await?
    }

    pub(crate) async fn send_review(
        &self,
        app: &Arc<App>,
        mut pending: Pending,
    ) -> Result<(), Refusal> {
        let mut sent = Vec::new();
        for action in std::mem::take(&mut pending.actions) {
            if !sent.is_empty() {
                sleep(Duration::from_secs(1)).await;
            }
            if let Err(mut why) = self.send_one(app, &mut pending, action, &mut sent).await {
                for name in sent {
                    why.message.push('\n');
                    why.message.push_str(&name);
                }
                return Err(pending.stopped(why));
            }
        }
        if !pending.uncertain.is_empty() {
            let mut message = String::new();
            if !sent.is_empty() {
                message = format!(
                    "GitHub confirmed {} of the selected items.\n{}",
                    sent.len(),
                    sent.join("\n")
                );
            }
            return Err(pending.stopped(Refusal::invalid(message)));
        }
        Ok(())
    }

    async fn check_review(
        &self,
        app: &Arc<App>,
        pending: &Pending,
        first: bool,
        expected: &Expected,
    ) -> Result<bool, Refusal> {
        let review = &pending.review;
        // A previous post of our own may have changed updatedAt. Neither it
        // nor a long pause can authorise a different account or destination.
        let resolving = match expected {
            Expected::Resolved(id) => Some(id),
            _ => None,
        };
        let check = Question::review(
            ReviewQuery::Confirm,
            json!({
                "id":review.id, "thread":resolving.unwrap_or(&review.id), "resolving":resolving.is_some()
            }),
        );
        let data = self
            .graph(app, check)
            .await
            .map_err(|why| self.review_error(app, why))?;
        let node = &data["node"];
        let repo = &node["repository"];
        if data["viewer"]["login"] != review.viewer {
            return Err(Refusal::invalid(
                "The GitHub account changed. Check the account and refresh the review.",
            ));
        }
        if repo["databaseId"] != pending.github_id
            || !repo["nameWithOwner"]
                .as_str()
                .is_some_and(|name| name.eq_ignore_ascii_case(&pending.repo))
        {
            return Err(Refusal::invalid(
                "The repository changed or is no longer available. Refresh the review.",
            ));
        }
        if repo["isPrivate"] != review.private {
            return Err(Refusal::invalid(
                "The repository’s visibility changed. Check who can read it and refresh the review.",
            ));
        }
        let thread = &data["thread"];
        let already_resolved = resolving.is_some_and(|id| {
            thread["id"] == *id
                && thread["pullRequest"]["id"] == review.id
                && thread["isResolved"] == true
        });
        if node["number"] != pending.number
            || !details::same_pull(
                node,
                review,
                (first && !already_resolved).then_some(pending.updated),
            )
        {
            return Err(Refusal::invalid(
                "The pull request changed. Refresh the review before sending.",
            ));
        }
        if let Some(id) = resolving {
            let original = review
                .threads
                .iter()
                .find(|t| t.id == *id)
                .ok_or_else(refresh)?;
            if thread["id"] != *id || thread["pullRequest"]["id"] != review.id {
                return Err(refresh());
            }
            if already_resolved {
                return Ok(false);
            }
            let at = nonlinear_wire::pull_facts::time(&node["updatedAt"]).ok_or_else(refresh)?;
            let mut current = self
                .conversation(app, review, at, thread)
                .await
                .map_err(|why| self.review_error(app, why))?;
            // Exempt only the exact reply GitHub just acknowledged for this thread.
            let ours = pending.replies.get(id).is_none_or(|reply| {
                current.comments.pop().is_some_and(|post| {
                    post.mine && Some(&post.id) == reply.posted.as_ref() && post.body == reply.body
                })
            });
            if !ours || &current != original {
                return Err(changed_thread(original));
            }
        }
        let (name, github_id, number) = review::target(app, pending.pull, &review.head).await?;
        if name != pending.repo || github_id != pending.github_id || number != pending.number {
            return Err(refresh());
        }
        if lock(&self.limits).until(app.store.now()).is_some() {
            return Err(Refusal::invalid(LIMIT));
        }
        Ok(true)
    }

    async fn send_one(
        &self,
        app: &Arc<App>,
        pending: &mut Pending,
        action: Action,
        sent: &mut Vec<String>,
    ) -> Result<(), Refusal> {
        let count = sent.len();
        let with_count = |mut why: Refusal| {
            why.message
                .push_str(&format!(" GitHub confirmed {count} of the selected items."));
            why
        };
        if !self
            .check_review(app, pending, count == 0, &action.expected)
            .await
            .map_err(with_count)?
        {
            pending.completed.push(action.expected);
            return Ok(());
        }
        if self.rest_for_work().is_some() {
            return Err(Refusal::invalid(format!(
                "Nonlinear paused sending. So far, {count} of the selected items went through. Your remaining drafts are still here. Try again in a minute."
            )));
        }
        let store = Arc::clone(&app.store);
        let name = action.label.lines().next().unwrap_or_default().to_owned();
        let unknown = format!("{name}\n{UNKNOWN}");
        let duplicate = unknown.clone();
        let comment_on = (!matches!(action.expected, Expected::Resolved(_)))
            .then_some((pending.pull, pending.updated));
        let (receipt, sending) = blocking(move || {
            let sending = comment_on
                .map(|(pull, updated)| store.sends_a_comment(pull, updated))
                .transpose()?;
            let receipt = action.receipt;
            let noted = receipt.note(&store, "asked");
            if !matches!(noted, Ok((true, _)))
                && let Some(sending) = sending
            {
                store.sent_a_comment(sending, Some(false))?;
            }
            let (first, _) = noted?;
            if !first {
                return Err(Refusal::invalid(duplicate));
            }
            Ok((receipt, sending))
        })
        .await
        .and_then(|result| result)
        .map_err(with_count)?;
        let mut before_resolve = None;
        // An error if nobody knows whether it went through.
        let went = match self.attempt(app, &action.mutation, true).await {
            Ok((answer, _)) => {
                let (root, limited) = self.graph_response(app, &answer, app.store.now());
                if action.expected.accepted(&root["data"]) {
                    if let Expected::Reply(id) = &action.expected
                        && let Some(ours) = pending.replies.get_mut(id)
                        && let Some(reply) =
                            root["data"]["addPullRequestReviewThreadReply"]["comment"]["id"]
                                .as_str()
                    {
                        ours.posted = Some(reply.to_owned());
                        before_resolve = Some(Receipt::reply_for(
                            &pending.review,
                            id,
                            &ours.choice,
                            reply,
                            &ours.body,
                        ));
                    }
                    Ok(None)
                } else {
                    rejected(&root, limited)
                        .map(|reason| Some(NotSent::Rejected(reason)))
                        .ok_or(())
                }
            }
            Err((_, Some(why))) => Ok(Some(why)),
            Err((_, None)) => Err(()),
        };
        // However it went, the looks at GitHub have to know.
        let noted = if let Some(sending) = sending {
            let store = Arc::clone(&app.store);
            let arrived = went.as_ref().ok().map(Option::is_none);
            blocking(move || {
                store
                    .sent_a_comment(sending, arrived)
                    .map_err(Refusal::from)
            })
            .await
            .and_then(|result| result)
        } else {
            Ok(())
        };
        let refusal = went.map_err(|()| with_count(Refusal::invalid(unknown)))?;
        let store = Arc::clone(&app.store);
        if let Some(reason) = refusal {
            blocking(move || receipt.note(&store, "refused"))
                .await
                .and_then(|result| result)
                .map_err(with_count)?;
            let what = match action.expected {
                Expected::Reply(_) => "the reply",
                Expected::Resolved(_) => "the request to resolve the thread",
                Expected::Comment => "the review comment",
            };
            let message = match reason {
                NotSent::Rejected(why) => format!(
                    "GitHub rejected {what}. It accepted {count} of the selected items before that. Your remaining drafts are still here. {why}"
                ),
                NotSent::Local(why) => format!(
                    "Nonlinear couldn’t send {what}. So far, {count} of the selected items went through. Your remaining drafts are still here. {why}"
                ),
            };
            return Err(Refusal::invalid(message));
        }
        // Even if the receipt can't be saved, the window must put away the
        // confirmed draft. The earlier "asked" still prevents a second post.
        pending.completed.push(action.expected);
        sent.push(name);
        blocking(move || {
            receipt.note(&store, "sent")?;
            if let Some(reply) = before_resolve {
                reply.note(&store, "sent")?;
            }
            Ok(())
        })
            .await
            .and_then(|result| result)
            .and(noted)
            .map_err(|_| Refusal::invalid(format!(
                "GitHub confirmed {} of the selected items. Nonlinear couldn’t save the last confirmation. Check the pull request on GitHub before trying again.", sent.len()
            )))?;
        Ok(())
    }
}

/// Never display a raw gh error. An error reading a nested result can follow
/// a successful mutation, so only an explicit refusal allows the same retry.
fn rejected(root: &Value, limited: bool) -> Option<&'static str> {
    let errors = root["errors"].as_array()?;
    let mut reason = None;
    for error in errors {
        if error["path"].as_array().is_some_and(|path| path.len() > 1) {
            return None;
        }
        if limited {
            reason = Some(LIMIT);
            continue;
        }
        reason = Some(
            match error["type"]
                .as_str()
                .or_else(|| error["extensions"]["code"].as_str())?
            {
                "FORBIDDEN" | "NOT_FOUND" | "INSUFFICIENT_SCOPES" => ACCESS,
                "UNAUTHENTICATED" => SIGN_IN,
                "UNPROCESSABLE" | "VALIDATION" | "BAD_USER_INPUT" | "GRAPHQL_VALIDATION_FAILED" => {
                    INVALID
                }
                _ => return None,
            },
        );
    }
    reason
}
