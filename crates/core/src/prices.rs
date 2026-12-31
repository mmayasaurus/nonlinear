//! What tokens cost whoever pays for each of them, and what a price goes by.
//!
//! The prices are those of Anthropic's own page, as it was on 2026-12-30:
//! platform.claude.com/docs/en/about-claude/pricing. They stand here and nowhere else. Whoever
//! changes one reads that page, changes them all, and changes that day.
//!
//! A number that can't be told isn't guessed: a model that isn't in the list has no price, and
//! neither has an answer that doesn't say what its price goes by. Of Codex's
//! models only the words are kept that a price would go by, and no price stands here yet.
//! Searches on the web cost a little beside the tokens, and that isn't in here.

use crate::Used;

/// The words of a rate. The first two are Claude Code's own, in `usage.speed` of each answer.
/// Its documentation calls the form of its files its own affair. That the word stands there is
/// from reports of its users, since version 2.1.316 (github.com/pingdotgg/t3code/issues/30106).
const STANDARD: &str = "standard";
const FAST: &str = "fast";
/// It ran only in the USA, which costs a tenth more.
const IN_THE_US: &str = "geo-us";
/// Another model was asked in the middle of an answer that was fast. Whether it was fast too is
/// said nowhere: not by the answer, and not on the pages about prices, fast mode and the advisor
/// tool (platform.claude.com/docs, 2026-12-30).
pub const BESIDE_FAST: &str = "beside-fast";
/// Something was kept for later, and it isn't said for how long.
const KEPT_UNSAID: &str = "kept-unsaid";
/// The whole question was longer than this. These are the marks at which a price changes on the
/// pages of those who make models, as they were on 2026-12-30. A mark that isn't here can't be
/// asked for later, so there are more than today's prices need:
/// - 100,000: Haiku 5.5. No other model of Anthropic's has a mark any more. Early in 2026 some of
///   them had one at 200,000.
/// - 128,000 and 256,000: models of Alibaba (alibabacloud.com/help/en/model-studio/model-pricing).
/// - 200,000: Gemini 3.1 Pro (aistudio.google.com/docs/pricing) and Grok 4
///   (docs.grok.com/docs/models).
/// - 272,000: OpenAI (developers.openai.com/api/docs/pricing).
const OVER: [(i64, &str); 5] = [
    (272_000, "over-272k"),
    (256_000, "over-256k"),
    (200_000, "over-200k"),
    (128_000, "over-128k"),
    (100_000, "over-100k"),
];
/// The answer came from several questions, and they weren't all on the same side of each mark, or
/// not all of them can be read.
const OVER_SOME: &str = "over-some";

/// How long one word can be that a program says.
const WORD: usize = 20;
/// How long a rate can be. The longest that there is now has 93 letters: three words of a
/// program, two of them with what stands before them, and the two that are made here.
const LONGEST: usize = 120;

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
    /// What each question took, if the answer came from more than one.
    pub parts: &'a [Used],
}

/// What a price goes by, as it is kept: words with a space between them. Nothing if nothing is
/// said. `used` is what the whole answer took.
pub fn rate_of(said: Priced, used: &Used) -> String {
    let mut words: Vec<String> = Vec::new();
    let mut add = |before: &str, word: Option<&str>| {
        words.extend(word.map(|word| format!("{before}{}", plain_word(word))));
    };
    add("", said.speed);
    add("tier-", said.tier);
    add("geo-", said.geo);
    if used.cache_write > 0 && !said.says_how_long {
        words.push(KEPT_UNSAID.into());
    }
    words.extend(over(said.parts, used).map(str::to_owned));
    words.join(" ")
}

/// How long a question was. A price with a mark goes by all of it, also by what was kept.
fn asked(used: &Used) -> i64 {
    used.input + used.cache_read + used.cache_write
}

fn mark(asked: i64) -> Option<&'static str> {
    let over = OVER.iter().find(|(most, _)| asked > *most);
    over.map(|(_, word)| *word)
}

/// The mark that a question was over. Without parts the answer came from one question. If they
/// don't come to the whole, nobody knows how long each was, unless even the whole is under all.
fn over(parts: &[Used], used: &Used) -> Option<&'static str> {
    let whole = mark(asked(used));
    let asked_in = parts.iter().map(asked).filter(|asked| *asked > 0);
    if parts.is_empty() || whole.is_none() {
        return whole;
    }
    if asked_in.clone().sum::<i64>() != asked(used) {
        return Some(OVER_SOME);
    }
    let mut marks = asked_in.map(mark);
    let first = marks.next()?;
    match marks.all(|mark| mark == first) {
        true => first,
        false => Some(OVER_SOME),
    }
}

/// The words of a rate, each in its place.
#[derive(Default)]
struct Words<'a> {
    speed: Option<&'a str>,
    tier: Option<&'a str>,
    geo: Option<&'a str>,
    kept_unsaid: bool,
    over: Option<&'a str>,
}

