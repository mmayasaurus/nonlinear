//! A real server with a stand-in for gh. GraphQL fixtures follow the public schema in
//! the plan. The query was also accepted on a public repository for two points.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;
#[path = "common/review.rs"]
mod review;

use std::cell::Cell;
use std::fs::{self, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::slice;
use std::sync::OnceLock;
use std::thread;
use std::time::{Duration, Instant};

use common::open::{LONG, Open, until};
use nonlinear_core::testing::{owner_ctx, stand_in};
use nonlinear_core::{Change, Edit, Field, NewIssue, What};
use nonlinear_server::{Asking, Settings};
use nonlinear_wire::{CopyKind, PullState};
use serde_json::{Value, json};
use tempfile::TempDir;

const REPO: &str = "somebody/something";
/// Longer than the usual 200 ms between looks, where no call should come.
const A_WHILE: Duration = Duration::from_millis(400);
/// GitHub's clock, and the same in its other two ways. That of the Mac says something else.
const DATE: &str = "Sun, 27 Dec 2026 01:00:00 GMT";
const NOW: i64 = 1_798_333_200;
const BEFORE: &str = "2026-12-27T00:59:00Z";

/// Records the command and its input, then answers by repository and page.
const SCRIPT: &str = r#"d=${0%/*}
n=0
while [ -f "$d/calls/$n" ]; do n=$((n+1)); done
key="$7"
if [ "$7" = graphql ]; then
    # Only the fixture's plain names and cursors are used as file names.
    IFS= read -r input
    printf '%s' "$input" > "$d/input$n"
    field() {
        rest=${input##*\"$1\":\"}
        if [ "$rest" = "$input" ]; then value=""; else value=${rest%%\"*}; fi
    }
    field owner; owner=$value
    field name; name=$value
    field open; open=$value
    field closed; key="repos/$owner/$name/$open$value"
    case "$input" in
        *'query Details('*) field checks; key="details$value" ;;
        *'query Replies('*) key=replies ;;
        *'query Originals('*) key=originals ;;
        *'query ReviewFile('*) key=file ;;
        *'query ConfirmReview('*) key=confirm ;;
        *'mutation ReplyToThread('*) key=reply ;;
        *'mutation ResolveThread('*) key=resolve ;;
        *'mutation CommentOnPull('*) key=comment ;;
    esac
fi
{
    echo "$key"
    for word in "$@"; do printf '%s\n' "$word"; done
    echo "== $PWD"
    awk 'BEGIN { for (name in ENVIRON) print name }'
} > "$d/call"
echo one >> "$d/began"
trap 'echo one >> "$d/ended"' EXIT
mv "$d/call" "$d/calls/$n"
if [ -p "$d/hangs" ]; then
    cat "$d/hangs" > /dev/null &
    waits=$!
    echo one >> "$d/waiting"
    trap 'echo TERM > "$d/term"; kill $waits; exit 1' TERM
    wait $waits
fi
a="$d/answers/$(printf %s "$key" | tr -c 'A-Za-z0-9' '_')"
[ -d "$a" ] || a="$d/answers/other"
cat "$a/printed"
read -r status < "$a/exit"
exit "$status"
"#;

/// The script, which has been started once. macOS looks at each new file when it is started for
/// the first time, and that can take longer than a test waits. So all tests here share one, and
/// nobody measures anything before this gives it back.
fn started() -> &'static Path {
    static STARTED: OnceLock<PathBuf> = OnceLock::new();
    STARTED.get_or_init(|| {
        let folder = Path::new(env!("CARGO_TARGET_TMPDIR"));
        // In a folder of its own first, because these tests may run twice at the same time.
        let own = TempDir::new_in(folder).unwrap();
        stand_in(&own.path().join("gh"), SCRIPT);
        let script = folder.join("gh-for-tests");
        fs::rename(own.path().join("gh"), &script).unwrap();
        script
    })
}

struct Gh {
    dir: TempDir,
}

/// One time that it was started.
#[derive(Debug, Clone)]
struct Call {
    key: String,
    input: Option<Value>,
    words: Vec<String>,
    folder: String,
    names: Vec<String>,
}

impl Call {
    fn address(&self) -> &str {
        &self.key
    }
}

impl Gh {
    fn new() -> Gh {
        let gh = Gh {
            dir: TempDir::new().unwrap(),
        };
        for folder in ["calls", "answers"] {
            fs::create_dir(gh.dir.path().join(folder)).unwrap();
        }
        fs::write(gh.dir.path().join("date"), DATE).unwrap();
        gh.install();
        // Empty successful response for the sign-in check and repository picker.
        gh.prints("other", 0, &answer(200, &[], ""));
        gh
    }

    fn path(&self) -> PathBuf {
        self.dir.path().join("gh")
    }

    /// A link, so that the script finds what belongs to this test beside the name that it was
    /// started by.
    fn install(&self) {
        symlink(started(), self.path()).unwrap();
    }

    fn prints(&self, address: &str, exit: i32, printed: &str) {
        let plain = |c: char| if c.is_ascii_alphanumeric() { c } else { '_' };
        let answers = self.dir.path().join("answers");
        let name: String = address.chars().map(plain).collect();
        // All of it at once, because it may be asked for just now.
        let new = self.dir.path().join("new-answer");
        fs::create_dir(&new).unwrap();
        fs::write(new.join("printed"), printed).unwrap();
        fs::write(new.join("exit"), exit.to_string()).unwrap();
        let old = self.dir.path().join("old-answer");
        let _ = fs::rename(answers.join(&name), &old);
        fs::rename(new, answers.join(&name)).unwrap();
        let _ = fs::remove_dir_all(old);
    }

    fn has(&self, repo: &str, pulls: &[Value]) {
        self.prints(
            &all_of(repo),
            0,
            &answer(200, &[], &page(repo, pulls).to_string()),
        );
    }

    fn calls(&self) -> Vec<Call> {
        let folder = self.dir.path().join("calls");
        let count = fs::read_dir(&folder).unwrap().count();
        let read = |n: usize| {
            let said = fs::read_to_string(folder.join(n.to_string())).unwrap();
            let (words, rest) = said.split_once("== ").unwrap();
            let mut rest = rest.lines().map(str::to_owned);
            let (key, words) = words.split_once('\n').unwrap();
            let input = fs::read_to_string(self.dir.path().join(format!("input{n}")))
                .ok()
                .map(|text| serde_json::from_str(&text).unwrap());
            Call {
                input,
                key: key.into(),
                words: words.lines().map(str::to_owned).collect(),
                folder: rest.next().unwrap(),
                names: rest.collect(),
            }
        };
        (0..count).map(read).collect()
    }

    /// How often it was asked for something that begins like this.
    fn asked(&self, address: &str) -> usize {
        let calls = self.calls();
        calls
            .iter()
            .filter(|one| one.address().starts_with(address))
            .count()
    }

    /// From now on each one waits until `goes_on`.
    fn hangs(&self) {
        let pipe = self.dir.path().join("hangs");
        let made = Command::new("mkfifo").arg(&pipe).status().unwrap();
        assert!(made.success());
    }

    /// From now on none hangs, and the one that does goes on. Says whether it came to its end.
    fn goes_on(&self) -> bool {
        let aside = self.dir.path().join("aside");
        if fs::rename(self.dir.path().join("hangs"), &aside).is_err() {
            return true;
        }
        let since = Instant::now();
        while since.elapsed() < LONG {
            // Opened in both ways, this waits for nobody.
            let pipe = OpenOptions::new().read(true).write(true).open(&aside);
            let _ = pipe.and_then(|mut pipe| pipe.write_all(b"go on"));
            thread::sleep(Duration::from_millis(5));
            if !self.is_at_work() {
                return true;
            }
        }
        false
    }

    /// The one that was started last hasn't come to its end. If somebody ended it hard it would
    /// seem so for ever, and `goes_on` sees that.
    fn is_at_work(&self) -> bool {
        let count = |name: &str| {
            let said = fs::read_to_string(self.dir.path().join(name));
            said.unwrap_or_default().lines().count()
        };
        count("began") > count("ended")
    }
}

impl Drop for Gh {
    fn drop(&mut self) {
        // Nothing of a test is left behind, however it ended.
        self.goes_on();
    }
}

fn all_of(repo: &str) -> String {
    format!("repos/{repo}/")
}

fn page(repo: &str, all: &[Value]) -> Value {
    let (closed, open): (Vec<_>, Vec<_>) = all
        .iter()
        .partition(|one| matches!(one["state"].as_str(), Some("CLOSED" | "MERGED")));
    let end = json!({"hasNextPage":false,"endCursor":null});
    json!({"data":{
        "rateLimit":{"limit":5000,"cost":2,"remaining":4500,"resetAt":"2026-12-27T01:30:00Z"},
        "repository":{
            "nameWithOwner":repo,"databaseId":if repo == REPO {1000} else {2000},
            "isPrivate":false,"defaultBranchRef":{"name":"main"},
            "open":{"nodes":open,"pageInfo":end},
            "closed":{"nodes":closed,"pageInfo":end}
        }
    }})
}

fn answer(status: u16, headers: &[(&str, &str)], body: &str) -> String {
    let mut said = format!("HTTP/2.0 {status} Some words\r\n");
    if !headers.iter().any(|(name, _)| *name == "Date") {
        said.push_str(&format!("Date: {DATE}\r\n"));
    }
    for (name, value) in headers {
        said.push_str(&format!("{name}: {value}\r\n"));
    }
    said + "\r\n" + body
}

fn lines(all: &[Value]) -> String {
    all.iter().map(|one| format!("{one}\n")).collect()
}

/// An open one with a passing check, at its current head.
fn pull(number: u32, branch: &str, updated_at: &str) -> Value {
    json!({
        "number":number,"title":"Say hello","body":"","state":"OPEN","isDraft":false,
        "createdAt":updated_at,"updatedAt":updated_at,"mergedAt":null,"closedAt":null,
        "headRefName":branch,"headRefOid":"1234567","baseRefName":"main",
        "headRepository":{"nameWithOwner":REPO},"isCrossRepository":false,"author":{"__typename":"User","id":"1","login":"agent-a"},"viewerDidAuthor":true,
        "isInMergeQueue":false,"mergeable":"MERGEABLE","mergeStateStatus":"CLEAN","reviewDecision":null,
        "latestOpinionatedReviews":{"totalCount":0,"nodes":[]},
        "reviewThreads":{"totalCount":0,"nodes":[]},
        "commits":{"nodes":[{"commit":{"oid":"1234567","statusCheckRollup":{
            "contexts":{"totalCount":1,"nodes":[{"__typename":"CheckRun","name":"Build","status":"COMPLETED","conclusion":"SUCCESS"}]}
        }}}]}
    })
}

fn merged(mut one: Value, at: &str) -> Value {
    one["state"] = json!("MERGED");
    for time in ["mergedAt", "closedAt", "updatedAt"] {
        one[time] = json!(at);
    }
    one
}

fn asking(gh: &Gh) -> Asking {
    Asking {
        gh: vec![gh.path()],
        patience: Duration::from_secs(30),
        // Each time starts a few programs, and other work goes on here too.
        every: Duration::from_millis(200),
        soon: Duration::from_millis(100),
        ..Asking::default()
    }
}

fn open_with(gh: &Gh, change: impl FnOnce(&mut Asking)) -> Open {
    Open::with(|settings| settings.github = changed(gh, change))
}

fn changed(gh: &Gh, change: impl FnOnce(&mut Asking)) -> Asking {
    let mut asking = asking(gh);
    change(&mut asking);
    asking
}

fn open(gh: &Gh) -> Open {
    open_with(gh, |_| ())
}

fn link(s: &Open, from: &[&str], to: &[&str]) {
    let edit = Edit {
        what: What::Team("TST".into()),
        changes: vec![Change {
            field: Field::Repos,
            from: json!(from),
            to: json!(to),
        }],
    };
    s.store.edit(&owner_ctx(), &[edit]).unwrap();
}

fn now(s: &Open) -> Value {
    s.asks(&json!("github")).ok()
}

