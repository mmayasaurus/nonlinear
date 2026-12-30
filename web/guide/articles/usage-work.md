---
title: "Usage and stats: Work"
chapter: Working with agents
screens: [/usage/work]
does: [see-work-done]
related: [usage-plans, waiting, crew]
words: [stats, throughput, completed, cycle time, velocity, metrics, reports]
files: [web/src/screens/usage/live.tsx, web/src/screens/usage/work.tsx, web/src/screens/usage/behind.tsx, web/src/screens/usage/from-server.ts]
gallery: [usage?show=UsageWork, usage?show=UsageWorkNothing]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
This screen shows what needs you right now and summarizes the work completed across all your teams over 7, 30, or 90 days—or from the beginning. Open **Usage and stats** in the sidebar and press the **Work** tab.

## Good to know

- The top bar counts everything waiting for you (with `button:Answer it` or `button:Answer them` leading to `screen:/waiting`) and links to up to two stuck issues, with a count of any more.
- The main chart plots finished issues upward and newly opened issues downward so you can see whether your open pile grew or shrank. Spans longer than 100 days group bars by week.
- Press any non-zero issue count—or any bar on the chart—to open a list of up to 1,000 matching issues and jump straight to any one. Pressing `0` or a duration opens nothing.
- **At work** hours measure active work time and leave out periods when your Mac was asleep, Nonlinear was not running, or the clock changed.
- Your chosen time span and chart/table view carry over between this tab and `screen:/usage/plans`.
