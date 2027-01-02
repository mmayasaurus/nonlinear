//! Conversations are read only when a review is open. A page that no
//! longer belongs to the same request or would leave a gap spoils the read.

use super::{App, GitHub, Ms, No, Question, look};
use crate::gh::ReviewQuery;
use nonlinear_wire::pull_facts::{check, number, outside, time};
use nonlinear_wire::{CodeSide, PullReview, ReviewPost, ReviewThread};
use serde_json::{Value, json};
use std::collections::HashSet;

/// Each list advances independently. A repeated node could hide an omitted
/// one even when the count at the end looks right.
#[derive(Default)]
struct Pages {
    total: Option<u32>,
    ids: HashSet<String>,
    cursors: HashSet<String>,
    after: Option<String>,
}

impl Pages {
    fn more(&self) -> bool {
        self.total.is_none() || self.after.is_some()
    }

    fn read<'a>(&mut self, list: &'a Value) -> Result<&'a [Value], No> {
        let nodes = list["nodes"].as_array().ok_or(No::Odd)?;
        let total = number(&list["totalCount"]).ok_or(No::Odd)?;
        let after = look::next(list)?;
        if self.total.replace(total).is_some_and(|last| last != total)
            || after
                .as_ref()
                .is_some_and(|cursor| nodes.is_empty() || !self.cursors.insert(cursor.clone()))
        {
            return Err(No::Odd);
        }
        for node in nodes {
            if !self.ids.insert(look::text(&node["id"]).ok_or(No::Odd)?) {
                return Err(No::Odd);
            }
        }
        let count = self.ids.len();
        if count > total as usize || (count < total as usize) != after.is_some() {
            return Err(No::Odd);
        }
        self.after = after;
        Ok(nodes)
    }
}

fn post(node: &Value, review: bool) -> Result<ReviewPost, No> {
    let author = node.get("author").ok_or(No::Odd)?;
    let (author, bot) = if author.is_null() {
        (None, false)
    } else {
        (
            Some(outside(&author["login"]).ok_or(No::Odd)?),
            author["__typename"].as_str().ok_or(No::Odd)? == "Bot",
        )
    };
    // Only reuse a numeric GitHub fragment, never the host or path of a link in outside text.
    let anchor = node["url"]
        .as_str()
        .and_then(|url| url.split_once('#'))
        .map(|(_, part)| part)
        .filter(|part| {
            ["discussion_r", "issuecomment-", "pullrequestreview-"]
                .iter()
                .any(|prefix| {
                    part.strip_prefix(*prefix)
                        .is_some_and(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit()))
                })
        })
        .map(str::to_owned);
    Ok(ReviewPost {
        anchor,
        id: look::text(&node["id"]).ok_or(No::Odd)?,
        author,
        bot,
        mine: node["viewerDidAuthor"].as_bool().ok_or(No::Odd)?,
        at: time(&node["createdAt"]).ok_or(No::Odd)?,
        body: node["body"].as_str().ok_or(No::Odd)?.to_owned(),
        state: if review {
            Some(look::text(&node["state"]).ok_or(No::Odd)?)
        } else {
            None
        },
    })
}

fn thread(node: &Value, comments: &[Value]) -> Result<ReviewThread, No> {
    let first = comments.first().ok_or(No::Odd)?;
    let hunk = first["diffHunk"].as_str().ok_or(No::Odd)?;
    let outdated = node["isOutdated"].as_bool().ok_or(No::Odd)?;
    let side = match node["diffSide"].as_str() {
        Some("LEFT") => CodeSide::Before,
        Some("RIGHT") => CodeSide::Now,
        _ => return Err(No::Odd),
    };
    let line = |key: &str| match node.get(key) {
        Some(Value::Null) => Ok(None),
        Some(n) => number(n).filter(|&n| n > 0).map(Some).ok_or(No::Odd),
        None => Err(No::Odd),
    };
    let (from, to) = match node["subjectType"].as_str() {
        Some("FILE") => (None, None),
        Some("LINE") => {
            let (start, end) = if outdated {
                (line("originalStartLine")?, line("originalLine")?)
            } else {
                (line("startLine")?, line("line")?)
            };
            // A range crossing the diff has only its last line on this side.
            let start = match node.get("startDiffSide") {
                Some(Value::Null) => start,
                Some(side) if side == "LEFT" || side == "RIGHT" => {
                    start.filter(|_| side == &node["diffSide"])
                }
                _ => return Err(No::Odd),
            };
            if start > end {
                return Err(No::Odd);
            }
            (start.or(end), end)
        }
        _ => return Err(No::Odd),
    };
    Ok(ReviewThread {
        version: String::new(),
        id: look::text(&node["id"]).ok_or(No::Odd)?,
        path: look::text(&node["path"]).ok_or(No::Odd)?,
        side,
        from,
        to,
        resolved: node["isResolved"].as_bool().ok_or(No::Odd)?,
        outdated,
        hunk: (!hunk.is_empty()).then(|| hunk.to_owned()),
        comments: comments
            .iter()
            .map(|n| post(n, false))
            .collect::<Result<_, _>>()?,
    })
}

