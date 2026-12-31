---
title: Restore a backup and understand what changes
chapter: Preferences and backups
words: [restore backup, rollback, revert database, recover, nonlinear before, go back to a backup]
files: [web/src/screens/backups/live.tsx, web/src/screens/backups/live-copy.tsx, web/src/screens/backups/go-back.tsx, crates/core/src/go_back.rs, crates/core/src/put_back.rs]
gallery: [prefs?show=LookInside, prefs?show=GoBack, prefs?show=GoBackUnknown]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Going back to a backup replaces your active database with an earlier backup and restarts Nonlinear. Nothing is deleted on disk: your current data stays in a separate folder beside your data folder, and as a fresh backup too unless the database is damaged.

## Steps

1. First [look inside the backup](guide:look-into-a-backup) you want to restore so you can confirm it holds the work you need.
2. In the top bar of that read-only backup window, press `button:Restore this backup…`.
3. Your everyday window switches to `screen:/preferences/backups` and shows what was added since that backup: new issues, comments, your chat messages, and other changes, plus any agents working now.
4. Read what will no longer be in the active board and note the name of the folder (**Nonlinear before …**) where Nonlinear keeps your current data.
5. Press `button:Restore backup from` (showing the backup’s date and time) to start, or `button:Cancel` to stop. Wait while Nonlinear saves your current state, swaps in the backup, and restarts.

## Good to know

- **What is lost from the live board:** everything created or edited after the backup is absent after the restart. You can come back to how it was unless your current database was too damaged to back up.
- **Unsaved typing:** before swapping, Nonlinear checks every open window. If any window still has unsaved work, going back is canceled so you can save or close it and start again. Anything you type after the restart begins stays open in the old window so you can copy it out.
- **Claims and sessions:** every open agent `word:session` ends, and every open `word:claim` ends with a `word:handoff` note explaining why. Old agent keys stop working; Nonlinear writes fresh keys on restart for the next run.
- **Numbers do not repeat:** new issues, comments, and history entries continue above the highest numbers already given out (unless the previous database was unreadable, which Nonlinear warns about).
- **What can come back:** agents retired after the backup return to the crew, and items emptied from `screen:/trash` after the backup reappear; a notice in `screen:/waiting` tells you so.
- **AI accounts:** the account list goes back, but sign-ins and account folders do not. Check `screen:/crew/accounts` before starting agents.
