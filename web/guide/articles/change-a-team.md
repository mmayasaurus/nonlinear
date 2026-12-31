---
title: Rename a team or move it to Trash
chapter: Issues and the board
words: [rename team, delete team, remove team, trash team, team general, team settings]
files: [web/src/screens/team/live.tsx, web/src/screens/team/general.tsx, web/src/screens/trash/into-trash.tsx]
gallery: []
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Change a team’s display name or move the team—with its own projects, issues, files, labels, and Shared brain entries—into `screen:/trash`. Any project shared with another active team passes to that team instead.

## Steps

1. Choose the team name at the top of the sidebar, then `button:Team settings`. Open **General**.
2. To rename the team, edit **Name**, then press Enter or leave the field to save.
3. To remove the team, press `button:Move team to Trash…`.
4. Read the confirmation dialog listing every project, open and finished issue, file, label, and shared-brain line that goes with it (plus any agents limited solely to this team).
5. Press `button:Move to Trash` to confirm, or `button:Cancel` to keep it.

## Good to know

- A team name cannot be left empty; if you clear it, the previous name stays until you enter one.
- **Issue ID prefix** (the prefix) cannot be edited after the team is created.
- If any agent currently holds a `word:claim` on an issue in this team, Nonlinear blocks trashing and lists the held issues—wait for them to finish or [end those claims](guide:give-or-end-claim) first.
- Decisions answered on this team’s issues that belong to another team or everywhere stay in the shared brain.
- Both renaming and trashing a team can be undone with `key:undo`, and you can [bring the team back](guide:bring-back) from `screen:/trash` anytime before emptying it.
