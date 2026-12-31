//! Real worktrees on test copies. The only programs the command can find are
//! these two stand-ins. Git's network operations stop at the first one.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use common::fake::{Answer, Fake};
use common::{Agent, Team};
use nonlinear_core::testing::{owner_ctx, stand_in};
use nonlinear_core::{Change, Edit, Field, RepoFacts, RepoSeen, What};
use serde_json::{Value, json};

fn git(folder: &Path, args: &[&str]) -> String {
    let out = Command::new("git")
        .env_clear()
        .env("PATH", "/usr/bin:/bin")
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .current_dir(folder)
        .args(["-c", "user.name=test", "-c", "user.email=test"])
        .args(args)
        .output()
        .unwrap();
    assert!(
        out.status.success(),
        "{args:?} {}",
        String::from_utf8_lossy(&out.stderr)
    );
    String::from_utf8(out.stdout).unwrap()
}

const GIT: &str = r#"
printf '%s\n' "$*" >> "$TOOLS/git.calls"
[ "$1" = -c ] && [ "$3" = -c ] || exit 90
shift 4
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
case "$1" in
    fetch) exit 1 ;;
    push) [ -z "$REFUSE" ] || exit 1
          printf '%s\n' "$*" >> "$TOOLS/pushed" ;;
    check-ignore|remote|show-ref|status|symbolic-ref|worktree) exec /usr/bin/git "$@" ;;
    *) exit 91 ;;
esac
"#;

const GH: &str = r#"
[ "$PWD" = / ] && [ -z "$GH_TOKEN$GH_HOST$GH_REPO$GH_DEBUG" ] && [ "$GH_PROMPT_DISABLED" = 1 ] || exit 85
printf '%s\n' "$*" >> "$TOOLS/gh.calls"
if [ "$1 $2" = 'pr create' ]; then
    [ "$3 $4" = "--repo github.com/$REPO" ] && [ "$5 $6" = "--head $BRANCH" ] || exit 87
    printf '%s' "${10}" > "$TOOLS/title"
    /bin/cat > "$TOOLS/body"
    printf 'https://github.com/%s/pull/7\n' "$REPO"
    exit 0
