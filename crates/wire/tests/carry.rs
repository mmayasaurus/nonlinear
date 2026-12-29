//! What both sides of `carry/1` have to write and read in the same way.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use nonlinear_wire::carry::{
    About, CarrierPart, DoorKey, Frame, HEAD_MOST, Head, KeyHash, MailMark, Mark, Of, PlaceId, Up,
    Way, bundle, unbundle,
};

fn head(n: u64) -> Head {
    Head {
        v: 1,
        mailbox: "ab".repeat(32),
        way: Way::ToMac,
        series: 0,
        n,
        piece: (1, 1),
        fresh: false,
    }
}

#[test]
fn a_frame_is_written_as_the_page_says() {
    let frame = Frame::new(&head(7), b"sealed").unwrap();
    let json = format!(
        r#"{{"v":1,"mailbox":"{}","way":"to_mac","series":0,"n":7,"piece":[1,1],"fresh":false}}"#,
        "ab".repeat(32)
    );
    let length = u8::try_from(json.len()).unwrap();
    assert_eq!(frame.0, [&[0, length], json.as_bytes(), b"sealed"].concat());
    assert_eq!(frame.head(), Some(head(7)));
}

#[test]
fn a_head_with_more_in_it_is_read_and_handed_on() {
    let json = serde_json::to_string(&head(7)).unwrap();
    let more = json.replacen('{', r#"{"from":"somebody","#, 1);
    let frame = Frame([&[0, u8::try_from(more.len()).unwrap()], more.as_bytes()].concat());
    assert_eq!(frame.head(), Some(head(7)));
}

#[test]
fn what_cant_be_a_frame_has_no_head() {
    let wrong = |change: fn(&mut Head)| {
        let mut head = head(7);
        change(&mut head);
        Frame::new(&head, b"").and_then(|frame| frame.head())
    };
    assert!(wrong(|_| ()).is_some());
    assert_eq!(wrong(|head| head.v = 2), None);
    assert_eq!(wrong(|head| head.mailbox.push('a')), None);
    assert_eq!(wrong(|head| head.mailbox = "AB".repeat(32)), None);
    assert_eq!(wrong(|head| head.mailbox = "a".repeat(HEAD_MOST)), None);
    assert_eq!(wrong(|head| head.n = 0), None);
    assert_eq!(wrong(|head| head.n = 1 << 53), None);
    assert_eq!(wrong(|head| head.series = -1), None);
    assert_eq!(wrong(|head| head.piece = (0, 1)), None);
    assert_eq!(wrong(|head| head.piece = (3, 2)), None);
    // The third piece can't have the number 2: the first would have none.
    assert_eq!(wrong(|head| (head.n, head.piece) = (2, (3, 3))), None);
    let list = format!(r#"[1,"{}","to_mac",0,7,[1,1],false]"#, "ab".repeat(32));
    let frame = Frame([&[0, u8::try_from(list.len()).unwrap()], list.as_bytes()].concat());
    assert!(frame.head().is_none());
    for bytes in [&b""[..], &[0], &[0, 5, b'{'], &[0, 2, b'{', b'}']] {
        assert_eq!(Frame(bytes.to_vec()).head(), None);
    }
}

#[test]
fn a_bundle_comes_out_as_it_went_in_and_never_cut_off() {
    let up = Up {
        taken: vec![MailMark {
            place: PlaceId::random().unwrap(),
            mark: Mark { series: 0, n: 4 },
        }],
        ..Up::default()
    };
    let frames = vec![Frame(vec![]), Frame::new(&head(1), &[9; 300]).unwrap()];
    let bytes = bundle(&up, &frames).unwrap();
    assert_eq!(unbundle::<Up>(&bytes), Some((up, frames)));
    let whole = |length: usize| unbundle::<Up>(&bytes[..length]).is_some();
    // Cut between two parts it is a bundle again, with fewer frames. Whoever sends one says
    // how long it is, so that a body which breaks off is noticed before this.
    let still = (0..bytes.len()).filter(|&length| whole(length)).count();
    assert_eq!(still, 2);
}

#[test]
fn a_door_key_never_shows_itself_and_its_fingerprint_is_that_of_its_letters() {
    let key = DoorKey::try_from("0".repeat(64)).unwrap();
    assert!(!format!("{key:?}").contains("00"));
    // printf 000…0 | shasum -a 256
    let hash = "60e05bd1b195af2f94112fa7197a5c88289058840ce7c6df9693756bc6250f55";
    assert_eq!(key.hash(), KeyHash::try_from(hash.to_owned()).unwrap());
    assert!(DoorKey::try_from("0".repeat(63)).is_err());
}

#[test]
fn what_a_newer_carrier_can_do_breaks_no_older_home() {
    let about: About = serde_json::from_str(
        r#"{ "speaks": [1, 2], "program": "x", "version": "9", "later": true,
             "parts": ["box", "post_office"],
             "limits": { "allowance": [
                 { "of": "stamps", "most": 1, "used": null, "ends_at": 5 }] } }"#,
    )
    .unwrap();
    assert_eq!(about.parts, [CarrierPart::Box, CarrierPart::Unknown]);
    assert_eq!(about.limits.allowance[0].of, Of::Unknown);
    assert_eq!(about.limits.piece, None);
}

#[test]
fn a_bundle_cant_make_millions_of_frames_from_just_the_lengths() {
    let mut bytes = bundle(&Up::default(), &[]).unwrap();
    bytes.extend(vec![0; 4096 * 4]);
    assert_eq!(unbundle::<Up>(&bytes).unwrap().1.len(), 4096);
    bytes.extend([0; 4]);
    assert!(unbundle::<Up>(&bytes).is_none());
}

#[test]
fn mail_to_send_again_is_not_taken() {
    let place = PlaceId::random().unwrap();
    let words = serde_json::json!({"send_again":[{"place":place,"series":0,"n":2}]});
    let up: Up = serde_json::from_value(words.clone()).unwrap();
    assert!(up.taken.is_empty());
    assert_eq!(
        serde_json::to_value(up).unwrap()["send_again"],
        words["send_again"]
    );
}

#[test]
fn a_new_field_does_not_change_the_pace() {
    use nonlinear_wire::carry::News;
    for field in ["sending", "room", "at", "count"] {
        let bytes = serde_json::json!({"pace":{"ms":200,"accepted":true,field:5}});
        assert_eq!(
            serde_json::from_value::<News>(bytes).ok(),
            Some(News::Pace {
                ms: 200,
                accepted: true
            })
        );
    }
}

#[test]
fn only_the_seven_fields_are_counted_once() {
    let json = serde_json::to_string(&head(7)).unwrap();
    let read =
        |bytes: &[u8]| Frame([&(bytes.len() as u16).to_be_bytes()[..], bytes].concat()).head();
    let extra = json.replacen('{', r#"{"x":1.0,"x":{"n":7},"#, 1);
    assert_eq!(read(extra.as_bytes()), Some(head(7)));
    for bad in [
        json.replace(r#""to_mac""#, r#"{"to_mac":null}"#),
        json.replacen('{', r#"{"\ud800":1,"#, 1),
        json.replacen('{', r#"{"\u006e":7,"#, 1),
        json.replace(":7", ":7.0"),
        json.replace(":7", ":7e0"),
        json.replace(":0", ":-0"),
        json.replace(":0", ":1e-400"),
        json.replace(":7", ":9007199254740990.9"),
    ] {
        assert!(read(bad.as_bytes()).is_none(), "{bad}");
    }
}

#[test]
fn even_extra_text_in_a_head_is_utf8() {
    let json = serde_json::to_string(&head(7)).unwrap();
    let mut bytes = json.replacen('{', r#"{"x":"!","#, 1).into_bytes();
    bytes[6] = 0xff;
    assert!(
        Frame([&(bytes.len() as u16).to_be_bytes()[..], &bytes].concat())
            .head()
            .is_none()
    );
}
