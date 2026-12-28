#![allow(clippy::unwrap_used)]

use super::seal::*;
use crate::Secret;
use base64::{Engine, engine::general_purpose::STANDARD};
use hpke::{Deserializable, Kem, OpModeR, PskBundle, Serializable, setup_receiver};
use nonlinear_wire::carry::{Frame, Head, PlaceId, Way};
use nonlinear_wire::phone::Kind;
use p256::ecdsa::{SigningKey, VerifyingKey};
use p256::elliptic_curve::Generate;
use proptest::prelude::*;
use serde::Deserialize;
use std::time::Instant;

fn pairs() -> (Pair, Pair) {
    let (a, ap) = Curve::gen_keypair();
    let (b, bp) = Curve::gen_keypair();
    let sa = SigningKey::generate_from_rng(&mut rand::rng());
    let sb = SigningKey::generate_from_rng(&mut rand::rng());
    let av = *sa.verifying_key();
    let bv = *sb.verifying_key();
    let secret = rand::random::<[u8; 32]>();
    let mailbox = String::from(PlaceId::random().unwrap());
    (
        Pair {
            mine: a,
            theirs: bp,
            my_sign: sa,
            their_sign: bv,
            secret: Secret::new(secret.to_vec()),
            mailbox: mailbox.clone(),
        },
        Pair {
            mine: b,
            theirs: ap,
            my_sign: sb,
            their_sign: av,
            secret: Secret::new(secret.to_vec()),
            mailbox,
        },
    )
}

fn head(pair: &Pair, way: Way) -> Head {
    Head {
        v: 1,
        mailbox: pair.mailbox.clone(),
        way,
        series: if way == Way::ToMac { 0 } else { 7 },
        n: 3,
        piece: (1, 1),
        fresh: false,
    }
}

fn start(frame: &Frame) -> usize {
    2 + usize::from(u16::from_be_bytes([frame.0[0], frame.0[1]]))
}

fn refused(pair: &Pair, frame: &Frame, way: Way) {
    assert!(matches!(open(pair, frame, way), Err(SealError::NotForUs)));
}

fn bytes(s: &str) -> Vec<u8> {
    s.as_bytes()
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| u8::from_str_radix(std::str::from_utf8(pair).unwrap(), 16).unwrap())
        .collect()
}

// RFC 9180, Appendix A, full list at 5f503c5. All 257 entries have the same
// plaintext and the additional data "Count-" followed by the index in decimal.
fn vectors() -> Vec<serde_json::Value> {
    let rows: Vec<serde_json::Value> =
        serde_json::from_str(include_str!("../../../wire/fixtures/rfc9180.json")).unwrap();
    assert_eq!(rows.len(), 2);
    rows
}

#[test]
fn the_standards_own_examples_come_out_right() {
    for (v, mode) in vectors().iter().zip([1, 3]) {
        assert!(v["mode"] == mode && v["kem_id"] == 16 && v["kdf_id"] == 1 && v["aead_id"] == 2);
        let value = |name: &str| bytes(v[name].as_str().unwrap());
        let secret = value("psk");
        let id = value("psk_id");
        let psk = PskBundle::new(&secret, &id).unwrap();
        let how = if mode == 1 {
            OpModeR::Psk(psk)
        } else {
            OpModeR::AuthPsk(PublicKey::from_bytes(&value("pkSm")).unwrap(), psk)
        };
        let mut ctx = setup_receiver::<Cipher, Digest, Curve>(
            &how,
            &PrivateKey::from_bytes(&value("skRm")).unwrap(),
            &Enc::from_bytes(&value("enc")).unwrap(),
            &value("info"),
        )
        .unwrap();
        let text = value("pt");
        let all = v["ct"].as_array().unwrap();
        assert_eq!(all.len(), 257);
        for (i, ct) in all.iter().enumerate() {
            assert!(
                ctx.open(
                    &bytes(ct.as_str().unwrap()),
                    format!("Count-{i}").as_bytes()
                )
                .unwrap()
                    == text
            );
        }
        let exports = v["exports"].as_array().unwrap();
        assert_eq!(exports.len(), 3);
        for export in exports {
            let mut got = [0; 32];
            ctx.export(
                &bytes(export["exporter_context"].as_str().unwrap()),
                &mut got,
            )
            .unwrap();
            assert!(got.as_slice() == bytes(export["exported_value"].as_str().unwrap()));
        }
    }
}