fn status(s: &Open, id: &str) -> String {
    s.store.view_issue(id).unwrap().status_kind
}

fn notices(s: &Open) -> Vec<String> {
    let asks = s.store.open_asks().unwrap();
    let about = asks.into_iter().map(|one| one.question);
    about.filter(|words| words.contains("GitHub")).collect()
}

/// Waits for so many more questions than there were.
fn some_more(gh: &Gh, more: usize) {
    let wanted = gh.calls().len() + more;
    until("more questions", || gh.calls().len() >= wanted);
}

// ---- All of it ----

#[test]
fn a_pull_request_moves_its_issue() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    gh.has(REPO, &[pull(7, "tst-1-one", BEFORE)]);
    link(&s, &[], &[REPO]);
    until("it to be in review", || status(&s, &id) == "review");
    gh.has(
        REPO,
        &[merged(pull(7, "tst-1-one", BEFORE), "2026-12-27T01:05:00Z")],
    );
    until("it to need a check", || status(&s, &id) == "needs_check");
    let row = s.asks(&json!({ "rows": { "these": [id] } })).ok();
    let mark = json!({ "repo": REPO, "number": 7, "state": "merged", "from_outside": false });
    assert_eq!(row["rows"][0]["pulls"], json!([mark]));
    let github = now(&s);
    assert_eq!(github["gh"], "fine");
    let looked_at = s.store.now();
    assert_eq!(
        github["repos"],
        json!([{ "name": REPO, "looked_at": looked_at, "gone": false, "trouble": null }])
    );
    // The log names no repository.
    let log = s.lines.all().join("\n");
    assert!(
        !log.contains(REPO) && log.contains("GitHub is responding"),
        "{log}"
    );
}

#[test]
fn a_merged_pull_request_can_still_name_the_branch_below_it_in_a_stack() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    let mut one = pull(7, &id, BEFORE);
    one["baseRefName"] = json!("below");
    gh.has(REPO, slice::from_ref(&one));
    link(&s, &[], &[REPO]);
    until("in review", || status(&s, &id) == "review");
    // As an older answer had it, without the base of the stack.
    let mut one = merged(one, "2026-12-27T01:05:00Z");
    gh.has(REPO, slice::from_ref(&one));
    until("merged", || {
        s.store.view_issue(&id).unwrap().pulls[0].state == PullState::Merged
    });
    assert_eq!(status(&s, &id), "review");
    one["stack"] = json!({"baseRefName":"main"});
    gh.has(REPO, &[one]);
    let address = all_of(REPO);
    let before = gh.asked(&address);
    until("the next answer to be saved", || {
        gh.asked(&address) >= before + 2
    });
    assert_eq!(status(&s, &id), "needs_check");
    assert!(
        gh.calls()
            .iter()
            .any(|call| call.input.as_ref().is_some_and(|body| body["query"]
                .as_str()
                .unwrap()
                .contains("stack { baseRefName }")))
    );
}

/// A repository is linked in the middle of a long rest.
#[test]
fn a_new_repository_is_looked_at_at_once() {
    let gh = Gh::new();
    let s = open_with(&gh, |asking| asking.every = Duration::from_secs(3600));
    link(&s, &[], &["a/b"]);
    until("the first look", || gh.asked("repos/a/b/") == 1);
    link(&s, &["a/b"], &["a/b", REPO]);
    until("the look at the other", || gh.asked("repos/somebody/") == 1);
    thread::sleep(A_WHILE);
    assert_eq!(gh.asked("repos/a/b/"), 1, "it has had its turn");
}

/// And one that a second team links is looked at anew, though nothing has changed there.
#[test]
fn a_second_team_gets_what_is_open() {
    let gh = Gh::new();
    let s = open_with(&gh, |asking| asking.every = Duration::from_secs(2));
    s.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    let new = NewIssue {
        team: Some("OTH".into()),
        ..serde_json::from_value(json!({ "title": "Theirs" })).unwrap()
    };
    let id = s.store.create_issue(&owner_ctx(), new, true).unwrap();
    gh.has(REPO, &[pull(7, "oth-1", BEFORE)]);
    link(&s, &[], &[REPO]);
    until("the first look", || {
        !now(&s)["repos"][0]["looked_at"].is_null()
    });
    assert_eq!(gh.asked("repos/"), 1);
    let edit = Edit {
        what: What::Team("OTH".into()),
        changes: vec![Change {
            field: Field::Repos,
            from: json!([]),
            to: json!([REPO]),
        }],
    };
    s.store.edit(&owner_ctx(), &[edit]).unwrap();
    until("their issue to be in review", || {
        status(&s, &id) == "review"
    });
    assert!(gh.asked("repos/") >= 2);
}

// ---- The program ----

#[test]
fn it_isnt_there_and_comes_later() {
    let gh = Gh::new();
    fs::remove_file(gh.path()).unwrap();
    let s = open(&gh);
    assert_eq!(now(&s)["gh"], "not_there");
    let why = s.asks(&json!("repos_to_choose")).refused(502);
    assert!(why.contains("Install it from cli.github.com"), "{why}");
    // Nobody misses it until a repository is linked.
    thread::sleep(A_WHILE);
    assert_eq!(notices(&s), [""; 0]);
    link(&s, &[], &[REPO]);
    until("a notice", || notices(&s).len() == 1);
    gh.install();
    assert_eq!(now(&s)["gh"], "fine");
    until("the notice to go", || notices(&s).is_empty());
    until("a look", || gh.asked("repos/") > 0);
}

/// Looking for the program costs little, but not hundreds of times a second for as long as it
/// isn't there.
#[test]
fn one_that_isnt_there_is_looked_for_as_seldom_as_everything_else() {
    let gh = Gh::new();
    fs::remove_file(gh.path()).unwrap();
    let s = open_with(&gh, |asking| asking.every = LONG);
    link(&s, &[], &[REPO]);
    until("a notice", || notices(&s).len() == 1);
    // The notice itself is a change too, after which it looks once more.
    thread::sleep(A_WHILE);
    gh.install();
    // Long enough for a call that shouldn't come.
    thread::sleep(2 * A_WHILE);
    assert_eq!(gh.calls().len(), 0);
    // Whoever opens the page doesn't wait for that.
    assert_eq!(now(&s)["gh"], "fine");
    until("a look", || gh.asked("repos/") > 0);
}

#[test]
fn not_signed_in_is_one_notice_and_goes_by_itself() {
    let no_key = answer(
        401,
        &[],
        "{\"message\":\"Bad credentials\",\"status\":\"401\"}",
    );
    for (exit, printed) in [(4, String::new()), (1, no_key)] {
        let gh = Gh::new();
        gh.prints("other", exit, &printed);
        let s = open(&gh);
        link(&s, &[], &[REPO]);
        until("a notice", || notices(&s).len() == 1);
        assert_eq!(now(&s)["gh"], "not_signed_in");
        some_more(&gh, 5);
        assert_eq!(notices(&s).len(), 1);
        let all = "SELECT count(*) FROM asks WHERE question LIKE '%GitHub%'";
        assert_eq!(common::one::<i64>(&s.store, all), 1);
        // Only something that costs nothing is asked meanwhile.
        assert_eq!(gh.asked("repos/"), 0);
        let why = s.asks(&json!("repos_to_choose")).refused(502);
        assert!(why.starts_with("Sign in to GitHub"), "{why}");
        // Somebody signs in, and the page hears of it.
        let at = common::one::<i64>(&s.store, "SELECT max(id) FROM events");
        let mut page = s.follow(at);
        page.changes();
        gh.prints("other", 0, &answer(200, &[], ""));
        until("the notice to go", || notices(&s).is_empty());
        while !page.changes()["parts"]
            .as_array()
            .unwrap()
            .contains(&json!("teams"))
        {}
        assert_eq!(now(&s)["gh"], "fine");
        until("a look", || gh.asked("repos/") > 0);
    }
}

/// Waits until nobody asks any more, though `meanwhile` happens again and again.
fn until_nobody_asks(gh: &Gh, meanwhile: impl Fn()) {
    let quiet = Cell::new(0);
    until("the questions to end", || {
        meanwhile();
        let before = gh.calls().len();
        thread::sleep(Duration::from_millis(400));
        let same = gh.calls().len() == before;
        quiet.set(if same { quiet.get() + 1 } else { 0 });
        quiet.get() == 3
    });
}

/// While a page is open it is looked for often, and not for ever.
#[test]
fn a_page_that_is_open_has_it_looked_for_more_often() {
    let with = |soon_for: Duration| {
        let gh = Gh::new();
        gh.prints("other", 4, "");
        let s = open_with(&gh, |asking| {
            asking.every = Duration::from_secs(3600);
            asking.soon_for = soon_for;
            asking.open_for = Duration::from_secs(2);
        });
        (gh, s)
    };
    let (gh, s) = with(Duration::from_secs(3600));
    // Nothing is linked, and no page is open: nobody wants to know.
    thread::sleep(A_WHILE);
    assert_eq!(gh.calls().len(), 0);
    assert_eq!(now(&s)["gh"], "not_signed_in");
    until("many questions", || {
        now(&s);
        gh.calls().len() > 5
    });
    // The page is closed.
    until_nobody_asks(&gh, || ());

    // Or it stays open for longer than anybody takes to sign in.
    let (gh, s) = with(Duration::from_millis(1));
    assert_eq!(now(&s)["gh"], "not_signed_in");
    until_nobody_asks(&gh, || drop(now(&s)));
}

#[test]
fn no_internet_is_silent_and_tried_again() {
    let gh = Gh::new();
    gh.prints("other", 1, "");
    let s = open(&gh);
    let since = s.store.now();
    link(&s, &[], &[REPO]);
    some_more(&gh, 3);
    until("it to be away", || {
        now(&s)["gh"] == json!({ "away": { "since": since } })
    });
    s.clock.advance(5000);
    some_more(&gh, 3);
    assert_eq!(
        now(&s)["gh"],
        json!({ "away": { "since": since } }),
        "since the first time"
    );
    assert_eq!(notices(&s), [""; 0]);
    let said = s.lines.all();
    let silent = said
        .iter()
        .filter(|line| line.contains("GitHub isn’t responding"));
    assert_eq!(silent.count(), 1, "one line, and not one a minute");
    // GitHub itself can be down as well.
    gh.prints("other", 1, &answer(502, &[], "<html>"));
    some_more(&gh, 3);
    assert!(now(&s)["gh"]["away"].is_object());
    gh.has(REPO, &[]);
    gh.prints("other", 0, &answer(200, &[], ""));
    until("a look", || !now(&s)["repos"][0]["looked_at"].is_null());
    assert_eq!(now(&s)["gh"], "fine");
}

#[test]
fn one_that_hangs_isnt_ended_and_no_second_one_starts() {
    let gh = Gh::new();
    gh.hangs();
    let mut s = open_with(&gh, |asking| asking.patience = Duration::from_millis(300));
    link(&s, &[], &[REPO]);
    until("it to be away", || now(&s)["gh"]["away"].is_object());
    until("it to begin", || gh.calls().len() == 1);
    // Whoever asks meanwhile gets no answer, and no other one starts.
    s.asks(&json!("repos_to_choose")).refused(502);
    thread::sleep(A_WHILE);
    assert_eq!(gh.calls().len(), 1);
    assert!(gh.is_at_work());
    // When the server stops, that takes no longer, and `gh` is still there.
    assert!(s.stop() < Duration::from_secs(20));
    assert!(gh.is_at_work());
    assert!(gh.goes_on(), "somebody has ended it");
    assert!(!gh.dir.path().join("term").exists());
}

#[test]
fn one_that_was_slow_is_followed_by_the_next() {
    let gh = Gh::new();
    gh.hangs();
    // The next ones have to answer within this too, and each starts several programs.
    let s = open_with(&gh, |asking| asking.patience = Duration::from_secs(3));
    link(&s, &[], &[REPO]);
    until("it to be away", || now(&s)["gh"]["away"].is_object());
    until("it to begin", || gh.calls().len() == 1);
    assert!(gh.goes_on());
    until("the next ones", || {
        now(&s)["gh"] == "fine" && gh.asked("repos/") > 0
    });
}

