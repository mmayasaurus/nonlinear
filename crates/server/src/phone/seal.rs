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
use sha2::{Digest as _, Sha256};
use zeroize::Zeroizing;

use crate::Secret;

pub type Curve = hpke::kem::DhP256HkdfSha256;
pub(super) type Cipher = hpke::aead::AesGcm256;
pub(super) type Digest = hpke::kdf::HkdfSha256;
pub(super) type Enc = <Curve as Kem>::EncappedKey;
pub type PrivateKey = <Curve as Kem>::PrivateKey;
pub type PublicKey = <Curve as Kem>::PublicKey;

const INFO: &[u8] = b"nonlinear phone 1";
const BLOCK: usize = 4096;
const SIGNATURE: usize = 64;
const KINDS: [Kind; 8] = [
    Kind::Hello,
    Kind::Place,
    Kind::Whole,
    Kind::Step,
    Kind::Mail,
    Kind::File,
    Kind::Cancelled,
    Kind::Check,
];

/// The Mac seals Check and Place with the picture's secret and opens the answer only with the second one.
/// Like Secret, a pair cannot be printed or saved as JSON.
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
            Self::OtherVersion(_) => f.write_str("Update the app on both devices and try again."),
            Self::Damaged => f.write_str("This message could not be sealed. Try again."),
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

/// Read the full hash as a big-endian number, keeping only its last six decimal digits.
pub fn digits(hello: &Frame, bytes: &[u8; 32]) -> String {
    let hash = Sha256::new()
        .chain_update(b"nonlinear check 1")
        .chain_update(Sha256::digest(&hello.0))
        .chain_update(bytes)
        .finalize();
    let n = hash
        .iter()
        .fold(0u32, |n, &b| (n * 256 + u32::from(b)) % 1_000_000);
    format!("{n:06}")
}

/// Keep one per picture. A retry gets the exact same seal even if the first answer was lost.
#[derive(Default)]
pub enum PictureCheck {
    #[default]
    Waiting,
    Sent {
        hello: Frame,
        check: Frame,
        digits: String,
    },
    Closed,
}

impl PictureCheck {
    pub fn answer(&mut self, pair: &Pair, hello: &Frame) -> Result<(&Frame, &str), SealError> {
        match self {
            Self::Waiting => {
                *self = Self::Closed;
                let (mut head, public, sign) =
                    open_hello(&pair.mine, &pair.secret, &pair.mailbox, hello)?;
                if public != pair.theirs || sign != pair.their_sign {
                    return Err(SealError::NotForUs);
                }
                let bytes = nonlinear_core::random_bytes().map_err(|_| SealError::Damaged)?;
                head.way = Way::ToPhone;
                head.n = 1;
                *self = Self::Sent {
                    hello: hello.clone(),
                    check: seal(pair, &head, Kind::Check, &bytes)?,
                    digits: digits(hello, &bytes),
                };
            }
            Self::Sent { hello: first, .. } if first != hello => *self = Self::Closed,
            _ => {}
        }
        match self {
            Self::Sent { check, digits, .. } => Ok((check, digits)),
            _ => Err(SealError::NotForUs),
        }
    }
}

/// The phone's answer to Place has the number 1 in the same box. A hello at 1 would hide it.
fn hello_head(head: &Head) -> bool {
    head.way == Way::ToMac
        && head.series == 0
        && head.n > 1
        && head.piece == (1, 1)
        && !head.fresh
}

pub fn seal(pair: &Pair, head: &Head, kind: Kind, text: &[u8]) -> Result<Frame, SealError> {
    if head.v != 1 {
        return Err(SealError::OtherVersion(head.v));
    }
    if kind == Kind::Hello || (kind == Kind::Check && text.len() != 32) {
        return Err(SealError::Damaged);
    }
    write(pair, head, kind, text).ok_or(SealError::Damaged)
}

/// The phone chooses a random number above 1 and keeps the same frame until Place arrives.
pub fn seal_hello(pair: &Pair, head: &Head) -> Result<Frame, SealError> {
    if !hello_head(head) {
        return Err(SealError::Damaged);
    }
    let public = Curve::sk_to_pk(&pair.mine).to_bytes();
    let signing = pair.my_sign.verifying_key().to_sec1_point(false);
    let keys = [public.as_slice(), signing.as_bytes()].concat();
    write(pair, head, Kind::Hello, &keys).ok_or(SealError::Damaged)
}

