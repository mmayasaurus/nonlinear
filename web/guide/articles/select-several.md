---
title: Right-click and select several issues
chapter: Issues and the board
words: [context menu, right-click, multiple, bulk, batch, selection, move team]
files: [web/src/screens/issues/row-menu.tsx, web/src/screens/issues/several.tsx, web/src/screens/issues/change-menu.tsx, web/src/keys.ts, web/tests/row-menu.spec.ts, web/src/screens/issues/rows.ts, web/src/screens/command/commands.tsx]
gallery: [issues, issues?layout=board]
checked: 2026-12-31 c2a2120e79
tried: not yet
---
Use the right-click menu to change one issue or apply the same change to several issues together.

## Steps

1. Open `screen:/team/:team/issues`, a project’s issues or `screen:/mine`. Right-click a row or card, or open its three-dot menu. Choose **Status**, **Priority** or another field.
2. To select several, check their boxes, Command-click individual issues or focus each and press `key:select`. To extend a selection, Shift-click or hold Shift and press the up or down arrow. `key:select-all` leaves out filtered issues and folded columns.
3. Right-click a selected issue. Check the count at the top of the menu. If you see an ID like `APP-21` instead, the menu applies to that issue alone.
4. The bottom bar offers `button:Status` (`key:status`), `button:Priority` (`key:priority`), `button:Label` (`key:label`), `button:Project`, `button:Owner` (`key:owner`) and `button:Trash`. If a change would end an agent’s `word:claim`, check the warning before confirming.
5. Open the three-dot menu on the bar for `button:Set milestone…`, `button:Set start date…`, `button:Set due date…`, `button:Set estimate…` or `button:Copy as Markdown`. You can also move issues to another team or change your flags.
6. Close the menu and press `key:back` to clear the selection, or choose the × at the right end of the bar. If a [preview](guide:look-quickly) is open, `key:back` closes it first.

## Good to know

- A change to several issues counts as one step in `screen:/history`. `key:undo` takes the whole change back.
- **Cycle** needs one team with [cycles](guide:cycles) turned on. **Set estimate…** needs one team that uses [estimates](guide:estimates). **Set milestone…** needs one project with milestones.
- If any issue lacks your flag, you can flag them all. Once all are flagged, choose `button:Take your flag off` in the bar’s three-dot menu, or `button:Remove flag` in the right-click menu or the [command menu](guide:command-menu).