#[test]
fn one_that_hangs_for_long_is_asked_to_end() {
    let gh = Gh::new();
    gh.hangs();
    let s = open_with(&gh, |asking| {
        asking.patience = Duration::from_millis(200);
        asking.gives_up = Duration::from_millis(1500);
    });
    link(&s, &[], &[REPO]);
    let term = gh.dir.path().join("term");
    until("it to be away", || now(&s)["gh"]["away"].is_object());
    until("it to be asked", || term.exists());
    until("the next one", || gh.calls().len() > 1);
}

/// The real program, with an environment that would lead the real `gh` astray.
#[test]
fn it_never_gets_a_key_or_a_repository_from_outside() {
    let gh = Gh::new();
    let top = TempDir::new().unwrap();
    let mut child = Command::new(env!("CARGO_BIN_EXE_nonlinear-server"))
        .arg("--window-for-tests")
        .env_clear()
        .env("PATH", "/usr/bin:/bin")
        .env("HOME", top.path())
        .env("TMPDIR", top.path())
        .env("NONLINEAR_HOME", top.path().join("data"))
        .env("NONLINEAR_PORT", "0")
        .env("NONLINEAR_GH", gh.path())
        .env("GH_CONFIG_DIR", top.path())
        .envs(
            [
                "GH_TOKEN",
                "GITHUB_TOKEN",
                "GH_ENTERPRISE_TOKEN",
                "GITHUB_ENTERPRISE_TOKEN",
                "GH_HOST",
                "GH_REPO",
                "GH_DEBUG",
                "DEBUG",
                "GH_FORCE_TTY",
                "CLICOLOR_FORCE",
                "GH_REFRESH_LOG_PATH",
            ]
            .map(|name| (name, "somewhere else")),
        )
        // A folder in a repository.
        .current_dir(env!("CARGO_MANIFEST_DIR"))
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    let mut address = String::new();
    let mut said = BufReader::new(child.stdout.take().unwrap());
    said.read_line(&mut address).unwrap();
    let (here, key) = address.trim().split_once("/#key=").unwrap();
    let call = json!({
        "request_id": uuid::Uuid::new_v4(), "place": { "program": "window", "folder": "/" },
        "op": { "window": "github" },
    });
    let mut answer = ureq::post(format!("{here}/v1/call"))
        .header("Authorization", format!("Bearer {key}"))
        .header("Origin", here)
        .send(call.to_string())
        .unwrap();
    let answer: Value = serde_json::from_str(&answer.body_mut().read_to_string().unwrap()).unwrap();
    child.kill().unwrap();
    child.wait().unwrap();
    assert_eq!(answer["ok"]["gh"], "fine", "{answer}");
    let call = &gh.calls()[0];
    assert_eq!(call.folder, "/");
    let ours = call.names.iter().filter(|name| {
        ["GH_", "GITHUB_", "DEBUG", "CLICOLOR", "NO_COLOR"]
            .iter()
            .any(|start| name.starts_with(start))
    });
    let mut ours: Vec<&str> = ours.map(String::as_str).collect();
    ours.sort_unstable();
    let wanted = [
        "GH_CONFIG_DIR",
        "GH_NO_UPDATE_NOTIFIER",
        "GH_PROMPT_DISABLED",
        "GH_TELEMETRY",
        "NO_COLOR",
    ];
    assert_eq!(ours, wanted);
    assert!(call.names.contains(&"HOME".to_owned()));
}

#[test]
fn only_known_calls_leave() {
    let gh = Gh::new();
    let s = open(&gh);
    gh.has(REPO, &[pull(7, "tst-1", BEFORE)]);
    link(&s, &[], &[REPO, "a/b"]);
    s.asks(&json!("repos_to_choose")).ok();
    until("looks at both", || {
        gh.asked("repos/a/b/") > 2 && gh.asked("repos/somebody/") > 2
    });
    let calls = gh.calls();
    assert!(calls.iter().any(|call| call.words[6] == "graphql"));
    for call in calls {
        if let Some(input) = &call.input {
            assert_eq!(
                call.words,
                [
                    "api",
                    "-i",
                    "--method",
                    "POST",
                    "--hostname",
                    "github.com",
                    "graphql",
                    "--input",
                    "-"
                ]
            );
            let query = include_str!("../src/github/questions/look.graphql");
            assert!(query.starts_with("query ") && !query.contains("mutation"));
            assert_eq!(input["query"], query);
            assert!(matches!(
                call.address(),
                "repos/somebody/something/" | "repos/a/b/"
            ));
        } else {
            assert_eq!(
                call.words[..6],
                ["api", "-i", "--method", "GET", "--hostname", "github.com"]
            );
            assert!(matches!(
                call.address(),
                "rate_limit" | "user/repos?sort=pushed&per_page=100"
            ));
        }
    }
}

// ---- What GitHub answers ----

#[test]
fn a_branch_here_and_a_reused_login_do_not_grant_permission_to_move_an_issue() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    let mut one = pull(7, &id, BEFORE);
    one["viewerDidAuthor"] = json!(false);
    gh.has(REPO, &[one]);
    link(&s, &[], &[REPO]);
    let counts = || {
        s.store
            .view_issue(&id)
            .unwrap()
            .pulls
            .first()
            .and_then(|p| p.work.as_ref())
            .map(|w| w.counts)
    };
    until("the pull request", || counts() == Some(false));
    let grant = |id: &str| {
        gh.prints(
            &format!("repos/{REPO}/collaborators/agent-a/permission"),
            0,
            &answer(200, &[], &json!({"id":id,"permission":"write"}).to_string()),
        )
    };
    grant("1");
    let was = s.store.git_work("TST").unwrap().repos.remove(0);
    let mut to = was.clone();
    to.trust_push = true;
    s.store.work_repo(&owner_ctx(), REPO, &was, &to).unwrap();
    assert!(
        !s.store.git_work("TST").unwrap().repos[0]
            .trusted
            .iter()
            .any(|a| a.author_id == "1")
    );
    until("permission for this account", || counts() == Some(true));
    gh.prints(
        &format!("repos/{REPO}/collaborators/agent-a/permission"),
        1,
        &answer(503, &[], ""),
    );
    some_more(&gh, 4);
    assert_eq!(now(&s)["gh"], "fine");
    assert_eq!(counts(), Some(true));
    gh.prints(
        &format!("repos/{REPO}/collaborators/agent-a/permission"),
        1,
        &answer(404, &[], "{}"),
    );
    until("a failed permission check", || {
        now(&s)["repos"][0]["trouble"].is_string()
    });
    let attempts = || {
        gh.calls()
            .iter()
            .filter(|c| c.key.ends_with("/permission"))
            .count()
    };
    let before = attempts();
    thread::sleep(A_WHILE);
    assert!(attempts() <= before + 3);
    assert_eq!(counts(), Some(true));
    grant("2");
    until("the login now belongs to someone else", || {
        counts() == Some(false)
    });
}

#[test]
fn a_rename_on_the_last_page_still_warns_both_issues() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    let other = s.issue("Two");
    let mut one = pull(7, &id, BEFORE);
    let mut two = pull(8, &other, BEFORE);
    let head = "a".repeat(40);
    let base = "b".repeat(40);
    one["headRefOid"] = json!(head);
    one["baseRefOid"] = json!(base);
    one["files"] = json!({"totalCount":301,"nodes":[]});
    two["files"] = json!({"totalCount":1,"nodes":[{"path":"before","changeType":"MODIFIED"}]});
    for page in 1..=4 {
        let files = if page == 4 {
            vec![json!({"filename":"after","previous_filename":"before","status":"renamed"})]
        } else {
            (0..100)
                .map(|n| json!({"filename":format!("src/{page}/{n}"),"status":"modified"}))
                .collect()
        };
        gh.prints(
            &format!("repos/{REPO}/pulls/7/files?per_page=100&page={page}"),
            0,
            &answer(200, &[], &json!(files).to_string()),
        );
    }
    gh.prints(
        &format!("repos/{REPO}/pulls/7"),
        0,
        &answer(
            200,
            &[],
            &json!({"base":base,"head":head,"repo":1000,"total":301}).to_string(),
        ),
    );
    let mut huge = pull(9, "other", BEFORE);
    huge["headRefOid"] = json!("c".repeat(40));
    huge["baseRefOid"] = json!(base);
    huge["files"] = json!({"totalCount":3001,"nodes":[]});
    gh.has(REPO, &[one, two, huge]);
    link(&s, &[], &[REPO]);
    until("both names of the renamed file", || {
        !s.store.shared_work(&id).unwrap().is_empty()
    });
    let shared = s.store.shared_work(&other).unwrap();
    assert_eq!(shared[0].issue, id);
    assert_eq!(shared[0].files[0].path, "before");
    assert!(
        !gh.calls()
            .iter()
            .any(|call| call.key.contains("/pulls/9/files"))
    );
}

#[test]
fn a_second_look_checks_the_same_head_and_uses_the_names_from_github() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    let mut one = pull(7, &id, BEFORE);
    gh.has(REPO, slice::from_ref(&one));
    link(&s, &[], &[REPO]);
    let says = || {
        s.store
            .view_issue(&id)
            .unwrap()
            .pulls
            .first()
            .map(|p| p.standing(s.store.now()))
            .unwrap_or_default()
    };
    until("the first look", || {
        says().contains("Waiting for confirmation")
    });
    s.clock.advance(45_000);
    until("a second look", || says().contains("Ready to merge"));
    let mut partial = page(REPO, slice::from_ref(&one));
    partial["errors"] = json!([{"message":"private words"}]);
    gh.prints(&all_of(REPO), 1, &answer(200, &[], &partial.to_string()));
    until("a partial response", || {
        now(&s)["repos"][0]["trouble"].is_string()
    });
    s.clock.advance(301_000);
    assert!(says().contains("Ready to merge"));
    s.clock.advance(300_000);
    assert!(says().contains("Current status unknown"));
    assert!(!s.lines.all().join(" ").contains("private words"));
    one["isDraft"] = json!(true);
    one["mergeable"] = json!("CONFLICTING");
    one["mergeStateStatus"] = json!("UNSTABLE");
    one["latestOpinionatedReviews"] = json!({"totalCount":3,"nodes":[
        {"state":"CHANGES_REQUESTED","author":{"login":"agent-a"}},
        {"state":"APPROVED","author":{"login":"agent-b"}},
        {"state":"CHANGES_REQUESTED","author":null}
    ]});
    one["reviewThreads"] = json!({"totalCount":2,"nodes":[{"isResolved":false,"isOutdated":true}]});
    one["commits"]["nodes"][0]["commit"]["statusCheckRollup"]["contexts"] = json!({"totalCount":3,"nodes":[
        {"__typename":"CheckRun","name":"Build","status":"COMPLETED","conclusion":"STALE",
         "checkSuite":{"app":{"slug":"github-actions"}},
         "detailsUrl":format!("https://github.com/{REPO}/actions/runs/1/job/42")},
        {"__typename":"StatusContext","context":"Format","state":"PENDING"},
        {"__typename":"CheckRun","name":"Tests","status":"COMPLETED","conclusion":"NEW"}
    ]});
    gh.has(REPO, &[one]);
    until("all the reasons", || says().contains("Build"));
    for reason in [
        "Draft",
        "1 check failed",
        "> Build",
        "1 check still running",
        "Merge conflict",
        "An optional check",
        "requested changes",
        "1 open review thread",
        "couldn’t be checked",
        "Some check results are still unknown",
    ] {
        assert!(says().contains(reason), "{}", says());
    }
    let view = s.store.view_issue(&id).unwrap();
    assert_eq!(
        view.pulls[0].details.as_ref().unwrap().requested_by,
        ["agent-a"]
    );
    let rows = s.asks(&json!({"rows":{"these":[id]}})).ok();
    assert_eq!(rows["rows"][0]["pulls"][0]["status"]["verdict"], "blocked");
    assert!(!rows.to_string().contains("Build"));
    assert!(!rows["rows"][0]["pulls"].to_string().contains("agent-a"));
    let path = format!("repos/{REPO}/actions/jobs/42/logs");
    let log = json!({"check_log":{"id":id,"job":"42"}});
    assert!(says().contains("job 42"));
    s.call(&s.reader_key(), &log).refused(404);
    s.window(&json!({"check_log":{"id":id,"job":"41"}}))
        .refused(404);
    assert!(
        !gh.calls()
            .iter()
            .any(|call| call.address().ends_with("/logs"))
    );
    let body = format!(
        "not shown\n{}\n2027-01-02T10:11:12.1234567Z \u{1b}[31mlast line\u{1b}[0m\n",
        "line\n".repeat(198)
    );
    gh.prints(&path, 0, &answer(200, &[], &body));
    let read = s.call(&s.crew_key(), &log).ok();
    let text = read.as_str().unwrap();
    assert!(text.contains(nonlinear_wire::OUTSIDE));
    assert!(text.contains("> last line"));
    assert!(!text.contains("not shown"));
    assert!(!s.lines.all().join(" ").contains("last line"));
}

