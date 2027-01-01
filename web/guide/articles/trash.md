---
title: Trash
chapter: Issues and the board
screens: [/trash]
does: [bring-back]
keys: [anywhere]
related: [claims, backups, copies]
words: [bin, deleted, remove, restore]
files: [web/src/screens/trash/, crates/core/src/trash_list.rs, crates/core/src/emptying.rs]
gallery: [prefs?show=Trash, prefs?show=TrashEmpty]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Trash lists removed items, newest first. You can [restore an item](guide:bring-back) while it’s here.

## Good to know

- Open `screen:/trash` near the bottom of the sidebar, from the menu on `screen:/team/:team/issues`, or via `key:command`.
- Retired agents stay under **Retired** on `screen:/crew/crew`, not here.
- `button:Empty Trash` opens a list with nothing selected.
- Select only the items you want to remove permanently. Review what goes with them before you type **remove** and confirm.
- **This can’t be undone.** Earlier backups in `screen:/preferences/backups` may still contain copies.