fi
[ "$1 $2 $3" = 'api -i --method' ] && [ "$5 $6" = '--hostname github.com' ] || exit 89
case "$4 $9" in
    "POST graphql")
        data=$(/bin/cat)
        case "$data" in
            *updateRefs*)
                printf '%s' "$data" > "$TOOLS/update"
                if [ -n "$MOVED" ]; then
                    printf 'HTTP/2.0 200 OK\n\n{"errors":[{}],"data":null}'
                else
                    printf 'HTTP/2.0 200 OK\n\n{"data":{"updateRefs":{"clientMutationId":"%s"}}}' "$HEAD_ID"
                fi ;;
            *"query Verify"*)
                printf 'HTTP/2.0 200 OK\n\n{"data":{"repository":{"databaseId":%s,"pullRequest":{"number":7,"state":"OPEN","isDraft":false,"reviewDecision":null,"latestOpinionatedReviews":{"totalCount":0,"nodes":[]},"reviewThreads":{"totalCount":1,"nodes":[{"isResolved":%s}]},"commits":{"nodes":[{"commit":{"oid":"%s","statusCheckRollup":{"contexts":{"totalCount":1,"nodes":[{"__typename":"StatusContext","context":"build","state":"%s"}]}}}}]},"mergeable":"%s","mergeStateStatus":"%s","isInMergeQueue":false,"headRefName":"%s","headRefOid":"%s","headRepository":{"databaseId":%s},"baseRefName":"main"}}}}' "$RID" "${RESOLVED:-true}" "$HEAD_ID" "${CHECK:-SUCCESS}" "${MERGEABLE:-MERGEABLE}" "${LIVE_STATE:-CLEAN}" "$BRANCH" "$HEAD_ID" "$RID" ;;
            *"query Branch"*)
                printf '%s' "$data" > "$TOOLS/branch-query"
                printf 'HTTP/2.0 200 OK\n\n{"data":{"repository":{"id":"repo","databaseId":%s,"defaultBranchRef":{"name":"main"},"ref":{"target":{"oid":"%s"}},"pullRequest":{"headRefName":"%s","headRefOid":"%s","baseRefName":"main","merged":true,"isCrossRepository":false,"headRepository":{"databaseId":%s}},"into":{"nodes":[%s]},"from":{"nodes":[]}}}}' "$RID" "$HEAD_ID" "$BRANCH" "$HEAD_ID" "$RID" "$DEPENDS" ;;
            *) exit 92 ;;
        esac ;;
    "GET repos/$REPO")
        printf 'HTTP/2.0 200 OK\r\n\r\n{"id":%s,"full_name":"%s","private":%s,"default_branch":"main"}' "$RID" "$REPO" "$PRIVATE" ;;
    "GET repos/$REPO/pulls")
        printf 'HTTP/2.0 200 OK\n\n'
        if [ -n "$OPEN" ]; then
            printf '[{"number":7,"head":{"ref":"%s","repo":{"full_name":"%s"}},"base":{"ref":"main"}}]' "$BRANCH" "$REPO"
        else printf '[]'; fi ;;
    "PATCH repos/$REPO/pulls/7")
        /bin/cat > "$TOOLS/edits"
        printf 'HTTP/2.0 200 OK\n\n{"number":7}' ;;
    "PUT repos/$REPO/pulls/7/merge-async")
        /bin/cat > "$TOOLS/merge"
        [ -z "$LOST" ] || exit 1
        if [ -n "$PENDING" ]; then
            printf 'HTTP/2.0 202 Accepted\n\n{"status":"pending","details":{"uuid":"630b9d5e-3f2a-4f7e-8b0c-2d5f9a8c1e42"}}'
        else printf 'HTTP/2.0 200 OK\n\n{"status":"enqueued"}'; fi ;;
    "GET repos/$REPO/pulls/7/merge-async/630b9d5e-3f2a-4f7e-8b0c-2d5f9a8c1e42")
        printf 'HTTP/2.0 200 OK\n\n{"status":"failed","details":{"message":"The branch changed."}}' ;;
    "GET repos/$REPO/pulls/7/merge") printf 'HTTP/2.0 204 No Content\n\n' ;;
    *) exit 90 ;;
esac
"#;

fn setup(team: &Team, private: bool) -> (Agent<'_>, PathBuf, String) {
    let prefix = team.real("TST");
    let github_id: i64 = prefix[3..].parse().unwrap();
    let repo = format!("somebody/{prefix}");
    let store = &team.server.store;
    store
        .edit(
            &owner_ctx(),
            &[Edit {
                what: What::Team(prefix),
                changes: vec![Change {
                    field: Field::Repos,
                    from: json!([]),
                    to: json!([repo]),
                }],
            }],
        )
        .unwrap();
    store
        .saw_pulls(
            &RepoSeen {
                linked_as: repo.clone(),
                answered_at: store.now(),
                ahead: Some(0),
                last_look: None,
                whole: true,
                facts: Some(RepoFacts {
                    github_id,
                    name: repo.clone(),
                    private,
                    default_branch: "main".into(),
                }),
            },
            &[],
        )
        .unwrap();
    let a = team.agent("agent-a");
    team.issue("A private title");
    let mut branch = team.real("TST-1").to_ascii_lowercase();
    if private {
        branch.push_str("-a-private-title");
    }
    git(&a.folder, &["init", "-q", "-b", "main"]);
    git(&a.folder, &["commit", "-q", "--allow-empty", "-m", "One"]);
    git(
        &a.folder,
        &[
            "remote",
            "add",
            "origin",
            &format!("git@github.com:{repo}.git"),
        ],
    );
    let tools = team.server.folder(&format!("bin-{github_id}"));
    stand_in(&tools.join("git"), GIT);
    stand_in(&tools.join("gh"), GH);
    let a = a
        .with("PATH", tools.to_str().unwrap())
        .with("TOOLS", tools.to_str().unwrap())
        .with("TMPDIR", tools.to_str().unwrap())
        .with("REPO", &repo)
        .with("RID", &github_id.to_string())
        .with("PRIVATE", &private.to_string())
        .with("BRANCH", &branch)
        .with("GH_HOST", "other")
        .with("GH_DEBUG", "1");
    (a, tools, branch)
}

