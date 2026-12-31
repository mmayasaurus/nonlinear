//! Destinations for a key. Nothing supplied by a model, the window or an error
//! can change a company's host or select a second form.
use crate::talk::forms::Form::{self, Chat, Messages, Responses};
use nonlinear_wire::{Company, KeySettings, ModelPrice, ServiceForm};

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Auth {
    Bearer,
    Versioned,
    NativeList,
}

#[derive(Clone, Copy)]
pub(crate) enum Check {
    List,
    Rights(&'static str),
    Balance(&'static str, &'static str),
    Dollars(&'static str),
    None,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Effort {
    Top,
    Reasoning,
    Output,
    None,
}

pub(crate) struct CompanyRow {
    pub id: &'static str,
    pub name: &'static str,
    pub host: &'static str,
    pub billing_url: Option<&'static str>,
    pub keys_url: Option<&'static str>,
    // The first form is the one for chat.
    pub paths: &'static [(Form, &'static str)],
    pub auth: Auth,
    pub list: Option<&'static str>,
    pub check: Check,
    pub strict_hosts: Option<&'static str>,
    pub effort: Effort,
    pub levels: &'static [&'static str],
    // Standard input, output and cached input in millionths of a dollar per million.
    pub prices: &'static [Price],
}

pub(crate) struct Price {
    pub model: &'static str,
    pub from: u64,
    pub rate: ModelPrice,
    pub cached: u64,
}

/// An address, or a name that looks like one. In the finished program one text stands right behind
/// another. The line ends keep them apart, so that `scripts/check-addresses.sh` can read it.
macro_rules! apart {
    ($text:literal $(,)?) => {
        concat!("\n", $text, "\n").trim_ascii()
    };
}

const fn price(model: &'static str, from: u64, input: u64, output: u64, cached: u64) -> Price {
    Price {
        model,
        from,
        rate: ModelPrice { input, output },
        cached,
    }
}

const LEVELS: &[&str] = &["low", "medium", "high"];
const MODELS: Option<&str> = Some("/v1/models");

// 2026-12-30 https://openrouter.ai/docs/api_reference/limits
pub(crate) const BUSY_BUDGET: &str = "openrouter_in_flight_budget";

// Version and headers from the API overview linked in the table.
pub(crate) const VERSION: (&str, &str) = ("anthropic-version", "2026-10-21");

