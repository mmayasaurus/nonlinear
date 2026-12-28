//! One fresh HPKE context per frame. Only an unpaired box uses the hello reader.
//! After opening, judge the mark before acting on anything in the message.

use std::fmt;

use hpke::{Deserializable, Kem, OpModeR, OpModeS, PskBundle, Serializable};
use nonlinear_wire::carry::{Frame, HEAD_MOST, Head, Way};
use nonlinear_wire::phone::Kind;
use p256::ecdsa::{
    Signature, SigningKey, VerifyingKey,
    signature::{Signer, Verifier},
};
use zeroize::Zeroizing;

use crate::Secret;

pub type Curve = hpke::kem::DhP256HkdfSha256;
pub(super) type Cipher = hpke::aead::AesGcm256;
pub(super) type Digest = hpke::kdf::HkdfSha256;
pub(super) type Enc = <Curve as Kem>::EncappedKey;
pub type PrivateKey = <Curve as Kem>::PrivateKey;
pub type PublicKey = <Curve as Kem>::PublicKey;

const INFO: &[u8] = b"nonlinear phone 1";
const CHECK: &[u8] = b"nonlinear check";
const BLOCK: usize = 4096;
const SIGNATURE: usize = 64;
const KINDS: [Kind; 7] = [
    Kind::Hello,
    Kind::Place,
    Kind::Whole,
    Kind::Step,
    Kind::Mail,
    Kind::File,
    Kind::Cancelled,
];

/// Use the picture's secret until the phone receives Place. Use the new one
/// from its answer on. Like Secret, a pair cannot be printed or saved as JSON.
pub struct Pair {
    pub mine: PrivateKey,
    pub theirs: PublicKey,
    pub my_sign: SigningKey,
    pub their_sign: VerifyingKey,
    pub secret: Secret,
    pub mailbox: String,
}

#[derive(Debug, PartialEq, Eq)]
pub enum SealError {
    NotForUs,
    OtherVersion(u8),
    Damaged,
}

impl fmt::Display for SealError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotForUs => f.write_str("This message could not be opened. Ask for it again."),
            _ => f.write_str("This message could not be sealed. Try again."),
        }
    }
}

impl std::error::Error for SealError {}

fn psk<'a>(secret: &'a Secret, mailbox: &'a str) -> Option<PskBundle<'a>> {
    if secret.open().len() != 32 || mailbox.len() != 64 {
        return None;
    }
    PskBundle::new(secret.open(), mailbox.as_bytes()).ok()
}

fn digits(bytes: [u8; 4]) -> String {
    format!("{:06}", u32::from_be_bytes(bytes) % 1_000_000)
}

fn hello_head(head: &Head) -> bool {
    head.way == Way::ToMac && head.series == 0 && head.piece == (1, 1) && !head.fresh
}

pub fn seal(pair: &Pair, head: &Head, kind: Kind, text: &[u8]) -> Result<Frame, SealError> {
    if head.v != 1 {
        return Err(SealError::OtherVersion(head.v));
    }
    if kind == Kind::Hello {
        return Err(SealError::Damaged);
    }
    write(pair, head, kind, text)
        .map(|(frame, _)| frame)
        .ok_or(SealError::Damaged)
}

/// The phone chooses a random mark and keeps the same frame until Place arrives.
pub fn seal_hello(pair: &Pair, head: &Head) -> Result<(Frame, String), SealError> {
    if !hello_head(head) {
        return Err(SealError::Damaged);
    }
    let public = Curve::sk_to_pk(&pair.mine).to_bytes();
    let signing = pair.my_sign.verifying_key().to_sec1_point(false);
    let keys = [public.as_slice(), signing.as_bytes()].concat();
    let (frame, check) = write(pair, head, Kind::Hello, &keys).ok_or(SealError::Damaged)?;
    Ok((frame, digits(check)))
}

fn write(pair: &Pair, head: &Head, kind: Kind, text: &[u8]) -> Option<(Frame, [u8; 4])> {
    let mut frame = Frame::new(head, &[])?;
    if frame.head()?.mailbox != pair.mailbox {
        return None;
    }
    let secret = psk(&pair.secret, &pair.mailbox)?;
    let hello = kind == Kind::Hello;
    let sign = !hello && head.way == Way::ToMac;
    let mode = if hello {
        OpModeS::Psk(secret)
    } else {
        OpModeS::AuthPsk((pair.mine.clone(), Curve::sk_to_pk(&pair.mine)), secret)
    };
    let (enc, mut ctx) =
        hpke::setup_sender::<Cipher, Digest, Curve>(&mode, &pair.theirs, INFO).ok()?;
    let mut check = [0; 4];
    if hello {
        ctx.export(CHECK, &mut check).ok()?;
    }

    // Count the whole frame, including the tag and any signature. A length
    // inside the seal keeps even binary files and trailing spaces intact.
    let length = u32::try_from(text.len()).ok()?;
    let outside = frame.0.len() + 65 + 16 + if sign { SIGNATURE } else { 0 };
    let size = (outside + 5 + text.len()).next_multiple_of(BLOCK);
    let mut plain = Zeroizing::new(vec![b' '; size - outside]);
    plain[0] = KINDS.iter().position(|&k| k == kind)? as u8;
    plain[1..5].copy_from_slice(&length.to_be_bytes());
    plain[5..5 + text.len()].copy_from_slice(text);

    let sealed = ctx.seal(&plain, &frame.0[2..]).ok()?;
    frame.0.extend_from_slice(&enc.to_bytes());
    frame.0.extend_from_slice(&sealed);
    if sign {
        let signature: Signature = pair.my_sign.try_sign(&frame.0).ok()?;
        frame.0.extend_from_slice(&signature.to_bytes());
    }
    Some((frame, check))
}

