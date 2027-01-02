---
title: "Usage and stats: AI plans"
chapter: Working with agents
screens: [/usage/plans]
does: [see-how-full-plans-are]
related: [usage-work, ai-accounts, crew]
words: [limits, quota, allowance, tokens, plans, rate limit, usage, estimated API cost, API key spending, monthly plan price]
files: [web/src/screens/usage/live.tsx, web/src/screens/usage/usage.tsx, web/src/screens/usage/plans.tsx, web/src/screens/usage/tokens.tsx, web/src/screens/usage/from-server.ts, web/src/screens/usage/at-prices.tsx, crates/core/src/prices.rs, crates/core/src/token_sums.rs]
gallery: [usage?show=Usage, usage?show=UsageEmpty, usage?show=UsageAtPrices, usage?show=UsageAtPricesMonth]
checked: 2027-01-01 e3fb28ba1f
tried: not yet
---
This screen shows how much room is left on each of your AI plans and, once you turn it on, how many `word:token|tokens` your agents read and wrote.

## Good to know

- The top headline summarizes the fullest or most urgent plan first, followed by limit bars, reset times, and agent portraits for each account.
- Nonlinear automatically checks each eligible account at most once every 10 minutes while this page is open, while an agent using that account is on shift, or when you open `screen:/settings/accounts`. To check immediately, press `button:Refresh` at the top.
- If a program ever uses a model to answer a limit check, Nonlinear stops asking that program completely across all of its accounts so it never spends your plan.
- Token counting starts off. When you turn it on, Nonlinear reads local `word:session` files. Your counts stay on your Mac. Nonlinear keeps no conversation text from these files.
- Pick a period or choose `button:Custom` and select both dates. The comparison covers the same number of days immediately before it. **All** covers all time, so there’s no earlier period to compare with. Pin the page to keep your choices.
- Choose `button:Estimated API cost` to see what your usage would have cost at API rates. This is a comparison, not a bill. Tokens listed under **Read again** have a separate rate and don’t count toward daily token totals.
- **API key spending** shows the cost of requests you made with API keys. Some charges may be estimated.
- Choose `button:Add plan price…` next to an account to compare your plan’s cost with the estimated API cost. Select the price to change it or choose **Remove plan price**. Nonlinear adjusts your monthly price to the period. It skips this comparison if any day wasn’t counted or a price for that account is missing.
- If a provider’s price is unavailable, Nonlinear can check OpenRouter’s public price list once a day while this page is open. It doesn’t send your API keys or usage data. For earlier days, Nonlinear uses the first price it has for each model. If a price is unavailable, Nonlinear still counts the tokens but excludes them from the estimated API cost.
