#!/usr/bin/env python3
"""Turn a local Gitleaks list into the forms in the core. Needs Python 3.11."""

import re
import sys
import tomllib
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "crates/core/key-forms/list.rs"
NAMES = {
    "1password": "1Password", "aws": "AWS", "gcp": "Google", "github": "GitHub",
    "gitlab": "GitLab", "huggingface": "Hugging Face", "jwt": "a signed token",
    "microsoft": "Microsoft Teams", "new": "New Relic", "npm": "npm",
    "openai": "OpenAI", "pypi": "PyPI", "digitalocean": "DigitalOcean",
    "linkedin": "LinkedIn", "hashicorp": "HashiCorp", "sendgrid": "SendGrid",
    "curl": "an authorization header", "nytimes": "The New York Times",
}

# These have exceptions about paths or examples. Look for the form anywhere,
# without copying any example. AWS's EXAMPLE ending is checked in forms.rs.
OWN = {
    "github-pat": r"ghp_[a-zA-Z0-9]{36}",
    "github-app-token": r"gh[us]_[a-zA-Z0-9]{36}",
    "gcp-api-key": r"\bAIza[a-zA-Z0-9_-]{35}\b",
    "aws-access-token": r"\b(?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16}\b",
    # The original short-lived form stops at the name of the service.
    "aws-amazon-bedrock-api-key-short-lived": r"bedrock-api-key-[a-zA-Z0-9+/=_-]{32,}",
}


def forms(rules):
    for rule in rules:
        name = rule["id"]
        if "path" in rule or name in ("private-key", "generic-api-key"):
            continue
        if rule.get("allowlists") and name not in OWN:
            continue
        if rule.keys() - {"id", "description", "regex", "keywords", "entropy",
                          "allowlists", "secretGroup"}:
            sys.exit(f"Look at the new fields of {name} before taking this list.")
        pattern = OWN.get(name, rule["regex"])
        words = rule["keywords"]
        # Gitleaks uses ASCII word classes. A Unicode class repeated 1000
        # times (PyPI) or 300 times (Vault) exceeds the compiler's limit.
        # The optional text before a service name is outside the key.
        pattern = pattern.replace(r"[\w.-]{0,50}?", "")
        pattern = pattern.replace(r"\w", "[[:word:]]").replace(r"\d", "[0-9]")
        # The quotes around a name or value may themselves be in a JSON string.
        pattern = pattern.replace(r"""[\s'"]""", r"""[\\\s'"]""")
        pattern = pattern.replace(r"""[\x60'"\s=]""", r"""[\\\x60'"\s=]""")
        if name == "azure-ad-client-secret":
            pattern = pattern.replace(r"\s<),]", r"\s<),;}\]&#.:/!?]")
            # Leave a sentence-ending period outside the variable-length tail.
            pattern = pattern.replace("[a-zA-Z0-9_~.-]{31,34}",
                                      "[a-zA-Z0-9_~.-]{31}(?:[a-zA-Z0-9_~.-]{0,2}[a-zA-Z0-9_~-])?")
        pattern = pattern.replace(r"""[\x60'"\s;]""", r"""[\x60'"\s;,.!?)\]}&:<>/#]""")
        pattern = pattern.replace(r"\\[nr]", r"""\\[nrt"']""")
        # The first participating capture names the key. Some parentheses
        # only name a part of it, or a word before it.
        if name == "jwt-base64":
            pattern = pattern.replace(r"\r\n", "")  # Line wraps are handled in the core.
            pattern = re.sub(r"\(\?P<\w+>", "(?:", pattern)
        if name == "microsoft-teams-webhook":
            words = ["webhookb2", "incomingwebhook"]
            pattern = pattern.replace("([a-z0-9]", "(?:[a-z0-9]")
        if name == "sonar-api-token":
            pattern = pattern.replace("(login|token)", "(?:login|token)")
        elif rule.get("secretGroup", 1) != 1:
            sys.exit(f"Check which part of {name} is the key.")
        if name == "sourcegraph-access-token":
            pattern = pattern.replace("|[a-fA-F0-9]{40})", ")")  # also matches a commit
        if name == "nytimes-access-token":
            pattern = pattern.replace("new-york-times,", "new-york-times")
        if name == "airtable-personnal-access-token":
            words = ["pat"]
        if name == "facebook-access-token":
            words = ["|", "%"]
        if name == "sentry-org-token":
            pattern = "(" + pattern.split("(?:[^")[0] + ")"
        if name == "sidekiq-sensitive-url":
            pattern = pattern.replace(".com", r"\.com").replace(".contribsys", r"\.contribsys")
            pattern = pattern.replace(r"[\/|\#|\?|:]", r"[/#?:\s]")
        if name == "slack-webhook-url":
            pattern = pattern.replace("hooks.slack.com", r"hooks\.slack\.com")
        service = name.split("-")[0]
        yield NAMES.get(service, service.capitalize()), words, rule.get("entropy", 0), pattern

    # Services and forms missing from this edition.
    yield "OpenRouter", ["sk-or-v1-"], 3.0, r"(?i)\bsk-or-v1-[0-9a-f]{64}\b"
    yield "Supabase", ["sbp_", "sb_secret_"], 3.5, r"\b(?:sbp_[a-z0-9_-]{40}|sb_secret_[a-zA-Z0-9_-]{31})"
    yield "Vercel", ["vck_", "vca_", "vcr_", "vci_", "vcp_"], 3.5, r"(?i)\bvc[karip]_[a-z0-9_-]{56}"
    yield "Anthropic", ["sk-ant-o"], 3.5, r"\bsk-ant-o[ar]t01-[a-zA-Z0-9_-]{80,}"
    yield "Discord", ["discord.com", "discordapp.com"], 3.5, r"(?i)discord(?:app)?\.com/api/(?:v[0-9]+/)?webhooks/[0-9]{17,19}/([a-z0-9_-]{68})"


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Give the path of gitleaks.toml.")
    with open(sys.argv[1], "rb") as source:
        rules = tomllib.load(source)["rules"]
    lines = ["// Made by scripts/key-forms.py from Gitleaks. See LICENSE.txt.", "&["]
    for service, words, chance, pattern in forms(rules):
        pattern = pattern.replace(r"\b", r"(?-u:\b)")
        why = service if service.startswith(("a ", "an ")) else f"a key of {service}"
        if not all(re.fullmatch(r"[a-z0-9_./%|=~-]+", word) for word in words) or '"##' in pattern:
            sys.exit(f"Check how to write the form for {service}.")
        lines.append(f'    ("looks like {why}", "{" ".join(words)}", {float(chance)}, r##"{pattern}"##),')
    OUT.write_text("\n".join(dict.fromkeys(lines)) + "\n]\n")
