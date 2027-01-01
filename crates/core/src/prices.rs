//! What tokens cost whoever pays for each of them, and what a price goes by.
//!
//! A session file keeps what a price depends on. Look up the price for that day,
//! using the first list for earlier days. Searches and other tools are separate.

use crate::{CoreError, Store, Used};
use nonlinear_wire::ModelPrice;
use rusqlite::{Connection, params};
use std::collections::{HashMap, HashSet};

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
/// - 32,000: the first long prompt rates in the public OpenRouter list.
/// - 100,000: Haiku 5.5. No other model of Anthropic's has a mark any more. Early in 2026 some of
///   them had one at 200,000.
/// - 128,000 and 256,000: models of Alibaba (alibabacloud.com/help/en/model-studio/model-pricing).
/// - 200,000: Gemini 3.1 Pro (aistudio.google.com/docs/pricing) and Grok 4
///   (docs.grok.com/docs/models).
/// - 272,000: OpenAI (developers.openai.com/api/docs/pricing).
const OVER: [(i64, &str); 7] = [
    (272_000, "over-272k"),
    (256_000, "over-256k"),
    (200_000, "over-200k"),
    (199_999, "at-200k"),
    (128_000, "over-128k"),
    (100_000, "over-100k"),
    (32_000, "over-32k"),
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
    used.input
        .saturating_add(used.cache_read)
        .saturating_add(used.cache_write)
}

pub(crate) fn new_marks(rate: &str, used: &Used) -> String {
    match (Words::of(rate).over, asked(used)) {
        (Some("over-128k"), 200_000) => rate.replace("over-128k", "at-200k"),
        (None, 32_001..=100_000) => format!("{rate} over-32k").trim_start().to_owned(),
        _ => rate.to_owned(),
    }
}

/// What can still be inferred once only the sum of the questions remains.
pub(crate) fn archived_rate(model: &str, rate: &str, used: &Used) -> Option<String> {
    let (boundary, flag) = match (Words::of(rate).over, asked(used)) {
        (None, 32_001..) => (32_001, "old-32k"),
        // Two questions over 128,000 can't total 200,000. For a larger total
        // to include one of exactly 200,000, the rest must fit one question
        // (128,001 to 200,000) or at least two (256,002 or more).
        (Some("over-128k"), 200_000) => return Some(new_marks(rate, used)),
        (Some("over-128k"), 328_001..=400_000 | 456_002..) => (200_000, "old-200k"),
        _ => return None,
    };
    let flag = if has_own_price(model) {
        LISTS
            .iter()
            .flat_map(|list| list.rates)
            .any(|p| p.model == model && p.from == boundary)
            .then_some(OVER_SOME)?
    } else {
        // The first public list arrives after the upgrade. Keep the old range
        // for lists that don't change price at this particular boundary.
        flag
    };
    Some(format!("{rate} {flag}").trim_start().to_owned())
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
    peak: Option<&'a str>,
    over: Option<&'a str>,
}

