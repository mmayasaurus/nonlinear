//! What can leave the agent's terminal through the owner's `gh`.

use std::io::{Read, Seek, Write};
use std::os::unix::process::CommandExt;
use std::process::{Command, Stdio};
use std::time::Duration;

use nonlinear_wire::{GH_PUT_IN, GH_TAKEN_OUT, GhOutput, MergeView, ask_to_merge, is_repo_name};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::ending::Failed;
use crate::hook::within;

const WAIT: Duration = Duration::from_secs(60);

/// GitHub asks for a second between consecutive writes in the same command.
pub(crate) fn between_writes() {
    std::thread::sleep(Duration::from_secs(1));
}
const UNREADABLE: &str =
    "GitHub didn’t give a complete answer. Check the pull request on GitHub before trying again.";
const NO_GH: &str =
    "GitHub’s command line program couldn’t run. Check that gh is installed and signed in.";
const MAX: u64 = 16 << 20;

#[derive(Deserialize)]
pub(crate) struct Repository {
    pub id: i64,
    pub full_name: String,
    pub private: bool,
    pub default_branch: String,
}

pub(crate) struct GitHub<'a> {
    repo: &'a str,
}

impl<'a> GitHub<'a> {
    pub fn new(repo: &'a str) -> Result<Self, Failed> {
        if !is_repo_name(repo) {
            return Err(Failed::new(
                "Check the name of this GitHub repository in Git.",
            ));
        }
        Ok(Self { repo })
    }

    pub fn repository(&self, known: Option<i64>) -> Result<Repository, Failed> {
        let data = get(&format!("repos/{}", self.repo), &[])?;
        let repo: Repository = serde_json::from_value(data).map_err(|_| Failed::new(UNREADABLE))?;
        if !repo.full_name.eq_ignore_ascii_case(self.repo)
            || repo.default_branch.is_empty()
            || known.is_some_and(|id| repo.id != id)
        {
            return Err(Failed::new(
                "GitHub returned a different repository or no default branch. Check origin before continuing.",
            ));
        }
        Ok(repo)
    }

    /// Only a pull request from this repository itself can take this push.
    pub fn open_pull(&self, branch: &str, base: &str) -> Result<Option<u32>, Failed> {
        let (owner, _) = self
            .repo
            .split_once('/')
            .ok_or_else(|| Failed::new(UNREADABLE))?;
        let found = get(
            &format!("repos/{}/pulls", self.repo),
            &["-f", "state=open", "-f", &format!("head={owner}:{branch}")],
        )?;
        let rows = found.as_array().ok_or_else(|| Failed::new(UNREADABLE))?;
        let mut pull = None;
        for row in rows {
            let head = &row["head"];
            if !head["repo"]["full_name"]
                .as_str()
                .is_some_and(|name| name.eq_ignore_ascii_case(self.repo))
                || head["ref"] != branch
            {
                continue;
            }
            if pull.is_some() || row["base"]["ref"] != base {
                return Err(Failed::new(
                    "Check the open pull requests for this branch on GitHub. There’s more than one, or the base branch changed.",
                ));
            }
            pull = Some(number(row)?);
        }
        Ok(pull)
    }

    pub fn create(
        &self,
        branch: &str,
        base: &str,
        draft: bool,
        title: &str,
        body: &str,
    ) -> Result<u32, Failed> {
        // `pr create` takes the host in --repo. --head tells it never to push or fork.
        let repo = format!("github.com/{}", self.repo);
        let mut args = vec![
            "pr",
            "create",
            "--repo",
            &repo,
            "--head",
            branch,
            "--base",
            base,
            "--title",
            title,
            "--body-file",
            "-",
        ];
        if draft {
            args.push("--draft");
        }
        let (success, out) = run(&args, Some(body), WAIT)?;
        let url = str::from_utf8(&out).unwrap_or_default().trim_end();
        let number = url
            .rsplit_once('/')
            .and_then(|(_, part)| part.parse::<u32>().ok())
            .filter(|n| {
                *n > 0
                    && success
                    && url.eq_ignore_ascii_case(&nonlinear_wire::pull_url(self.repo, *n))
            });
        number.ok_or_else(|| Failed::new("GitHub didn’t confirm the new pull request. Check the branch on GitHub before trying again."))
    }

