use super::{Answer, Question, TAKEN_OUT, gh_on_this_mac};

#[test]
fn only_three_addresses_are_known() {
    for known in [
        "rate_limit",
        "user/repos?sort=pushed&per_page=100",
        "repos/somebody/something/pulls?state=all",
        "repositories/1000/pulls?state=all&page=2",
    ] {
        assert!(Question::to(known).is_some(), "{known}");
    }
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
    let page = |n: u8| format!("<https://api.github.com/repositories/5/pulls?page={n}>");
    let both = format!("{}; rel=\"next\", {}; rel=\"last\"", page(2), page(6));
    assert_eq!(next(&both).as_deref(), Some("repositories/5/pulls?page=2"));
    let last = format!("{}; rel=\"prev\", {}; rel=\"first\"", page(5), page(1));
    assert_eq!(next(&last), None);
    for elsewhere in [
        "https://example.com/repositories/5/pulls?page=2",
        "https://api.github.com.example.com/repositories/5/pulls",
        "http://api.github.com/repositories/5/pulls",
        "https://api.github.com/user/emails",
        "https://api.github.com/repositories/5/pulls?x={owner}",
        "repositories/5/pulls",
    ] {
        assert_eq!(
            next(&format!("<{elsewhere}>; rel=\"next\"")),
            None,
            "{elsewhere}"
        );
    }
}

#[test]
fn the_real_one_is_looked_for_in_whole_folders_only() {
    let places = gh_on_this_mac();
    assert!(
        places
            .iter()
            .all(|place| place.is_absolute() && place.ends_with("gh"))
    );
    assert!(places.contains(&"/opt/homebrew/bin/gh".into()));
    assert!(TAKEN_OUT.contains(&"GH_TOKEN"));
}
