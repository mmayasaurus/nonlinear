---
title: "Team settings: GitHub"
chapter: Working with agents
screens: [/team/:team/settings/github]
does: [link-github]
related: [team-settings, team-proof, inbox]
words: [repositories, pull requests, gh, git, sync, integration]
files: [web/src/screens/team/live.tsx, web/src/screens/team/github.tsx, crates/server/src/gh.rs]
gallery: []
checked: 2026-12-30 2bca44ef07
tried: not yet
---
This screen links a team to one or more GitHub repositories (code folders on GitHub) through GitHub’s free command-line program (`gh`). Once linked, Nonlinear checks those repositories once a minute and moves issues automatically as pull requests open and merge.

## Good to know

- A pull request is a set of proposed code changes on GitHub. Nonlinear matches one to an issue by its ID (such as `APP-21`) in the branch name (the name of a line of code changes), in the title, or after **Fixes** in the pull request description.
- An open pull request moves the issue to **In review**; a merged pull request moves it to **Done** or **Needs a check** depending on the team’s proof rules.
- Nonlinear only asks GitHub read-only questions through `gh` and never sees your GitHub password.
- If a repository is renamed or deleted on GitHub, its row flags that GitHub no longer knows it while keeping your issues intact.
- A test copy of Nonlinear never contacts GitHub.