fn write(pair: &Pair, head: &Head, kind: Kind, text: &[u8]) -> Option<Frame> {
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
    // HPKE can panic here if the system cannot supply random bytes.
    let (enc, mut ctx) =
        hpke::setup_sender::<Cipher, Digest, Curve>(&mode, &pair.theirs, INFO).ok()?;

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
    Some(frame)
}

/// A signature can have two valid forms. Use the authenticated mark to spot
/// repeated mail. Its frame bytes can change without changing the message.
pub fn open(pair: &Pair, frame: &Frame, way: Way) -> Result<(Head, Kind, Vec<u8>), SealError> {
    let secret = psk(&pair.secret, &pair.mailbox).ok_or(SealError::NotForUs)?;
    let mode = OpModeR::AuthPsk(pair.theirs.clone(), secret);
    let sign = (way == Way::ToMac).then_some(&pair.their_sign);
    let (head, plain) = read(&pair.mine, mode, sign, frame).ok_or(SealError::NotForUs)?;
    if head.way != way || head.mailbox != pair.mailbox {
        return Err(SealError::NotForUs);
    }
    let (kind, text) = message(head.v, &plain)?;
    if kind == Kind::Hello || (kind == Kind::Check && text.len() != 32) {
        return Err(SealError::NotForUs);
    }
    Ok((head, kind, text.to_vec()))
}

/// Only while pairing, before there is a Pair. Never retry a refused message
/// with the picture's secret.
pub fn open_hello(
    mine: &PrivateKey,
    secret: &Secret,
    mailbox: &str,
    frame: &Frame,
) -> Result<(Head, PublicKey, VerifyingKey), SealError> {
    let mode = OpModeR::Psk(psk(secret, mailbox).ok_or(SealError::NotForUs)?);
    let (head, plain) = read(mine, mode, None, frame).ok_or(SealError::NotForUs)?;
    if !hello_head(&head) || head.mailbox != mailbox {
        return Err(SealError::NotForUs);
    }
    let (kind, text) = message(head.v, &plain)?;
    if kind != Kind::Hello || text.len() != 130 {
        return Err(SealError::NotForUs);
    }
    let (key, signing) = text.split_at_checked(65).ok_or(SealError::NotForUs)?;
    let public = PublicKey::from_bytes(key).map_err(|_| SealError::NotForUs)?;
    let sign = VerifyingKey::from_sec1_bytes(signing).map_err(|_| SealError::NotForUs)?;
    Ok((head, public, sign))
}

fn read(
    mine: &PrivateKey,
    mode: OpModeR<'_, Curve>,
    sign: Option<&VerifyingKey>,
    frame: &Frame,
) -> Option<(Head, Zeroizing<Vec<u8>>)> {
    let all = &frame.0;
    if !all.len().is_multiple_of(BLOCK) {
        return None;
    }
    let (length, rest) = all.split_first_chunk::<2>()?;
    // A flipped length bit must not skip authentication. Keep the slice
    // bounded. The head reader checks the original length before accepting it.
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
    Some((frame.head_any_version()?, plain))
}

fn message(version: u8, plain: &[u8]) -> Result<(Kind, &[u8]), SealError> {
    if version != 1 {
        return Err(SealError::OtherVersion(version));
    }
    let (tag, rest) = plain.split_first().ok_or(SealError::NotForUs)?;
    let kind = *KINDS.get(usize::from(*tag)).ok_or(SealError::NotForUs)?;
    let (length, body) = rest.split_first_chunk::<4>().ok_or(SealError::NotForUs)?;
    let (text, padding) = body
        .split_at_checked(u32::from_be_bytes(*length) as usize)
        .ok_or(SealError::NotForUs)?;
    if padding.len() >= BLOCK || padding.iter().any(|&b| b != b' ') {
        return Err(SealError::NotForUs);
    }
    Ok((kind, text))
}
