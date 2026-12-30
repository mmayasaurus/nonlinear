---
title: Decide which folders can name an agent
chapter: Working with agents
words: [folders, fleet-agent, allow folder, deny folder, trust, worktree]
files: [web/src/screens/crew/live-folders.tsx, web/src/screens/crew/folders-page.tsx, web/src/screens/said/folders.ts, web/src/screens/waiting/folder.tsx]
gallery: [CrewFolders, CrewFoldersOff]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
When an agent starts in a folder whose `.fleet-agent` file names one of your agents, Nonlinear asks you once before letting that name take issues or make changes. You can change any folder’s answer or turn off the prompt on `screen:/crew/folders`.

## Steps

1. Open `screen:/crew/folders` by pressing `button:Manage folders…` at the bottom of `screen:/crew/crew` (or search for **folders** in **Find a setting** in the settings list on the left).
2. Find the folder under **Folders**. Each row shows the agent name written in its file, the full folder path, and when you answered (or a **Waiting on you** link if the question is still open).
3. Press `button:Yes` on the right to allow that agent name in that folder, or `button:No` to block it there.
4. To stop Nonlinear from asking before trusting newly seen folders, turn off **Ask once for each new folder** at the top.

## Good to know

- Saying `button:Yes` lets the agent work under that name in that folder, its git worktrees (extra working folders linked to the same git `word:repository`), and subfolders without a `.fleet-agent` file of their own.
- Saying `button:No` keeps anyone from working under that name in that folder; the agent can still read Nonlinear.
- Turning off **Ask once for each new folder** closes any open folder questions and lets both unanswered and new folders count right away. Every folder you already set to `button:No` stays **No**.
- Folder answers and the toggle are changed back right here rather than with `key:undo`.