pub(crate) static ALL: &[CompanyRow] = &[
    // 2026-12-30 https://ai.google.dev/gemini-api/docs/openai and /docs/api-key,
    // https://aistudio.google.com/api-reference/models/list-models and https://aistudio.google.com/docs/pricing
    CompanyRow {
        id: "google",
        name: "Google (Gemini)",
        billing_url: None,
        keys_url: Some(apart!("https://aistudio.google.com/apikey")),
        host: apart!("generativelanguage.googleapis.com"),
        paths: &[(Chat, "/v1beta/openai/chat/completions")],
        auth: Auth::NativeList,
        list: Some("/v1beta/models?pageSize=1000"),
        check: Check::List,
        strict_hosts: None,
        effort: Effort::Top,
        levels: LEVELS,
        prices: &[
            price("gemini-4-carbon", 0, 4_000_000, 20_000_000, 200_000),
            price("gemini-4-neon", 0, 3_000_000, 15_000_000, 150_000),
        ],
    },
    // 2026-12-30 https://docs.grok.com/developers/rest-api-reference/inference
    // (responses, models, other, legacy), /developers/cost-tracking and /developers/pricing
    CompanyRow {
        id: "xai",
        name: "xAI (Grok)",
        billing_url: None,
        keys_url: Some(apart!("https://console.x.ai")),
        host: apart!("api.grok.com"),
        paths: &[
            (Responses, "/v1/responses"),
            (Chat, "/v1/chat/completions"),
            (Messages, "/v1/messages"),
        ],
        auth: Auth::Bearer,
        list: MODELS,
        check: Check::Rights("/v1/api-key"),
        strict_hosts: None,
        effort: Effort::Reasoning,
        levels: LEVELS,
        prices: &[
            price("grok-4.7", 0, 2_000_000, 6_000_000, 500_000),
            price("grok-4.7", 200_000, 4_000_000, 12_000_000, 1_000_000),
            price("grok-4.6", 0, 2_000_000, 6_000_000, 500_000),
            price("grok-4.6", 200_000, 4_000_000, 12_000_000, 1_000_000),
            price("grok-4.5", 0, 2_000_000, 6_000_000, 300_000),
            price("grok-4.5", 200_000, 4_000_000, 12_000_000, 600_000),
            price("grok-4.3", 0, 1_250_000, 2_500_000, 200_000),
            price("grok-4.3", 200_000, 2_500_000, 5_000_000, 400_000),
        ],
    },
    // 2026-12-30 https://dev.meta.ai/docs/api-reference, /docs/reasoning and /docs/pricing
    CompanyRow {
        id: "meta",
        name: "Meta (Muse)",
        billing_url: None,
        keys_url: Some(apart!("https://dev.meta.ai/api-keys")),
        host: apart!("api.meta.ai"),
        paths: &[
            (Chat, "/v1/chat/completions"),
            (Responses, "/v1/responses"),
            (Messages, "/v1/messages"),
        ],
        auth: Auth::Bearer,
        list: MODELS,
        check: Check::List,
        strict_hosts: None,
        effort: Effort::Top,
        levels: LEVELS,
        prices: &[
            price("muse-spark-1.3", 0, 1_250_000, 4_250_000, 150_000),
            price("muse-spark-1.2", 0, 1_250_000, 4_250_000, 150_000),
            price("muse-spark-1.1", 0, 1_250_000, 4_250_000, 150_000),
        ],
    },
    // 2026-12-30 https://docs.z.ai/api-reference/llm/chat-completion, /devpack/latest-model
    // and /guides/overview/pricing. No documented list or free check. Alternate paths from
    // the plan, full paths not checked (only their bases are documented).
    CompanyRow {
        id: "zai",
        name: apart!("Z.ai (GLM)"),
        billing_url: None,
        keys_url: Some(apart!("https://z.ai/manage-apikey/apikey-list")),
        host: apart!("api.z.ai"),
        paths: &[
            (Chat, "/api/paas/v4/chat/completions"),
            (Responses, "/api/v1/responses"),
            (Messages, "/api/anthropic/v1/messages"),
        ],
        auth: Auth::Bearer,
        list: None,
        check: Check::None,
        strict_hosts: None,
        effort: Effort::Top,
        levels: &["low", "high", "max"],
        prices: &[
            price("glm-5.4", 0, 1_400_000, 4_400_000, 260_000),
            price("glm-5.3", 0, 1_400_000, 4_400_000, 260_000),
            price("glm-5.3-flash", 0, 150_000, 500_000, 30_000),
        ],
    },
    // 2026-12-30 https://api-docs.deepseek.com/guides/build_a_chatbot/ and
    // /api/{list-models,get-user-balance,create-chat-completion}, /quick_start/pricing.
    // Use the peak rate for an estimate. The cheaper hours depend on holidays.
    CompanyRow {
        id: "deepseek",
        name: "DeepSeek",
        billing_url: None,
        keys_url: Some(apart!("https://platform.deepseek.com/api_keys")),
        host: apart!("api.deepseek.com"),
        paths: &[
            (Chat, "/chat/completions"),
            (Responses, "/responses"),
            (Messages, "/anthropic/v1/messages"),
        ],
        auth: Auth::Bearer,
        list: Some("/models"),
        check: Check::Dollars("/user/balance"),
        strict_hosts: None,
        effort: Effort::Top,
        levels: &["low", "high", "max"],
        prices: &[
            price("deepseek-flash", 0, 300_000, 1_200_000, 6_000),
            price("deepseek-v4-pro", 0, 1_320_000, 3_960_000, 44_000),
        ],
    },
    // 2026-12-30 https://platform.kimi.ai/docs/api, /docs/api/balance,
    // /docs/guide/kimi-k3-2-flash-quickstart and /docs/pricing/chat
    CompanyRow {
        id: "moonshot",
        name: "Moonshot (Kimi)",
        billing_url: None,
        keys_url: Some(apart!("https://platform.kimi.ai/console/api-keys")),
        host: apart!("api.moonshot.ai"),
        paths: &[
            (Chat, "/v1/chat/completions"),
            (Responses, "/v1/responses"),
            (Messages, "/anthropic/v1/messages"),
        ],
        auth: Auth::Bearer,
        list: MODELS,
        check: Check::Balance("/v1/users/me/balance", "available_balance"),
        strict_hosts: None,
        effort: Effort::Top,
        levels: LEVELS,
        prices: &[
            price("kimi-k3.2-flash", 0, 300_000, 1_200_000, 6_000),
            price("kimi-k3.1-pro", 0, 2_000_000, 10_000_000, 200_000),
            price("kimi-k3", 0, 3_000_000, 15_000_000, 300_000),
        ],
    },
    // 2026-12-30 https://openrouter.ai/docs/api_reference/limits, /docs/guides/routing/provider-selection,
    // /docs/guides/features/response-caching, /docs/api/api-reference/endpoints/list-endpoints-zdr,
    // /docs/api/api-reference/models/list-all-models-and-their-properties and /docs/cookbook/administration/usage-accounting
    CompanyRow {
        id: "openrouter",
        name: "OpenRouter",
        billing_url: Some(apart!("https://openrouter.ai/settings/credits")),
        keys_url: Some(apart!("https://openrouter.ai/settings/keys")),
        host: apart!("openrouter.ai"),
        paths: &[
            (Chat, "/api/v1/chat/completions"),
            (Responses, "/api/v1/responses"),
            (Messages, "/api/v1/messages"),
        ],
        auth: Auth::Bearer,
        list: Some("/api/v1/models"),
        check: Check::Balance("/api/v1/key", "limit_remaining"),
        strict_hosts: Some("/api/v1/endpoints/zdr"),
        effort: Effort::Reasoning,
        levels: LEVELS,
        prices: &[],
    },
    // 2026-12-30 https://platform.claude.com/docs/en/api/overview, /api/messages/create,
    // /api/models/list and /about-claude/pricing. Prices already live in core/prices.rs.
    CompanyRow {
        id: "anthropic",
        name: "Anthropic",
        billing_url: Some(apart!("https://platform.claude.com/settings/billing")),
        keys_url: Some(apart!("https://platform.claude.com/keys/api-keys")),
        host: apart!("api.anthropic.com"),
        paths: &[(Messages, "/v1/messages")],
        auth: Auth::Versioned,
        list: Some("/v1/models?limit=1000"),
        check: Check::List,
        strict_hosts: None,
        effort: Effort::Output,
        levels: LEVELS,
        prices: &[],
    },
    // 2026-12-30 https://developers.openai.com/api/docs/guides/reasoning,
    // /api/reference/resources/models/methods/list, /api/docs/guides/migrate-to-responses,
    // https://developers.openai.com/api/docs/pricing and /api/docs/models/gpt-5-mini
    CompanyRow {
        id: "openai",
        name: "OpenAI",
        billing_url: Some(apart!(
            "https://platform.openai.com/settings/organization/billing/overview",
        )),
        keys_url: Some(apart!("https://platform.openai.com/api-keys")),
        host: apart!("api.openai.com"),
        paths: &[(Responses, "/v1/responses"), (Chat, "/v1/chat/completions")],
        auth: Auth::Bearer,
        list: MODELS,
        check: Check::List,
        strict_hosts: None,
        effort: Effort::Reasoning,
        levels: LEVELS,
        prices: &[
            price("gpt-6.3-astra", 0, 8_000_000, 40_000_000, 400_000),
            price("gpt-6.3-astra", 272_001, 16_000_000, 60_000_000, 800_000),
            price("gpt-6.2-sol", 0, 2_000_000, 10_000_000, 100_000),
            price("gpt-6.2-sol", 272_001, 4_000_000, 15_000_000, 200_000),
            price("gpt-6.1-terra", 0, 1_000_000, 5_000_000, 50_000),
            price("gpt-6.1-terra", 272_001, 2_000_000, 7_500_000, 100_000),
            price("gpt-6-luna", 0, 100_000, 500_000, 10_000),
            price("gpt-6-luna", 272_001, 200_000, 750_000, 20_000),
            price("gpt-5-mini", 0, 250_000, 2_000_000, 25_000),
        ],
    },
    // Owner-supplied base address and form. No company documentation applies.
    CompanyRow {
        id: "other",
        name: "Another service",
        billing_url: None,
        keys_url: None,
        host: "",
        paths: &[],
        auth: Auth::Bearer,
        list: MODELS,
        check: Check::None,
        strict_hosts: None,
        effort: Effort::None,
        levels: &[],
        prices: &[],
    },
];

