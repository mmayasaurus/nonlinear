---
title: Go back to a backup, and what is lost
chapter: Preferences and backups
words: [restore backup, rollback, revert database, recover, nonlinear before]
files: [web/src/screens/backups/live.tsx, web/src/screens/backups/live-copy.tsx, web/src/screens/backups/go-back.tsx, crates/core/src/go_back.rs, crates/core/src/put_back.rs]
gallery: [prefs?show=LookInside, prefs?show=GoBack, prefs?show=GoBackUnknown]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Going back to a backup replaces your active database with an earlier backup and restarts Nonlinear. Nothing is deleted on disk: your current data stays saved as both a fresh backup and a separate folder beside your data folder.

## Steps

1. First [look inside the backup](guide:look-into-a-backup) you want to restore so you can confirm it holds the work you need.
2. In the top bar of that read-only backup window, press `button:Go back to this backup…`.
3. Your everyday window switches to `screen:/preferences/backups` and opens a confirmation dialog counting every new issue, comment, chat message, and other change made since that backup, along with how many agents are working now.
4. Read what will no longer be in the active board and note the name of the folder (**Nonlinear before …**) where Nonlinear keeps your current data.
5. Press `button:Go back to` (the button shows the backup’s timestamp) to start, or `button:Cancel` to stop. Wait while Nonlinear saves a backup of your current state, replaces the active data folder with the backup, and restarts.

## Good to know

- **What is lost from the live board:** everything created or edited after the backup is absent after the restart. You can come back to how it was unless your current database was too damaged to back up.
- **Unsaved typing:** before swapping, Nonlinear asks every open window whether anything is unsaved; if a window still needs you, nothing changes until you save or close it.
- **Claims and sessions:** every open `word:claim` and agent session ends with a handoff note (a short summary of where work stopped) explaining why, and previous agent keys stop working (agents receive new keys automatically).
- **Numbers do not repeat:** new issues, comments, and history entries continue above the highest numbers already given out (unless the previous database was unreadable, which Nonlinear warns about).
- **What can come back:** agents retired after the backup return to the crew, and items emptied from `screen:/trash` after the backup reappear; a notice in `screen:/waiting` tells you so.
- **AI accounts:** the account list goes back, but sign-ins and account folders do not. Check `screen:/crew/accounts` before starting agents.