#[test]
fn a_rename_changes_the_variables_and_keeps_the_repo_number() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    let one = pull(7, &id, BEFORE);
    gh.has(REPO, slice::from_ref(&one));
    link(&s, &[], &[REPO]);
    until("it to be in review", || status(&s, &id) == "review");
    let mut renamed = page(REPO, &[one]);
    renamed["data"]["repository"]["nameWithOwner"] = json!("a/new");
    for name in ["a/new", REPO] {
        gh.prints(&all_of(name), 0, &answer(200, &[], &renamed.to_string()));
    }
    until("the new name", || gh.asked("repos/a/new/") >= 2);
    assert_eq!(now(&s)["repos"][0]["name"], "a/new");
}

fn on_pages(gh: &Gh, key: &str, all: &[Value], size: usize) {
    let pages: Vec<_> = all.chunks(size).collect();
    for (n, items) in pages.iter().enumerate().rev() {
        let mut response = page(REPO, items);
        if n + 1 < pages.len() {
            response["data"]["repository"][key]["pageInfo"] =
                json!({"hasNextPage":true,"endCursor":format!("page{}", n+2)});
        }
        let cursor = if n == 0 {
            String::new()
        } else {
            format!("page{}", n + 1)
        };
        gh.prints(
            &(all_of(REPO) + &cursor),
            0,
            &answer(200, &[], &response.to_string()),
        );
    }
}

#[test]
fn three_hundred_across_rounds_and_one_that_comes_twice() {
    let gh = Gh::new();
    let s = open(&gh);
    let ids: Vec<String> = (0..60).map(|n| s.issue(&format!("Issue {n}"))).collect();
    let time = |minute: usize| format!("2026-12-2{}T{:02}:{:02}:00Z", 6, minute / 60, minute % 60);
    // The newest first. The oldest ones have the issues.
    let mut all: Vec<Value> = (0..300_usize)
        .map(|n| {
            let number = u32::try_from(300 - n).unwrap();
            let branch = ids.get(299 - n).map_or("no-id", |id| id);
            pull(number, branch, &time(600 - n))
        })
        .collect();
    // Something changed while the pages were read, so the last of one is the first of the next.
    all.insert(30, all[29].clone());
    on_pages(&gh, "open", &all, 30);
    link(&s, &[], &[REPO]);
    until("all to be in review", || {
        ids.iter().all(|id| status(&s, id) == "review")
    });
    let pulls = "SELECT count(*) FROM pull_requests";
    assert_eq!(common::one::<i64>(&s.store, pulls), 300);
    assert!(gh.asked("repos/somebody/something/page11") > 0);

    // Merges while the Mac slept need three pages.
    let later = |n: usize| format!("2026-12-27T02:{:02}:00Z", 59 - n % 60);
    let changed: Vec<Value> = (0..60)
        .map(|n| {
            merged(
                pull(u32::try_from(60 - n).unwrap(), &ids[59 - n], BEFORE),
                &later(n),
            )
        })
        .collect();
    on_pages(&gh, "closed", &changed, 20);
    until("all to need a check", || {
        ids.iter().all(|id| status(&s, id) == "needs_check")
    });
}

#[test]
fn later_pages_cannot_date_a_draft_or_skip_a_merge() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    let mut draft = pull(1, &id, BEFORE);
    draft["isDraft"] = json!(true);
    let mut first = page(REPO, &[draft, merged(pull(2, "old", BEFORE), BEFORE)]);
    first["data"]["repository"]["open"]["pageInfo"] =
        json!({"hasNextPage":true,"endCursor":"next"});
    // Hold the second page until the owner has moved the issue.
    first["data"]["rateLimit"]["remaining"] = json!(1);
    gh.prints(&all_of(REPO), 0, &answer(200, &[], &first.to_string()));
    gh.prints(
        &(all_of(REPO) + "next"),
        0,
        &answer(200, &[], &page(REPO, &[]).to_string()),
    );
    link(&s, &[], &[REPO]);
    let pause = waits(&s);
    until("the draft", || {
        !s.store.view_issue(&id).unwrap().pulls.is_empty()
    });
    s.clock.advance(1000);
    s.store.set_status(&owner_ctx(), &id, "progress").unwrap();
    // This close predates the HTTP Date but follows the newest close on the first pass.
    let closed = merged(pull(3, "other", BEFORE), "2026-12-27T00:59:59Z");
    let mut next = page(REPO, &[pull(1, &id, BEFORE), closed]);
    next["data"]["repository"]["closed"]["pageInfo"] =
        json!({"hasNextPage":true,"endCursor":"older"});
    // GitHub's clock advances with the Mac's while we wait for the reset.
    let date = [("Date", "Sun, 27 Dec 2026 01:30:02 GMT")];
    gh.prints(&all_of(REPO), 0, &answer(200, &date, &next.to_string()));
    gh.prints(
        &(all_of(REPO) + "older"),
        0,
        &answer(200, &[], &page(REPO, &[]).to_string()),
    );
    s.clock.advance(pause);
    until("the draft to open", || {
        s.store.view_issue(&id).unwrap().pulls[0].state == PullState::Open
    });
    assert_eq!(status(&s, &id), "progress");
    until("the older merges", || {
        gh.asked(&(all_of(REPO) + "older")) > 0
    });
}

#[test]
fn half_a_look_is_none() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    let one = pull(1, &id, BEFORE);
    let mut half = page(REPO, slice::from_ref(&one));
    half["errors"] = json!([{"type":"OTHER"}]);
    let mut first = page(REPO, &[]);
    first["data"]["repository"]["open"]["pageInfo"] = json!({"hasNextPage":true,"endCursor":"bad"});
    gh.prints(&all_of(REPO), 0, &answer(200, &[], &first.to_string()));
    gh.prints(
        &(all_of(REPO) + "bad"),
        0,
        &answer(200, &[], &half.to_string()),
    );
    link(&s, &[], &[REPO]);
    until("the cursor to fail", || {
        now(&s)["repos"][0]["trouble"].is_string()
    });
    assert_eq!(status(&s, &id), "todo");
    gh.has(REPO, &[one]);
    until("the whole answer", || status(&s, &id) == "review");
}

#[test]
fn a_link_to_somewhere_else_isnt_followed() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    let away = "<https://example.com/repositories/1000/pulls?page=2>; rel=\"next\"";
    let one = pull(1, &id, "2026-12-27T02:00:00Z");
    gh.prints(
        &all_of(REPO),
        0,
        &answer(200, &[("Link", away)], &page(REPO, &[one]).to_string()),
    );
    link(&s, &[], &[REPO]);
    until("it to be in review", || status(&s, &id) == "review");
    some_more(&gh, 3);
    assert!(
        gh.calls()
            .iter()
            .all(|call| !call.address().contains("page=2"))
    );
}

/// One that GitHub gives in a way that nobody knows doesn't hold up the others.
#[test]
fn a_line_that_cant_be_read_is_left_out() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    gh.has(REPO, &[json!({"number":"x"}), pull(1, &id, BEFORE)]);
    link(&s, &[], &[REPO]);
    until("it to be in review", || status(&s, &id) == "review");
    let log = s.lines.all().join("\n");
    assert!(
        log.contains("Couldn’t read 1 pull request in this repository."),
        "{log}"
    );
    // If all are like that, it is no empty repository.
    gh.has("a/b", &[json!({}), json!({})]);
    link(&s, &[REPO], &["a/b"]);
    until("a look", || gh.asked("repos/a/b/") >= 2);
    some_more(&gh, 2);
    assert!(now(&s)["repos"][0]["looked_at"].is_null());
}

/// GitHub answers, and in a way that Nonlinear doesn't know. That goes on until somebody mends
/// it, so the owner has to see it.
#[test]
fn a_repository_of_which_nothing_can_be_read_is_told_as_one_without_an_answer() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    gh.has(REPO, &[json!({}), json!({})]);
    link(&s, &[], &[REPO]);
    let trouble = || now(&s)["repos"][0]["trouble"].clone();
    until("the word about it", || trouble().is_string());
    assert!(now(&s)["repos"][0]["looked_at"].is_null());
    some_more(&gh, 4);
    let count = |words: &str| {
        let log = s.lines.all();
        log.iter().filter(|line| line.contains(words)).count()
    };
    assert_eq!(count("Couldn’t read one GitHub repository"), 1);
    // Not once more each minute.
    assert_eq!(
        count("Couldn’t read 2 pull requests in this repository."),
        1
    );
    gh.has(REPO, &[pull(1, &id, BEFORE)]);
    until("it to be in review", || status(&s, &id) == "review");
    until("the word to go", || trouble().is_null());
}

/// A truncated list is never enough to declare a pull request clean.
#[test]
fn what_is_left_out_is_told() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    let mut one = pull(1, &id, BEFORE);
    one["reviewThreads"]["totalCount"] = json!(101);
    gh.has(REPO, &[one, json!(null)]);
    link(&s, &[], &[REPO]);
    until("the word about it", || {
        now(&s)["repos"][0]["trouble"].is_string()
    });
    assert!(
        s.store.view_issue(&id).unwrap().pulls[0]
            .standing(s.store.now())
            .contains("review threads")
    );
}

#[test]
fn an_answer_that_was_cut_off_is_none() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    let mut body = page(REPO, &[pull(1, &id, BEFORE)]);
    body["errors"] = json!([]);
    let page = answer(200, &[], &body.to_string());
    gh.prints(&all_of(REPO), 1, &page);
    link(&s, &[], &[REPO]);
    until("tries", || gh.asked("repos/") >= 3);
    assert_eq!(status(&s, &id), "todo");
    gh.prints(&all_of(REPO), 0, &page);
    until("it to be in review", || status(&s, &id) == "review");
}

/// A program for new versions of packages copies the notes of the package into its description,
/// and strangers wrote those.
#[test]
fn only_a_person_can_name_an_issue_in_a_description() {
    let gh = Gh::new();
    let s = open(&gh);
    let ids = [1, 2, 3, 4].map(|n| s.issue(&format!("Issue {n}")));
    let by = |number: u32, by: Value| {
        let mut one = pull(number, "a-branch", BEFORE);
        (one["author"]["__typename"], one["body"]) = (by, json!(format!("Fixes TST-{number}")));
        one
    };
    let mut no_word = by(3, json!(null));
    no_word.as_object_mut().unwrap().remove("author");
    let all = [
        by(1, json!("Bot")),
        by(2, json!(null)),
        no_word,
        by(4, json!("User")),
    ];
    gh.has(REPO, &all);
    link(&s, &[], &[REPO]);
    until("the last to be in review", || {
        status(&s, &ids[3]) == "review"
    });
    for id in &ids[..3] {
        assert_eq!(status(&s, id), "todo");
        assert!(s.store.view_issue(id).unwrap().pulls.is_empty());
    }
}

