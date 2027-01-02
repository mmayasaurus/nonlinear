---
title: Restore an item from Trash
chapter: Issues and the board
words: [restore, recover, deleted, undelete, bin, bring back, put back]
files: [web/src/screens/trash/, web/src/screens/shell/sidebar.tsx, crates/core/src/trash.rs, crates/core/src/claims.rs]
gallery: [prefs?show=Trash]
checked: 2026-12-30 915a9784f6
tried: not yet
---
Restore an item to its original location. Restoring a project also restores everything that moved to Trash with it.

## Steps

1. Open `screen:/trash` near the bottom of the sidebar.
2. Find the item. If several items have the same name, check when each moved to Trash.
3. Choose `button:Restore` next to the item.

## Good to know

- Choose `button:Restore both` to bring back a comment with its issue or a subpage with its parent. Press `key:undo` once to move both back to Trash.
- When you add a web link that’s in Trash, choose `button:Restore link` to bring back the original link.
- Restoring an issue doesn’t restart a [claim](guide:claims).
