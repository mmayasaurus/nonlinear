---
title: See how full each AI plan is
chapter: Working with agents
words: [quota, limits, allowance, remaining, tokens, count tokens, plan usage, refresh, ask again]
files: [web/src/screens/usage/live.tsx, web/src/screens/usage/plans.tsx, web/src/screens/usage/tokens.tsx, web/src/screens/usage/words.ts]
gallery: [usage?show=Usage, usage?show=UsageTrouble, usage?show=UsageEmpty]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Check how much capacity remains on each AI plan before starting more work, and optionally count how many `word:token|tokens` your agents read and wrote from local `word:session` files.

## Steps

1. Open `screen:/usage/plans` from **Usage and stats** in the sidebar.
2. Read the summary bar at the top and each account’s limit bars, which show how much is used, what is left, and when each limit resets.
3. If a limit is used up or projected to run out before resetting, press `button:Show the issues` on that account to see which issues agents currently hold on it.
4. Press `button:Refresh` at the top (beside when plans were last asked) to request fresh numbers for all eligible accounts (at most once every 10 minutes).
5. To count tokens, scroll to **Tokens**, check which local folders Nonlinear will read, and press `button:Turn on token counting`.
6. Once counting is on, pick a span (`button:7 days`, `button:30 days`, `button:90 days`, or `button:All`), switch between `button:Show as a chart` and `button:Show as a table`, and break counts down `button:By agent`, `button:By program`, `button:By account`, `button:By model`, or `button:By issue`.

## Good to know

- Press the `button:i` next to **Tokens** for definitions of **Read again**, **Nobody in the crew**, and **Not counted**.
- Press `button:Stop counting` anytime to turn token counting off; what was already counted stays and reappears if you turn it back on.
- You can also see a summary of each account’s plan limits in `screen:/settings/accounts`.
- If an account runs on a paid key instead of a plan, there is no limit bar to show—press `button:Sign in with your plan` to open `screen:/settings/accounts` and switch it.
