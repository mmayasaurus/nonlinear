---
title: Decide which folders can name an agent
chapter: Working with agents
words: [folders, fleet-agent, allow folder, deny folder, trust, worktree]
files: [web/src/screens/crew/live-folders.tsx, web/src/screens/crew/folders-page.tsx, web/src/screens/said/folders.ts, web/src/screens/waiting/folder.tsx]
gallery: [CrewFolders, CrewFoldersOff]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
When an agent starts in a folder whose `.fleet-agent` file names one of your agents, Nonlinear asks you once before the agent can claim issues or make changes under that name. You can change any folder’s answer or turn off the question in `screen:/settings/permissions`.

## Steps

1. Open `screen:/settings/permissions` and go to **Folders that name an agent** at the bottom.
2. Find the folder under **Folders**. Each row shows the agent name written in its file, the full folder path, and when you answered (or a **Waiting on you** link if the question is still open).
3. Press `button:Yes` on the right to allow that agent name in that folder, or `button:No` to block it there.
4. To trust agent names in new folders automatically, turn off **Ask before trusting an agent name in a new folder** at the top of this section.

## Good to know

- Saying `button:Yes` lets the agent work under that name in that folder, its git worktrees (extra working folders linked to the same git `word:repository`), and subfolders without a `.fleet-agent` file of their own.
- Saying `button:No` keeps anyone from working under that name in that folder; the agent can still read Nonlinear.
- Turning off **Ask before trusting an agent name in a new folder** closes all open folder questions. Nonlinear immediately trusts names in new folders and folders you haven’t answered about. Previous `button:No` answers still apply.
- Folder answers and the toggle are changed back right here rather than with `key:undo`.
