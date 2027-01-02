//! The window asks for one pull request. The regular pass never fetches a conversation
//! or a blob. Keep only the names and versions needed to open a file from that snapshot.
use super::{App, GitHub, No, Question, Refusal, blocking, lock, sleep};
use crate::code::{self, runs};
use crate::gh::ReviewQuery;
use nonlinear_core::code::{holds_passwords, inside};
use nonlinear_wire::{CodeFile, CodeKind, PullReview, ReviewFile, ReviewThread, hex, object_id};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::sync::Arc;

#[derive(Deserialize, Clone)]
struct Change {
    filename: String,
    previous_filename: Option<String>,
    status: String,
    sha: String,
    #[serde(skip)]
    old_sha: Option<String>,
    additions: u32,
    deletions: u32,
}

impl Change {
    fn old(&self) -> &str {
        self.previous_filename.as_deref().unwrap_or(&self.filename)
    }

    fn hidden(&self) -> bool {
        holds_passwords(&self.filename, &[]) || holds_passwords(self.old(), &[])
    }

    fn version(&self) -> String {
        let mut hash = Sha256::new();
        for part in [&self.filename, self.old(), &self.status, &self.sha]
            .into_iter()
            .chain(self.old_sha.as_deref())
        {
            hash.update(part.as_bytes());
            hash.update([0]);
        }
        hex(&hash.finalize())
    }
}

#[derive(Deserialize)]
struct Comparison {
    base: String,
    files: Vec<Change>,
}

pub(super) struct Files {
    github_id: i64,
    head: String,
    base: String,
    merge_base: String,
    paths: BTreeMap<String, Change>,
}

// The diff comes from the selected commit. Include the original location and
// every page of the conversation, even when the reader has folded some replies.
pub(super) fn thread_version(thread: &ReviewThread, count: usize) -> Result<String, Refusal> {
    let shown = (
        &thread.id,
        &thread.path,
        &thread.side,
        thread.from,
        thread.to,
        thread.outdated,
        thread.resolved,
        &thread.comments[..count],
    );
    let bytes = serde_json::to_vec(&shown).map_err(|_| refresh())?;
    Ok(hex(&Sha256::digest(bytes)))
}

pub(super) fn refresh() -> Refusal {
    Refusal::invalid(
        "The pull request changed or GitHub returned incomplete details. Refresh the review and try again.",
    )
}

pub(super) async fn target(
    app: &Arc<App>,
    pull: i64,
    head: &str,
) -> Result<(String, i64, u32), Refusal> {
    if app.is_only_looked_at() || app.is_practice() {
        return Err(Refusal::forbidden("Open the review on your working board."));
    }
    let app = Arc::clone(app);
    let head = head.to_owned();
    blocking(move || {
        app.in_place()?;
        app.store.review_target(pull, &head).map_err(Refusal::from)
    })
    .await?
}

/// The last lines of a log of GitHub's, as somebody would read them: without the colors, and
/// without the time that GitHub puts before each line.
fn end_of_log(log: &str) -> String {
    let lines = runs::plain(log.trim_end(), 200);
    let lines = lines.lines().map(|line| {
        let (first, rest) = line.split_once(' ').unwrap_or((line, ""));
        if first.len() > 19 && first.parse::<jiff::Timestamp>().is_ok() {
            rest
        } else {
            line
        }
    });
    lines.collect::<Vec<_>>().join("\n")
}

impl GitHub {
    // Keep the pages we already paid for while the minute's work budget
    // recovers. An exhausted allowance, on the other hand, needs a notice.
    async fn read_page(&self, app: &App, question: Question) -> Result<super::Answer, No> {
        while let Some(wait) = self.rest_for_work() {
            if lock(&self.limits).until(app.store.now()).is_some() {
                return Err(No::Answer);
            }
            sleep(wait).await;
        }
        self.ask(app, &question).await.map(|(answer, _)| answer)
    }

    pub(super) async fn graph(&self, app: &App, question: Question) -> Result<Value, No> {
        let answer = self.read_page(app, question).await?;
        let mut root = self.graph_answer(app, &answer, app.store.now())?;
        if root
            .get("errors")
            .is_some_and(|e| !e.as_array().is_some_and(Vec::is_empty))
            || !root["data"].is_object()
        {
            return Err(No::Odd);
        }
        Ok(root["data"].take())
    }

