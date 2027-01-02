//! A company's own charge wins. Otherwise use only rates for the selected
//! service and model, never the price of another company's model of that name.
use super::companies::{Auth, CompanyRow};
use crate::talk::forms::Form;
use nonlinear_core::{Store, Used, message_cost};
use nonlinear_wire::{ChatBill, KeyCost, KeySettings, ModelPrice};
use serde_json::Value;

pub(crate) struct Rates {
    known: Option<ModelPrice>,
    fallback: Option<ModelPrice>,
}

pub(crate) fn rates(
    store: &Store,
    id: i64,
    row: &CompanyRow,
    settings: &KeySettings,
    name: &str,
) -> Result<Rates, String> {
    let mut known = super::price(settings, name);
    let mut fallback = None;
    if row.strict_hosts.is_some() {
        let models = store.key_models(id).map_err(|e| e.to_string())?;
        known = models
            .models
            .iter()
            .find(|m| m.name == name)
            .and_then(|m| m.price);
        fallback = models
            .models
            .iter()
            .filter_map(|m| m.price)
            .max_by_key(|p| p.input + p.output);
    } else if row.auth == Auth::Versioned {
        fallback = nonlinear_core::highest_message_price();
    } else if settings.service.is_none() {
        fallback = row
            .prices
            .iter()
            .map(|p| p.rate)
            .max_by_key(|p| p.input + p.output);
    }
    Ok(Rates { known, fallback })
}

fn amount(p: ModelPrice, input: u64, output: u64, cached: u64, read: Option<u64>) -> u64 {
    let cached = cached.min(input);
    let sum = u128::from(input - cached) * u128::from(p.input)
        + u128::from(output) * u128::from(p.output)
        + u128::from(cached) * u128::from(read.unwrap_or(p.input));
    sum.div_ceil(1_000_000).min(9_007_199_254_740_991) as u64
}

impl Rates {
    fn price(&self, row: &CompanyRow, name: &str, input: u64) -> Option<ModelPrice> {
        row.price(name, input)
            .map(|p| p.rate)
            .or(self.known)
            .or(self.fallback)
    }

    pub fn likely(&self, row: &CompanyRow, name: &str, input: u64) -> Option<u64> {
        self.price(row, name, input)
            .map(|p| amount(p, input, 4000, 0, None))
    }

    pub fn reply_tokens(&self, row: &CompanyRow, name: &str, input: u64, left: u64) -> Option<u64> {
        let p = self.price(row, name, input)?;
        // Keep the fraction of a millionth until we round down to whole tokens.
        let rest =
            (u128::from(left) * 1_000_000).saturating_sub(u128::from(input) * u128::from(p.input));
        let tokens = rest.checked_div(u128::from(p.output))?;
        Some(tokens.min(u128::from(u64::MAX)) as u64)
    }
}

#[derive(Default)]
pub(crate) struct Count {
    pub(crate) answered_as: Option<String>,
    total: Option<u64>,
    input: Option<u64>,
    output: Option<u64>,
    read: u64,
    write: u64,
    long: u64,
    reported: Option<u64>,
    // Words since the last output count. Messages often reports just the start and end.
    pub bytes: usize,
}

impl Count {
    pub fn hear(&mut self, form: Form, usage: &Value) -> bool {
        let n = |v: &Value| v.as_u64().filter(|n| *n <= u64::from(u32::MAX));
        let (input, output, read) = match form {
            Form::Chat => (
                "prompt_tokens",
                "completion_tokens",
                n(&usage["prompt_tokens_details"]["cached_tokens"])
                    .or_else(|| n(&usage["prompt_cache_hit_tokens"])),
            ),
            Form::Responses => (
                "input_tokens",
                "output_tokens",
                n(&usage["input_tokens_details"]["cached_tokens"]),
            ),
            Form::Messages => (
                "input_tokens",
                "output_tokens",
                n(&usage["cache_read_input_tokens"]),
            ),
        };
        self.total = n(&usage["total_tokens"]).or(self.total);
        self.input = n(&usage[input]).or(self.input);
        self.output = n(&usage[output]).or(self.output);
        self.read = read.unwrap_or(self.read);
        self.write = n(&usage["cache_creation_input_tokens"]).unwrap_or(self.write);
        self.long = n(&usage["cache_creation"]["ephemeral_1h_input_tokens"]).unwrap_or(self.long);
        let reported = usage["cost"]
            .as_f64()
            .filter(|f| *f >= 0. && *f < 9e9)
            .map(|f| (f * 1e6).round() as u64)
            .or_else(|| {
                usage["cost_in_usd_ticks"]
                    .as_u64()
                    .map(|n| n.div_ceil(10_000))
            });
        self.reported = reported.or(self.reported);
        reported.is_some() || n(&usage[output]).is_some()
    }

    pub(crate) fn tokens(&self, form: Form) -> Option<nonlinear_wire::TurnTokens> {
        let total = self
            .total
            .or_else(|| Some(self.input? + self.cached(form) + self.output?))?;
        let output = self.output.filter(|n| *n <= total);
        Some(nonlinear_wire::TurnTokens {
            total,
            output,
            reread: (self.read > 0 && self.read <= total - output.unwrap_or(0))
                .then_some(self.read),
        })
    }

    fn cached(&self, form: Form) -> u64 {
        if form == Form::Messages {
            self.read + self.write
        } else {
            0
        }
    }

    pub fn spent(
        &self,
        form: Form,
        row: &CompanyRow,
        name: &str,
        rates: &Rates,
        input_guess: u64,
    ) -> Option<u64> {
        let cached = self.cached(form);
        let input = self.input.map_or(input_guess, |n| n + cached);
        let extra = (self.bytes as u64).div_ceil(4);
        if let Some(cost) = self.reported {
            let more = rates
                .price(row, name, input)
                .map_or(0, |p| amount(p, 0, extra, 0, None));
            return Some(cost.saturating_add(more));
        }
        let output = self.output.unwrap_or(0) + extra;
        if row.auth == Auth::Versioned && rates.known.is_some() {
            let used = Used {
                input: input.saturating_sub(cached) as i64,
                output: output as i64,
                cache_read: self.read as i64,
                cache_write: self.write as i64,
                cache_write_long: self.long.min(self.write) as i64,
            };
            return message_cost(name, &used);
        }
        Some(amount(
            rates.price(row, name, input)?,
            input,
            output,
            self.read,
            row.price(name, input).map(|p| p.cached),
        ))
    }

    pub fn cost(
        &self,
        id: i64,
        form: Form,
        row: &CompanyRow,
        name: &str,
        rates: &Rates,
        input_guess: u64,
    ) -> ChatBill {
        // The fallback price can stop a reply, but it isn't this model's price.
        let cost = match self.reported {
            Some(n) if self.bytes == 0 => KeyCost::Reported(n),
            _ if rates.known.is_some() => self
                .spent(form, row, name, rates, input_guess)
                .map_or(KeyCost::Unknown, KeyCost::Estimated),
            _ => KeyCost::Unknown,
        };
        ChatBill {
            key_id: id,
            input: self.input.map(|n| n + self.cached(form)),
            output: self.output.filter(|_| self.bytes == 0),
            cost,
        }
    }
}
