---
title: Select several issues and change them together
chapter: Issues and the board
words: [bulk, multiple, batch, select, trash, move team]
files: [web/src/screens/issues/several.tsx, web/src/screens/issues/rows.ts, web/src/screens/issues/change-menu.tsx, web/src/screens/issues/trash-question.tsx, web/src/screens/mine/mine.tsx]
gallery: [issues, issues?layout=board]
checked: 2026-12-30 7046526b4
tried: not yet
---
You can select several issues in List, Board, Table, or Calendar and update their status, priority, labels, project, dates, or owners in a single step, or move and trash them together.

## Steps

1. Open `screen:/team/:team/issues`, a project’s issues, or `screen:/mine`.
2. Select issues by focusing a row or card and pressing `key:select`, or by holding Command or Shift while clicking. You can also hold Shift with the up and down arrows, or press `key:select-all` to select everything shown.
3. To change a field on all selected issues, press `button:Status` (`key:status`), `button:Priority` (`key:priority`), `button:Label` (`key:label`), `button:Project`, or `button:Owner` (`key:owner`) in the bar at the bottom.
4. To put them in the trash, press `button:Trash`. To set a start or due date, choose `button:Set start date…` or `button:Set due date…` in `button:More`. To move them to another team (when you have more than one), put your flag on them or take it off, or copy them as Markdown, press `button:More`.
5. If any selected issue is held by an agent and the change would end its `word:claim`, read the warning and confirm before anything changes.
6. To clear the selection, press `key:back` or the close button on the right end of the bar. If a [look at an issue](guide:look-quickly) is open, `key:back` closes that first.

## Good to know

- While issues are selected, `key:select-all` selects only what is currently visible—folded columns and filtered-out issues are left untouched.
- A change to several issues is recorded as one step in `screen:/history`, so `key:undo` takes all of them back together.
- **Markdown** is plain text with simple marks (like `#` for headings) that pastes cleanly into notes or chats.
- In `button:More` (and in the [command menu](guide:command-menu)), if some selected issues have your flag and others do not, Nonlinear offers to put your flag on first; once all selected issues have it, the same line offers `button:Take your flag off`.