    pub fn edit(&self, pull: u32, title: Option<&str>, body: Option<&str>) -> Result<(), Failed> {
        let mut changes = json!({});
        if let Some(title) = title {
            changes["title"] = json!(title);
        }
        if let Some(body) = body {
            changes["body"] = json!(body);
        }
        let path = format!("repos/{}/pulls/{pull}", self.repo);
        let answer = api(&path, &[], Some(("PATCH", &changes.to_string())), WAIT)?;
        if answer.status != 200 {
            return Err(Failed::new(format!(
                "GitHub didn’t confirm the edits to pull request {pull} (HTTP {}). Check it before trying again.",
                answer.status
            )));
        }
        Ok(())
    }

    pub fn ask(&self, merge: &MergeView, wait: Duration) -> Result<GhOutput, Failed> {
        let (path, body) = ask_to_merge(self.repo, merge.number, &merge.commit, &merge.how, false);
        api(&path, &[], Some(("PUT", &body)), wait)
    }

    pub fn poll(&self, number: u32, id: &uuid::Uuid, wait: Duration) -> Result<GhOutput, Failed> {
        api(
            &format!("repos/{}/pulls/{number}/merge-async/{id}", self.repo),
            &[],
            None,
            wait,
        )
    }

    /// Reconfirm the destination as well as the head. A retargeted pull request
    /// may have exactly the commit that the server saw.
    pub fn matches(&self, merge: &MergeView, branch: &str, base: &str) -> Result<bool, Failed> {
        // Use the same states as the server's regular look. A rule can
        // start holding the branch back without a push.
        const VERIFY: &str = r#"
        query Verify($owner:String!, $name:String!, $number:Int!) {
          repository(owner:$owner, name:$name) {
            databaseId
            pullRequest(number:$number) {
              number state isDraft mergeable mergeStateStatus isInMergeQueue
              reviewDecision
              latestOpinionatedReviews(first:20) { totalCount nodes { state } }
              reviewThreads(first:100) { totalCount nodes { isResolved } }
              commits(last:1) { nodes { commit {
                oid statusCheckRollup { contexts(first:100) {
                  totalCount nodes {
                    __typename
                    ... on CheckRun { name status conclusion }
                    ... on StatusContext { context state }
                  }
                } }
              } } }
              headRepository { databaseId } headRefName headRefOid baseRefName
            }
          }
        }"#;
        let (owner, name) = self
            .repo
            .split_once('/')
            .ok_or_else(|| Failed::new(UNREADABLE))?;
        let value = graphql(
            VERIFY,
            json!({"owner":owner,"name":name,"number":merge.number}),
        )?;
        let repo = &value["data"]["repository"];
        let current = &repo["pullRequest"];
        let status = nonlinear_wire::pull_facts::facts(current, &merge.commit).status(false, 0);
        Ok(status.total == merge.checks
            && (status.verdict == nonlinear_wire::PullVerdict::Clean
                || (merge.checks == 0 && status.only_missing_checks()))
            && repo["databaseId"] == merge.github_id
            && current["number"] == merge.number
            && current["state"] == "OPEN"
            && current["isDraft"] == false
            && current["headRepository"]["databaseId"] == merge.github_id
            && current["headRefName"] == branch
            && current["headRefOid"] == merge.commit
            && current["baseRefName"] == base)
    }

    pub fn merged(&self, number: u32, wait: Duration) -> Result<bool, Failed> {
        let path = format!("repos/{}/pulls/{number}/merge", self.repo);
        match api(&path, &[], None, wait)?.status {
            204 => Ok(true),
            404 => Ok(false),
            _ => Err(Failed::new(UNREADABLE)),
        }
    }
}

