//! What makes an agent program cost money by use. Whoever starts one takes this out of its
//! environment first: `non run` for an agent, and the server when it only asks a program
//! how it is signed in.

/// Keys that are paid for by use, and what else goes before the sign-in of the owner's
/// plan, by whose program reads it. A token that belongs to a plan stays.
pub const PAID: [(&str, &[&str]); 3] = [
    (
        "Claude Code",
        &[
            "ANTHROPIC_API_KEY",
            "ANTHROPIC_AUTH_TOKEN",
            "ANTHROPIC_BASE_URL",
            "ANTHROPIC_CUSTOM_HEADERS",
            "ANTHROPIC_PROFILE",
            "ANTHROPIC_CONFIG_DIR",
            "ANTHROPIC_FEDERATION_RULE_ID",
            "ANTHROPIC_AWS_API_KEY",
            "ANTHROPIC_FOUNDRY_API_KEY",
            "ANTHROPIC_FOUNDRY_AUTH_TOKEN",
            "AWS_BEARER_TOKEN_BEDROCK",
            "CLAUDE_CODE_USE_ANTHROPIC_AWS",
            "CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD",
            "CLAUDE_CODE_USE_BEDROCK",
            "CLAUDE_CODE_USE_FOUNDRY",
            "CLAUDE_CODE_USE_MANTLE",
            "CLAUDE_CODE_USE_VERTEX",
        ],
    ),
    (
        "Codex",
        &[
            "OPENAI_API_KEY",
            "CODEX_API_KEY",
            "OPENAI_FEDERATION_RULE_ID",
        ],
    ),
    (
        "Google's programs",
        &[
            "GEMINI_API_KEY",
            "GOOGLE_API_KEY",
            "GOOGLE_GEMINI_BASE_URL",
            "CODE_ASSIST_ENDPOINT",
            "GOOGLE_GENAI_USE_VERTEXAI",
            "GOOGLE_GENAI_USE_ENTERPRISE",
            "AGY_ADC_AUTH",
        ],
    ),
];

/// The names of all these variables.
pub fn paid() -> impl Iterator<Item = &'static str> {
    PAID.iter().flat_map(|(_, names)| names.iter().copied())
}
