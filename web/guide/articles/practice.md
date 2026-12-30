---
title: Practice
chapter: Preferences and backups
screens: [/preferences/practice]
related: [preferences, backups]
words: [Linear, import, practice copy, key, teams, comparison, report]
files: [web/src/screens/practice, web/src/screens/preferences/general.tsx, crates/wire/src/practice.rs, crates/server/src/practice.rs, crates/server/src/practice/fill.rs, crates/server/src/linear_key.rs]
gallery: [prefs?show=PracticeFind, prefs?show=PracticeKey, prefs?show=PracticeTeams, prefs?show=PracticeWho, prefs?show=PracticeRuns, prefs?show=PracticeWaits, prefs?show=PracticeReport, prefs?show=PracticeCompare]
checked: 2026-12-30 10471fb551
tried: not yet
---
Practice copies teams from Linear into a window and database of their own. You can try changes there without changing Linear or your real board. In `screen:/preferences/general`, choose `button:Fill it from Linear…`.

## Good to know

- In Linear, open Settings, Account, Security & Access. Make a personal key with Read permission only for the teams you want. Press `button:Paste the key…` and paste it in the Mac’s window. The Mac keeps it in Keychain.
- Choose teams and press `button:Continue`. Once the records arrive, check who is who and choose what each started status means. Leave someone as a name only if you’re unsure. Press `button:Fill Practice`.
- You can leave the page while the copy runs. If Linear asks you to wait, copying resumes by itself. After a stop or restart, return to Practice and press `button:Go on`.
- The report compares both sides and lists differences. Press `button:Open Practice`. In that window, open Preferences, General and choose `button:Compare 20`. Find each issue in Linear by its number. Choose `button:Right` or `button:Wrong` and note any difference.
- Agents can only look until you turn on **Agents may work in it, too** in your everyday window. Filling Practice anew replaces your changes, marks and notes and turns that switch off.
- `button:Forget the key` leaves the copy in place. Remove the key at Linear too if you no longer need it. `button:Throw it away…` moves the copy to your Mac’s Trash.
