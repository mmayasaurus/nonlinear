---
title: Practice
chapter: Preferences and backups
screens: [/preferences/practice]
related: [preferences, backups]
words: [Linear, import, practice copy, key, teams, comparison, report]
files: [web/src/screens/practice, web/src/screens/preferences/general.tsx, crates/wire/src/practice.rs, crates/server/src/practice.rs, crates/server/src/practice/fill.rs, crates/server/src/practice/report.rs, crates/server/src/linear_key.rs]
gallery: [prefs?show=PracticeFind, prefs?show=PracticeKey, prefs?show=PracticeTeams, prefs?show=PracticeWho, prefs?show=PracticeRuns, prefs?show=PracticeWaits, prefs?show=PracticeReport, prefs?show=PracticeCompare]
checked: 2026-12-31 f922f5c5a7
tried: not yet
---
Practice gives you a separate copy of your Linear teams so you can try changes without affecting Linear or your everyday board.

## Good to know

- In `screen:/preferences/general`, choose `button:Copy from Linear…`. Follow the instructions to make a personal key with **Read** permission only for the teams you want. Nonlinear doesn’t check for extra permissions.
- Choose `button:Paste the key…` and enter it in the Mac’s window. Your Mac keeps it in Keychain. Choose `button:Choose teams`, select the teams and choose `button:Continue`.
- Check the people and statuses, then choose `button:Create practice copy`. If copying stops, return to Practice and choose `button:Resume`. If Linear asks you to wait, copying resumes automatically.
- Check the report for missing items. Choose `button:Save report…` to keep a copy, then `button:Open Practice`. In that window, go to **Preferences** → **General** → **Compare 20**. Mark each comparison **Right** or **Wrong** and note differences.
- Agents can only read the copy unless you turn on **Allow agents to edit this copy** in your everyday window. Replacing the copy moves the old folder to your Mac’s Trash and resets agent access to read-only.
- `button:Forget key on this Mac` keeps the practice copy. Revoke the key in Linear too if you’re done with it.
