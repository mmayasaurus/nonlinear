//! What tokens cost whoever pays for each of them, and what a price goes by.
//!
//! The prices are those of Anthropic's own page, as it was on 2026-12-30:
//! platform.claude.com/docs/en/about-claude/pricing. They stand here and nowhere else. Whoever
//! changes one reads that page, changes them all, and changes that day.
//!
//! A number that can't be told isn't guessed: a model that isn't in the list has no price, and
//! neither has an answer that doesn't say what its price goes by. Codex's files say nothing of
//! that yet, and nobody has looked up those prices. Searches on the web cost a little beside the
//! tokens, and that isn't in here.

use crate::Used;

/// The words of a rate. The first two are Claude Code's own, in `usage.speed` of each answer.
/// Its documentation calls the form of its files its own affair. That the word stands there is
/// from reports of its users, since version 2.1.316 (github.com/pingdotgg/t3code/issues/30106).
const STANDARD: &str = "standard";
const FAST: &str = "fast";
/// It ran only in the USA, which costs a tenth more.
const IN_THE_US: &str = "geo-us";
/// Something was kept for later, and it isn't said for how long.
const KEPT_UNSAID: &str = "kept-unsaid";
/// The whole question was longer than this. Haiku 5.5 costs more above 100,000 tokens, and
/// OpenAI's models above 272,000 (developers.openai.com/api/docs/pricing, 2026-12-30).
const OVER: [(i64, &str); 2] = [(272_000, "over-272k"), (100_000, OVER_100K)];
const OVER_100K: &str = "over-100k";

/// How long a rate can be.
const LONGEST: usize = 80;

/// What an answer says about its price, beside its model.
#[derive(Debug, Clone, Copy, Default)]
pub struct Priced<'a> {
    pub speed: Option<&'a str>,
    /// Only one that isn't the usual.
    pub tier: Option<&'a str>,
    /// Only one that isn't "anywhere".
    pub geo: Option<&'a str>,
    /// Whether it says how long everything is kept that is kept for later.
    pub says_how_long: bool,
}

/// What a price goes by, as it is kept: words with a space between them. Nothing if nothing is
/// said. `used` is what one request took.
pub fn rate_of(said: Priced, used: &Used) -> String {
    let mut words: Vec<String> = Vec::new();
    let mut add = |before: &str, word: Option<&str>| {
        // What is no plain word is some other price, and more isn't known of it.
        words.extend(word.map(|word| match is_plain(word) {
            true => format!("{before}{word}"),
            false => format!("{before}other"),
        }));
    };
    add("", said.speed);
    add("tier-", said.tier);
    add("geo-", said.geo);
    if used.cache_write > 0 && !said.says_how_long {
        words.push(KEPT_UNSAID.into());
    }
    let asked = used.input + used.cache_read + used.cache_write;
    let over = OVER.iter().find(|(most, _)| asked > *most);
    words.extend(over.map(|(_, word)| (*word).to_owned()));
    words.join(" ")
}

fn is_plain(word: &str) -> bool {
    let plain = |b: u8| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'-' | b'_');
    !word.is_empty() && word.len() <= 20 && word.bytes().all(plain)
}

/// Whether this can be a rate.
pub(crate) fn is_a_rate(rate: &str) -> bool {
    let plain =
        |b: u8| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'-' | b'_' | b' ');
    rate.len() <= LONGEST && rate.bytes().all(plain)
}

/// In thousandths of a dollar for a million tokens.
#[derive(Clone, Copy)]
struct Price {
    input: i64,
    /// Kept for five minutes, and for an hour.
    write: i64,
    write_long: i64,
    read: i64,
    output: i64,
}

const fn price(input: i64, write: i64, write_long: i64, read: i64, output: i64) -> Price {
    Price {
        input,
        write,
        write_long,
        read,
        output,
    }
}

/// Whether a model can be asked to be fast.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Fast {
    /// Everything costs twice as much then.
    Double,
    /// It could until 2026-11-30, and that price isn't on the page any more.
    NoMore,
    No,
}

