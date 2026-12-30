---
title: See the work your crew finished
chapter: Working with agents
words: [work stats, finished issues, velocity, checks, agents table, projects table]
files: [web/src/screens/usage/live.tsx, web/src/screens/usage/work.tsx, web/src/screens/usage/behind.tsx]
gallery: [usage?show=UsageWork, usage?show=UsageWorkNothing]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Use `screen:/usage/work` to track how many issues were finished compared with newly opened ones, how long answers and checks took, and what each agent and project completed.

## Steps

1. Open `screen:/usage/work` (open **Usage and stats** in the sidebar, then press the **Work** tab).
2. Review the top bar for items waiting for you right now (press `button:Answer it` or `button:Answer them` to open `screen:/waiting`) and up to two stuck agents linked straight to their issues (with a count of any more).
3. Choose a span at the top right: `button:7 days`, `button:30 days`, `button:90 days`, or `button:All`.
4. Read whether your open pile got smaller or bigger, and switch the daily (or weekly) chart between `button:Show as a table` and `button:Show as a chart`.
5. Check **How long things waited for you**, **How long an issue takes**, **Stuck**, **Checks**, **By agent**, and **By project**.
6. Press any non-zero issue count—or any bar in the chart—to open a list of those issues and click any one to open `screen:/issue/:issue`.

## Good to know

- The issues dialog lists up to 1,000 issues and notes if any have since gone to the trash or moved.
- Pressing a `0` or a time duration (such as **At work** hours) opens nothing.
- **Checks** breaks down issues given for review into **passed the first time**, **were sent back**, and **still to check**.
- Your selected span and chart/table choice stay in sync when you switch back to `screen:/usage/plans`.
