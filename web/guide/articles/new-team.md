---
title: Add a team
chapter: Issues and the board
screens: [/teams/new]
does: [add-a-team]
related: [team-settings, new-project, start-here]
words: [new team, create team, prefix, workspace, code]
files: [web/src/screens/team/live.tsx, web/src/screens/team/new.tsx, web/src/screens/welcome/prefix.ts]
gallery: [TeamNew]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
This dialog adds a new team with its own projects, statuses, labels, proof rules, and issue numbering. Open it from the team switcher at the top left of the sidebar, from the sidebar when you have no team yet, or from `key:command`.

## Good to know

- Choose the issue prefix carefully: it takes 1 to 7 letters or digits starting with a letter and cannot be changed once the team exists.
- When another team already exists, **Like** lets you copy its statuses, labels, proof rules, checks by type, and named-issue setting. Repositories, projects, people, and team permissions stay separate.
- Closing the dialog with `button:Cancel` or `key:back` keeps your unfinished text as a draft in `screen:/drafts`.
- Once created, Nonlinear switches straight to the new team’s board (`screen:/team/:team/issues`).
- This dialog is not offered while looking inside a read-only backup.