/// By the difference between the two clocks when it answered.
#[test]
fn what_came_first_is_told_by_the_time_of_the_same_answer() {
    let gh = Gh::new();
    let s = open(&gh);
    let ids = [1, 2, 3].map(|n| s.issue(&format!("Issue {n}")));
    let by_hand = |id: &str| {
        let set = s.store.set_status(&owner_ctx(), id, "progress");
        set.unwrap();
    };
    by_hand(&ids[0]);
    s.clock.advance(10 * 60_000);
    by_hand(&ids[1]);
    // Both were opened a minute before GitHub answered. That is after the first and before the
    // second.
    let all = [pull(1, "tst-1", BEFORE), pull(2, "tst-2", BEFORE)];
    gh.has(REPO, &all);
    link(&s, &[], &[REPO]);
    until("the first to be in review", || {
        status(&s, &ids[0]) == "review"
    });
    assert_eq!(status(&s, &ids[1]), "progress");
    let shown = s.store.view_issue(&ids[1]).unwrap().pulls;
    assert_eq!(shown[0].number, 2);
    // An answer that doesn't say what time it is.
    let three = pull(3, "tst-3", "2026-12-27T02:00:00Z");
    let page = answer(200, &[], &page(REPO, &[three]).to_string());
    let silent = page.replace(&format!("Date: {DATE}\r\n"), "");
    assert_ne!(silent, page);
    gh.prints(&all_of(REPO), 0, &silent);
    let is_shown = || !s.store.view_issue(&ids[2]).unwrap().pulls.is_empty();
    until("the third to be shown", is_shown);
    assert_eq!(status(&s, &ids[2]), "todo");
}

/// The Mac is closed while `gh` waits, and opened in the morning. Then nobody can tell when
/// GitHub gave this answer, so it is asked again.
#[test]
fn an_answer_with_a_sleep_of_the_mac_in_it_is_none() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    s.store.set_status(&owner_ctx(), &id, "progress").unwrap();
    s.clock.advance(10 * 60_000);
    let one = pull(1, "tst-1", BEFORE);
    gh.has(REPO, slice::from_ref(&one));
    link(&s, &[], &[REPO]);
    until("it to be in review", || status(&s, &id) == "review");
    gh.hangs();
    until("one to wait", || gh.dir.path().join("waiting").exists());
    let asked = gh.calls().len();
    let merged = merged(one, "2026-12-27T05:00:00Z");
    let date = [("Date", "Sun, 27 Dec 2026 09:00:00 GMT")];
    gh.prints(
        &all_of(REPO),
        0,
        &answer(200, &date, &page(REPO, &[merged]).to_string()),
    );
    s.clock.advance(8 * 60 * 60_000);
    assert!(gh.goes_on());
    until("it to be merged", || {
        s.store.view_issue(&id).unwrap().pulls[0].state == PullState::Merged
    });
    assert_eq!(status(&s, &id), "needs_check");
    assert!(gh.calls().len() > asked);
    assert_eq!(now(&s)["gh"], "fine");
    // And nobody was told that GitHub was away.
    let log = s.lines.all().join("\n");
    assert!(!log.contains("GitHub isn’t responding"), "{log}");
}

/// GitHub doesn't say when a draft became ready. The last look saw that it wasn't.
#[test]
fn a_draft_that_becomes_ready_counts_from_the_last_look() {
    for (what, wanted) in [("news", "review"), ("half", "progress")] {
        let gh = Gh::new();
        let s = open(&gh);
        let id = s.issue("One");
        let mut one = pull(1, "tst-1", BEFORE);
        one["isDraft"] = json!(true);
        let mut nodes = vec![one.clone()];
        if what == "half" {
            nodes.push(json!({"number":2}));
        }
        gh.has(REPO, &nodes);
        link(&s, &[], &[REPO]);
        until("the draft to be shown", || {
            !s.store.view_issue(&id).unwrap().pulls.is_empty()
        });
        s.store.set_status(&owner_ctx(), &id, "progress").unwrap();
        s.clock.advance(5 * 60_000);
        // One of them may have begun before that.
        some_more(&gh, 3);
        (one["isDraft"], one["updatedAt"]) = (json!(false), json!("2026-12-27T03:00:00Z"));
        // Five minutes have passed for GitHub as well.
        let date = [("Date", "Sun, 27 Dec 2026 01:05:00 GMT")];
        gh.prints(
            &all_of(REPO),
            0,
            &answer(200, &date, &page(REPO, &[one]).to_string()),
        );
        until("it to be open", || {
            let pulls = s.store.view_issue(&id).unwrap().pulls;
            pulls[0].state == PullState::Open
        });
        assert_eq!(status(&s, &id), wanted, "{what}");
    }
}

/// GitHub gives up on a question that takes it too long, so one large repository is enough.
#[test]
fn one_that_github_cant_answer_for_holds_up_no_other() {
    let gh = Gh::new();
    let other = "somebody/other";
    let page = answer(
        200,
        &[],
        &page(REPO, &[pull(1, "tst-1-one", BEFORE)]).to_string(),
    );
    // An error, and an answer that ends in the middle.
    gh.prints(&all_of(REPO), 1, &answer(502, &[], "<html>Unicorn!</html>"));
    let s = open(&gh);
    let ids = [s.issue("One"), s.issue("Two")];
    let mut theirs = pull(2, "tst-2-two", BEFORE);
    theirs["headRepository"]["nameWithOwner"] = json!(other);
    gh.has(other, &[theirs]);
    link(&s, &[], &[REPO, other]);
    until("the second to be seen", || status(&s, &ids[1]) == "review");
    let trouble = "Nonlinear couldn’t read this repository on GitHub. It will keep trying.";
    let repo = |name: &str| {
        let all = now(&s)["repos"].as_array().unwrap().clone();
        all.into_iter().find(|one| one["name"] == name).unwrap()
    };
    assert_eq!(repo(REPO)["trouble"], trouble);
    assert_eq!(repo(REPO)["gone"], false);
    assert_eq!(repo(REPO)["looked_at"], Value::Null);
    assert_eq!(repo(other)["trouble"], Value::Null);
    // A partial answer still leaves the issue alone.
    gh.prints(&all_of(REPO), 1, &page);
    let (first, second) = (gh.asked(&all_of(REPO)), gh.asked(&all_of(other)));
    until("some rounds", || {
        gh.asked(&all_of(REPO)) >= first + 3 && gh.asked(&all_of(other)) >= second + 3
    });
    assert_eq!(repo(REPO)["trouble"], trouble);
    assert_eq!(status(&s, &ids[0]), "todo", "half a look is none");
    let github = now(&s);
    assert_eq!(github["gh"], "fine");
    // The log has it once when it begins, and once when it is over.
    let count = |words: &str| {
        let log = s.lines.all();
        log.iter().filter(|line| line.contains(words)).count()
    };
    let (begins, ends) = (
        "Couldn’t read one GitHub repository",
        "Nonlinear can read that GitHub repository again",
    );
    assert_eq!((count(begins), count(ends)), (1, 0));
    assert_eq!(count("GitHub isn’t responding"), 0);
    assert!(!s.lines.all().join("\n").contains(REPO));
    assert_eq!(notices(&s), [""; 0]);
    gh.prints(&all_of(REPO), 0, &page);
    until("the first to be seen", || status(&s, &ids[0]) == "review");
    until("the word to go", || repo(REPO)["trouble"].is_null());
    assert_eq!((count(begins), count(ends)), (1, 1));
}

// ---- Limits ----

/// Waits until nobody may ask, and says until when by the clock of the Mac.
fn waits(s: &Open) -> i64 {
    until("GitHub to be left alone", || {
        now(s)["gh"]["waits"].is_object()
    });
    now(s)["gh"]["waits"]["until"].as_i64().unwrap() - s.store.now()
}

#[test]
fn a_limit_waits_as_long_as_github_says() {
    let too_much = "{\"message\":\"You have exceeded a secondary rate limit.\"}";
    let reset = (NOW + 600).to_string();
    let used_up = [
        ("X-Ratelimit-Remaining", "0"),
        ("X-Ratelimit-Reset", reset.as_str()),
        ("X-Ratelimit-Resource", "core"),
    ];
    for (status, headers, wanted) in [
        (403, vec![("Retry-After", "90")], 90_000),
        (429, vec![("Retry-After", "90")], 90_000),
        (200, vec![("Retry-After", "90")], 90_000),
        // It is ten minutes until then by GitHub's clock, whatever the Mac's says.
        (403, used_up.to_vec(), 601_000),
        (
            403,
            vec![
                ("X-Ratelimit-Remaining", "499"),
                ("X-Ratelimit-Reset", reset.as_str()),
            ],
            601_000,
        ),
        (200, used_up.to_vec(), 601_000),
        // It says nothing: a minute, and then longer each time.
        (403, vec![], 60_000),
        (429, vec![], 60_000),
    ] {
        let gh = Gh::new();
        let s = open(&gh);
        let id = s.issue("One");
        let (body, exit) = match status {
            200 if headers[0].0 == "Retry-After" => {
                (json!({"errors":[{"type":"RATE_LIMITED"}]}).to_string(), 1)
            }
            200 => (page(REPO, &[pull(1, &id, BEFORE)]).to_string(), 0),
            _ => (too_much.to_owned(), 1),
        };
        gh.prints(&all_of(REPO), exit, &answer(status, &headers, &body));
        link(&s, &[], &[REPO]);
        let what = format!("{status} {headers:?}");
        assert_eq!(waits(&s), wanted, "{what}");
        let before = gh.calls().len();
        thread::sleep(Duration::from_millis(200));
        s.asks(&json!("repos_to_choose")).refused(502);
        s.clock.advance(wanted - 1);
        thread::sleep(Duration::from_millis(200));
        assert_eq!(gh.calls().len(), before, "{what}");
        assert_eq!(notices(&s), [""; 0]);
        if exit == 0 {
            // That answer was a good one all the same.
            assert_eq!(crate::status(&s, &id), "review");
        }
        s.clock.advance(1);
        if headers.is_empty() {
            assert_eq!(waits(&s), 120_000, "{what}");
        } else {
            until("the next question", || gh.calls().len() > before);
        }
    }
}

/// GitHub has two counters that are both called `core`, and each says something else about
/// what is left.
#[test]
fn two_counters_with_one_name() {
    let gh = Gh::new();
    let s = open(&gh);
    let counter = |left: &str, reset: i64| {
        let reset = reset.to_string();
        let headers = [
            ("X-Ratelimit-Remaining", left),
            ("X-Ratelimit-Reset", reset.as_str()),
            ("X-Ratelimit-Resource", "core"),
        ];
        answer(200, &headers, "")
    };
    gh.prints("rate_limit", 0, &counter("4980", NOW + 3000));
    gh.prints(&all_of(REPO), 0, &counter("0", NOW + 600));
    link(&s, &[], &[REPO, "a/b"]);
    assert_eq!(waits(&s), 601_000);
    assert_eq!(gh.asked("repos/a/b/"), 0);
}

#[test]
fn a_404_is_asked_once_an_hour() {
    let not_found = "{\"message\":\"Not Found\",\"status\":\"404\"}";
    let no_right = "{\"message\":\"Resource not accessible by personal access token\"}";
    let left = ("X-Ratelimit-Remaining", "4000");
    let forbidden = r#"{"data":{"repository":null},"errors":[{"type":"FORBIDDEN"}]}"#;
    for (status, body) in [(404, not_found), (403, no_right), (200, forbidden)] {
        let gh = Gh::new();
        let s = open(&gh);
        gh.has(REPO, &[pull(1, "no-id", BEFORE)]);
        gh.prints(&all_of("a/gone"), 1, &answer(status, &[left], body));
        link(&s, &[], &["a/gone", REPO]);
        until("many looks at the other", || {
            gh.asked("repos/somebody/") > 5
        });
        assert_eq!(gh.asked("repos/a/gone/"), 1);
        let github = now(&s);
        assert_eq!(github["gh"], "fine");
        let gone = |at: usize| github["repos"][at]["gone"].clone();
        assert_eq!((gone(0), gone(1)), (json!(true), json!(false)));
    }
    // An hour later it can be there again.
    let gh = Gh::new();
    let s = open_with(&gh, |asking| asking.gone = Duration::from_millis(300));
    gh.prints(&all_of(REPO), 1, &answer(404, &[left], not_found));
    link(&s, &[], &[REPO]);
    until("it to be gone", || now(&s)["repos"][0]["gone"] == true);
    let mut empty = page(REPO, &[]);
    empty["data"]["repository"]["defaultBranchRef"] = Value::Null;
    gh.prints(&all_of(REPO), 0, &answer(200, &[], &empty.to_string()));
    until("it to be back", || now(&s)["repos"][0]["gone"] == false);
}

