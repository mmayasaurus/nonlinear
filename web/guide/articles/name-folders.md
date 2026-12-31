---
title: "Crew and accounts: Agent names in folders"
chapter: Working with agents
screens: [/crew/folders]
does: [manage-folder-names]
related: [crew, waiting, agents-and-non]
words: [folder, fleet-agent, worktree, trust, identity, repository, names in folders]
files: [web/src/screens/crew/live-folders.tsx, web/src/screens/crew/folders-page.tsx, web/src/screens/said/folders.ts, web/src/screens/waiting/folder.tsx]
gallery: [CrewFolders, CrewFoldersNone]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
A folder can contain a `.fleet-agent` file naming one of your agents so `word:session|sessions` started there pick up that name automatically. This screen lets you decide whether Nonlinear asks before trusting a new folder and change any previous answer.

## Good to know

- This page sits behind `screen:/crew/crew` rather than in the settings list on the left. Open it from `button:Manage folders…` at the bottom of `screen:/crew/crew`, from `button:All folders` on an answered or closed folder question in `screen:/waiting`, or by typing **folders** in **Find a setting**.
- Because someone else’s code folder could include a file naming one of your agents, Nonlinear asks once in `screen:/waiting` before letting that name take a `word:claim` or change anything.
- An answer for a git `word:repository` covers its git worktrees (extra working folders linked to the same repository) and subfolders without their own `.fleet-agent` file.
- The save status at the top right confirms when your changes are saved.