pub(crate) fn company(settings: &KeySettings) -> Result<&'static CompanyRow, &'static str> {
    ALL.iter()
        .find(|c| {
            c.id == settings.company
                && c.host.is_empty() == settings.service.is_some()
                && (settings.hosts.is_none() || c.strict_hosts.is_some())
        })
        .ok_or("Choose a service and check its settings.")
}

impl CompanyRow {
    pub fn price(&self, name: &str, input: u64) -> Option<&Price> {
        self.prices
            .iter()
            .filter(|p| p.model == name && p.from <= input)
            .max_by_key(|p| p.from)
    }

    pub fn view(&self) -> Company {
        Company {
            id: self.id.into(),
            name: self.name.into(),
            hosts: self.strict_hosts.is_some(),
            custom: self.host.is_empty(),
            lists_models: self.list.is_some(),
            billing_url: self.billing_url.map(str::to_owned),
            keys_url: self.keys_url.map(str::to_owned),
        }
    }

    pub fn reply_field(&self, form: Form) -> &'static str {
        match form {
            Responses => "max_output_tokens",
            // Both companies now call max_tokens deprecated in their Chat API.
            Chat if matches!(self.id, "meta" | "moonshot") => "max_completion_tokens",
            Chat | Messages => "max_tokens",
        }
    }

    pub fn chat(&self, settings: &KeySettings) -> (Form, &'static str) {
        if let Some(service) = &settings.service {
            let form = match service.form {
                ServiceForm::Chat => Chat,
                ServiceForm::Messages => Messages,
                ServiceForm::Responses => Responses,
            };
            return (form, form.path());
        }
        self.paths[0]
    }
}
