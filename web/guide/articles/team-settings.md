---
title: "Settings of a team: General"
chapter: Issues and the board
screens: [/team/:team/settings/general]
does: [change-a-team, add-a-team]
related: [new-team, team-statuses, team-proof]
words: [team settings, rename team, prefix, trash team, general]
files: [web/src/screens/team/live.tsx, web/src/screens/team/general.tsx, web/src/screens/trash/into-trash.tsx, web/src/screens/rules/rule-form.tsx]
gallery: []
checked: 2026-12-31 c2a2120e79
tried: not yet
---
Open the team menu in the sidebar and choose `button:Team settings`. Here you can rename the team, see its permanent **Issue ID prefix**, or move the team to Trash.

## Good to know

- Choose a scale for [Estimates](guide:estimates) to say how big issues are.
- Turn on [Cycles](guide:cycles) to plan work in weeks and choose what happens to unfinished issues.
- Turn on [Triage](guide:triage) to review incoming work. In **General** → **More options**, choose [Templates](guide:templates) to set defaults for new issues.

- Use the tabs at the top to switch between **General**, **Statuses**, **Labels**, [Custom fields](guide:custom-fields), **Proof**, **GitHub** and [Automations](guide:automations).
- The **Automations** preview checks the last 30 days without applying run limits or changing issues. To [schedule an issue](guide:schedules) from a template, choose `button:New automation` and then `button:Schedule issue…`.
- A team’s issue prefix cannot be changed once created because issues, `word:branch|branches`, and `word:pull request|pull requests` already carry those letters.
- Moving a team to Trash also moves its projects, issues, files, labels, and Shared brain entries to `screen:/trash`. Projects shared with another active team transfer to that team instead. Review the claims listed before you confirm. They end when you move the team.
- Switching teams in the sidebar while on a team settings tab opens the same tab for the other team.
