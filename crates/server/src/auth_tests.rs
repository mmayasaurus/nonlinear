//! The table of who may have what, looked at as a whole.

use super::{Address, Caller, No, Source, judge};

const ADDRESSES: [Address; 9] = [
    Address::Health,
    Address::Call,
    Address::SaveFile,
    Address::FetchFile("00"),
    Address::Changes,
    Address::Page,
    Address::Asset("index.js"),
    Address::NoCall,
    Address::NoPage,
];

/// The place of each address in the list above. A new one doesn't compile here until it
/// has one.
fn place(address: Address) -> usize {
    match address {
        Address::Health => 0,
        Address::Call => 1,
        Address::SaveFile => 2,
        Address::FetchFile(_) => 3,
        Address::Changes => 4,
        Address::Page => 5,
        Address::Asset(_) => 6,
        Address::NoCall => 7,
        Address::NoPage => 8,
    }
}

#[test]
fn what_holds_for_every_address() {
    use Source::{Elsewhere, OurPage, Program, Typed};
    let everybody = [
        None,
        Some(Caller::Window),
        Some(Caller::Owner),
        Some(Caller::ReadOnly),
        Some(Caller::Crew(1)),
    ];
    for (at, address) in ADDRESSES.into_iter().enumerate() {
        assert_eq!(place(address), at);
        for from in [Program, OurPage, Typed, Elsewhere] {
            for who in everybody {
                let what = format!("{address:?} {from:?} {who:?}");
                let gets = judge(address, from, who);
                // Another page gets nothing, whatever it has found out.
                if from == Elsewhere {
                    assert_eq!(gets, Err(No::WebPage), "{what}");
                }
                if gets.is_ok() {
                    // Whatever is about somebody needs a key.
                    let page = matches!(address, Address::Page | Address::Asset(_));
                    let open = page || address == Address::Health;
                    assert!(open || who.is_some(), "{what}");
                    assert_eq!(open, !address.needs_a_key(), "{what}");
                    // A browser has the window's key or none.
                    let window = who == Some(Caller::Window);
                    assert!(from == Program || page || window, "{what}");
                    assert!(from != Typed || page, "{what}");
                    // And there is something there.
                    assert!(
                        !matches!(address, Address::NoCall | Address::NoPage),
                        "{what}"
                    );
                }
            }
        }
    }
}

#[test]
fn an_address_is_what_it_says_letter_by_letter() {
    for (path, expected) in [
        ("/v1/health", Address::Health),
        ("/v1/call", Address::Call),
        ("/v1/blobs", Address::SaveFile),
        ("/v1/blobs/", Address::FetchFile("")),
        ("/v1/blobs/../call", Address::FetchFile("../call")),
        ("/v1/changes", Address::Changes),
        ("/v1/call/", Address::NoCall),
        ("/v1//call", Address::NoCall),
        ("/v1/Call", Address::NoCall),
        ("/v1/%63all", Address::NoCall),
        ("/v1/changes/", Address::NoCall),
        ("/v1/", Address::NoCall),
        ("/v1", Address::NoCall),
        ("//v1/call", Address::NoPage),
        ("/./v1/call", Address::NoPage),
        ("/%76%31/call", Address::NoPage),
        ("/", Address::Page),
        ("/v1x", Address::Page),
        ("/assets/a/b-c_d.js", Address::Asset("a/b-c_d.js")),
        ("/assets/../v1/call", Address::NoPage),
        ("*", Address::NoPage),
        ("", Address::NoPage),
    ] {
        assert_eq!(Address::of(path, true), expected, "{path}");
        // Without a window, programs find what they always did, and nobody a page.
        let expected = match expected {
            Address::Changes | Address::Page | Address::Asset(_) | Address::NoPage => {
                Address::NoCall
            }
            other => other,
        };
        assert_eq!(Address::of(path, false), expected, "{path}");
    }
}
