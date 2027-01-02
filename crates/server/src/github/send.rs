//! One question on the Mac, followed by individual GitHub mutations. There is no
//! transaction across GitHub and our database. Reserve each action before asking
//! gh, so a lost answer, another window or a restart can't post the words twice.
use super::{App, GitHub, Ms, No, Question, Refusal, blocking, details, lock, review, sleep};
use crate::gh::ReviewQuery;
use nonlinear_core::{Actor, Ctx, Store};
use nonlinear_wire::{PullReview, ReviewBatch, ReviewThread, is_readable_line};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::sync::Arc;
use std::time::Duration;
use uuid::Uuid;

use review::refresh;

const UNKNOWN: &str = "GitHub didn’t confirm whether this went through. Check the pull request on GitHub. Your drafts are here. Nonlinear won’t send the same words twice.";

pub(crate) struct Pending {
    pull: i64,
    repo: String,
    github_id: i64,
    number: u32,
    review: PullReview,
    updated: Ms,
    actions: Vec<Action>,
}

struct Action {
    label: String,
    mutation: Question,
    receipt: Receipt,
    expected: Expected,
}

enum Expected {
    Reply,
    Resolved(String),
    Comment,
}

impl Expected {
    fn accepted(&self, data: &Value) -> bool {
        let wrote = |post: &Value, state: &str| {
            post["viewerDidAuthor"] == true && post["state"] == state && post["id"].is_string()
        };
        match self {
            Self::Reply => wrote(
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

impl Receipt {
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

    fn pending(store: &Store, identity: Value, matches: usize) -> Result<Option<Self>, Refusal> {
        let mut receipt = Self {
            key: Sha256::digest(identity.to_string()).into(),
            attempt: 0,
            matches,
        };
        while store.has_answered(&receipt.ctx("refused"))? {
            receipt.attempt += 1;
        }
        if !store.has_answered(&receipt.ctx("asked"))? {
            return Ok(Some(receipt));
        }
        if store.has_answered(&receipt.ctx("sent"))? {
            return Ok(None);
        }
        // Identical words from an earlier review don't prove this attempt
        // reached GitHub. A forgotten answer can't prove it either.
        if matches > 0
            && let Ok((false, before)) = receipt.note(store, "asked")
            && matches > before
        {
            receipt.note(store, "sent")?;
            return Ok(None);
        }
        Err(Refusal::invalid(UNKNOWN))
    }
}

fn quoted(body: &str) -> Result<String, Refusal> {
    if body.trim().is_empty()
        || !body
            .split('\n')
            .all(|line| line.split('\t').all(is_readable_line))
    {
        return Err(Refusal::invalid(
            "Check for empty replies or hidden characters. Edit the text and try again.",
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
    Ok(format!("{}{line}{when} · {}", thread.path, thread.id))
}

impl Pending {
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
            "Send to {} #{} as @{}?\n{audience}\nCommit {}\nThis won’t approve the pull request.",
            self.repo, self.number, self.review.viewer, self.review.head,
        );
        for action in &self.actions {
            words.push_str("\n\n");
            words.push_str(&action.label);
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
            if let Some(receipt) =
                Receipt::pending(store, identity("reply", &id, &body, &draft.from), seen)?
            {
                self.actions.push(Action {
                    label: format!("Reply at {}\n{}", location(target)?, quoted(&body)?),
                    mutation: Question::review(ReviewQuery::Reply, json!({"id":id,"body":body})),
                    receipt,
                    expected: Expected::Reply,
                });
            }
        }
        for (id, choice) in batch.resolve {
            let target = thread(&id)?;
            if target.resolved {
                continue;
            }
            if let Some(receipt) =
                Receipt::pending(store, identity("resolve", &id, "", &choice), 0)?
            {
                self.actions.push(Action {
                    label: format!("Resolve the thread at {}", location(target)?),
                    mutation: Question::review(ReviewQuery::Resolve, json!({"id":id})),
                    receipt,
                    expected: Expected::Resolved(id),
                });
            }
        }
        let Some(draft) = batch.body else {
            return Ok(());
        };
        let body = draft.text;
        let seen = review
            .reviews
            .iter()
            .filter(|p| p.mine && p.body == body && p.state.as_deref() == Some("COMMENTED"))
            .count();
        if !body.is_empty()
            && let Some(receipt) = Receipt::pending(
                store,
                identity("comment", &review.id, &body, &draft.from),
                seen,
            )?
        {
            self.actions.push(Action {
                label: format!("Review as a comment\n{}", quoted(&body)?),
                // A new COMMENT in one request. Never submit a pending review that
                // could contain other drafts written on GitHub.
                mutation: Question::review(
                    ReviewQuery::Comment,
                    json!({"id":review.id,"head":review.head,"body":body}),
                ),
                receipt,
                expected: Expected::Comment,
            });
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
            };
            pending.collect(&store, batch)?;
            Ok(pending)
        })
        .await?
    }

    pub(crate) async fn send_review(
        &self,
        app: &Arc<App>,
        pending: Pending,
    ) -> Result<(), Refusal> {
        // A native question can stand open indefinitely. Pin the account,
        // audience, repository and revision again before sending any words.
        let review = &pending.review;
        let check = Question::review(ReviewQuery::Confirm, json!({"id":review.id}));
        let data = self
            .graph(app, check)
            .await
            .map_err(|why| self.review_error(app, why))?;
        let repo = &data["node"]["repository"];
        if !details::same_pull(&data["node"], review, pending.updated)
            || data["viewer"]["login"] != review.viewer
            || repo["databaseId"] != pending.github_id
            || repo["isPrivate"] != review.private
            || !repo["nameWithOwner"]
                .as_str()
                .is_some_and(|name| name.eq_ignore_ascii_case(&pending.repo))
        {
            return Err(refresh());
        }
        for (count, action) in pending.actions.into_iter().enumerate() {
            if count > 0 {
                sleep(Duration::from_secs(1)).await;
            }
            let (name, github_id, number) = review::target(app, pending.pull, &review.head).await?;
            if name != pending.repo || github_id != pending.github_id || number != pending.number {
                return Err(refresh());
            }
            if lock(&self.limits).until(app.store.now()).is_some() {
                return Err(self.review_error(app, No::Answer));
            }
            if self.rest_for_work().is_some() {
                return Err(Refusal::invalid(format!(
                    "GitHub needs a break after {count} items. Your drafts are here. Try again in a minute."
                )));
            }
            let store = Arc::clone(&app.store);
            let receipt = blocking(move || {
                let receipt = action.receipt;
                let (first, _) = receipt.note(&store, "asked")?;
                if !first {
                    return Err(Refusal::invalid(UNKNOWN));
                }
                Ok(receipt)
            })
            .await??;
            let result = self.ask(app, &action.mutation).await;
            let accepted = match result {
                Ok((answer, _)) => {
                    let root = self
                        .graph_answer(app, &answer, app.store.now())
                        .map_err(|_| Refusal::invalid(UNKNOWN))?;
                    if action.expected.accepted(&root["data"]) {
                        true
                    } else if root["errors"].as_array().is_some_and(|errors| {
                        !errors.is_empty()
                            && errors.iter().all(|e| {
                                matches!(
                                    e["type"].as_str(),
                                    Some(
                                        "FORBIDDEN"
                                            | "NOT_FOUND"
                                            | "UNPROCESSABLE"
                                            | "VALIDATION"
                                            | "BAD_USER_INPUT"
                                    )
                                )
                            })
                    }) {
                        false
                    } else {
                        return Err(Refusal::invalid(UNKNOWN));
                    }
                }
                Err(No::Gone) => false,
                Err(_) => return Err(Refusal::invalid(UNKNOWN)),
            };
            let store = Arc::clone(&app.store);
            blocking(move || receipt.note(&store, if accepted { "sent" } else { "refused" }))
                .await??;
            if !accepted {
                let what = match action.expected {
                    Expected::Reply => "the reply",
                    Expected::Resolved(_) => "resolving the thread",
                    Expected::Comment => "the review comment",
                };
                return Err(Refusal::invalid(format!(
                    "GitHub refused {what} after sending {count} items in this batch. Check your access and refresh. Your drafts are still here."
                )));
            }
        }
        Ok(())
    }
}