pub fn open(pair: &Pair, frame: &Frame, way: Way) -> Result<(Head, Kind, Vec<u8>), SealError> {
    let secret = psk(&pair.secret, &pair.mailbox).ok_or(SealError::NotForUs)?;
    let mode = OpModeR::AuthPsk(pair.theirs.clone(), secret);
    let sign = (way == Way::ToMac).then_some(&pair.their_sign);
    let (head, kind, text, _) = read(&pair.mine, mode, sign, frame).ok_or(SealError::NotForUs)?;
    if head.way != way || head.mailbox != pair.mailbox || kind == Kind::Hello {
        return Err(SealError::NotForUs);
    }
    Ok((head, kind, text))
}

/// Only while pairing, before there is a Pair. Never retry a refused message
/// with the picture's secret.
pub fn open_hello(
    mine: &PrivateKey,
    secret: &Secret,
    mailbox: &str,
    frame: &Frame,
) -> Result<(Head, PublicKey, VerifyingKey, String), SealError> {
    let mode = OpModeR::Psk(psk(secret, mailbox).ok_or(SealError::NotForUs)?);
    let (head, kind, text, check) = read(mine, mode, None, frame).ok_or(SealError::NotForUs)?;
    if !hello_head(&head) || head.mailbox != mailbox || kind != Kind::Hello || text.len() != 130 {
        return Err(SealError::NotForUs);
    }
    let public = PublicKey::from_bytes(&text[..65]).map_err(|_| SealError::NotForUs)?;
    let sign = VerifyingKey::from_sec1_bytes(&text[65..]).map_err(|_| SealError::NotForUs)?;
    Ok((head, public, sign, digits(check)))
}

fn read(
    mine: &PrivateKey,
    mode: OpModeR<'_, Curve>,
    sign: Option<&VerifyingKey>,
    frame: &Frame,
) -> Option<(Head, Kind, Vec<u8>, [u8; 4])> {
    let all = &frame.0;
    if !all.len().is_multiple_of(BLOCK) {
        return None;
    }
    let (length, rest) = all.split_first_chunk::<2>()?;
    // A flipped length bit must not skip authentication. Keep the slice
    // bounded. Frame::head checks the original length before accepting it.
    let length = usize::from(u16::from_be_bytes(*length)).min(HEAD_MOST);
    let (aad, rest) = rest.split_at_checked(length)?;
    let (raw, sealed) = rest.split_first_chunk::<65>()?;

    // Always do both checks on mail. A bad signature must not make a changed
    // message much quicker to refuse than one sealed with a different key.
    let (ciphertext, valid) = if let Some(key) = sign {
        let (data, raw) = sealed.split_last_chunk::<SIGNATURE>()?;
        let signature = Signature::from_slice(raw);
        (
            data,
            signature.is_ok_and(|s| key.verify(&all[..all.len() - SIGNATURE], &s).is_ok()),
        )
    } else {
        (sealed, true)
    };
    // Even an invalid point goes through HPKE, and its result is discarded.
    // Get the spare public point before parsing. Computing it only on failure
    // makes a bad point noticeably slower than a bad seal.
    let spare = match &mode {
        OpModeR::AuthPsk(sender, _) => sender.clone(),
        _ => Curve::sk_to_pk(mine),
    };
    let (point, valid_point) = match Enc::from_bytes(raw) {
        Ok(key) => (key, true),
        Err(_) => (Enc::from_bytes(&spare.to_bytes()).ok()?, false),
    };
    let mut ctx = hpke::setup_receiver::<Cipher, Digest, Curve>(&mode, mine, &point, INFO).ok()?;
    let plain = Zeroizing::new(ctx.open(ciphertext, aad).ok()?);
    if !valid || !valid_point {
        return None;
    }
    let head = frame.head()?;
    let kind = *KINDS.get(usize::from(*plain.first()?))?;
    let length = u32::from_be_bytes(plain.get(1..5)?.try_into().ok()?) as usize;
    let (text, padding) = plain.get(5..)?.split_at_checked(length)?;
    if padding.len() >= BLOCK || padding.iter().any(|&b| b != b' ') {
        return None;
    }
    let mut check = [0; 4];
    if matches!(mode, OpModeR::Psk(_)) {
        ctx.export(CHECK, &mut check).ok()?;
    }
    Some((head, kind, text.to_vec(), check))
}
