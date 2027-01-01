---
title: "Preferences: Finding"
chapter: Preferences and backups
screens: [/preferences/finding]
does: [find-anything]
related: [search, command-menu, preferences]
words: [meaning, local search, download, model, words, map, briefing]
files: [web/src/screens/preferences/finding.tsx, crates/server/src/find/, crates/core/src/find/settings.rs]
gallery: []
checked: 2026-12-31 e4364e1540
tried: not yet
---
Search by meaning can find a passage even if you use different words. It’s off at first. Search by words works without a download.

## Good to know

- On a Mac with Apple silicon, look over both files, their sizes, sources and licenses. Press **Get it ready** to download them. You can press `button:Stop` during the download.
- The downloaded model reads your texts on this Mac. In `screen:/search` and the command menu, search uses meaning for passages it’s finished and words for the rest.
- **By words only** tells you when the model didn’t answer in time or is off. You can still open the results.
- To choose a model you already run, open `button:More options`. Another program can answer on this Mac and still send your texts elsewhere. Choose it only if you trust it.
- Turn off **Find by meaning** to stop using the model. Press `button:Remove both downloads` to take the two files off this Mac.
- Turning off **Finding** also turns off the page map and suggestions for briefings. Search by words still works.
