---
title: Pause or limit new work
chapter: Working with agents
words: [limit, pause, hold, cap, stop, new work]
files: [web/src/screens/waiting/live.tsx, web/src/screens/waiting/waiting.tsx, web/src/screens/waiting/sort.ts]
gallery: [WaitingAsk]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
You can cap how many items may wait for you before agents stop taking new issues, or pause new work completely. Work that agents have already started keeps going.

## Steps

1. Open `screen:/waiting`.
2. To set or change the limit, press `button:New work` at the top right.
3. Type a whole number for how many waiting items should hold back new work, or type `0` to pause all new work.
4. To save the limit, press `button:Set limit` (or Enter). To remove the cap, press `button:No limit`.

## Good to know

- When the limit is reached, the header of `screen:/waiting` says that no new work starts while items wait and shows how many agents are on hold.
- Changing the limit can be undone with `key:undo` or from `screen:/history`.
- Closing the dialog with `button:Cancel` keeps any number you typed as a draft; the button then says `button:Go on writing` until you save or clear it.