#[test]
fn the_claim_follows_the_folder_and_a_repeat_keeps_its_files() {
    let team = Team::new();
    let (a, _, branch) = setup(&team, true);
    fs::write(a.folder.join(".gitignore"), ".worktrees/\n").unwrap();
    let tree = a.folder.join(".worktrees").join(&branch);
    let answer = a.ok(&["start", "TST-1"]);
    assert_eq!(answer["branch"], branch);
    assert_eq!(answer["made"], true);
    assert_eq!(answer["offline"], true);
    assert_eq!(
        git(&a.folder, &["symbolic-ref", "--short", "HEAD"]),
        "main\n"
    );
    fs::write(tree.join("unfinished"), "keep").unwrap();
    let here = a.at(&tree);
    assert_eq!(here.ok(&["claim", "TST-1"])["already_yours"], true);
    team.server
        .store
        .edit(
            &owner_ctx(),
            &[Edit {
                what: What::Issue(team.real("TST-1")),
                changes: vec![Change {
                    field: Field::Title,
                    from: json!("A private title"),
                    to: json!("A new title"),
                }],
            }],
        )
        .unwrap();
    let again = here.ok(&["start", "TST-1"]);
    assert_eq!(again["made"], false);
    assert_eq!(again["branch"], branch);
    assert_eq!(again["folder"], answer["folder"]);
    assert_eq!(fs::read_to_string(tree.join("unfinished")).unwrap(), "keep");
}

#[test]
fn a_refused_claim_changes_nothing_and_a_failed_start_keeps_the_claim() {
    let team = Team::new();
    let (a, tools, branch) = setup(&team, true);
    let b = team.agent("agent-b");
    b.does(&["claim", "TST-1"]);
    a.fails(2, &["start", "TST-1"]);
    let calls = fs::read_to_string(tools.join("git.calls")).unwrap();
    assert!(
        !calls.contains("fetch") && !calls.contains("worktree add"),
        "{calls}"
    );
    b.does(&["unclaim", "TST-1"]);
    let there = nonlinear_wire::work_folder(&a.folder, &branch, false);
    fs::create_dir_all(&there).unwrap();
    fs::write(there.join("unfinished"), "keep").unwrap();
    let why = a.fails(1, &["start", "TST-1"]);
    assert!(why.contains("claim") && why.contains("folder"), "{why}");
    assert_eq!(team.shown("TST-1")["crew"], "agent-a");
    assert_eq!(
        fs::read_to_string(there.join("unfinished")).unwrap(),
        "keep"
    );
}

