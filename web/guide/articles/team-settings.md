---
title: "Settings of a team: General"
chapter: Issues and the board
screens: [/team/:team/settings/general]
does: [change-a-team, add-a-team]
related: [new-team, team-statuses, team-proof]
words: [team settings, rename team, prefix, trash team, general]
files: [web/src/screens/team/live.tsx, web/src/screens/team/general.tsx, web/src/screens/trash/into-trash.tsx]
gallery: []
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Open the team menu in the sidebar and choose `button:Team settings`. Here you can rename the team, see its permanent **Issue ID prefix**, or move the team to Trash.

## Good to know

- Turn on [Cycles](guide:cycles) to plan work in weeks and choose what happens to unfinished issues.
- Turn on [Triage](guide:triage) to review incoming work. In **General** → **More options**, choose [Templates](guide:templates) to set defaults for new issues.

- Use the tabs at the top to switch between **General**, **Statuses**, **Labels**, [Custom fields](guide:custom-fields), **Proof**, **GitHub** and [Automations](guide:automations).
- In **Automations**, choose `button:New automation` and then `button:Schedule issue…` to [create issues on a schedule](guide:schedules).
- A team’s issue prefix cannot be changed once created because issues, `word:branch|branches`, and `word:pull request|pull requests` already carry those letters.
- Trashing a team sends its own projects, issues, files, labels, and Shared brain entries to `screen:/trash` together (any project shared with another active team passes to that team). Trashing is blocked while any agent holds a `word:claim` in that team.
- Switching teams in the sidebar while on a team settings tab opens the same tab for the other team.
