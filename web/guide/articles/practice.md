---
title: Practice
chapter: Preferences and backups
screens: [/preferences/practice]
related: [preferences, backups]
words: [Linear, import, practice copy, key, teams, comparison, report]
files: [web/src/screens/practice, web/src/screens/preferences/general.tsx, crates/wire/src/practice.rs, crates/server/src/practice.rs, crates/server/src/practice/fill.rs, crates/server/src/practice/report.rs, crates/server/src/linear_key.rs]
gallery: [prefs?show=PracticeFind, prefs?show=PracticeKey, prefs?show=PracticeTeams, prefs?show=PracticeWho, prefs?show=PracticeRuns, prefs?show=PracticeWaits, prefs?show=PracticeReport, prefs?show=PracticeCompare]
checked: 2026-12-30 c568be7f4
tried: not yet
---
Practice copies teams from Linear into a window and database of their own. You can try changes there without changing Linear or your real board. In `screen:/preferences/general`, choose `button:Copy from Linear…`.

## Good to know

- In Linear, open Settings, Account, Security & Access. Make a personal key with Read permission only for the teams you want. Nonlinear only reads with it. Nobody checks what else the key may do. Press `button:Paste the key…` and paste it in the Mac’s window. The Mac keeps it in Keychain.
- Choose teams and press `button:Continue`. Once the records arrive, check the names and email addresses. Choose what each started status means. The other statuses are matched for you. Leave someone as a name only if you’re unsure. Press `button:Create practice copy`.
- You can leave the page while the copy runs. If Linear asks you to wait, copying resumes automatically. After a stop or restart, return to Practice and press `button:Resume`. To start over, choose `button:Discard practice copy…` beside it. Only the unfinished copy goes to the Trash.
- The report lists what arrived, what’s kept for later and what needs checking. Choose `button:Save report…` to keep a copy.
- Press `button:Open Practice`. In that window, open Preferences, General and choose `button:Compare 20`. Use `button:Open in Linear` when there’s a link. Otherwise find the issue by its number. Choose `button:Right` or `button:Wrong` and note any difference.
- Agents can only look until you turn on **Allow agents to edit this copy** in your everyday window. Filling Practice anew replaces your changes, marks and notes and turns that switch off.
- `button:Forget key on this Mac` leaves the copy in place. Remove the key at Linear too if you no longer need it. On the report, `button:Discard practice copy…` moves the finished copy to your Mac’s Trash.