#[test]
fn a_public_pull_contains_only_the_agent_text_the_issue_id_and_the_board_mark() {
    let team = Team::new();
    let (a, tools, branch) = setup(&team, false);
    git(&a.folder, &["branch", &branch]);
    let tree = nonlinear_wire::work_folder(&a.folder, &branch, false);
    assert_eq!(a.ok(&["start", "TST-1"])["made"], false);
    let here = a.at(&tree);
    fs::write(tree.join("not committed"), "keep").unwrap();
    let before = git(&tree, &["rev-parse", "HEAD"]);
    assert!(here.fails(1, &["pr"]).contains("--title"));
    assert!(!tools.join("pushed").exists());
    let title = "Quotes ' and $(nothing)";
    let text = "First line\n$(nothing)\n\"Second\"";
    let said = here.does(&["pr", "--draft", "--title", title, "--text", text]);
    assert!(
        said.contains("not committed") && said.contains("/pull/7"),
        "{said}"
    );
    let body = fs::read_to_string(tools.join("body")).unwrap();
    let id = team.real("TST-1");
    assert!(
        body.starts_with(&format!("Fixes {id}\n\n<!-- nonlinear:")),
        "{body}"
    );
    assert!(body.ends_with(&format!(" -->\n\n{text}")), "{body}");
    assert!(!body.contains("private title"));
    assert_eq!(fs::read_to_string(tools.join("title")).unwrap(), title);
    let pushed = fs::read_to_string(tools.join("pushed")).unwrap();
    assert!(
        pushed.contains(&format!("HEAD:refs/heads/{branch}")) && !pushed.contains("force"),
        "{pushed}"
    );
    let open = here.with("OPEN", "1");
    open.does(&["pr"]);
    assert!(!tools.join("edits").exists());
    open.does(&["pr", "--title", title]);
    let changes: Value = serde_json::from_slice(&fs::read(tools.join("edits")).unwrap()).unwrap();
    assert_eq!(changes, json!({"title":title}));
    open.does(&["pr", "--text", text]);
    let changes: Value = serde_json::from_slice(&fs::read(tools.join("edits")).unwrap()).unwrap();
    assert_eq!(changes, json!({"body":body}));
    open.fails(1, &["pr", "--part"]);
    open.does(&["pr", "--part", "--text", text]);
    let changes: Value = serde_json::from_slice(&fs::read(tools.join("edits")).unwrap()).unwrap();
    assert_eq!(
        changes,
        json!({"body":body.replacen("Fixes ", "Part of ", 1)})
    );
    assert_eq!(
        fs::read_to_string(tree.join("not committed")).unwrap(),
        "keep"
    );
    assert_eq!(git(&tree, &["rev-parse", "HEAD"]), before);
    assert_eq!(
        fs::read_to_string(tools.join("gh.calls"))
            .unwrap()
            .matches("pr create")
            .count(),
        1
    );
}

#[test]
fn a_closed_board_supplies_no_private_words_to_a_public_pull_request() {
    let team = Team::new();
    let (a, tools, branch) = setup(&team, false);
    a.does(&["start", "TST-1"]);
    let closed = tools.join("closed");
    fs::create_dir(&closed).unwrap();
    let here = a
        .at(&nonlinear_wire::work_folder(&a.folder, &branch, false))
        .with("NONLINEAR_HOME", closed.to_str().unwrap());
    assert_eq!(here.ok(&["pr", "--title", "Public"])["number"], 7);
    let body = fs::read_to_string(tools.join("body")).unwrap();
    assert_eq!(body, team.real("Fixes TST-1"));
}

#[test]
fn an_unexpected_push_destination_and_a_refused_push_never_open_a_pull_request() {
    let team = Team::new();
    let (a, tools, branch) = setup(&team, true);
    git(
        &a.folder,
        &[
            "update-ref",
            &format!("refs/remotes/origin/{branch}"),
            "HEAD",
        ],
    );
    assert_eq!(a.ok(&["start", "TST-1"])["made"], false);
    let here = a.at(&nonlinear_wire::work_folder(&a.folder, &branch, false));
    // The repository became public since the board last looked.
    here.with("PRIVATE", "false")
        .fails(1, &["pr", "--title", "Public"]);
    assert!(!tools.join("pushed").exists());
    assert!(here.with("REFUSE", "1").fails(1, &["pr"]).contains("push"));
    git(
        &here.folder,
        &[
            "remote",
            "set-url",
            "--push",
            "origin",
            "git@github.com:a/b",
        ],
    );
    here.fails(1, &["pr"]);
    let calls = fs::read_to_string(tools.join("git.calls")).unwrap();
    assert_eq!(calls.matches(" push ").count(), 1, "{calls}");
    assert!(!calls.contains("--force"));
    assert!(!tools.join("body").exists());
}

