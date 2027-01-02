---
title: Add a team
chapter: Issues and the board
words: [new team, create team, prefix, issue code, workspace]
files: [web/src/screens/team/live.tsx, web/src/screens/team/new.tsx, web/src/screens/shell/sidebar.tsx, web/src/screens/welcome/prefix.ts]
gallery: [TeamNew]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
A team groups related projects, statuses, labels, review rules, and GitHub links. Its issue IDs share a prefix, such as `APP` in `APP-1`.

## Steps

1. Open `screen:/teams/new` by pressing the team name at the top left of the sidebar and choosing `button:Add a team` (or press `button:Add a team` in the sidebar if you have no team yet, or use `key:command`).
2. Type the team’s name under **Team name**. Nonlinear fills in a suggested prefix automatically.
3. Review or edit **Issue ID prefix** (1 to 7 letters or digits, starting with a letter; letters turn uppercase automatically).
4. Check the preview showing what the first issue number will look like, then press `button:Add` (the button shows your team’s name) or press Enter.

## Good to know

- Nonlinear opens the new team’s board (`screen:/team/:team/issues`) as soon as it is created.
- The prefix cannot be changed later because issues, `word:branch|branches`, and `word:pull request|pull requests` carry those letters in their names.
- Closing the dialog with `button:Cancel` or `key:back` saves your typed name and prefix as a draft in `screen:/drafts`.
- To reuse another team’s settings, select it under **Copy settings from**. This copies statuses, labels, estimates, issue link settings, review rules, and reviewers by work type. Projects, repositories, people, and permissions aren’t copied.
- Adding a team from scratch cannot be undone with `key:undo`, while a team started with **Copy settings from** can be taken back right after adding it. To remove any team later, [move it to Trash](guide:change-a-team) from `screen:/team/:team/settings/general`.
