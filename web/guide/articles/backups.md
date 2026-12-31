---
title: "Preferences: Backups"
chapter: Preferences and backups
screens: [/preferences/backups]
does: [back-up-now, look-into-a-backup, go-back-to-a-backup]
related: [copies, trash, preferences]
words: [snapshots, restore, second folder, icloud, external disk, recovery, history]
files: [web/src/screens/backups/live.tsx, web/src/screens/backups/backups.tsx, web/src/screens/backups/go-back.tsx, web/src/screens/backups/second-folder.ts, crates/core/src/backup_keep.rs]
gallery: [prefs?show=Backups, prefs?show=LookInside, prefs?show=GoBack]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
This screen shows whether automatic backups are working, where your backup copies live, and every saved backup you can inspect or restore. Open **Preferences** in the sidebar and choose **Backups**.

## Good to know

- Nonlinear saves a backup on this Mac every hour, and when it starts if the newest one is at least an hour old. It keeps the newest 24 hourly, 30 daily, and 12 monthly backups, plus everything from the last two days.
- Adding a second backup folder on another disk or in a cloud-synced folder protects your work if this Mac is lost. Press `button:Stop copying here` anytime to stop copying to it while keeping the copies already in that folder (`button:Undo` or `key:undo` brings it back, until you choose another folder).
- If a check finds missing or damaged attached files—or puts them back from a backup—a card appears here with `button:See which files` leading to the notice in `screen:/waiting`.
- If Nonlinear was cut off while preparing to restore a backup, a card offers `button:Remove unfinished copy` to remove the unused partial copy without losing any data.
- Inside a read-only backup window, this page tells you that copies have no backups of their own—manage backups in your everyday window.
