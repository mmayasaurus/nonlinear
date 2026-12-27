//! Where the Mac says that it is, for how the page writes days and numbers.

/// A region as it stands in a language tag, such as `US`, `AT` or `419`. Nothing else ever gets to
/// a page.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Region(String);

impl Region {
    /// Nothing if it isn't two letters or three digits.
    pub fn of(given: &str) -> Option<Region> {
        let all = |is: fn(&u8) -> bool| given.as_bytes().iter().all(is);
        let fits = match given.len() {
            2 => all(u8::is_ascii_alphabetic),
            3 => all(u8::is_ascii_digit),
            _ => false,
        };
        fits.then(|| Region(given.to_ascii_uppercase()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
#[path = "region_tests.rs"]
mod region_tests;