    pub(super) fn review_error(&self, app: &App, why: No) -> Refusal {
        match why {
            No::Answer => self.why_not(app),
            No::Gone => Refusal::invalid(
                "GitHub couldn’t open this pull request. Check your access and try again.",
            ),
            _ => refresh(),
        }
    }

    pub(crate) async fn check_log(
        &self,
        app: &App,
        repo: &str,
        job: &str,
    ) -> Result<String, Refusal> {
        if app.is_only_looked_at() || app.is_practice() {
            return Err(Refusal::forbidden("Open the check on your working board."));
        }
        let question = Question::job_log(repo, job).ok_or_else(refresh)?;
        let answer = self
            .read_page(app, question)
            .await
            .map_err(|why| match why {
                No::Answer => self.why_not(app),
                No::Gone => Refusal::invalid(
                    "Couldn’t load the log from GitHub. Check your permissions or open the check on GitHub.",
                ),
                _ => Refusal::invalid(
                    "Couldn’t load the log from GitHub. Try again or open the check on GitHub.",
                ),
            })?;
        let tail = end_of_log(&answer.body);
        if tail.trim().is_empty() {
            return Err(Refusal::invalid(
                "GitHub returned an empty log. Open the check on GitHub.",
            ));
        }
        Ok(tail)
    }

    pub(crate) async fn review(
        &self,
        app: &Arc<App>,
        pull: i64,
        head: String,
    ) -> Result<PullReview, Refusal> {
        let (repo, github_id, number) = target(app, pull, &head).await?;
        let (mut review, total, _) = self
            .details(app, &repo, github_id, number, &head)
            .await
            .map_err(|why| self.review_error(app, why))?;
        if total > 3000 {
            return Err(Refusal::invalid(
                "GitHub lists only the first 3,000 changed files. Open this pull request on GitHub.",
            ));
        }
        let files = self
            .changed_files(app, &repo, github_id, number, &review, total)
            .await
            .map_err(|why| self.review_error(app, why))?;
        review.before.clone_from(&files.merge_base);
        for change in files.paths.values() {
            review.files.push(ReviewFile {
                path: change.filename.clone(),
                was: change.previous_filename.clone(),
                version: change.version(),
                additions: change.additions,
                deletions: change.deletions,
                hidden: change.hidden(),
            });
        }
        for thread in &mut review.threads {
            thread.version = thread_version(thread, thread.comments.len())?;
            if holds_passwords(
                &thread.path,
                thread.hunk.as_deref().unwrap_or_default().as_bytes(),
            ) || files.paths.get(&thread.path).is_some_and(Change::hidden)
            {
                thread.hunk = None;
            }
        }
        lock(&self.reviews).insert(pull, files);
        Ok(review)
    }
    async fn changed_files(
        &self,
        app: &App,
        repo: &str,
        github_id: i64,
        number: u32,
        review: &PullReview,
        total: u32,
    ) -> Result<Files, No> {
        let question =
            Question::review_comparison(repo, &review.before, &review.head).ok_or(No::Odd)?;
        let answer = self.read_page(app, question).await?;
        let Comparison { base, mut files } =
            serde_json::from_str(&answer.body).map_err(|_| No::Odd)?;
        if object_id(base.as_bytes()).is_none() {
            return Err(No::Odd);
        }
        // GitHub only lists the first 300 files in a comparison. Pages by pull number
        // are mutable, so pin both ends again after reading them, as in paths().
        if total > 300 {
            files.clear();
            for page in 1..=total.div_ceil(100) {
                let question = Question::review_page(repo, number, page).ok_or(No::Odd)?;
                let answer = self.read_page(app, question).await?;
                let part: Vec<Change> = serde_json::from_str(&answer.body).map_err(|_| No::Odd)?;
                if part.len() != (total - (page - 1) * 100).min(100) as usize {
                    return Err(No::Odd);
                }
                files.extend(part);
            }
            let question = Question::pull_files(repo, number, None).ok_or(No::Odd)?;
            let answer = self.read_page(app, question).await?;
            let end: Value = serde_json::from_str(&answer.body).map_err(|_| No::Odd)?;
            if end["repo"] != github_id
                || end["base"] != review.base
                || end["head"] != review.head
                || end["total"] != total
            {
                return Err(No::Odd);
            }
        }
        let mut paths = BTreeMap::new();
        for file in files {
            if !inside(&file.filename)
                || !inside(file.old())
                || object_id(file.sha.as_bytes()).is_none()
                || !matches!(
                    file.status.as_str(),
                    "added" | "removed" | "modified" | "changed" | "renamed" | "copied"
                )
                || (matches!(file.status.as_str(), "renamed" | "copied")
                    && file.previous_filename.is_none())
                || paths.insert(file.filename.clone(), file).is_some()
            {
                return Err(No::Odd);
            }
        }
        if paths.len() != total as usize {
            return Err(No::Odd);
        }
        // The merge base can move without changing this file. Compare the
        // two file identities, fetching only the ones the comparison omitted.
        let (owner, name) = repo.split_once('/').ok_or(No::Odd)?;
        let mut changed = paths
            .values_mut()
            .filter(|file| !matches!(file.status.as_str(), "added" | "removed"))
            .collect::<Vec<_>>();
        for page in changed.chunks_mut(100) {
            let expressions = page
                .iter()
                .map(|file| format!("{base}:{}", file.old()))
                .collect::<Vec<_>>();
            let data = self
                .graph(app, Question::originals(owner, name, &expressions))
                .await?;
            let repo = &data["repository"];
            if repo["databaseId"] != github_id {
                return Err(No::Odd);
            }
            for (n, file) in page.iter_mut().enumerate() {
                let oid = super::look::oid(&repo[format!("file{n}")]["oid"]).ok_or(No::Odd)?;
                file.old_sha = Some(oid);
            }
        }
        Ok(Files {
            github_id,
            head: review.head.clone(),
            base: review.base.clone(),
            merge_base: base,
            paths,
        })
    }

