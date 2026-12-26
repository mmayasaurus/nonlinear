//! Keys: how one is made, and how one is told from another. Only hashes are
//! ever stored or compared.

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use rand::TryRng;
use rand::rngs::SysRng;
use sha2::{Digest, Sha256};

use crate::CoreError;

/// A new key, from the operating system's secure random numbers. It starts with
/// `prefix`, which says what kind it is.
pub fn new_key(prefix: &str) -> Result<String, CoreError> {
    let random = random_bytes()?;
    Ok(format!("{prefix}{}", URL_SAFE_NO_PAD.encode(random)))
}

/// 32 bytes from the operating system's secure random numbers.
pub fn random_bytes() -> Result<[u8; 32], CoreError> {
    let mut random = [0u8; 32];
    SysRng.try_fill_bytes(&mut random).map_err(|error| {
        CoreError::Internal(format!(
            "The computer couldn't make a secure key, so nothing was saved. Details: {error}"
        ))
    })?;
    Ok(random)
}

/// What is stored in place of a key.
pub fn key_hash(key: &str) -> Vec<u8> {
    Sha256::digest(key.as_bytes()).to_vec()
}

/// Whether two hashes are the same. Both are SHA-256 hashes, so they are equally long, and
/// then it looks at all of both, as far as the compiler lets it: `black_box` guarantees
/// nothing for security, as its own documentation says. Of two that aren't, it would only
/// look at as much as the shorter one has.
///
/// That is enough, because these are hashes. Whoever learned one from the time this takes,
/// even all of it, still wouldn't have the key: nobody finds the 32 random bytes behind a
/// SHA-256 hash.
pub fn same_hash(one: &[u8], other: &[u8]) -> bool {
    let differ = one
        .iter()
        .zip(other)
        .fold(0, |differ, (a, b)| std::hint::black_box(differ | (a ^ b)));
    one.len() == other.len() && differ == 0
}

#[cfg(test)]
mod tests {
    use super::same_hash;

    #[test]
    fn hashes_are_the_same_only_if_every_byte_is() {
        let hash: Vec<u8> = (0..32).collect();
        assert!(same_hash(&hash, &hash));
        for at in 0..32 {
            let mut other = hash.clone();
            other[at] ^= 0x80;
            assert!(!same_hash(&hash, &other), "byte {at}");
        }
        assert!(!same_hash(&hash, &hash[..31]));
        assert!(!same_hash(&hash, &[]));
    }
}