#[rustfmt::skip]
const PRICES: [(&str, Fast, Price); 20] = [
    ("claude-fable-5-2", Fast::Double, price(8_000, 10_000, 16_000, 200, 40_000)),
    ("claude-mythos-5-2", Fast::Double, price(8_000, 10_000, 16_000, 200, 40_000)),
    ("claude-fable-5-1", Fast::No, price(10_000, 12_500, 20_000, 250, 50_000)),
    ("claude-mythos-5-1", Fast::No, price(10_000, 12_500, 20_000, 250, 50_000)),
    ("claude-fable-5", Fast::No, price(10_000, 12_500, 20_000, 1_000, 50_000)),
    ("claude-mythos-5", Fast::No, price(10_000, 12_500, 20_000, 1_000, 50_000)),
    ("claude-opus-5-6", Fast::Double, price(4_000, 5_000, 8_000, 200, 20_000)),
    ("claude-opus-5-5", Fast::Double, price(4_000, 5_000, 8_000, 200, 20_000)),
    ("claude-opus-5", Fast::Double, price(5_000, 6_250, 10_000, 500, 25_000)),
    ("claude-opus-4-8", Fast::NoMore, price(5_000, 6_250, 10_000, 500, 25_000)),
    ("claude-opus-4-7", Fast::No, price(5_000, 6_250, 10_000, 500, 25_000)),
    ("claude-opus-4-6", Fast::No, price(5_000, 6_250, 10_000, 500, 25_000)),
    ("claude-opus-4-5", Fast::No, price(5_000, 6_250, 10_000, 500, 25_000)),
    ("claude-sonnet-5-6", Fast::No, price(2_000, 2_500, 4_000, 100, 10_000)),
    ("claude-sonnet-5-5", Fast::No, price(2_000, 2_500, 4_000, 100, 10_000)),
    ("claude-sonnet-5", Fast::No, price(2_000, 2_500, 4_000, 200, 10_000)),
    ("claude-sonnet-4-6", Fast::No, price(3_000, 3_750, 6_000, 300, 15_000)),
    ("claude-sonnet-4-5", Fast::No, price(3_000, 3_750, 6_000, 300, 15_000)),
    (HAIKU_5_5, Fast::No, price(100, 125, 200, 10, 500)),
    ("claude-haiku-4-5", Fast::No, price(1_000, 1_250, 2_000, 100, 5_000)),
];

const HAIKU_5_5: &str = "claude-haiku-5-5";
/// What Haiku 5.5 costs once the whole question is over 100,000 tokens.
const HAIKU_5_5_OVER_100K: Price = price(500, 625, 1_000, 50, 2_500);

/// What this would have cost, in billionths of a dollar. Nothing if that can't be told.
pub(crate) fn cost(model: &str, rate: &str, used: &Used) -> Option<i64> {
    let name = without_its_day(model);
    let (_, fast, mut price) = *PRICES.iter().find(|(one, ..)| *one == name)?;
    let (mut speed, mut in_the_us) = (None, false);
    for word in rate.split(' ').filter(|word| !word.is_empty()) {
        match word {
            STANDARD => speed = Some(false),
            FAST => speed = Some(true),
            IN_THE_US => in_the_us = true,
            word if OVER.iter().any(|(_, over)| *over == word) => {
                if name == HAIKU_5_5 {
                    price = HAIKU_5_5_OVER_100K;
                }
            }
            // Among them `KEPT_UNSAID`.
            _ => return None,
        }
    }
    let times = match (fast, speed) {
        (_, Some(false)) | (Fast::No, None) => 1,
        (Fast::Double, Some(true)) => 2,
        (Fast::Double | Fast::NoMore, None) | (Fast::No | Fast::NoMore, Some(true)) => return None,
    };
    let sum = used.input * price.input
        + (used.cache_write - used.cache_write_long) * price.write
        + used.cache_write_long * price.write_long
        + used.cache_read * price.read
        + used.output * price.output;
    let sum = sum.checked_mul(times)?;
    Some(if in_the_us { sum / 10 * 11 } else { sum })
}

/// The name of a model without the day that it is from, and without how much it can hold:
/// `claude-opus-4-5-20251101`, `claude-opus-4-6[1m]`.
fn without_its_day(model: &str) -> &str {
    let name = model.strip_suffix("[1m]").unwrap_or(model);
    match name.rsplit_once('-') {
        Some((name, day)) if day.len() == 8 && day.bytes().all(|b| b.is_ascii_digit()) => name,
        _ => name,
    }
}
