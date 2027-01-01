---
title: Automations
chapter: Issues and the board
screens: [/team/:team/settings/automations]
does: [schedules]
related: [rules-for-agents, templates, issue-history]
words: [trigger, conditions, triage rules, actions, schedule, run limits, recurring issues]
files: [web/src/screens/team/live.tsx, web/src/screens/rules/, web/src/screens/repeats/come-back.tsx]
gallery: []
checked: 2026-12-31 f922f5c5a7
tried: not yet
---
Automations let Nonlinear act when something happens to an issue, such as when it gets stuck.

## Good to know

- Open **Automations** in team settings and choose `button:New automation`. Under **When**, choose what starts it, such as **Gets stuck**. To create issues on a timer, [set a schedule](guide:schedules).
- Under **Only if**, add conditions to narrow the matches. Leave it empty for every issue on this team that triggers the automation.
- Under **Then**, choose `button:Add` and pick an action, such as `button:Notify me in Inbox`. Check the preview of the last 30 days. It changes nothing and ignores run limits.
- Set run limits under **More options**, then choose `button:Save and switch on`. Automations run from top to bottom. The first one to set a field wins. Several can add labels.
- If an issue changed unexpectedly, select the automation’s name to check its runs, or open the [issue’s history](guide:issue-history). If an automation switched off because a field is missing, restore the field or edit the automation before switching it on again.