/// Somebody else has the name by now.
#[test]
fn another_repository_under_the_same_name_is_gone_too() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("One");
    gh.has(REPO, &[pull(1, "no-id", BEFORE)]);
    link(&s, &[], &[REPO]);
    until("a look", || !now(&s)["repos"][0]["looked_at"].is_null());
    let mut theirs = page(REPO, &[pull(1, &id, "2026-12-27T02:00:00Z")]);
    theirs["data"]["repository"]["databaseId"] = json!(2000);
    gh.prints(&all_of(REPO), 0, &answer(200, &[], &theirs.to_string()));
    until("it to be gone", || now(&s)["repos"][0]["gone"] == true);
    assert_eq!(status(&s, &id), "todo");
}

// ---- To choose from ----

#[test]
fn what_can_be_linked_comes_with_all_pages_and_without_what_is_archived() {
    let gh = Gh::new();
    let s = open(&gh);
    let one = |name: &str, archived: bool| {
        json!({ "id": 1, "full_name": name, "private": true, "default_branch": "main",
                "pushed_at": "2026-12-27T01:00:00Z", "archived": archived })
    };
    let next = "<https://api.github.com/user/repos?sort=pushed&per_page=100&page=2>; rel=\"next\"";
    let first = lines(&[
        one("a/new", false),
        one("a/old", true),
        one("a/twice", false),
    ]);
    let mut never = one("org/theirs", false);
    never["pushed_at"] = Value::Null;
    let second = lines(&[one("a/twice", false), never, one("a/b c", false)]);
    let address = "user/repos?sort=pushed&per_page=100";
    gh.prints(address, 0, &answer(200, &[("Link", next)], &first));
    gh.prints(&format!("{address}&page=2"), 0, &answer(200, &[], &second));
    let choice = |name: &str, at: Value| json!({ "name": name, "private": true, "pushed_at": at });
    assert_eq!(
        s.asks(&json!("repos_to_choose")).ok(),
        json!([
            choice("a/new", json!(NOW * 1000)),
            choice("a/twice", json!(NOW * 1000)),
            choice("org/theirs", Value::Null),
        ])
    );
    // A thousand at most.
    let itself = answer(200, &[("Link", next)], &first);
    gh.prints(&format!("{address}&page=2"), 0, &itself);
    let before = gh.calls().len();
    s.asks(&json!("repos_to_choose")).ok();
    assert_eq!(gh.calls().len(), before + 10);
}

// ---- Who asks nobody ----

#[test]
fn a_backup_that_is_looked_into_asks_nobody() {
    let all = [
        CopyKind::Backup { of: 1 },
        CopyKind::Practice {
            since: 1,
            filled: nonlinear_wire::PracticeFrom::Linear,
        },
        CopyKind::Test,
    ];
    for copy in all {
        let gh = Gh::new();
        let of_a_test = copy == CopyKind::Test;
        // It has a repository already.
        let dir = {
            let s = Open::with(|_| ());
            link(&s, &[], &[REPO]);
            s.leave()
        };
        let s = Open::on(dir, copy, |settings: &mut Settings| {
            settings.github = asking(&gh);
        });
        if of_a_test {
            until("a look", || gh.asked("repos/") > 0);
            continue;
        }
        assert_eq!(now(&s)["gh"], "off");
        assert_eq!(now(&s)["repos"][0]["name"], REPO);
        assert_eq!(s.asks(&json!("repos_to_choose")).ok(), json!([]));
        thread::sleep(A_WHILE);
        assert_eq!(gh.calls().len(), 0, "{copy:?}");
    }
}

/// With the times of the finished app, but for one: a busy Mac can take longer to start a script
/// than the app is patient. Then the next try comes a minute later.
#[test]
fn nobody_is_asked_before_somebody_wants_to_know() {
    let starts = |gh: &Gh| {
        let gh = vec![gh.path()];
        Open::with(|settings| {
            settings.github = Asking {
                gh,
                patience: LONG,
                ..Asking::default()
            }
        })
    };
    // A page is opened.
    let gh = Gh::new();
    let s = starts(&gh);
    s.issue("One");
    thread::sleep(A_WHILE);
    assert_eq!(gh.calls().len(), 0);
    assert_eq!(now(&s)["gh"], "fine");
    assert_eq!(gh.calls().len(), 1);
    // Or a repository is linked.
    let gh = Gh::new();
    let s = starts(&gh);
    s.issue("One");
    thread::sleep(A_WHILE);
    assert_eq!(gh.calls().len(), 0);
    link(&s, &[], &[REPO]);
    until("it to be asked for", || gh.asked("repos/") > 0);
}

/// Whoever starts a server without saying where the program is, such as every other test here.
#[test]
fn nobody_is_asked_unless_somebody_says_so() {
    assert!(Settings::default().github.gh.is_empty());
    let s = Open::with(|_| ());
    link(&s, &[], &[REPO]);
    assert_eq!(now(&s)["gh"], "off");
}

/// The same for one that GitHub is so slow about that nobody waits for the answer to its end,
/// each time anew.
#[test]
fn one_that_is_always_too_slow_holds_up_no_other() {
    let gh = Gh::new();
    let slow = "somebody/slow";
    // Only for this one no answer comes while somebody waits for it. Every other question has one
    // at once. The last one that is asked outlives the test for a moment, so it isn't long.
    let script = SCRIPT.replacen(
        "a=\"$d/answers/",
        "case \"$key\" in repos/somebody/slow/*) exec sleep 30;; esac\na=\"$d/answers/",
        1,
    );
    assert_ne!(script, SCRIPT);
    stand_in(&gh.path(), &script);
    // It is asked to end at once then, because only one is ever at work.
    let s = open_with(&gh, |asking| {
        asking.patience = Duration::from_secs(3);
        asking.gives_up = asking.patience;
    });
    let id = s.issue("One");
    gh.has(REPO, &[pull(7, "tst-1-one", BEFORE)]);
    link(&s, &[], &[slow, REPO]);
    until("the second to be seen", || status(&s, &id) == "review");
    let asked = || gh.asked("repos/somebody/slow/");
    assert!(asked() > 0, "it was the first");
    // It isn't forgotten either.
    let before = asked();
    until("the slow one to be asked again", || asked() > before);
}

#[test]
fn a_quiet_repository_waits_even_after_a_rename() {
    let gh = Gh::new();
    let s = open_with(&gh, |asking| asking.every = Duration::from_millis(500));
    let one = pull(1, "no-id", "2026-12-26T23:00:00Z");
    let mut renamed = page(REPO, &[one]);
    renamed["data"]["repository"]["nameWithOwner"] = json!("a/new");
    for name in ["a/new", REPO] {
        gh.prints(&all_of(name), 0, &answer(200, &[], &renamed.to_string()));
    }
    link(&s, &[], &[REPO]);
    until("the new name", || now(&s)["repos"][0]["name"] == "a/new");
    thread::sleep(Duration::from_millis(1100));
    assert_eq!(gh.asked("repos/"), 1);
    until("a later look", || gh.asked("repos/a/new/") > 0);
}

fn for_review(gh: &Gh, s: &Open) -> (i64, String, String) {
    let id = s.issue("One");
    let (head, base) = ("a".repeat(40), "b".repeat(40));
    let mut one = pull(7, &id, BEFORE);
    one["headRefOid"] = json!(head);
    one["commits"]["nodes"][0]["commit"]["oid"] = json!(head);
    gh.has(REPO, &[one]);
    link(s, &[], &[REPO]);
    let work = || {
        s.store
            .view_issue(&id)
            .unwrap()
            .pulls
            .first()
            .and_then(|p| p.work.clone())
    };
    until("the issue has a pull request", || work().is_some());
    (work().unwrap().id, head, base)
}

#[test]
fn only_the_window_opens_a_review_and_only_its_files() {
    let gh = Gh::new();
    let s = open(&gh);
    let (pull, head, base) = for_review(&gh, &s);
    let ask = json!({"pull_review":{"pull":pull,"head":head}});
    s.call(&s.crew_key(), &json!({"window":ask})).refused(403);
    assert_eq!(gh.asked("details"), 0);
    let mut first = review::details(1000, 7, &base, &head);
    let send = |key: &str, value: &Value| gh.prints(key, 0, &answer(200, &[], &value.to_string()));
    let checks = &mut first["data"]["repository"]["pullRequest"]["statusCheckRollup"]["contexts"];
    checks["totalCount"] = json!(2);
    send("details", &first);
    s.asks(&ask).refused(400);
    let mut next = first.clone();
    first["data"]["repository"]["pullRequest"]["statusCheckRollup"]["contexts"]["pageInfo"] =
        json!({"hasNextPage":true,"endCursor":"second"});
    next["data"]["repository"]["pullRequest"]["statusCheckRollup"]["contexts"]["nodes"][0]["id"] =
        json!("check-2");
    let node = &mut first["data"]["repository"]["pullRequest"];
    let comments = &mut node["reviewThreads"]["nodes"][0]["comments"];
    comments["totalCount"] = json!(2);
    comments["pageInfo"] = json!({"hasNextPage":true,"endCursor":"more"});
    let mut last = comments.clone();
    last["pageInfo"] = json!({"hasNextPage":false,"endCursor":null});
    let node = &next["data"]["repository"]["pullRequest"];
    let replies = |last: &Value| {
        send(
            "replies",
            &json!({"data":{"viewer":{"login":"agent-a"},"node":{
                "id":"thread-1","pullRequest":node,"comments":last
            }}}),
        );
    };
    send("details", &first);
    send("detailssecond", &next);
    // A repeated comment can hide a missing answer despite the right total.
    replies(&last);
    s.asks(&ask).refused(400);
    last["nodes"][0]["id"] = json!("reply-1");
    last["nodes"][0]["body"] = json!("A later answer.");
    replies(&last);
    let sha = "c".repeat(40);
    let original = |oid: &str| {
        send(
            "originals",
            &json!({"data":{"repository":{"databaseId":1000,"file0":{"oid":oid}}}}),
        )
    };
    let old_sha = "f".repeat(40);
    original(&old_sha);
    let change =
        json!({"filename":"src/a.rs","status":"modified","sha":sha,"additions":1,"deletions":1});
    let compare = format!("repos/{REPO}/compare/{base}...{head}?per_page=1");
    send(&compare, &json!({"base":base,"files":[change]}));
    let review = s.asks(&ask).ok();
    assert_eq!(review["checks"].as_array().unwrap().len(), 2);
    assert_eq!(
        review["threads"][0]["comments"][1]["body"],
        "A later answer."
    );
    assert_eq!(review["threads"][1]["to"], 2);
    assert_eq!(review["threads"][1]["side"], "before");
    assert_eq!(review["threads"][1]["hunk"], "@@ -2 +2 @@\n-old");
    assert_eq!(
        review["previews"],
        json!(["https://example.com", "https://example.org"])
    );
    let file = |path: &str| {
        s.asks(&json!({"review_file":{"pull":pull,"head":head,"base":base,"path":path,"anyway":false}}))
    };
    file("elsewhere").refused(400);
    assert_eq!(gh.asked("file"), 0);
    let blob =
        |oid: &str, text: &str| json!({"oid":oid,"text":text,"isBinary":false,"isTruncated":false});
    send(
        "file",
        &json!({"data":{"repository":{"databaseId":1000,"before":blob(&old_sha, "old"),"now":blob(&sha, "new")}}}),
    );
    assert_eq!(file("src/a.rs").ok()["now"], "new");
    let renamed = json!({"filename":"src/a.rs","previous_filename":".env","status":"renamed","sha":sha,"additions":1,"deletions":1});
    send(&compare, &json!({"base":base,"files":[renamed]}));
    let hidden = s.asks(&ask).ok();
    assert_ne!(review["files"][0]["version"], hidden["files"][0]["version"]);
    assert!(hidden["threads"][1]["hunk"].is_null());
    assert_eq!(file("src/a.rs").ok()["kind"], "hidden");
    assert_eq!(gh.asked("file"), 1);

    // The base branch has moved past the merge. Its first parent still
    // identifies the comparison, with no local work folder.
    let before = "d".repeat(40);
    let mut merged = review::details(1000, 7, &base, &head);
    let node = &mut merged["data"]["repository"]["pullRequest"];
    node["merged"] = json!(true);
    node["mergeCommit"] = json!({"parents":{"totalCount":2,"nodes":[{"oid":before},{"oid":head}]}});
    send("details", &merged);
    send(
        &format!("repos/{REPO}/compare/{before}...{head}?per_page=1"),
        &json!({"base":before,"files":[change]}),
    );
    let merged = s.asks(&ask).ok();
    assert_eq!(merged["before"], before);
    assert_eq!(merged["files"][0]["version"], review["files"][0]["version"]);
    original(&"e".repeat(40));
    let changed = s.asks(&ask).ok();
    assert_ne!(
        changed["files"][0]["version"],
        review["files"][0]["version"]
    );
    file("src/a.rs").refused(400); // A blob from the earlier comparison.
}