// A short list is enough here. Any open pull request on either side
// keeps the branch. The query has to succeed as a whole.
const BRANCH: &str = r#"
query Branch($owner:String!, $name:String!, $branch:String!, $ref:String!, $number:Int!) {
  repository(owner:$owner, name:$name) {
    id databaseId defaultBranchRef { name }
    ref(qualifiedName:$ref) { target { oid } }
    pullRequest(number:$number) {
      merged headRefName headRefOid baseRefName isCrossRepository headRepository { databaseId }
    }
    into: pullRequests(states:[OPEN], baseRefName:$branch, first:1) { nodes { number } }
    from: pullRequests(states:[OPEN], headRefName:$branch, first:1) { nodes { number } }
  }
}"#;

const REMOVE: &str = r#"
mutation AfterMerge($input:UpdateRefsInput!) {
  updateRefs(input:$input) { clientMutationId }
}"#;

fn graphql(query: &str, variables: Value) -> Result<Value, Failed> {
    let body = json!({ "query":query, "variables":variables }).to_string();
    let answer = api("graphql", &[], Some(("POST", &body)), WAIT)?;
    let value: Value = serde_json::from_str(&answer.body).map_err(|_| Failed::new(UNREADABLE))?;
    if answer.status != 200 || !value["errors"].is_null() || !value["data"].is_object() {
        return Err(Failed::new(UNREADABLE));
    }
    Ok(value)
}

impl GitHub<'_> {
    pub fn after_merge(
        &self,
        merge: &MergeView,
        branch: &str,
        still_allowed: impl FnOnce() -> bool,
    ) -> Result<String, Failed> {
        use nonlinear_wire::{BranchStays, MergedPull, OpenPull, branch_can_go};
        let Some(local) = &merge.branch_after else {
            return Ok("The branch stays on GitHub.".into());
        };
        between_writes();
        let (owner, name) = self
            .repo
            .split_once('/')
            .ok_or_else(|| Failed::new(UNREADABLE))?;
        let reference = format!("refs/heads/{branch}");
        let value = graphql(
            BRANCH,
            json!({
                "owner":owner, "name":name, "branch":branch, "ref":reference, "number":merge.number
            }),
        )?;
        let repo = &value["data"]["repository"];
        let pr = &repo["pullRequest"];
        let string = |v: &Value| {
            v.as_str()
                .filter(|s| !s.is_empty())
                .map(str::to_owned)
                .ok_or_else(|| Failed::new(UNREADABLE))
        };
        let id = string(&repo["id"])?;
        let default = string(&repo["defaultBranchRef"]["name"])?;
        if repo["databaseId"] != merge.github_id
            || pr["merged"] != true
            || pr["headRefName"] != branch
            || pr["headRefOid"] != merge.commit
            || pr["baseRefName"] != default
            || merge.commit.len() != 40
        {
            return Err(Failed::new(UNREADABLE));
        }
        let mut open = Vec::<OpenPull>::new();
        for side in ["into", "from"] {
            let list: Vec<OpenPull> = serde_json::from_value(repo[side]["nodes"].clone())
                .map_err(|_| Failed::new(UNREADABLE))?;
            open.extend(list);
        }
        let pull = MergedPull {
            branch,
            newest: &string(&repo["ref"]["target"]["oid"])?,
            merged: &merge.commit,
            from_a_copy: pr["isCrossRepository"] != false
                || pr["headRepository"]["databaseId"] != merge.github_id,
            default: &default,
        };
        if let Err(why) = branch_can_go(&pull, &open, local) {
            let reason = match why {
                BranchStays::NotOurs => "Nonlinear didn’t make it for this issue.".into(),
                BranchStays::SomebodyBuildsOnIt(n) => format!("Pull request {n} still uses it."),
                BranchStays::NewCommits => "Its last commit changed.".into(),
                BranchStays::InUse => "Another issue still uses it.".into(),
                BranchStays::FromACopy => "It belongs to another repository.".into(),
                BranchStays::ItCounts => "Merges into it count here.".into(),
            };
            return Ok(format!("The branch stays on GitHub. {reason}"));
        }
        if !still_allowed() {
            return Ok("The branch stays on GitHub. Nonlinear couldn’t confirm the current claims and settings.".into());
        }
        let result = graphql(
            REMOVE,
            json!({"input":{
                "repositoryId":id, "clientMutationId":merge.commit,
                "refUpdates":[{"name":reference, "beforeOid":merge.commit, "afterOid":"0".repeat(40)}]
            }}),
        )?;
        if result["data"]["updateRefs"]["clientMutationId"] != merge.commit {
            return Err(Failed::new(UNREADABLE));
        }
        Ok("GitHub removed the branch. The local branch and worktree stayed in place.".into())
    }
}

