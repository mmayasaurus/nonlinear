---
title: "Usage and stats: AI plans"
chapter: Working with agents
screens: [/usage/plans]
does: [see-how-full-plans-are]
related: [usage-work, ai-accounts, crew]
words: [limits, quota, allowance, tokens, plans, rate limit, usage]
files: [web/src/screens/usage/live.tsx, web/src/screens/usage/usage.tsx, web/src/screens/usage/plans.tsx, web/src/screens/usage/tokens.tsx, web/src/screens/usage/from-server.ts]
gallery: [usage?show=Usage, usage?show=UsageEmpty]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
This screen shows how much room is left on each of your AI plans and, once you turn it on, how many `word:token|tokens` your agents read and wrote.

## Good to know

- The top headline summarizes the fullest or most urgent plan first, followed by limit bars, reset times, and agent portraits for each account.
- One `button:Ask again` button at the top shows when plans were last asked and requests fresh numbers for all eligible accounts at most once every 10 minutes (this page also refreshes on that schedule while open).
- If a program ever uses a model to answer a limit check, Nonlinear stops asking it automatically so it does not spend your plan.
- Token counting starts off. When you turn it on, Nonlinear reads local session files on your Mac, keeps only numbers (never conversation text), and sends nothing off your Mac.
- Time spans (`7 days`, `30 days`, `90 days`, `All`) and the chart/table choice carry over when you switch to the **Work** tab (`screen:/usage/work`).