fn shown_thread(gh: &Gh, s: &Open, pull: i64, base: &str, head: &str) -> Value {
    gives(
        gh,
        &format!("repos/{REPO}/compare/{base}...{head}?per_page=1"),
        &json!({"base":base,"files":[{"filename":"src/a.rs","status":"modified","sha":"c".repeat(40),"additions":1,"deletions":1}]}),
    );
    gives(
        gh,
        "originals",
        &json!({"data":{"repository":{"databaseId":1000,"file0":{"oid":"f".repeat(40)}}}}),
    );
    s.asks(&json!({"pull_review":{"pull":pull,"head":head}}))
        .ok()["threads"][0]["version"]
        .take()
}

#[test]
fn one_confirmation_and_no_second_post_even_after_a_partial_or_lost_answer() {
    use nonlinear_server::{Answers, AskedOfMac};
    let gh = Gh::new();
    let s = open(&gh);
    let (pull, head, base) = for_review(&gh, &s);
    let details = review::details(1000, 7, &base, &head);
    gives(&gh, "details", &details);
    let version = shown_thread(&gh, &s, pull, &base, &head);
    let batch = json!({"send_review":{
        "pull":pull,"head":head,"base":base,"viewer":"agent-a",
        "replies":{"thread-1":{"text":"Keep this check.\nIt matters.","from":"reply-1"}},
        "resolve":{"thread-1":{"from":"choice-1","version":version}},"body":{"text":"A review, not an approval.","from":"draft-1"}
    }});
    let give = |key: &str, body: Value| gh.prints(key, 0, &answer(200, &[], &body.to_string()));
    let mut node = details["data"]["repository"]["pullRequest"].clone();
    node["repository"] = json!({"databaseId":1000,"nameWithOwner":REPO,"isPrivate":true});
    let mut conversation = node["reviewThreads"]["nodes"][0].clone();
    conversation["pullRequest"] = json!({"id":"pull-1"});
    let confirm = |who: &str| {
        give(
            "confirm",
            json!({"data":{"viewer":{"login":who},"node":node,"thread":conversation}}),
        )
    };
    let questions = || {
        s.desk
            .asked()
            .into_iter()
            .filter_map(|q| match q {
                AskedOfMac::Yes { words, .. } => Some(words),
                _ => None,
            })
            .collect::<Vec<_>>()
    };
    s.call(&s.crew_key(), &json!({"window":batch})).refused(403);
    assert_eq!(gh.asked("details"), 1);
    let mut wrong = batch.clone();
    wrong["send_review"]["resolve"] =
        json!({"another-thread":{"from":"choice-1","version":version}});
    s.asks(&wrong).refused(400);
    // An edit with the same ID and comment count is still unread. The Mac
    // must not offer even the other changes in this batch.
    let mut edited = details.clone();
    edited["data"]["repository"]["pullRequest"]["reviewThreads"]["nodes"][0]["comments"]["nodes"]
        [0]["body"] = json!("I changed my mind.");
    give("details", edited);
    let refused = s.asks(&batch);
    let why = refused.refused(400);
    assert!(
        why.contains("src/a.rs, line 1") && why.contains("Refresh"),
        "{why}"
    );
    assert!(questions().is_empty());
    give("details", details.clone());
    s.asks(&batch).refused(400);
    let dialog = questions();
    assert_eq!(dialog.len(), 1);
    for expected in [
        REPO,
        "#7",
        "@agent-a",
        "private",
        "src/a.rs, line 1",
        "Keep this check.",
        "It matters.",
        "Resolve the thread",
        "A review, not an approval.",
    ] {
        assert!(dialog[0].contains(expected), "{expected}");
    }
    assert_eq!(gh.asked("confirm"), 0);
    s.desk.prepare(Answers {
        yes: true,
        ..Answers::default()
    });
    confirm("agent-b");
    s.asks(&batch).refused(400);
    assert_eq!(
        gh.asked("reply") + gh.asked("resolve") + gh.asked("comment"),
        0
    );
    confirm("agent-a");
    give(
        "reply",
        json!({"data":{"addPullRequestReviewThreadReply":{"comment":{"id":"reply-1","viewerDidAuthor":true,"state":"SUBMITTED"}}}}),
    );
    give(
        "resolve",
        json!({"errors":[{"type":"FORBIDDEN"}],"data":{"resolveReviewThread":null}}),
    );
    // Our reply may advance updatedAt before the next item.
    let partial = thread::scope(|all| {
        all.spawn(|| {
            until("the reply was sent", || gh.asked("reply") == 1);
            let mut later = node.clone();
            later["updatedAt"] = json!("2026-12-29T00:00:00Z");
            let mut with_reply = conversation.clone();
            let comments = &mut with_reply["comments"];
            let mut own = comments["nodes"][0].clone();
            own["id"] = json!("reply-1");
            own["viewerDidAuthor"] = json!(true);
            own["body"] = batch["send_review"]["replies"]["thread-1"]["text"].clone();
            comments["nodes"].as_array_mut().unwrap().push(own);
            comments["totalCount"] = json!(2);
            let mut after = details.clone();
            after["data"]["repository"]["pullRequest"]["reviewThreads"]["nodes"][0] =
                with_reply.clone();
            after["data"]["repository"]["pullRequest"]["updatedAt"] = later["updatedAt"].clone();
            give("details", after);
            give(
                "confirm",
                json!({"data":{"viewer":{"login":"agent-a"},"node":later,"thread":with_reply}}),
            );
        });
        s.asks(&batch)
    });
    assert!(
        partial
            .refused(400)
            .contains("GitHub rejected the request to resolve the thread")
    );
    assert_eq!(
        partial.json()["detail"]["completed"],
        json!([{"kind":"reply","thread":"thread-1"}])
    );
    assert_eq!(
        (gh.asked("reply"), gh.asked("resolve"), gh.asked("comment")),
        (1, 1, 0)
    );
    give(
        "resolve",
        json!({"data":{"resolveReviewThread":{"thread":{"id":"thread-1","isResolved":true}}}}),
    );
    give(
        "comment",
        json!({"data":{"addPullRequestReview":{"pullRequestReview":{"id":"review-2","viewerDidAuthor":true,"state":"COMMENTED"}}}}),
    );
    // The window put the reply away, but still shows the original conversation.
    let mut remaining = batch.clone();
    remaining["send_review"]["replies"] = json!({});
    s.asks(&remaining).ok();
    confirm("agent-a");
    give("details", details.clone());
    assert_eq!(questions().len(), 4);
    assert!(!questions()[3].contains("Keep this check."));
    s.asks(&batch).ok();
    assert_eq!(questions().len(), 4);
    assert_eq!(
        (gh.asked("reply"), gh.asked("resolve"), gh.asked("comment")),
        (1, 2, 1)
    );
    let sent = |key: &str| {
        gh.calls()
            .into_iter()
            .find(|one| one.address() == key)
            .unwrap()
            .input
            .unwrap()
    };
    assert_eq!(
        sent("reply")["variables"]["body"],
        batch["send_review"]["replies"]["thread-1"]["text"]
    );
    assert!(
        sent("comment")["query"]
            .as_str()
            .unwrap()
            .contains("event: COMMENT")
    );
    assert_eq!(sent("comment")["variables"]["head"], head);
    let mut again = batch;
    again["send_review"]["body"]["from"] = json!("new-draft");
    s.asks(&again).ok();
    assert_eq!(gh.asked("comment"), 2);
    again["send_review"]["body"]["text"] = json!("Keep this draft.");
    let mut details = details;
    let reviews = &mut details["data"]["repository"]["pullRequest"]["reviews"];
    reviews["nodes"][0]["viewerDidAuthor"] = json!(true);
    reviews["nodes"][0]["body"] = json!("Keep this draft.");
    give("details", details.clone());
    gh.prints("comment", 1, "");
    for _ in 0..2 {
        assert!(s.asks(&again).refused(400).contains("didn’t confirm"));
    }
    // An unconfirmed comment cannot prevent a different reply, and declining
    // the question still retires the resolution we confirmed earlier.
    let mut mixed = again.clone();
    mixed["send_review"]["replies"]["thread-1"] =
        json!({"from":"reply-2","text":"One more reply."});
    s.desk.prepare(Answers::default());
    let declined = s.asks(&mixed);
    assert!(declined.refused(400).contains("Review comment"));
    assert_eq!(
        declined.json()["detail"]["completed"],
        json!([{"kind":"resolved","thread":"thread-1"}])
    );
    let dialog = questions().pop().unwrap();
    assert!(dialog.contains("One more reply.") && !dialog.contains("Keep this draft."));
    says_yes(&s);
    let partial = s.asks(&mixed);
    assert!(partial.refused(400).contains("Review comment"));
    assert_eq!(
        partial.json()["detail"]["completed"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    assert_eq!((gh.asked("reply"), gh.asked("comment")), (2, 3));
    // Only a new matching review accounts for the lost answer.
    let reviews = &mut details["data"]["repository"]["pullRequest"]["reviews"];
    let mut new = reviews["nodes"][0].clone();
    new["id"] = json!("review-3");
    reviews["nodes"].as_array_mut().unwrap().push(new);
    reviews["totalCount"] = json!(2);
    give("details", details);
    s.asks(&again).ok();
    assert_eq!(gh.asked("comment"), 3);
}

#[test]
fn the_queue_counts_waits_locally_and_filing_an_outside_pull_is_one_change() {
    let gh = Gh::new();
    let s = open(&gh);
    let id = s.issue("First");
    for title in ["Second", "Third"] {
        s.store
            .relate(&owner_ctx(), &id, "blocks", &s.issue(title))
            .unwrap();
    }
    let mut one = pull(1, &id, BEFORE);
    one["mergeable"] = json!("CONFLICTING");
    let mut two = pull(2, "another-branch", BEFORE);
    two["title"] = json!("These words came from GitHub");
    gh.has(REPO, &[one, two, pull(3, "unlinked", BEFORE)]);
    link(&s, &[], &[REPO]);
    let query = json!({"review_queue":{"team":"TST","project":null,
        "page":{"queue":false,"filter":null,"pull":null,"offset":0,"limit":100}}});
    let queue = || s.asks(&query).ok()["rows"].take();
    until("the queue has the three pull requests", || {
        queue().as_array().is_some_and(|rows| {
            rows.len() == 3 && rows.iter().all(|p| p["mark"]["status"].is_object())
        })
    });
    let item = |n: u32| {
        queue()
            .as_array()
            .unwrap()
            .iter()
            .find(|p| p["mark"]["number"] == n)
            .unwrap()
            .clone()
    };
    assert_eq!(item(1)["holds_up"], 2);
    assert_eq!(item(1)["conflict"], true);
    let offer = item(2);
    assert_eq!(offer["issues"], json!([]));
    let mut page = query.clone();
    page["review_queue"]["page"]["limit"] = json!(1);
    page["review_queue"]["page"]["offset"] = json!(2);
    let last = s.asks(&page).ok();
    assert_eq!(last["total"], 3);
    assert_eq!(last["rows"], json!([offer]));
    assert_eq!(last["filters"]["conflict"], 1);
    let project = s
        .store
        .add_project(
            &owner_ctx(),
            serde_json::from_value(json!({"team":"TST","name":"Shared"})).unwrap(),
        )
        .unwrap();
    s.store.add_team(&owner_ctx(), "OTH", "Other").unwrap();
    s.store.write(&owner_ctx(), "seed", &project, |tx| {
        tx.conn.execute("INSERT INTO project_teams(project_id,team_id) SELECT ?1,id FROM teams WHERE prefix='OTH'", [project])?;
        tx.event("seed", None, Value::Null, Value::Null)
    }).unwrap();
    s.store
        .edit(
            &owner_ctx(),
            &[Edit {
                what: What::Issue(id.clone()),
                changes: vec![Change {
                    field: Field::Project,
                    from: Value::Null,
                    to: json!(project),
                }],
            }],
        )
        .unwrap();
    let mut shared = query.clone();
    shared["review_queue"]["project"] = json!(project);
    for team in ["TST", "OTH"] {
        shared["review_queue"]["team"] = json!(team);
        let view = s.asks(&shared).ok();
        assert_eq!(view["total"], 1);
        assert_eq!(view["rows"][0]["mark"]["number"], 1);
    }
    let mut file = json!({"issue_for_pull":{
        "team":"TST", "project":null, "pull":offer["pull"], "head":offer["head"], "title":offer["title"], "anyway":true
    }});
    s.call(&s.crew_key(), &json!({"window":file})).refused(403);
    file["issue_for_pull"]["title"] = json!("Changed since the offer");
    s.asks(&file).refused(400);
    file["issue_for_pull"]["title"] = offer["title"].clone();
    let made = s.asks(&file).ok();
    let issue = s.store.view_issue(made["id"].as_str().unwrap()).unwrap();
    assert!(issue.outside);
    assert_eq!(issue.title, offer["title"]);
    assert_eq!(issue.pulls[0].number, 2);
    assert_eq!(item(2)["issues"][0]["id"], made["id"]);
    s.asks(&file).refused(400);
    s.store
        .undo(&owner_ctx(), made["events"][0].as_i64().unwrap(), None)
        .unwrap();
    assert_eq!(item(2)["issues"], json!([]));
    assert_eq!(gh.asked("details"), 0);
    // No cached look or background poll after a restart. The title on the
    // offer must still be accepted, including the fallback for unlinked pulls.
    let restarted = Open::on(s.leave(), CopyKind::Test, |_| ());
    let list = restarted.asks(&query).ok();
    assert_eq!(list["groups"]["unlinked"], 2);
    for row in list["rows"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|row| row["issues"] == json!([]))
    {
        assert!(!row["title"].as_str().unwrap().is_empty());
        for key in ["pull", "head", "title"] {
            file["issue_for_pull"][key] = row[key].clone();
        }
        let made = restarted.asks(&file).ok();
        assert_eq!(
            restarted
                .store
                .view_issue(made["id"].as_str().unwrap())
                .unwrap()
                .title,
            row["title"]
        );
    }
}

// ---- Sending a review after the Mac has asked. ----

fn gives(gh: &Gh, key: &str, body: &Value) {
    gh.prints(key, 0, &answer(200, &[], &body.to_string()));
}

fn says_yes(s: &Open) {
    s.desk.prepare(nonlinear_server::Answers {
        yes: true,
        ..Default::default()
    });
}

/// What GitHub says of the pull request before and after the question.
fn ready_to_send(gh: &Gh, base: &str, head: &str) -> (Value, Value) {
    let details = review::details(1000, 7, base, head);
    gives(gh, "details", &details);
    let mut node = details["data"]["repository"]["pullRequest"].clone();
    node["repository"] = json!({"databaseId":1000,"nameWithOwner":REPO,"isPrivate":true});
    let confirm = json!({"data":{"viewer":{"login":"agent-a"},"node":node}});
    gives(gh, "confirm", &confirm);
    gives(
        gh,
        "reply",
        &json!({"data":{"addPullRequestReviewThreadReply":{"comment":{"id":"reply-9","viewerDidAuthor":true,"state":"SUBMITTED"}}}}),
    );
    gives(
        gh,
        "comment",
        &json!({"data":{"addPullRequestReview":{"pullRequestReview":{"id":"review-9","viewerDidAuthor":true,"state":"COMMENTED"}}}}),
    );
    (details, confirm)
}

#[test]
fn a_rate_limit_leaves_the_same_review_draft_available_to_send() {
    let gh = Gh::new();
    let s = open(&gh);
    let (pull, head, base) = for_review(&gh, &s);
    ready_to_send(&gh, &base, &head);
    says_yes(&s);
    let batch = json!({"send_review":{"pull":pull,"head":head,"base":base,"viewer":"agent-a",
        "replies":{},"resolve":{},"body":{"text":"Please look again.","from":"draft-1"}}});
    gh.prints(
        "comment",
        1,
        &answer(
            403,
            &[("Retry-After", "1")],
            r#"{"message":"You have exceeded a secondary rate limit."}"#,
        ),
    );
    let first = s.asks(&batch).refused(400);
    assert_eq!(gh.asked("comment"), 1);
    s.clock.advance(2_000);
    assert!(first.contains("request limit"), "{first}");
    gh.prints("comment", 4, "");
    assert!(s.asks(&batch).refused(400).contains("Sign in to GitHub"));
    ready_to_send(&gh, &base, &head);
    s.asks(&batch).ok();
    assert_eq!(gh.asked("comment"), 3);
}

#[test]
fn a_repository_made_public_mid_review_gets_no_more_words() {
    let gh = Gh::new();
    let s = open(&gh);
    let (pull, head, base) = for_review(&gh, &s);
    let (_, mut confirm) = ready_to_send(&gh, &base, &head);
    says_yes(&s);
    let batch = json!({"send_review":{"pull":pull,"head":head,"base":base,"viewer":"agent-a",
        "replies":{"thread-1":{"text":"A first answer.","from":"draft-1"}},"resolve":{},
        "body":{"text":"Only for the people here.","from":"draft-2"}}});
    thread::scope(|all| {
        all.spawn(|| {
            until("the reply was sent", || gh.asked("reply") == 1);
            confirm["data"]["node"]["repository"]["isPrivate"] = json!(false);
            gives(&gh, "confirm", &confirm);
        });
        let stopped = s.asks(&batch);
        let why = stopped.refused(400);
        assert!(
            why.contains("visibility")
                && why.contains("Reply at src/a.rs")
                && why.contains("1 of the selected items"),
            "{why}"
        );
        assert_eq!(
            stopped.json()["detail"]["completed"],
            json!([{"kind":"reply","thread":"thread-1"}])
        );
    });
    assert_eq!(
        gh.asked("comment"),
        0,
        "sent to a public repository; confirmed {} time(s)",
        gh.asked("confirm")
    );
}

#[test]
fn a_review_without_a_receipt_warns_before_repeating_our_own_words() {
    use nonlinear_server::AskedOfMac;
    let gh = Gh::new();
    let s = open(&gh);
    let (pull, head, base) = for_review(&gh, &s);
    let (mut details, _) = ready_to_send(&gh, &base, &head);
    says_yes(&s);
    let batch = |pull: i64| {
        json!({"send_review":{"pull":pull,"head":head,"base":base,"viewer":"agent-a",
            "replies":{"thread-1":{"text":"Keep this check.","from":"draft-1"}},"resolve":{},"body":null}})
    };
    s.asks(&batch(pull)).ok();
    assert_eq!(gh.asked("reply"), 1);
    let comments =
        &mut details["data"]["repository"]["pullRequest"]["reviewThreads"]["nodes"][0]["comments"];
    let mut ours = comments["nodes"][0].clone();
    ours["id"] = json!("reply-9");
    ours["body"] = json!("Keep this check.");
    ours["viewerDidAuthor"] = json!(true);
    comments["nodes"].as_array_mut().unwrap().push(ours);
    comments["totalCount"] = json!(2);
    gives(&gh, "details", &details);
    // As after going back: the draft is there, and nothing knows that it was sent.
    drop(s);
    let before = open(&gh);
    let (pull, ..) = for_review(&gh, &before);
    details["data"]["repository"]["pullRequest"]["reviewThreads"]["nodes"][0]["isResolved"] =
        json!(true);
    gives(&gh, "details", &details);
    says_yes(&before);
    before.asks(&batch(pull)).ok();
    let asked = before.desk.asked();
    let words = asked.iter().find_map(|q| match q {
        AskedOfMac::Yes { words, .. } => Some(words.as_str()),
        _ => None,
    });
    let words = words.unwrap();
    assert!(
        words.contains("You already posted these words here"),
        "{words}"
    );
    assert!(words.contains("line 1 (resolved)"), "{words}");
    assert_eq!(gh.asked("reply"), 2);
}

#[test]
fn a_new_reply_stops_a_resolution_and_an_already_resolved_thread_needs_no_post() {
    let gh = Gh::new();
    let s = open(&gh);
    let (pull, head, base) = for_review(&gh, &s);
    let (mut details, mut confirm) = ready_to_send(&gh, &base, &head);
    says_yes(&s);
    let mut batch = json!({"send_review":{"pull":pull,"head":head,"base":base,"viewer":"agent-a",
        "replies":{"thread-1":{"from":"one","text":"Please check."}},
        "resolve":{"thread-1":{"from":"resolve","version":shown_thread(&gh, &s, pull, &base, &head)}},"body":null}});
    let mut thread = confirm["data"]["node"]["reviewThreads"]["nodes"][0].clone();
    thread["pullRequest"] = json!({"id":"pull-1"});
    let comments = &mut thread["comments"];
    let mut other = comments["nodes"][0].clone();
    other["id"] = json!("another");
    other["body"] = json!("Please wait.");
    // Our acknowledged reply is last. A new reply just before it still counts.
    let mut own = comments["nodes"][0].clone();
    own["id"] = json!("reply-9");
    own["body"] = json!("Please check.");
    own["viewerDidAuthor"] = json!(true);
    comments["nodes"]
        .as_array_mut()
        .unwrap()
        .extend([other, own]);
    comments["totalCount"] = json!(3);
    confirm["data"]["thread"] = thread;
    gives(&gh, "confirm", &confirm);
    let refused = s.asks(&batch);
    assert!(refused.refused(400).contains("thread at src/a.rs"));
    assert_eq!((gh.asked("reply"), gh.asked("resolve")), (1, 0));
    // After a refresh the owner can confirm the new conversation. Lose that
    // answer, then see the resolution on the next check without posting twice.
    details["data"]["repository"]["pullRequest"]["reviewThreads"]["nodes"][0] =
        confirm["data"]["thread"].clone();
    gives(&gh, "details", &details);
    let refused = s.asks(&batch);
    assert!(refused.refused(400).contains("thread at src/a.rs"));
    batch["send_review"]["resolve"]["thread-1"]["version"] =
        shown_thread(&gh, &s, pull, &base, &head);
    gh.prints("resolve", 1, "");
    let lost = s.asks(&batch);
    let why = lost.refused(400);
    assert!(
        why.contains("didn’t confirm") && why.contains("Resolve the thread"),
        "{why}"
    );
    assert_eq!(gh.asked("resolve"), 1);
    confirm["data"]["thread"]["isResolved"] = json!(true);
    confirm["data"]["node"]["updatedAt"] = json!("2026-12-29T00:00:00Z");
    gives(&gh, "confirm", &confirm);
    s.asks(&batch).ok();
    assert_eq!((gh.asked("reply"), gh.asked("resolve")), (1, 1));
}