fn number(row: &Value) -> Result<u32, Failed> {
    row["number"]
        .as_u64()
        .and_then(|n| u32::try_from(n).ok())
        .filter(|n| *n > 0)
        .ok_or_else(|| Failed::new(UNREADABLE))
}

fn get(path: &str, fields: &[&str]) -> Result<Value, Failed> {
    let answer = api(path, fields, None, WAIT)?;
    if answer.status != 200 {
        return Err(Failed::new(format!(
            "GitHub couldn’t confirm the repository and its pull requests (HTTP {}). Check your access and try again.",
            answer.status
        )));
    }
    serde_json::from_str(&answer.body).map_err(|_| Failed::new(UNREADABLE))
}

fn api(
    path: &str,
    fields: &[&str],
    input: Option<(&str, &str)>,
    wait: Duration,
) -> Result<GhOutput, Failed> {
    let method = input.map_or("GET", |(method, _)| method);
    let mut args = vec![
        "api",
        "-i",
        "--method",
        method,
        "--hostname",
        "github.com",
        "-H",
        "X-GitHub-Api-Version: 2026-03-10",
        path,
    ];
    args.extend_from_slice(fields);
    if input.is_some() {
        args.extend(["--input", "-"]);
    }
    let (success, out) = run(&args, input.map(|(_, body)| body), wait)?;
    GhOutput::read(&out)
        .filter(|answer| success || answer.status >= 400)
        .ok_or_else(|| Failed::new(UNREADABLE))
}

/// As in the server, never interrupt gh while it may be renewing the sign-in.
/// Anonymous files keep it independent of our process even if we stop waiting.
fn run(args: &[&str], input: Option<&str>, wait: Duration) -> Result<(bool, Vec<u8>), Failed> {
    let no_file = |_| Failed::new("Couldn’t prepare a temporary file for GitHub.");
    let mut output = tempfile::tempfile().map_err(no_file)?;
    let mut gh = Command::new("gh");
    for name in GH_TAKEN_OUT {
        gh.env_remove(name);
    }
    let stdin = if let Some(body) = input {
        let mut file = tempfile::tempfile().map_err(no_file)?;
        file.write_all(body.as_bytes()).map_err(no_file)?;
        file.rewind().map_err(no_file)?;
        Stdio::from(file)
    } else {
        Stdio::null()
    };
    gh.args(args)
        .envs(GH_PUT_IN)
        .current_dir("/")
        .process_group(0)
        .stdin(stdin)
        .stdout(output.try_clone().map_err(no_file)?)
        .stderr(Stdio::null());
    let status = within(wait, move || gh.status())
        .ok_or_else(|| Failed::new(UNREADABLE))?
        .map_err(|_| Failed::new(NO_GH))?;
    if status.code() == Some(4) {
        return Err(Failed::new("Sign in to GitHub with gh before continuing."));
    }
    let mut printed = Vec::new();
    output.rewind().map_err(no_file)?;
    output
        .take(MAX)
        .read_to_end(&mut printed)
        .map_err(no_file)?;
    if printed.len() as u64 == MAX {
        return Err(Failed::new(UNREADABLE));
    }
    Ok((status.success(), printed))
}
