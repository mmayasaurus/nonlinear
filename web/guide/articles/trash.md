---
title: Trash
chapter: Issues and the board
screens: [/trash]
does: [bring-back]
related: [claims, backups, copies]
words: [bin, deleted, remove, restore]
files: [web/src/screens/trash/, crates/core/src/trash_list.rs, crates/core/src/emptying.rs]
gallery: [prefs?show=Trash, prefs?show=TrashEmpty]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
The trash holds things you’ve taken out of your work. The newest ones come first. You can [bring something back](guide:bring-back) while it’s here.

## Good to know

- Open `screen:/trash` near the bottom of the sidebar, from the three-dots menu on `screen:/team/:team/issues`, or via `key:command`.
- Retired agents stay under **Retired** on `screen:/crew/crew`, not here.
- `button:Empty the trash` opens a list. Nothing is ticked at first.
- Tick only what you want to remove for good. Check what goes with it before you type **remove** and confirm.
- **You can’t undo this.** An earlier backup on `screen:/preferences/backups` may still have what you removed.
