---
title: "Usage and stats: AI plans"
chapter: Working with agents
screens: [/usage/plans]
does: [see-how-full-plans-are]
related: [usage-work, ai-accounts, crew]
words: [limits, quota, allowance, tokens, plans, rate limit, usage, API prices, monthly price]
files: [web/src/screens/usage/live.tsx, web/src/screens/usage/usage.tsx, web/src/screens/usage/plans.tsx, web/src/screens/usage/tokens.tsx, web/src/screens/usage/from-server.ts, web/src/screens/usage/at-prices.tsx, crates/core/src/prices.rs, crates/core/src/token_sums.rs]
gallery: [usage?show=Usage, usage?show=UsageEmpty, usage?show=UsageAtPrices, usage?show=UsageAtPricesMonth]
checked: 2026-12-31 c7b4928d4d
tried: not yet
---
This screen shows how much room is left on each of your AI plans and, once you turn it on, how many `word:token|tokens` your agents read and wrote.

## Good to know

- The top headline summarizes the fullest or most urgent plan first, followed by limit bars, reset times, and agent portraits for each account.
- Nonlinear checks each eligible account at most once every 10 minutes—while this page is open, while an agent is on shift on it, when you open `screen:/crew/accounts`, or when you press `button:Refresh` at the top.
- If a program ever uses a model to answer a limit check, Nonlinear stops asking that program completely across all of its accounts so it never spends your plan.
- Token counting starts off. When you turn it on, Nonlinear reads local `word:session` files. Your counts stay on your Mac. Nonlinear keeps no conversation text from these files.
- Pick a period or choose `button:Custom` and select both dates. The comparison covers the same number of days immediately before it. Pin the page to keep your choices.
- Switch from `button:Tokens` to `button:At API prices` to see what the same usage would cost with a key. **Read again** counts at its own rate and stays out of new token counts. **Spent with keys** shows actual key use separately, including estimates.
- Press `button:Add price…` beside an account to compare with your monthly price. Press the price to change it or choose **Remove price**. The comparison uses only days that were counted. It stays blank if any of the account’s prices are unknown.
- For models without company prices, Nonlinear can check OpenRouter’s public list once a day while this page is open. It sends no key or usage. **No price known** leaves those tokens in the count and out of the dollar total.