    pub(crate) async fn review_file(
        &self,
        app: &Arc<App>,
        pull: i64,
        head: String,
        base: String,
        path: String,
        anyway: bool,
    ) -> Result<CodeFile, Refusal> {
        let (repo, github_id, _) = target(app, pull, &head).await?;
        let (merge_base, file) = {
            let reviews = lock(&self.reviews);
            let files = reviews
                .get(&pull)
                .filter(|f| f.github_id == github_id && f.head == head && f.base == base)
                .ok_or_else(refresh)?;
            (
                files.merge_base.clone(),
                files.paths.get(&path).cloned().ok_or_else(refresh)?,
            )
        };
        if file.hidden() && !anyway {
            return Ok(code::empty(CodeKind::Hidden));
        }
        let (owner, name) = repo.split_once('/').ok_or_else(refresh)?;
        let has_before = file.status != "added";
        let has_now = file.status != "removed";
        let question = Question::review(
            ReviewQuery::File,
            json!({
                "owner":owner,"name":name,"before":format!("{merge_base}:{}",file.old()),"now":format!("{head}:{path}"),
                "hasBefore":has_before,"hasNow":has_now
            }),
        );
        let data = self
            .graph(app, question)
            .await
            .map_err(|why| self.review_error(app, why))?;
        let repo = &data["repository"];
        if repo["databaseId"] != github_id
            || repo[if has_now { "now" } else { "before" }]["oid"] != file.sha
            || file
                .old_sha
                .as_ref()
                .is_some_and(|old| repo["before"]["oid"] != *old)
        {
            return Err(refresh());
        }
        let mut cut = false;
        let mut text = |side: &str, needed: bool| -> Result<Option<Vec<u8>>, Refusal> {
            if !needed {
                return Ok(None);
            }
            let blob = &repo[side];
            if blob["isBinary"] == true {
                return Ok(None);
            }
            cut |= blob["isTruncated"].as_bool().ok_or_else(refresh)?;
            Ok(Some(
                blob["text"]
                    .as_str()
                    .ok_or_else(refresh)?
                    .as_bytes()
                    .to_vec(),
            ))
        };
        let before = text("before", has_before)?;
        let now = text("now", has_now)?;
        if !anyway
            && [before.as_deref(), now.as_deref()]
                .into_iter()
                .flatten()
                .any(|bytes| holds_passwords(&path, bytes))
        {
            return Ok(code::empty(CodeKind::Hidden));
        }
        if (has_before && before.is_none()) || (has_now && now.is_none()) {
            return Ok(code::empty(CodeKind::Other));
        }
        let mut shown = code::show(&path, file.old(), before, now, false);
        shown.cut |= cut;
        Ok(shown)
    }
}
