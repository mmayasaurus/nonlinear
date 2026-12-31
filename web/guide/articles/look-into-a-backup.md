---
title: Preview a backup
chapter: Preferences and backups
words: [inspect backup, open backup, read-only, preview snapshot, copy from backup, look inside]
files: [web/src/screens/backups/live.tsx, web/src/screens/backups/backups.tsx, web/src/screens/backups/live-copy.tsx, web/src/screens/backups/kept-copies.tsx, web/src/screens/shell/bars.tsx]
gallery: [prefs?show=Backups, prefs?show=LookInside, prefs?show=KeptCopies]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Before restoring an older backup—or when you want to read or copy something that changed—you can open any backup in a separate read-only window without affecting your everyday board.

## Steps

1. Open `screen:/preferences/backups` (press **Preferences** in the sidebar, then **Backups**).
2. Scroll to **Restore from a backup**, where backups are grouped under **Every hour**, **Every day**, and **Every month**.
3. If the backup you want is folded away, press the **more** button below that group to reveal older times (press `button:Show fewer` to fold them again).
4. Press `button:Preview backup` on the backup you want to inspect.
5. Browse boards, issues, history, and drafts—or copy text out—in the new window that opens. A bar at the top shows the backup’s date and time and reminds you that nothing can be changed.
6. When you are finished, press `button:Close` in the top bar.

## Good to know

- Nothing in a read-only backup window can be created or edited, so buttons that make new things are hidden or turned off.
- Attached files you open from a backup go into its temporary `copies` folder. If you unpack or edit anything there, pressing `button:Close` shows where Nonlinear kept that folder untouched while discarding the rest of the temporary backup copy. Press `button:Close the window` once you have noted it.
- To restore that backup as your live data, press `button:Restore this backup…` in its top bar—see [Restore a backup and understand what changes](guide:go-back-to-a-backup).
