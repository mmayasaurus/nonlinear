---
title: Copies, backups, and where data lives
chapter: Preferences and backups
words: [test copy, backup, data folder, storage, local, before-start, accounts, keychain]
files: [web/src/screens/shell/bars.tsx, web/src/screens/backups/backups.tsx, web/src/screens/backups/kept-copies.tsx, crates/core/src/home.rs, crates/core/src/backup_keep.rs, crates/wire/src/server_file.rs]
gallery: [prefs?show=BarTest, prefs?show=Backups, prefs?show=LookInside, prefs?show=KeptCopies]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Nonlinear keeps all your work on your Mac and marks any non-everyday window with a colored bar across the top so you never confuse a backup or test copy with your real board.

## Where your everyday data lives

- **Data folder:** `~/Library/Application Support/Nonlinear/` holds your database (`nonlinear.db`), attached `files/`, local `backups/`, and `before-start/` safety copies (up to the newest 20 copies saved when Nonlinear starts after being cut off or with an unfinished log).
- **Secrets:** keys for outside services stay in your Mac’s Keychain, never in the database or logs.
- **AI account folders:** separate sign-in folders for extra AI accounts live in `~/Library/Application Support/Nonlinear Accounts/`. They stay out of backups on purpose so sign-ins are never copied with your board.

## Backups and looking inside one

- Nonlinear backs up your data folder every hour, and when it starts if the newest one is at least an hour old. It keeps the newest 24 hourly, 30 daily, and 12 monthly backups, plus everything from the last two days. You can also copy backups to a second folder on another disk or cloud drive on `screen:/preferences/backups`.
- Pressing `button:Preview backup` opens a backup in a separate read-only window with a top bar saying **Backup from … You can view everything in this backup. It’s read-only.** Attached files you open from that window go into its temporary `copies` folder; anything you unpack or edit there stays on disk when the window closes.
- When you [go back to a backup](guide:go-back-to-a-backup), Nonlinear saves a backup of your current state first (unless the database is damaged) and keeps your previous data folder beside the active one as **Nonlinear before …**.

## The test copy

- A test copy opens in its own folder with an orange **Test copy** bar at the top (**Nothing in here is real. Try anything you like.**).
- It never opens your everyday data folder, keeps keys only in memory, does not contact GitHub, and does not inspect your real AI programs or put a link at `~/.local/bin/non`.
