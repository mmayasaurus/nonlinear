---
title: When Nonlinear doesn’t answer
chapter: Getting started
words: [offline, disconnected, away, not saved, conflict, restart, try now]
files: [web/src/screens/shell/bars.tsx, web/src/not-saved.tsx, web/src/parts/not-saved.tsx, web/src/parts/both-values.tsx, web/src/store/words.ts]
gallery: [issue?off=1, shared]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
If Nonlinear’s background program stops answering for a moment, a bar at the top of the window says **Nonlinear doesn’t answer** and shows the time of the last update. You do not lose what you are reading or writing.

## What still works

- Everything already loaded in the window stays readable, and this guide still opens and searches normally.
- Every text field stays open for typing. Words you type are kept in this window as drafts until Nonlinear answers again.
- To reconnect right away, press `button:Try now` on the top bar. Otherwise the window retries on its own.

## What waits, and the “Not saved” bar

- Buttons that change data stay off while Nonlinear is away and explain why if you focus or press them.
- Any change waiting to save—or any change Nonlinear refused—appears in a bar at the bottom of the window. Press `button:Look at it` (or `button:Look at them`) to open **Not saved**, where you can read your text and press `button:Save it again`, `button:Look at both`, or `button:Let it go`.
- If you close a window with unsaved changes, the app keeps it open so you can save or copy them. Quitting a second time within a minute saves remaining text into `screen:/drafts`.

## If someone changed the same field

When Nonlinear reconnects and finds that an agent or another window changed the same field first, it never overwrites either version silently. A dialog shows both side by side—press `button:Keep what’s there`, `button:Use mine`, or (for long texts) `button:Put both in, and I’ll tidy it up`.

## If Nonlinear was restarted

If the top bar turns red and says **This window can’t save anything any more**, Nonlinear was started again, so this older window can no longer save changes. Copy any unsaved text from the page or from **Not saved** before closing this window, then continue in a new window.
