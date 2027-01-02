---
title: Worktrees
chapter: Working with agents
screens: [/worktrees]
does: []
related: [team-github, crew, claims]
words: [folders, Git, branches, worktrees, merge]
files: [web/src/screens/crew/worktrees.tsx]
gallery: [Worktrees]
checked: 2026-12-31 e4364e1540
tried: not yet
---
A worktree gives a branch its own folder so agents can work on different changes at the same time. Add a repository folder in your team’s `screen:/team/:team/settings/github` settings to check its worktrees here. This page leaves every folder in place.

## Good to know

- In the repository’s settings under your team’s **GitHub**, choose how long a worktree must be quiet. **Never** skips the wait, so a folder can count as finished while someone is working in it.
- **Can be removed** means Nonlinear found the merge and no work that needs this folder. Press `button:Refresh` for a fresh look.
- **Keep** shows why a folder is still needed and lists any files that could be lost.
- **Couldn’t verify** means Nonlinear couldn’t verify the worktree. Keep the folder until you can check it.
