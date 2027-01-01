---
title: Practice
chapter: Preferences and backups
screens: [/preferences/practice]
related: [preferences, backups]
words: [Linear, import, practice copy, key, teams, comparison, report]
files: [web/src/screens/practice, web/src/screens/preferences/general.tsx, crates/wire/src/practice.rs, crates/server/src/practice.rs, crates/server/src/practice/fill.rs, crates/server/src/practice/report.rs, crates/server/src/linear_key.rs]
gallery: [prefs?show=PracticeFind, prefs?show=PracticeKey, prefs?show=PracticeTeams, prefs?show=PracticeWho, prefs?show=PracticeRuns, prefs?show=PracticeWaits, prefs?show=PracticeReport, prefs?show=PracticeCompare]
checked: 2026-12-31 c2a2120e79
tried: not yet
---
Practice gives you a separate copy of your Linear teams so you can try changes without affecting Linear or your everyday board.

## Good to know

- In `screen:/preferences/general`, choose `button:Copy from Linear…`. Choose `button:Open Linear’s Security & Access` and make a personal key with **Read** permission only for the teams you want. Nonlinear only reads with this key. It doesn’t check for extra permissions.
- Choose `button:Paste the key…` and enter it in the Mac’s window. Your Mac keeps it in Keychain. Choose `button:Choose teams`, select the teams and choose `button:Continue`.
- Check names and email addresses. Choose **Keep name only** if you’re unsure who someone is. Match each started status. The rest are matched for you. Choose `button:Create practice copy`.
- You can leave the page. If Linear asks you to wait, copying resumes automatically. After a stop or restart, return to Practice and choose `button:Resume`. Beside it, `button:Discard practice copy…` moves only the unfinished copy to your Mac’s Trash.
- Check the report for missing items and records kept for later. Choose `button:Save report…` to keep a copy, then `button:Open Practice`. In that window, go to **Preferences** → **General** → **Compare 20**. Choose `button:Open in Linear` when available or find the issue by number. Mark it **Right** or **Wrong** and note differences.
- Agents can only read the copy unless you turn on **Allow agents to edit this copy** in your everyday window. Choosing `button:Run again…` and replacing the copy turns this off again. Your changes, comparison marks and notes go to your Mac’s Trash with the old folder.
- On the report, `button:Discard practice copy…` moves the finished copy to your Mac’s Trash. Choose `button:Linear key` and then `button:Forget key on this Mac` to keep the copy while removing the key. Revoke the key in Linear too if you’re done with it.