#[test]
fn a_merge_names_the_checked_commit_and_a_lost_reply_only_leads_to_a_read() {
    let team = Team::new();
    let (a, tools, branch) = setup(&team, true);
    let tree = nonlinear_wire::work_folder(&a.folder, &branch, false);
    a.does(&["start", "TST-1"]);
    let here = a.at(&tree);
    // Without a clean pull request, the real server refuses before gh can run.
    here.fails(2, &["merge"]);
    assert!(!tools.join("gh.calls").exists());

    // The stand-in gives a yes without a minute's wait for the second check.
    let data = tools.join("test-board");
    fs::create_dir(&data).unwrap();
    let name = team.real("AGENT-A");
    fs::write(data.join("keys.json"), json!({name: "key"}).to_string()).unwrap();
    fs::write(data.join("read.key"), "read").unwrap();
    let github_id: i64 = team.real("TST")[3..].parse().unwrap();
    let sha = "1".repeat(40);
    let answer =
        json!({"github_id": github_id, "commit": sha, "how":"merge", "number":7,"checks":1});
    let choice = tools.join("goes");
    let _server = Fake::on(&data, move |seen| {
        let op = &seen.json()["op"]["to_merge"];
        assert_eq!(op["branch"], branch);
        assert_eq!(op["number"], 7);
        let mut answer = answer.clone();
        if choice.exists() {
            answer["branch_after"] =
                json!({"made_for_its_issue":true, "counts":["main"], "in_use":false});
        }
        Answer::ok(answer)
    });
    let allowed = here.with("NONLINEAR_HOME", data.to_str().unwrap());
    let pushed = allowed.with("HEAD_ID", &"2".repeat(40));
    pushed.fails(2, &["merge", "7"]);
    let allowed = allowed.with("HEAD_ID", &sha);
    allowed
        .with("MERGEABLE", "UNKNOWN")
        .fails(2, &["merge", "7"]);
    allowed
        .with("LIVE_STATE", "BLOCKED")
        .fails(2, &["merge", "7"]);
    allowed.with("RESOLVED", "false").fails(2, &["merge", "7"]);
    allowed.with("CHECK", "PENDING").fails(2, &["merge", "7"]);
    assert!(!tools.join("merge").exists());
    assert_eq!(allowed.ok(&["merge", "7"])["status"], "enqueued");
    let sent: Value = serde_json::from_slice(&fs::read(tools.join("merge")).unwrap()).unwrap();
    assert_eq!(
        sent,
        json!({"sha":sha, "merge_method":"merge", "merge_action":"default"})
    );
    let refused = allowed.with("PENDING", "1").fails(1, &["merge", "7"]);
    assert!(refused.contains("The branch changed."), "{refused}");
    assert_eq!(
        allowed.with("LOST", "1").ok(&["merge", "7"])["status"],
        "merged"
    );
    let calls = fs::read_to_string(tools.join("gh.calls")).unwrap();
    assert_eq!(calls.matches("--method PUT").count(), 3, "{calls}");
    assert!(calls.lines().last().unwrap().ends_with("/pulls/7/merge"));
    assert!(!calls.contains("DELETE"));
    assert!(!tools.join("branch-query").exists());

    fs::write(tools.join("goes"), "").unwrap();
    assert_eq!(allowed.ok(&["merge", "7"])["status"], "enqueued");
    let merged = allowed.with("LOST", "1");
    let needed = merged
        .with("DEPENDS", r#"{"number":8}"#)
        .ok(&["merge", "7"]);
    assert!(needed["branch"].as_str().unwrap().contains("8"));
    assert!(!tools.join("update").exists());
    let raced = merged.with("MOVED", "1").ok(&["merge", "7"]);
    assert_eq!(raced["status"], "merged");
    assert!(raced["branch"].as_str().unwrap().contains("didn’t confirm"));
    let removed = merged.ok(&["merge", "7"]);
    assert!(removed["branch"].as_str().unwrap().contains("removed"));
    let update: Value = serde_json::from_slice(&fs::read(tools.join("update")).unwrap()).unwrap();
    let reference = git(&tree, &["symbolic-ref", "HEAD"]);
    assert_eq!(
        update["variables"]["input"]["refUpdates"],
        json!([{
            "name":reference.trim(), "beforeOid":sha, "afterOid":"0".repeat(40)
        }])
    );
}