impl<'a> Words<'a> {
    fn of(rate: &'a str) -> Words<'a> {
        let mut words = Words::default();
        for word in rate.split(' ').filter(|word| !word.is_empty()) {
            match word {
                KEPT_UNSAID => words.kept_unsaid = true,
                _ if word.starts_with("tier-") => words.tier = Some(word),
                _ if word.starts_with("geo-") => words.geo = Some(word),
                _ if word.starts_with("over-") => words.over = Some(word),
                _ => words.speed = Some(word),
            }
        }
        words
    }
}

/// The rate of an answer that two lines are about: each with what it said and what the answer had
/// taken by then. `used` is what it took in all. What only one of them says is never lost. If they
/// say two things, the one goes that was there when all of it was, or else the first.
pub(crate) fn joined(first: (&str, &Used), second: (&str, &Used), used: &Used) -> String {
    let both = match first.1 != used && second.1 == used {
        true => [second, first],
        false => [first, second],
    };
    let both = both.map(|(rate, used)| (Words::of(rate), used));
    let [(one, _), (other, _)] = &both;
    // Only a line that knows all that is kept can say for how long.
    let says_how_long =
        (both.iter()).any(|(words, of)| of.cache_write == used.cache_write && !words.kept_unsaid);
    // The sum of several questions can only be over more marks than each of them was. So if both
    // are about all of it, the one with less knows its parts.
    let much = |over: Option<&str>| match over {
        None => 0,
        Some(OVER_SOME) => 1,
        Some(word) => {
            (OVER.iter().find(|(_, one)| *one == word)).map_or(i64::MAX, |(most, _)| *most)
        }
    };
    let known = both.iter().filter(|(_, of)| asked(of) == asked(used));
    let over = known
        .map(|(words, _)| words.over)
        .min_by_key(|over| much(*over));
    let words = [
        one.speed.or(other.speed),
        one.tier.or(other.tier),
        one.geo.or(other.geo),
        (used.cache_write > 0 && !says_how_long).then_some(KEPT_UNSAID),
        over.unwrap_or_else(|| mark(asked(used))),
    ];
    let words: Vec<&str> = words.into_iter().flatten().collect();
    words.join(" ")
}

/// A word that a program says of a price, as it can be kept. What is no plain word is some other
/// price, and more isn't known of it.
pub fn plain_word(word: &str) -> &str {
    let plain = |b: u8| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'-' | b'_');
    match !word.is_empty() && word.len() <= WORD && word.bytes().all(plain) {
        true => word,
        false => "other",
    }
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
    /// It could until this day, and that price isn't on the page any more. The days are from
    /// platform.claude.com/docs/en/release-notes/overview.
    Until(&'static str),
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
    ("claude-opus-4-8", Fast::Until("2026-11-30"), price(5_000, 6_250, 10_000, 500, 25_000)),
    ("claude-opus-4-7", Fast::Until("2026-07-24"), price(5_000, 6_250, 10_000, 500, 25_000)),
    ("claude-opus-4-6", Fast::Until("2026-06-29"), price(5_000, 6_250, 10_000, 500, 25_000)),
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

/// Standard rates for a direct Messages request, in millionths per million.
pub fn message_price(model: &str) -> Option<nonlinear_wire::ModelPrice> {
    let (_, _, p) = PRICES
        .iter()
        .find(|(name, ..)| *name == without_its_day(model))?;
    Some(nonlinear_wire::ModelPrice {
        input: p.input as u64 * 1000,
        output: p.output as u64 * 1000,
    })
}

/// The highest standard prices for a reservation when a model is new.
pub fn highest_message_price() -> Option<nonlinear_wire::ModelPrice> {
    PRICES
        .iter()
        .filter_map(|(model, ..)| message_price(model))
        .max_by_key(|p| p.input + p.output)
}

/// A direct request uses the normal speed. This amount is in millionths of a dollar.
pub fn message_cost(model: &str, used: &Used) -> Option<u64> {
    let rate = rate_of(
        Priced {
            speed: Some(STANDARD),
            says_how_long: true,
            ..Default::default()
        },
        used,
    );
    cost(model, &rate, used, "").map(|n| (n as u64).div_ceil(1000))
}

/// What this would have cost, in billionths of a dollar. Nothing if that can't be told. `day` is
/// the one that it was on.
pub(crate) fn cost(model: &str, rate: &str, used: &Used, day: &str) -> Option<i64> {
    let name = without_its_day(model);
    let (_, fast, mut price) = *PRICES.iter().find(|(one, ..)| *one == name)?;
    let (mut speed, mut in_the_us) = (None, false);
    for word in rate.split(' ').filter(|word| !word.is_empty()) {
        match word {
            STANDARD => speed = Some(false),
            FAST => speed = Some(true),
            BESIDE_FAST => speed = None,
            IN_THE_US => in_the_us = true,
            // Every mark is at 100,000 or above it.
            word if OVER.iter().any(|(_, over)| *over == word) => {
                if name == HAIKU_5_5 {
                    price = HAIKU_5_5_OVER_100K;
                }
            }
            OVER_SOME if name != HAIKU_5_5 => {}
            // Among them `KEPT_UNSAID`.
            _ => return None,
        }
    }
    let times = match (fast, speed) {
        (_, Some(false)) | (Fast::No, None) => 1,
        (Fast::Double, Some(true)) => 2,
        (Fast::Until(last), None) if day > last => 1,
        (Fast::Double | Fast::Until(_), None) | (Fast::No | Fast::Until(_), Some(true)) => {
            return None;
        }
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
