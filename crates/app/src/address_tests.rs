use tauri::Url;

use super::Ours;

const PORT: u16 = 47321;

fn ours() -> Ours {
    Ours::on(PORT)
}

#[test]
fn only_our_own_address_is_ours() {
    for good in [
        "http://127.0.0.1:47321/",
        "http://127.0.0.1:47321/issues/TST-1?view=board#comments",
        "HTTP://127.0.0.1:47321/",
        // Another way to write the same one, which a browser puts right.
        "http://127.1:47321/",
    ] {
        assert!(ours().holds(&Url::parse(good).unwrap()), "{good}");
    }
    for bad in [
        "https://127.0.0.1:47321/",
        "http://127.0.0.1:47322/",
        "http://127.0.0.1/",
        "http://127.0.0.1:4732/",
        "http://localhost:47321/",
        "http://[::1]:47321/",
        "http://127.0.0.2:47321/",
        "http://127.0.0.1.example.com:47321/",
        "http://127.0.0.1:47321@example.com/",
        "http://127.0.0.1:47321@example.com:47321/",
        "http://somebody@127.0.0.1:47321/",
        "http://:word@127.0.0.1:47321/",
        "http://example.com/#http://127.0.0.1:47321/",
        "http://example.com/http://127.0.0.1:47321/",
        "blob:http://127.0.0.1:47321/6b1f",
        "about:blank",
        "about:srcdoc",
        "data:text/html,hello",
        "javascript:alert(1)",
        "file:///Applications/",
        "tauri://localhost/problem.html",
        "ipc://localhost/",
        "do:quit",
        "mailto:somebody@example.com",
        "x-apple.systempreferences:",
    ] {
        let url = Url::parse(bad).unwrap();
        assert!(!ours().holds(&url), "{bad}");
    }
}

#[test]
fn a_page_of_ours_is_put_behind_our_address_and_nothing_else() {
    let page = |address: &str| ours().page(address).map(|url| url.to_string());
    assert_eq!(page("/").unwrap(), "http://127.0.0.1:47321/");
    assert_eq!(
        page("/issues/TST-1?a=b#c").unwrap(),
        "http://127.0.0.1:47321/issues/TST-1?a=b#c"
    );
    for bad in [
        "",
        "issues",
        "//example.com/",
        "/\\example.com",
        "@example.com/",
        ":80/",
        "0/",
        ".example.com/",
        "http://example.com/",
        " /",
    ] {
        assert_eq!(page(bad), None, "{bad:?}");
    }
}

#[test]
fn the_usual_port_of_the_web_counts_too() {
    let url = Url::parse("http://127.0.0.1/").unwrap();
    assert!(Ours::on(80).holds(&url));
}