fn previews(repo: &Value, head: &str) -> Result<Vec<String>, No> {
    let deployments = repo["deployments"]["nodes"].as_array().ok_or(No::Odd)?;
    let mut links = Vec::new();
    for deployment in deployments {
        let status = &deployment["latestStatus"];
        if deployment["commitOid"] == head
            && status["state"] == "SUCCESS"
            && let Some(url) = status["environmentUrl"].as_str()
        {
            links.push(url.to_owned());
        }
    }
    let body = repo["pullRequest"]["body"].as_str().ok_or(No::Odd)?;
    links.extend(nonlinear_core::preview_links(body));
    let mut seen = HashSet::new();
    Ok(links
        .into_iter()
        .filter(|link| link.starts_with("https://"))
        .filter_map(|link| crate::window::may_leave(&link).ok())
        .filter(|url| seen.insert(url.clone()))
        .collect())
}

pub(super) fn same_pull(node: &Value, review: &PullReview, updated: Option<Ms>) -> bool {
    node["id"] == review.id
        && node["headRefOid"] == review.head
        && node["baseRefOid"] == review.base
        && updated.is_none_or(|at| time(&node["updatedAt"]) == Some(at))
}

impl GitHub {
    pub(super) async fn conversation(
        &self,
        app: &App,
        review: &PullReview,
        updated: Ms,
        node: &Value,
    ) -> Result<ReviewThread, No> {
        let mut pages = Pages::default();
        let mut thread = thread(node, pages.read(&node["comments"])?)?;
        while let Some(after) = &pages.after {
            let variables = json!({"id": thread.id, "after": after});
            let data = self
                .graph(app, Question::review(ReviewQuery::Replies, variables))
                .await?;
            let next = &data["node"];
            if data["viewer"]["login"] != review.viewer
                || next["id"] != thread.id
                || !same_pull(&next["pullRequest"], review, Some(updated))
            {
                return Err(No::Odd);
            }
            for reply in pages.read(&next["comments"])? {
                thread.comments.push(post(reply, false)?);
            }
        }
        Ok(thread)
    }

    pub(super) async fn details(
        &self,
        app: &App,
        repo: &str,
        github_id: i64,
        pull_number: u32,
        head: &str,
    ) -> Result<(PullReview, u32, Ms), No> {
        let (owner, name) = repo.split_once('/').ok_or(No::Odd)?;
        let mut threads = Pages::default();
        let mut reviews = Pages::default();
        let mut comments = Pages::default();
        let mut checks = Pages::default();
        let mut result = None;
        loop {
            let variables = json!({
                "owner": owner, "name": name, "number": pull_number, "firstPage": result.is_none(),
                "threads": threads.after, "reviews": reviews.after,
                "comments": comments.after, "checks": checks.after,
                "withThreads": threads.more(), "withReviews": reviews.more(),
                "withComments": comments.more(), "withChecks": checks.more(),
            });
            let data = self
                .graph(app, Question::review(ReviewQuery::Details, variables))
                .await?;
            let repo = &data["repository"];
            let pull = &repo["pullRequest"];
            if repo["databaseId"] != github_id
                || pull["number"] != pull_number
                || pull["headRefOid"] != head
            {
                return Err(No::Odd);
            }
            if result.is_none() {
                // After a merge the base ref can already contain the entire
                // change. Compare the topic to the other parent of that merge.
                let base = look::oid(&pull["baseRefOid"]).ok_or(No::Odd)?;
                let parents = &pull["mergeCommit"]["parents"];
                let before = if pull["merged"] == true
                    && parents["totalCount"] == 2
                    && parents["nodes"][1]["oid"] == head
                {
                    look::oid(&parents["nodes"][0]["oid"]).ok_or(No::Odd)?
                } else {
                    base.clone()
                };
                let review = PullReview {
                    id: look::text(&pull["id"]).ok_or(No::Odd)?,
                    viewer: look::text(&data["viewer"]["login"]).ok_or(No::Odd)?,
                    private: repo["isPrivate"].as_bool().ok_or(No::Odd)?,
                    head: head.to_owned(),
                    base,
                    before,
                    at: app.store.now(),
                    files: Vec::new(),
                    threads: Vec::new(),
                    reviews: Vec::new(),
                    checks: Vec::new(),
                    previews: previews(repo, head)?,
                };
                result = Some((
                    review,
                    time(&pull["updatedAt"]).ok_or(No::Odd)?,
                    number(&pull["changedFiles"]).ok_or(No::Odd)?,
                ));
            }
            let (review, updated, changed) = result.as_mut().ok_or(No::Odd)?;
            if !same_pull(pull, review, Some(*updated))
                || data["viewer"]["login"] != review.viewer
                || repo["isPrivate"] != review.private
                || pull["changedFiles"] != *changed
            {
                return Err(No::Odd);
            }
            if threads.more() {
                for node in threads.read(&pull["reviewThreads"])? {
                    let thread = self.conversation(app, review, *updated, node).await?;
                    review.threads.push(thread);
                }
            }
            for (pages, key, is_review) in [
                (&mut reviews, "reviews", true),
                (&mut comments, "comments", false),
            ] {
                if pages.more() {
                    for node in pages.read(&pull[key])? {
                        review.reviews.push(post(node, is_review)?);
                    }
                }
            }
            if checks.more() {
                match pull.get("statusCheckRollup") {
                    Some(Value::Null) if checks.total.is_none() => checks.total = Some(0),
                    Some(rollup) => {
                        for node in checks.read(&rollup["contexts"])? {
                            review.checks.push(check(node).ok_or(No::Odd)?);
                        }
                    }
                    None => return Err(No::Odd),
                }
            }
            if !threads.more() && !reviews.more() && !comments.more() && !checks.more() {
                break;
            }
        }
        let (mut review, updated, changed) = result.ok_or(No::Odd)?;
        review.reviews.sort_by_key(|post| post.at);
        Ok((review, changed, updated))
    }
}
