---
title: Back up now and set a second backup folder
chapter: Preferences and backups
words: [backup now, snapshot, second folder, external disk, icloud, finder]
files: [web/src/screens/backups/live.tsx, web/src/screens/backups/backups.tsx, web/src/screens/backups/second-folder.ts, crates/server/src/jobs.rs, crates/core/src/backup_keep.rs]
gallery: [prefs?show=Backups, prefs?show=BackupsSame, prefs?show=BackupsTrouble]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Nonlinear backs up your data automatically every hour, and you can also take a backup on demand or copy every backup to a second folder on another disk or cloud drive.

## Steps

1. Open `screen:/preferences/backups` (press **Preferences** in the sidebar, then **Backups**).
2. Press `button:Back up now` at the top right (or `button:Try again` if the last backup failed) to save a backup immediately.
3. To inspect your local backup folder on this Mac, press `button:Show in Finder` on the **On this Mac** line.
4. To add or change a second backup location, press `button:Choose…` (or `button:Choose another…`) on the second line and pick a folder in the macOS picker.
5. To stop copying backups to the second folder, press `button:Stop copying there` beside `button:Choose another…` (or `button:Choose…`). Copies already in that folder stay where they are, and `button:Undo` (or `key:undo`) restores copying there.

## Good to know

- Nonlinear waits a minute after any backup (automatic or manual) before making another. Pressing `button:Back up now` sooner tells you to wait a moment.
- Pick a folder on an external drive or inside a synced folder (such as iCloud Drive). If both folders are on the same disk, Nonlinear warns you that a broken disk would take both copies. It skips this warning for folders it recognizes as synced.
- Nonlinear creates its own subfolder inside the second folder and touches nothing else there. Backup copies are not locked, so whoever can open that folder can read them.
- If an external disk is unplugged or hangs, Nonlinear never freezes waiting for it. While it stays disconnected and its newest copy is over a day old (or none has been made yet), the second line reminds you to reconnect it.
- AI account sign-in folders are never included in backups. See [Copies, backups, and where data lives](guide:copies).