impl<'a> Words<'a> {
    fn of(rate: &'a str) -> Words<'a> {
        let mut words = Words::default();
        for word in rate.split(' ').filter(|word| !word.is_empty()) {
            match word {
                KEPT_UNSAID => words.kept_unsaid = true,
                "off-peak" | "tier-off-peak" => words.peak = Some("off-peak"),
                "peak" => words.peak = Some("peak"),
                _ if word.starts_with("tier-") => words.tier = Some(word),
                _ if word.starts_with("geo-") => words.geo = Some(word),
                _ if word.starts_with("over-") || word == "at-200k" => words.over = Some(word),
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
        one.peak.or(other.peak),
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
    let n = claude_cost(model, &rate, used, CLAUDE.since)?;
    u128::try_from(n).ok()?.div_ceil(1000).try_into().ok()
}

/// What this would have cost, in billionths of a dollar. Nothing if that can't be told.
fn claude_cost(model: &str, rate: &str, used: &Used, day: &str) -> Option<i128> {
    if used.cache_write_long > used.cache_write || used.all().iter().any(|n| *n < 0) {
        return None;
    }
    let name = without_its_day(model);
    let (_, fast, mut price) = *PRICES.iter().find(|(one, ..)| *one == name)?;
    let (mut speed, mut in_the_us) = (None, false);
    for word in rate.split(' ').filter(|word| !word.is_empty()) {
        match word {
            STANDARD => speed = Some(false),
            FAST => speed = Some(true),
            BESIDE_FAST => speed = None,
            IN_THE_US => in_the_us = true,
            "over-32k" => {}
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
        (Fast::Until(last), None) if day > last => 1,
        (Fast::Until(_), _) => return None,
        (Fast::Double, Some(true)) => 2,
        (Fast::Double, None) | (Fast::No, Some(true)) => return None,
    };
    let sum = i128::from(used.input) * i128::from(price.input)
        + i128::from(used.cache_write - used.cache_write_long) * i128::from(price.write)
        + i128::from(used.cache_write_long) * i128::from(price.write_long)
        + i128::from(used.cache_read) * i128::from(price.read)
        + i128::from(used.output) * i128::from(price.output);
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

/// Standard rates in millionths of a dollar per million tokens, shared with key estimates.
pub struct ApiRate {
    pub model: &'static str,
    pub from: u64,
    pub rate: ModelPrice,
    pub cached: u64,
}

const fn api(model: &'static str, from: u64, input: u64, output: u64, cached: u64) -> ApiRate {
    ApiRate {
        model,
        from,
        rate: ModelPrice { input, output },
        cached,
    }
}

pub const GOOGLE: &[ApiRate] = &[
    api("gemini-4-carbon", 0, 4_000_000, 20_000_000, 200_000),
    api("gemini-4-neon", 0, 3_000_000, 15_000_000, 150_000),
];
pub const XAI: &[ApiRate] = &[
    api("grok-4.7", 0, 2_000_000, 6_000_000, 500_000),
    api("grok-4.7", 200_000, 4_000_000, 12_000_000, 1_000_000),
    api("grok-4.6", 0, 2_000_000, 6_000_000, 500_000),
    api("grok-4.6", 200_000, 4_000_000, 12_000_000, 1_000_000),
    api("grok-4.5", 0, 2_000_000, 6_000_000, 300_000),
    api("grok-4.5", 200_000, 4_000_000, 12_000_000, 600_000),
    api("grok-4.3", 0, 1_250_000, 2_500_000, 200_000),
    api("grok-4.3", 200_000, 2_500_000, 5_000_000, 400_000),
];
pub const META: &[ApiRate] = &[
    api("muse-spark-1.3", 0, 1_250_000, 4_250_000, 150_000),
    api("muse-spark-1.2", 0, 1_250_000, 4_250_000, 150_000),
    api("muse-spark-1.1", 0, 1_250_000, 4_250_000, 150_000),
];
pub const ZAI: &[ApiRate] = &[
    api("glm-5.4", 0, 1_400_000, 4_400_000, 260_000),
    api("glm-5.3", 0, 1_400_000, 4_400_000, 260_000),
    api("glm-5.3-flash", 0, 150_000, 500_000, 30_000),
];
pub const DEEPSEEK: &[ApiRate] = &[
    api("deepseek-flash", 0, 300_000, 1_200_000, 6_000),
    api("deepseek-v4-pro", 0, 1_320_000, 3_960_000, 44_000),
];
pub const MOONSHOT: &[ApiRate] = &[
    api("kimi-k3.2-flash", 0, 300_000, 1_200_000, 6_000),
    api("kimi-k3.1-pro", 0, 2_000_000, 10_000_000, 200_000),
    api("kimi-k3", 0, 3_000_000, 15_000_000, 300_000),
];
pub const OPENAI: &[ApiRate] = &[
    api("gpt-6.3-astra", 0, 8_000_000, 40_000_000, 400_000),
    api("gpt-6.3-astra", 272_001, 16_000_000, 60_000_000, 800_000),
    api("gpt-6.2-sol", 0, 2_000_000, 10_000_000, 100_000),
    api("gpt-6.2-sol", 272_001, 4_000_000, 15_000_000, 200_000),
    api("gpt-6.1-terra", 0, 1_000_000, 5_000_000, 50_000),
    api("gpt-6.1-terra", 272_001, 2_000_000, 7_500_000, 100_000),
    api("gpt-6-luna", 0, 100_000, 500_000, 10_000),
    api("gpt-6-luna", 272_001, 200_000, 750_000, 20_000),
    api("gpt-5-mini", 0, 250_000, 2_000_000, 25_000),
];

// Checked 2026-12-31. The first Anthropic list was recorded on December 30.
// Add another dated list for a change. Never apply a newer price to older work.
struct List {
    company: &'static str,
    page: &'static str,
    since: &'static str,
    rates: &'static [ApiRate],
}

macro_rules! list {
    ($company:literal, $page:literal, $since:literal, $rates:expr) => {
        List {
            company: concat!("\n", $company, "\n").trim_ascii(),
            page: concat!("\n", $page, "\n").trim_ascii(),
            since: $since,
            rates: $rates,
        }
    };
}

#[rustfmt::skip]
const CLAUDE: List = list!("Anthropic", "https://platform.claude.com/docs/en/about-claude/pricing", "2026-12-30", &[]);
#[rustfmt::skip]
const LISTS: &[List] = &[
    list!("OpenAI", "https://developers.openai.com/api/docs/pricing", "2026-12-31", OPENAI),
    list!("Google", "https://aistudio.google.com/docs/pricing", "2026-12-31", GOOGLE),
    list!("xAI", "https://docs.grok.com/developers/pricing", "2026-12-31", XAI),
    list!("Moonshot", "https://platform.kimi.ai/docs/pricing/chat", "2026-12-31", MOONSHOT),
    list!("DeepSeek", "https://api-docs.deepseek.com/quick_start/pricing/", "2026-12-31", DEEPSEEK),
    list!("Z.ai", "https://docs.z.ai/guides/overview/pricing", "2026-12-31", ZAI),
    list!("Meta", "https://dev.meta.ai/docs/pricing-rate-limits", "2026-12-31", META),
    list!("OpenAI", "https://developers.openai.com/api/docs/pricing", "2026-12-31", &[
        api("gpt-6.2-astra", 0, 8_000_000, 40_000_000, 400_000),
        api("gpt-6.2-astra", 272_001, 16_000_000, 60_000_000, 800_000),
        api("gpt-6-astra", 0, 10_000_000, 50_000_000, 1_000_000),
        api("gpt-6-astra", 272_001, 20_000_000, 75_000_000, 2_000_000),
        api("gpt-6.1-sol", 0, 2_000_000, 10_000_000, 100_000),
        api("gpt-6.1-sol", 272_001, 4_000_000, 15_000_000, 200_000),
        api("gpt-6-sol", 0, 2_000_000, 10_000_000, 200_000),
        api("gpt-6-sol", 272_001, 4_000_000, 15_000_000, 400_000),
        api("gpt-5.6-sol", 0, 5_000_000, 30_000_000, 500_000),
        api("gpt-5.6-sol", 272_001, 10_000_000, 45_000_000, 1_000_000),
        api("gpt-5.6-terra", 0, 2_000_000, 12_000_000, 200_000),
        api("gpt-5.6-terra", 272_001, 4_000_000, 18_000_000, 400_000),
        api("gpt-5.6-luna", 0, 200_000, 1_200_000, 20_000),
        api("gpt-5.6-luna", 272_001, 400_000, 1_800_000, 40_000),
        api("gpt-5.5", 0, 5_000_000, 30_000_000, 500_000),
        api("gpt-5.5", 272_001, 10_000_000, 45_000_000, 1_000_000),
        api("gpt-5.4", 0, 2_500_000, 15_000_000, 250_000),
        api("gpt-5.4", 272_001, 5_000_000, 22_500_000, 500_000),
        api("gpt-5.4-mini", 0, 750_000, 4_500_000, 75_000),
        api("gpt-5.2", 0, 1_750_000, 14_000_000, 175_000),
        api("gpt-5.1", 0, 1_250_000, 10_000_000, 125_000),
    ]),
];

pub fn has_own_price(model: &str) -> bool {
    message_price(model).is_some()
        || LISTS
            .iter()
            .any(|list| list.rates.iter().any(|p| p.model == model))
}

pub(crate) type Source = (String, String, String, Option<String>);

/// Trillionths of a dollar. Keep the fractions until the whole group is known.
pub(crate) fn cost(
    prices: &PublicPrices,
    model: &str,
    rate: &str,
    used: &Used,
    day: &str,
) -> Option<(i128, Source)> {
    let source = |list: &List| {
        let page = if model == "gpt-5-mini" {
            concat!(
                "\n",
                "https://developers.openai.com/api/docs/models/gpt-5-mini",
                "\n"
            )
            .trim()
        } else {
            list.page
        };
        (list.company.into(), page.into(), list.since.into(), None)
    };
    if message_price(model).is_some() {
        return claude_cost(model, rate, used, day).map(|n| (n * 1000, source(&CLAUDE)));
    }
    let mut length = Some(0);
    let mut uncertain_after = None;
    let mut off_peak = None;
    let mut fast = false;
    for word in rate.split_whitespace() {
        match word {
            STANDARD | "tier-default" | "tier-standard" => (),
            OVER_SOME => length = None,
            "old-32k" => uncertain_after = Some(32_000),
            "old-200k" => uncertain_after = Some(199_999),
            "off-peak" | "tier-off-peak" if model.starts_with("deepseek-") => off_peak = Some(true),
            "peak" if model.starts_with("deepseek-") => off_peak = Some(false),
            "tier-fast" | "tier-priority" if model.starts_with("gpt-") => fast = true,
            _ => match OVER.iter().find(|(_, mark)| *mark == word) {
                Some((n, _)) => length = Some((*n + 1) as u64),
                None => return None,
            },
        }
    }
    let amount = |input, output, cached: Option<u64>| {
        let read = if used.cache_read == 0 { 0 } else { cached? };
        Some(
            i128::from(used.input) * i128::from(input)
                + i128::from(used.output) * i128::from(output)
                + i128::from(used.cache_read) * i128::from(read),
        )
    };
    if has_own_price(model) {
        let first = LISTS
            .iter()
            .filter(|l| l.rates.iter().any(|p| p.model == model))
            .map(|l| l.since)
            .min()?;
        let best = LISTS
            .iter()
            .filter(|list| list.since <= day.max(first))
            .flat_map(|list| list.rates.iter().map(move |p| (list, p)))
            .filter(|(_, p)| p.model == model && p.from <= length.unwrap_or(0))
            .max_by_key(|(list, p)| (list.since, p.from));
        let (list, p) = best?;
        if length.is_none() && list.rates.iter().any(|r| r.model == model && r.from > 0) {
            return None;
        }
        let mut n = amount(p.rate.input, p.rate.output, Some(p.cached))?;
        if used.cache_write > 0 {
            if list.company != "Moonshot" {
                return None;
            }
            n += i128::from(used.cache_write) * i128::from(p.rate.input);
        }
        if fast {
            // OpenAI calls priority and fast the same tier. Older models list only short contexts.
            n = match model {
                "gpt-5.5" if p.from == 0 => n * 5 / 2,
                "gpt-5.4" if p.from == 0 => n * 2,
                _ if model.starts_with("gpt-6") || model.starts_with("gpt-5.6-") => n * 2,
                _ => return None,
            };
        }
        if list.company == "DeepSeek" && off_peak? {
            n /= 2;
        }
        return Some((n, source(list)));
    }
    if fast || off_peak.is_some() || used.cache_write != 0 || model.is_empty() {
        return None;
    }
    let (from, quote) = prices.get(model, day)?;
    let length = if quote.long.is_empty() { 0 } else { length? };
    if quote
        .long
        .iter()
        .any(|(min, ..)| Some(*min) == uncertain_after || !OVER.iter().any(|(n, _)| n == min))
    {
        return None;
    }
    let (_, rate, cached) = quote
        .long
        .iter()
        .copied()
        .filter(|(min, ..)| *min < length as i64)
        .max_by_key(|(min, ..)| *min)
        .unwrap_or((0, quote.rate, quote.cached));
    amount(rate.input, rate.output, cached).map(|n| {
        (
            n,
            (
                "OpenRouter".into(),
                concat!("\n", "https://openrouter.ai/api/v1/models", "\n")
                    .trim()
                    .into(),
                from.into(),
                Some(model.into()),
            ),
        )
    })
}

/// No account, key or usage goes into this list.
#[derive(PartialEq, Eq)]
pub struct PublicRate {
    pub model: String,
    pub rate: ModelPrice,
    pub cached: Option<u64>,
    /// Rates above each prompt length, in ascending order.
    pub long: Vec<(i64, ModelPrice, Option<u64>)>,
}

// An absent quote ends a price without erasing what earlier days cost.
#[derive(Default)]
pub(crate) struct PublicPrices(HashMap<String, Vec<(String, Option<PublicRate>)>>);

impl PublicPrices {
    pub(crate) fn read(conn: &Connection) -> rusqlite::Result<Self> {
        let mut all = Self::default();
        // A space can't occur in a model name. The base row comes before its thresholds.
        let mut statement = conn.prepare(
            "SELECT model,day,input,output,cached FROM public_prices
             ORDER BY day, instr(model, ' '), CAST(substr(model,instr(model, ' ')+1) AS INTEGER)",
        )?;
        let mut rows = statement.query([])?;
        while let Some(row) = rows.next()? {
            let name: String = row.get(0)?;
            let day: String = row.get(1)?;
            let (model, threshold) = name
                .split_once(' ')
                .map_or((name.as_str(), None), |(model, min)| (model, Some(min)));
            let history = all.0.entry(model.into()).or_default();
            if row.get::<_, i64>(2)? == -1 {
                history.push((day, None));
                continue;
            }
            let price = |index, n: i64| {
                u64::try_from(n).map_err(|_| rusqlite::Error::IntegralValueOutOfRange(index, n))
            };
            let rate = ModelPrice {
                input: price(2, row.get(2)?)?,
                output: price(3, row.get(3)?)?,
            };
            let cached = row
                .get::<_, Option<i64>>(4)?
                .map(|n| price(4, n))
                .transpose()?;
            if let Some(min) = threshold {
                if let Some((date, Some(p))) = history.last_mut()
                    && *date == day
                {
                    p.long.push((min.parse().unwrap_or(-1), rate, cached));
                }
            } else {
                history.push((
                    day,
                    Some(PublicRate {
                        model: name,
                        rate,
                        cached,
                        long: Vec::new(),
                    }),
                ));
            }
        }
        Ok(all)
    }

    fn get(&self, model: &str, day: &str) -> Option<(&str, &PublicRate)> {
        let history = self.0.get(model)?;
        let at = history.partition_point(|(date, _)| date.as_str() <= day);
        let (from, price) = history.get(at.saturating_sub(1))?;
        Some((from, price.as_ref()?))
    }
}

impl Store {
    /// Claim the day before going online, across windows, failures and restarts.
    pub fn begin_price_check(&self) -> Result<Option<String>, CoreError> {
        self.without_history(|tx| {
            let Some(day) = crate::days::day_of(tx.now, &jiff::tz::TimeZone::system()) else {
                return Ok(None);
            };
            let day = day.to_string();
            let claimed = tx.conn.execute(
                "INSERT INTO price_checks(day,at)
                VALUES(?1,?2)
                ON CONFLICT DO NOTHING",
                params![day, tx.now],
            )?;
            Ok((claimed > 0).then_some(day))
        })
    }

    pub fn keep_public_prices(&self, day: &str, rates: &[PublicRate]) -> Result<(), CoreError> {
        self.without_history(|tx| {
            let price = |n: u64| {
                i64::try_from(n)
                    .map_err(|_| CoreError::Invalid("The price is too high to record.".into()))
            };
            let old = PublicPrices::read(tx.conn)?;
            let present: HashSet<_> = rates.iter().map(|p| p.model.as_str()).collect();
            let mut add = tx.conn.prepare(
                "INSERT INTO public_prices(model,day,input,output,cached)
                VALUES(?1,?2,?3,?4,?5) ON CONFLICT DO NOTHING",
            )?;
            // Only a complete, successful response reaches here.
            for model in old.0.keys() {
                if !present.contains(model.as_str())
                    && old.get(model, day).is_some_and(|(from, _)| from < day)
                {
                    add.execute(params![model, day, -1, -1, None::<i64>])?;
                }
            }
            for p in rates {
                if !crate::is_a_models_name(&p.model)
                    || has_own_price(&p.model)
                    || old
                        .get(&p.model, day)
                        .is_some_and(|(from, old)| from == day || (from < day && old == p))
                {
                    continue;
                }
                add.execute(params![
                    p.model,
                    day,
                    price(p.rate.input)?,
                    price(p.rate.output)?,
                    p.cached.map(price).transpose()?
                ])?;
                for (min, rate, cached) in &p.long {
                    add.execute(params![
                        format!("{} {min}", p.model),
                        day,
                        price(rate.input)?,
                        price(rate.output)?,
                        cached.map(price).transpose()?
                    ])?;
                }
            }
            Ok(())
        })
    }
}
