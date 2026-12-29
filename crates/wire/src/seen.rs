//! The number that says which title and description of an issue somebody has read. Whoever
//! changes them names it, so that nobody writes over a text that they never saw.

use sha2::{Digest, Sha256};

/// The number of a title and a description. The same texts always have the same one, and
/// others have another: that two of them share one is as likely as 1 in 4 billion.
pub fn number_of(title: &str, description: &str) -> u32 {
    let mut hash = Sha256::new();
    // So that no word can go from the one to the other unnoticed.
    hash.update(title.len().to_le_bytes());
    hash.update(title);
    hash.update(description);
    let mut number = [0; 4];
    number.copy_from_slice(&hash.finalize()[..4]);
    u32::from_be_bytes(number)
}
