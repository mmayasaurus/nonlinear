use std::io::Write;
use std::path::Path;

use rustix::process::{Pid, getpgid};

use super::{Answer, LOG_END, NoAnswer, Question, TAKEN_OUT, read, read_log, start};

#[test]
fn only_known_questions_leave() {
    for known in [
        "rate_limit",
        "user/repos?sort=pushed&per_page=100",
        "user/repos?page=2",
    ] {
        assert!(Question::to(known).is_some(), "{known}");
    }
    assert!(Question::look("a/../b", None, None).is_none());
    let oid = "a".repeat(40);
    assert!(Question::comparison("a/b", &oid, "main").is_none());
    assert!(Question::comparison("a/../b", &oid, &oid).is_none());
    let compare = Question::comparison("a/b", &oid, &oid).unwrap();
    assert!(compare.words().iter().any(|word| word == "GET"));
    assert!(Question::pull_files("a/../b", 7, Some(2)).is_none());
    let files = Question::pull_files("a/b", 7, Some(2)).unwrap();
    assert_eq!(files.address, "repos/a/b/pulls/7/files?per_page=100&page=2");
    assert!(files.words().iter().any(|word| word == "--jq"));
    let question = Question::look("a/b", Some("mutation { other }"), None).unwrap();
    let input: serde_json::Value = serde_json::from_str(question.input.as_ref().unwrap()).unwrap();
    assert_eq!(
        input["query"],
        include_str!("github/questions/look.graphql")
    );
    assert!(!input["query"].as_str().unwrap().contains("mutation"));
    assert_eq!(input["variables"]["open"], "mutation { other }");
    for other in [
        "",
        "/rate_limit",
        "rate_limit?x",
        "user",
        "user/repos/x",
        "graphql",
        "repos/somebody/something",
        "repos/somebody/something/issues",
        "repos/somebody/something/pulls/7",
        "repos/somebody/something/pulls/7/merge",
        "repos/../user/pulls",
        "repos/a/b/c/pulls",
        "repos/{owner}/{repo}/pulls",
        "repos/a/b/pulls?x={owner}",
        "repos/a/b/pulls#x",
        "repos/a/b/pulls?x= y",
        "repositories//pulls",
        "repositories/1x/pulls",
        "https://api.github.com/rate_limit",
        "--input",
    ] {
        assert!(Question::to(other).is_none(), "{other}");
    }
}

fn answer(printed: &str) -> Option<Answer> {
    Answer::read(printed.as_bytes())
}

#[test]
fn an_answer_is_read_by_its_first_line() {
    let said =
        "HTTP/2.0 200 OK\r\nEtag: \"a:b\"\r\nX-Ratelimit-Remaining: 12\r\n\r\n{\"a\":1}\n{}\n";
    let said = answer(said).unwrap();
    assert_eq!((said.status, said.body.as_str()), (200, "{\"a\":1}\n{}\n"));
    assert_eq!(said.header("etag"), Some("\"a:b\""));
    assert_eq!(said.number("x-ratelimit-remaining"), Some(12));
    assert_eq!(said.header("link"), None);
    let unchanged = answer("HTTP/2.0 304 Not Modified\r\nEtag: \"x\"\r\n\r\n").unwrap();
    assert_eq!((unchanged.status, unchanged.body.as_str()), (304, ""));
    for none in [
        "",
        "\n",
        "HTTP/2.0",
        "HTTP/2.0 OK\n\n",
        "gh: not found\n\n",
        "{}\n",
    ] {
        assert_eq!(answer(none), None, "{none:?}");
    }
}

#[test]
fn the_next_page_is_only_followed_to_where_it_may_lead() {
    let next = |link: &str| {
        let said = answer(&format!("HTTP/2.0 200 OK\r\nLink: {link}\r\n\r\n")).unwrap();
        said.next().map(|next| next.address)
    };
    let page = |n: u8| format!("<https://api.github.com/user/repos?page={n}>");
    let both = format!("{}; rel=\"next\", {}; rel=\"last\"", page(2), page(6));
    assert_eq!(next(&both).as_deref(), Some("user/repos?page=2"));
    let last = format!("{}; rel=\"prev\", {}; rel=\"first\"", page(5), page(1));
    assert_eq!(next(&last), None);
    for elsewhere in [
        "https://example.com/user/repos?page=2",
        "https://api.github.com.example.com/user/repos",
        "http://api.github.com/user/repos",
        "https://api.github.com/user/emails",
        "https://api.github.com/user/repos?x={owner}",
        "user/repos",
    ] {
        assert_eq!(
            next(&format!("<{elsewhere}>; rel=\"next\"")),
            None,
            "{elsewhere}"
        );
    }
}

/// It would go before the sign-in that `gh` has.
#[test]
fn no_token_of_the_environment_goes_along() {
    assert!(TAKEN_OUT.contains(&"GH_TOKEN"));
}

/// Ctrl-C in Terminal goes to a whole group. It would end `gh` in the middle of renewing the
/// sign-in otherwise.
#[test]
fn it_is_in_a_group_of_its_own() {
    let data = tempfile::TempDir::new().unwrap();
    let words = ["60".into()];
    let begin = |program| start(Path::new(program), data.path(), &words, Some("a question"));
    let left = || {
        let all = std::fs::read_dir(data.path().join("scratch")).into_iter();
        all.flatten().count()
    };
    assert!(begin("/nowhere/gh").is_err());
    assert_eq!(left(), 0);
    let mut running = begin("/bin/sleep").unwrap();
    // While it runs, and so also once it has answered, failed or was given up.
    assert_eq!(left(), 0);
    let it = Pid::from_child(&running.child);
    let its_group = getpgid(Some(it));
    running.child.kill().unwrap();
    running.child.wait().unwrap();
    assert_eq!(its_group, Ok(it));
    assert_ne!(getpgid(None), Ok(it));
}

#[test]
fn an_answer_that_is_too_long_is_none() {
    let printed = b"HTTP/2.0 200 OK\r\n\r\n{}\n{}\n";
    let read = |most: usize| {
        let mut file = tempfile::tempfile().unwrap();
        file.write_all(printed).unwrap();
        read(file, most as u64)
    };
    let length = printed.len();
    assert_eq!(read(length + 1).unwrap().body, "{}\n{}\n");
    // Nobody can tell whether that was all.
    for most in [length, length - 1, length - 3] {
        assert_eq!(read(most), Err(NoAnswer::Half), "{most}");
    }
    // Of a log the end is enough, from a whole line on.
    let mut log = tempfile::tempfile().unwrap();
    log.write_all(b"HTTP/1.1 200 OK\r\nServer: files\r\n\r\nfirst\n")
        .unwrap();
    log.write_all("a line\n".repeat(200_000).as_bytes())
        .unwrap();
    log.write_all(b"last\n").unwrap();
    let read = read_log(log).unwrap();
    assert_eq!((read.status, read.header("server")), (200, Some("files")));
    assert!(read.body.len() as u64 <= LOG_END);
    assert!(read.body.starts_with("a line\n") && read.body.ends_with("a line\nlast\n"));
}
