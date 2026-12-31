---
title: Right-click and select several issues
chapter: Issues and the board
words: [context menu, right-click, multiple, bulk, batch, selection, move team]
files: [web/src/screens/issues/row-menu.tsx, web/src/screens/issues/several.tsx, web/src/screens/issues/change-menu.tsx, web/src/keys.ts, web/tests/row-menu.spec.ts]
gallery: [issues, issues?layout=board]
checked: 2026-12-31 f922f5c5a7
tried: not yet
---
Use the right-click menu to change one issue or apply the same change to several issues together.

## Steps

1. Open `screen:/team/:team/issues`, a project’s issues or `screen:/mine`. Right-click a row or card, or open its three-dot menu. Choose **Status**, **Priority** or another field.
2. To work on several, check the boxes on rows or cards, or focus each one and press `key:select`. Use `key:select-all` to select all issues shown. Filters and folded columns can leave issues out.
3. Right-click a selected issue. Check the count at the top of the menu. If you see an ID like `APP-21` instead, the menu applies to that issue alone, even if others are selected.
4. You can also use the bar at the bottom. Choose `button:More` for options such as `button:Set due date…`. If a change would end an agent’s `word:claim`, check the warning before confirming.
5. Close the menu and press `key:back` to clear the selection. If a preview is open, close it first.

## Good to know

If **Cycle** is missing, select issues from one team with [cycles](guide:cycles) turned on. For **Milestone**, select issues from one project that has milestones.
