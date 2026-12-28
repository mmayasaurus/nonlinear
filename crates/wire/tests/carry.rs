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
fn websocket_messages_are_bounded_masked_and_survive_a_split() {
    use nonlinear_wire::carry::socket::*;
    assert_eq!(
        accept("dGhlIHNhbXBsZSBub25jZQ==").as_deref(),
        Some("s3pPLMBiTxaQ9kYGzzhZRbK+xOo=")
    );
    for size in [0, 1, 125, 126, 65535, 65536] {
        let data = vec![13; size];
        let wire = packet(2, &data, true).unwrap();
        let mut reader = Reader::default();
        reader.bytes.extend_from_slice(&wire[..wire.len() - 1]);
        assert_eq!(reader.next(true, size).unwrap(), None);
        reader.bytes.push(wire[wire.len() - 1]);
        assert_eq!(reader.next(true, size).unwrap(), Some((2, data)));
        reader.bytes = wire;
        assert!(reader.next(false, size).is_err());
    }
    let mut reader = Reader::default();
    reader.bytes = vec![2, 1, 3, 137, 0, 128, 2, 4, 5];
    assert_eq!(reader.next(false, 3).unwrap(), Some((9, vec![])));
    assert_eq!(reader.next(false, 3).unwrap(), Some((2, vec![3, 4, 5])));
    for bad in [
        vec![130, 127, 0, 0, 0, 1, 0, 0, 0, 0],
        vec![130, 126, 0, 1],
        vec![130, 4],
        vec![128, 0],
        vec![9, 0],
        vec![194, 0],
        vec![2, 2, 3, 4, 128, 2],
    ] {
        let mut reader = Reader::default();
        reader.bytes = bad;
        assert!(reader.next(false, 3).is_err());
    }
}

#[test]
fn a_pace_that_names_somebody_else_is_not_a_pace() {
    use nonlinear_wire::carry::News;
    for field in ["sending", "room", "at", "count"] {
        let bytes = serde_json::json!({"pace":{"ms":200,"accepted":true,field:5}});
        assert!(serde_json::from_value::<News>(bytes).is_err());
    }
}