#[derive(Deserialize, serde::Serialize)]
struct Example {
    from: String,
    kind: Kind,
    way: Way,
    size: usize,
    frame: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    check: Option<String>,
}

impl Example {
    fn head(&self, pair: &Pair, i: usize) -> Head {
        let mut h = head(pair, self.way);
        h.n = (i + 1).max(2) as u64; // The first one is a hello, so it can't be 1.
        if matches!(self.kind, Kind::Check | Kind::Place) {
            h.series = 0;
            h.n = if self.kind == Kind::Place && self.way == Way::ToPhone {
                2
            } else {
                1
            };
        }
        h
    }
}

// Keep the case descriptions in sealed.json. Each writer replaces only its own frames.
#[test]
#[ignore = "Rewrites the Rust half of sealed.json, and only with WRITE_SEALED=1"]
fn write_sealed_examples() {
    if std::env::var("WRITE_SEALED").as_deref() != Ok("1") {
        eprintln!("Nothing was written: this needs WRITE_SEALED=1.");
        return;
    }
    let path = "../wire/fixtures/sealed.json";
    let mut rows: Vec<Example> =
        serde_json::from_reader(std::fs::File::open(path).unwrap()).unwrap();
    let v = vectors();
    let key = |name: &str| bytes(v[1][name].as_str().unwrap());
    let (mut a, _) = pairs();
    a.mine = Curve::derive_keypair(&key("ikmS")).0;
    a.theirs = Curve::sk_to_pk(&PrivateKey::from_bytes(&key("skRm")).unwrap());
    a.my_sign = SigningKey::from_slice(&key("skEm")).unwrap();
    a.secret = Secret::new(key("psk"));
    a.mailbox = "a".repeat(64);
    let mut hello = None;
    for (i, row) in rows
        .iter_mut()
        .enumerate()
        .filter(|(_, r)| r.from == "rust")
    {
        let h = row.head(&a, i);
        row.check = None;
        let frame = if row.kind == Kind::Hello {
            let f = seal_hello(&a, &h).unwrap();
            hello = Some(f.clone());
            f
        } else {
            let body: Vec<_> = (0..row.size).map(|j| (i + j) as u8).collect();
            if row.kind == Kind::Check {
                row.check = Some(digits(
                    hello.as_ref().unwrap(),
                    body.as_slice().try_into().unwrap(),
                ));
            }
            seal(&a, &h, row.kind, &body).unwrap()
        };
        row.frame = STANDARD.encode(frame.0);
    }
    std::fs::write(path, serde_json::to_string_pretty(&rows).unwrap() + "\n").unwrap();
}

