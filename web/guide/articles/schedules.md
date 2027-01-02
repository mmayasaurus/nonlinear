---
title: Schedule an issue
chapter: Issues and the board
related: [automations, templates]
words: [schedule, recurring issues, repeat, skip, rotation]
files: [web/src/screens/rules/live.tsx, web/src/screens/rules/rule-form.tsx, web/src/screens/repeats/come-back.tsx]
gallery: []
tip: { rule: schedules, says: "An automation can create an issue for this on a schedule.", screen: /team/:team/settings/automations }
checked: 2026-12-31 f922f5c5a7
tried: not yet
---
A schedule creates issues from a template on the days you choose.

## Steps

1. Open **Automations** in team settings. Choose `button:New automation`, then `button:Schedule issue…` under **When**. If it’s unavailable, [create an issue template](guide:templates) first.
2. Pick a **Template**. Under **Every**, choose a daily, weekly or monthly schedule and a time. To change the start date, open **More options**.
3. Set the **Due date** and **Assignment**. Under **If still open**, choose **Wait until it closes** or **Create another issue**.
4. Choose `button:Schedule issue`. Open the schedule again to check **Next issue** or choose `button:Skip next issue`.

## Good to know

- Use `key:undo` to restore a skipped issue before its scheduled time, if the schedule hasn’t run or changed since.

Schedules use your Mac’s local time. If your Mac sleeps through several dates, Nonlinear creates at most one issue when it wakes up. If an issue didn’t appear, check whether the schedule is on and whether the previous issue is still open.