#[test]
fn rust_opens_what_the_web_sealed_and_back() {
    let rows: Vec<Example> =
        serde_json::from_str(include_str!("../../../wire/fixtures/sealed.json")).unwrap();
    assert_eq!(rows.len(), 40);
    assert_eq!(rows.iter().filter(|row| row.from == "web").count(), 20);
    let v = vectors();
    // The two writers used the AuthPSK example's sender and recipient.
    // Its published ephemeral key stands in for the separate signing key
    // in this fixture only. HPKE generated a fresh encapsulation every time.
    let key = |name: &str| bytes(v[1][name].as_str().unwrap());
    let (_, mut receiver) = pairs();
    receiver.mine = PrivateKey::from_bytes(&key("skRm")).unwrap();
    receiver.theirs = PublicKey::from_bytes(&key("pkSm")).unwrap();
    receiver.their_sign = VerifyingKey::from_sec1_bytes(&key("enc")).unwrap();
    receiver.secret = Secret::new(key("psk"));
    receiver.mailbox = "a".repeat(64);
    let mut hello = None;
    for (i, row) in rows.iter().enumerate() {
        let frame = Frame(STANDARD.decode(&row.frame).unwrap());
        let expected = row.head(&receiver, i);
        if row.kind == Kind::Hello {
            let (h, public, sign) =
                open_hello(&receiver.mine, &receiver.secret, &receiver.mailbox, &frame).unwrap();
            assert!(h == expected && public == receiver.theirs && sign == receiver.their_sign);
            assert!(row.check.is_none());
            hello = Some(frame);
        } else {
            let (h, kind, text) = open(&receiver, &frame, row.way).unwrap();
            assert!(h == expected && kind == row.kind && text.len() == row.size);
            assert!(text.iter().enumerate().all(|(j, b)| *b == (i + j) as u8));
            if kind == Kind::Check {
                let got = digits(hello.as_ref().unwrap(), text.as_slice().try_into().unwrap());
                assert!(row.check.as_ref() == Some(&got));
            }
        }
    }
}

#[test]
fn one_changed_bit_anywhere_is_refused() {
    let (a, b) = pairs();
    for (way, kind) in [(Way::ToPhone, Kind::Step), (Way::ToMac, Kind::Mail)] {
        let frame = seal(&a, &head(&a, way), kind, b"abc").unwrap();
        assert!(open(&b, &frame, way).is_ok());
        let enc = start(&frame);
        for i in [
            0,
            1,
            2,
            enc - 2,
            enc,
            enc + 32,
            enc + 64,
            enc + 65,
            2048,
            frame.0.len() - 65,
            frame.0.len() - 1,
        ] {
            let mut bad = frame.clone();
            bad.0[i] ^= 1;
            refused(&b, &bad, way);
        }
        // 3 becomes 2. It is still a valid head.
        let mut bad = frame.clone();
        let n = bad.0[..enc]
            .windows(5)
            .position(|w| w == br#""n":3"#)
            .unwrap()
            + 4;
        bad.0[n] ^= 1;
        assert!(bad.head().is_some());
        refused(&b, &bad, way);
    }
}

#[test]
fn a_frame_for_another_phone_or_the_other_way_is_refused() {
    let (a, mut b) = pairs();
    let frame = seal(&a, &head(&a, Way::ToPhone), Kind::Step, b"").unwrap();
    assert!(open(&b, &frame, Way::ToPhone).is_ok());
    refused(&b, &frame, Way::ToMac);
    refused(&b, &frame, Way::ToAll);
    refused(&a, &frame, Way::ToPhone);
    b.mailbox = String::from(PlaceId::random().unwrap());
    refused(&b, &frame, Way::ToPhone);
    b.mailbox.clone_from(&a.mailbox);
    b.mine = Curve::gen_keypair().0;
    refused(&b, &frame, Way::ToPhone);
}

#[test]
fn the_right_key_with_the_wrong_secret_is_refused() {
    let (a, mut b) = pairs();
    let f = seal(&a, &head(&a, Way::ToPhone), Kind::Step, b"").unwrap();
    assert!(open(&b, &f, Way::ToPhone).is_ok());
    b.secret = Secret::new(rand::random::<[u8; 32]>().to_vec());
    refused(&b, &f, Way::ToPhone);
    b.secret = Secret::new(vec![]);
    refused(&b, &f, Way::ToPhone);
}

#[test]
fn sizes_come_in_steps_of_4_kb() {
    let (a, b) = pairs();
    for (way, kind, signature) in [(Way::ToPhone, Kind::File, 0), (Way::ToMac, Kind::Mail, 64)] {
        let h = head(&a, way);
        let overhead = Frame::new(&h, &[]).unwrap().0.len() + 65 + 16 + 5 + signature;
        for n in [0, 1, 4096 - overhead, 4097 - overhead, 4096, 8192, 524288] {
            let data = vec![b' '; n];
            let f = seal(&a, &h, kind, &data).unwrap();
            assert_eq!(f.0.len(), (n + overhead).next_multiple_of(4096));
            assert!(open(&b, &f, way).unwrap().2 == data);
        }
    }
}

#[test]
fn a_refusal_says_nothing_about_why() {
    let (a, mut b) = pairs();
    let f = seal(&a, &head(&a, Way::ToMac), Kind::Mail, b"").unwrap();
    let mut bad = f.clone();
    bad.0[1024] ^= 1;
    let mut bad_length = f.clone();
    bad_length.0[0] ^= 128;
    let mut bad_point = f.clone();
    bad_point.0[start(&f)] ^= 1;
    let frames = [&f, &f, &bad, &bad_length, &bad_point];
    let mut wrong_key = Curve::gen_keypair().0;
    let mut wrong_secret = Secret::new(rand::random::<[u8; 32]>().to_vec());
    let mut times = frames.map(|_| Vec::new());
    for cycle in 0..32 {
        for j in 0..frames.len() {
            let k = (cycle + j) % frames.len();
            if k == 0 {
                std::mem::swap(&mut b.mine, &mut wrong_key);
            }
            if k == 1 {
                std::mem::swap(&mut b.secret, &mut wrong_secret);
            }
            let now = Instant::now();
            let result = open(&b, frames[k], Way::ToMac);
            let elapsed = now.elapsed();
            assert!(matches!(result, Err(SealError::NotForUs)));
            assert!(result.err().is_some_and(
                |e| e.to_string() == "This message could not be opened. Ask for it again."
            ));
            if cycle > 0 {
                times[k].push(elapsed);
            }
            if k == 0 {
                std::mem::swap(&mut b.mine, &mut wrong_key);
            }
            if k == 1 {
                std::mem::swap(&mut b.secret, &mut wrong_secret);
            }
        }
    }
    // Compare neighbors. If the Mac becomes busy halfway through, a fast
    // opening at the start says little about a slow one at the end.
    for (i, j) in [(0, 1), (1, 2), (2, 0), (2, 3), (2, 4)] {
        let mut ratios: Vec<_> = times[i]
            .iter()
            .zip(&times[j])
            .map(|(a, b)| a.as_secs_f64() / b.as_secs_f64())
            .collect();
        ratios.sort_by(f64::total_cmp);
        // A difference over 10% in the same direction in at least 25
        // of 31 pairs is unlikely to be a scheduling pause.
        assert!(
            ratios[6] <= 1.1 && ratios[24] >= 1.0 / 1.1,
            "Ratios for {i} and {j}: {ratios:?}"
        );
    }
}

#[test]
fn the_open_head_says_only_what_it_must() {
    let (a, b) = pairs();
    for (way, kind) in [
        (Way::ToMac, Kind::Hello),
        (Way::ToPhone, Kind::Check),
        (Way::ToMac, Kind::Place),
        (Way::ToPhone, Kind::Whole),
        (Way::ToPhone, Kind::Step),
        (Way::ToMac, Kind::Mail),
        (Way::ToPhone, Kind::File),
        (Way::ToPhone, Kind::Cancelled),
    ] {
        let mut h = head(&a, way);
        if matches!(kind, Kind::Place | Kind::Check) {
            h.n = 1;
            h.series = 0;
        }
        let f = if kind == Kind::Hello {
            seal_hello(&a, &h).unwrap()
        } else if kind == Kind::Check {
            seal(&a, &h, kind, &rand::random::<[u8; 32]>()).unwrap()
        } else {
            seal(&a, &h, kind, b"marker").unwrap()
        };
        assert!(f.0[2..start(&f)] == serde_json::to_vec(&h).unwrap());
        assert_eq!(f.0.len(), 4096);
        if kind != Kind::Hello {
            assert!(open(&b, &f, way).unwrap().1 == kind);
        }
    }
}

#[test]
fn mail_without_the_phones_signature_is_refused() {
    let (mut a, b) = pairs();
    for kind in [Kind::Mail, Kind::Place] {
        let mut h = head(&a, Way::ToMac);
        if kind == Kind::Place {
            h.n = 1;
        }
        let mut f = seal(&a, &h, kind, b"").unwrap();
        assert!(open(&b, &f, h.way).is_ok());
        f.0.truncate(f.0.len() - 64);
        refused(&b, &f, h.way);
        let mut other = SigningKey::generate_from_rng(&mut rand::rng());
        std::mem::swap(&mut a.my_sign, &mut other);
        let wrong = seal(&a, &h, kind, b"").unwrap();
        refused(&b, &wrong, h.way);
        std::mem::swap(&mut a.my_sign, &mut other);
    }
}

#[test]
fn the_same_text_sealed_twice_has_another_key() {
    let (a, _) = pairs();
    let h = head(&a, Way::ToPhone);
    let first = seal(&a, &h, Kind::Step, b"same").unwrap();
    let restored = Pair {
        mine: PrivateKey::from_bytes(&a.mine.to_bytes()).unwrap(),
        secret: Secret::new(a.secret.open().to_vec()),
        ..a
    };
    let again = seal(&restored, &h, Kind::Step, b"same").unwrap();
    let i = start(&first);
    assert!(first.0[i..i + 65] != again.0[i..i + 65]);
    assert!(first.0[i + 65..] != again.0[i + 65..]);
}

#[test]
fn a_hello_for_a_paired_box_is_refused() {
    let (mut phone, mut mac) = pairs();
    let mut h = head(&phone, Way::ToMac);
    let f = seal_hello(&phone, &h).unwrap();
    let (got, public, sign) = open_hello(&mac.mine, &mac.secret, &mac.mailbox, &f).unwrap();
    assert!(got == h && public == mac.theirs && sign == mac.their_sign);
    refused(&mac, &f, h.way);
    assert!(seal(&phone, &h, Kind::Hello, b"").is_err());
    h.n = 1;
    let next = rand::random::<[u8; 32]>();
    let grant = seal(
        &mac,
        &Head {
            way: Way::ToPhone,
            n: 2,
            ..h.clone()
        },
        Kind::Place,
        &next,
    )
    .unwrap();
    let (_, _, new_secret) = open(&phone, &grant, Way::ToPhone).unwrap();
    phone.secret = Secret::new(new_secret);
    let answer = seal(&phone, &h, Kind::Place, b"").unwrap();
    refused(&mac, &answer, h.way);
    mac.secret = Secret::new(next.to_vec());
    assert!(open(&mac, &answer, h.way).is_ok());
    assert!(open_hello(&mac.mine, &mac.secret, &mac.mailbox, &f).is_err());
}

// Seal directly to exercise the reader with bytes our usual writer never makes.
fn unusual(a: &Pair, aad: &[u8], tag: u8, body: &[u8], size: usize, fill: u8) -> Frame {
    let psk = PskBundle::new(a.secret.open(), a.mailbox.as_bytes()).unwrap();
    let mode = if tag == 0 {
        hpke::OpModeS::Psk(psk)
    } else {
        hpke::OpModeS::AuthPsk((a.mine.clone(), Curve::sk_to_pk(&a.mine)), psk)
    };
    let (enc, mut ctx) =
        hpke::setup_sender::<Cipher, Digest, Curve>(&mode, &a.theirs, b"nonlinear phone 1")
            .unwrap();
    let mut text = vec![fill; size - 2 - aad.len() - 65 - 16];
    text[0] = tag;
    text[1..5].copy_from_slice(&(body.len() as u32).to_be_bytes());
    text[5..5 + body.len()].copy_from_slice(body);
    Frame(
        [
            &(aad.len() as u16).to_be_bytes()[..],
            aad,
            &enc.to_bytes(),
            &ctx.seal(&text, aad).unwrap(),
        ]
        .concat(),
    )
}

#[test]
fn the_head_is_used_as_it_came() {
    let (a, b) = pairs();
    let h = head(&a, Way::ToPhone);
    let text = serde_json::to_string_pretty(&h)
        .unwrap()
        .replacen('{', r#"{"extra":true,"#, 1);
    let f = unusual(&a, text.as_bytes(), 3, &[], 4096, 32);
    assert!(open(&b, &f, h.way).unwrap() == (h, Kind::Step, vec![]));
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(16))]
    #[test]
    fn a_broken_frame_is_refused_and_never_crashes(raw in proptest::collection::vec(any::<u8>(),0..8193)) {
        let (a, b) = pairs();
        let h = head(&a, Way::ToPhone);
        let duplicate = serde_json::to_string(&h).unwrap().replacen('{', r#"{"n":3,"#, 1);
        for f in [
            Frame(raw),
            Frame(vec![0; 10]),
            Frame(vec![255; 65537]),
            unusual(&a, duplicate.as_bytes(), 3, &[], 4096, 32),
            unusual(&a, &serde_json::to_vec(&h).unwrap(), 255, &[], 4096, 32),
        ] {
            refused(&b, &f, h.way);
        }
    }
}

// WebKit checks the private keys in storage. Here we check what the Mac can
// actually get from the phone, independently of our hello reader.
#[test]
fn the_phones_key_cant_be_copied_out() {
    let (phone, mac) = pairs();
    let frame = seal_hello(&phone, &head(&phone, Way::ToMac)).unwrap();
    let i = start(&frame);
    let mode = OpModeR::Psk(PskBundle::new(mac.secret.open(), mac.mailbox.as_bytes()).unwrap());
    let mut ctx = setup_receiver::<Cipher, Digest, Curve>(
        &mode,
        &mac.mine,
        &Enc::from_bytes(&frame.0[i..i + 65]).unwrap(),
        b"nonlinear phone 1",
    )
    .unwrap();
    let plain = ctx.open(&frame.0[i + 65..], &frame.0[2..i]).unwrap();
    assert!(plain[..5] == [0, 0, 0, 0, 130]);
    assert!(plain[5..70] == mac.theirs.to_bytes()[..]);
    assert!(plain[70..135] == *mac.their_sign.to_sec1_point(false).as_bytes());
    assert!(plain[135..].iter().all(|b| *b == b' '));
}

#[test]
fn the_head_must_be_an_object() {
    let (a, b) = pairs();
    let fields = serde_json::to_vec(&(1, &a.mailbox, "to_phone", 7, 3, (1, 1), false)).unwrap();
    refused(&b, &unusual(&a, &fields, 3, &[], 4096, 32), Way::ToPhone);
}

#[test]
fn a_good_seal_cannot_hide_a_bad_frame() {
    let (a, b) = pairs();
    let mut h = head(&a, Way::ToPhone);
    let json = serde_json::to_vec(&h).unwrap();
    for (size, fill) in [(4096, 0), (8192, 32), (4095, 32)] {
        refused(&b, &unusual(&a, &json, 3, &[], size, fill), h.way);
    }
    let mut long = json;
    long.resize(1001, b' ');
    refused(&b, &unusual(&a, &long, 3, &[], 4096, 32), h.way);
    h.mailbox = String::from(PlaceId::random().unwrap());
    refused(
        &b,
        &unusual(&a, &serde_json::to_vec(&h).unwrap(), 3, &[], 4096, 32),
        h.way,
    );
    assert!(seal(&a, &h, Kind::Step, &[]).is_err());
}

#[test]
fn an_empty_or_misplaced_hello_is_refused() {
    let (a, b) = pairs();
    let h = head(&a, Way::ToMac);
    let keys = [
        b.theirs.to_bytes().as_slice(),
        b.their_sign.to_sec1_point(false).as_bytes(),
    ]
    .concat();
    let read = |h: &Head, keys: &[u8]| {
        let f = unusual(&a, &serde_json::to_vec(h).unwrap(), 0, keys, 4096, 32);
        open_hello(&b.mine, &b.secret, &b.mailbox, &f)
    };
    assert!(read(&h, &keys).is_ok());
    assert!(matches!(read(&h, &[]), Err(SealError::NotForUs)));
    let short = [&keys[..65], b.their_sign.to_sec1_point(true).as_bytes()].concat();
    assert!(matches!(read(&h, &short), Err(SealError::NotForUs)));
    for bad in [
        Head { n: 1, ..h.clone() },
        Head {
            series: 1,
            ..h.clone()
        },
        Head {
            piece: (1, 2),
            ..h.clone()
        },
        Head {
            fresh: true,
            ..h.clone()
        },
        Head {
            mailbox: String::from(PlaceId::random().unwrap()),
            ..h.clone()
        },
    ] {
        assert!(matches!(read(&bad, &keys), Err(SealError::NotForUs)));
        assert!(seal_hello(&a, &bad).is_err());
    }
}

#[test]
fn another_version_is_reported_only_after_opening() {
    let (a, b) = pairs();
    let mut h = head(&a, Way::ToPhone);
    h.v = 2;
    let mut f = unusual(&a, &serde_json::to_vec(&h).unwrap(), 3, &[], 4096, 32);
    assert!(f.head().is_none());
    assert!(matches!(
        open(&b, &f, h.way),
        Err(SealError::OtherVersion(2))
    ));
    f.0[1024] ^= 1;
    refused(&b, &f, h.way);
}

#[test]
fn the_digits_keep_their_leading_zeros() {
    assert_eq!(digits(&Frame(b"hello".to_vec()), &[46; 32]), "004878");
}

#[test]
fn a_picture_answers_only_one_hello() {
    let (phone, mut mac) = pairs();
    let h = head(&phone, Way::ToMac);
    let hello = seal_hello(&phone, &h).unwrap();
    let mut picture = PictureCheck::default();
    let (frame, shown) = picture.answer(&mac, &hello).unwrap();
    let (got, kind, text) = open(&phone, frame, Way::ToPhone).unwrap();
    assert_eq!(kind, Kind::Check);
    assert_eq!(
        (got.series, got.n, got.piece, got.fresh),
        (0, 1, (1, 1), false)
    );
    assert!(shown == digits(&hello, text.as_slice().try_into().unwrap()));
    let first = frame.clone();
    assert!(picture.answer(&mac, &hello).unwrap().0 == &first);
    let (other, _) = pairs();
    let other = Pair {
        mine: other.mine,
        my_sign: other.my_sign,
        ..phone
    };
    refused(&other, &first, Way::ToPhone);
    let other_hello = seal_hello(&other, &h).unwrap();
    assert!(picture.answer(&mac, &other_hello).is_err());
    assert!(picture.answer(&mac, &hello).is_err());
    let mut wrong = PictureCheck::default();
    assert!(wrong.answer(&mac, &other_hello).is_err());
    assert!(wrong.answer(&mac, &hello).is_err());
    // The key to open is the right one here. Only the key to sign is another.
    mac.their_sign = *other.my_sign.verifying_key();
    assert!(PictureCheck::default().answer(&mac, &hello).is_err());
}

#[test]
fn a_check_has_exactly_32_bytes() {
    let (a, b) = pairs();
    let mut h = head(&a, Way::ToPhone);
    h.series = 0;
    h.n = 1;
    for size in [0, 31, 33] {
        let body = vec![0; size];
        let f = unusual(&a, &serde_json::to_vec(&h).unwrap(), 7, &body, 4096, 32);
        refused(&b, &f, h.way);
        assert!(seal(&a, &h, Kind::Check, &body).is_err());
    }
}
