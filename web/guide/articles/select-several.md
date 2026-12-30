---
title: Select several issues and change them together
chapter: Issues and the board
words: [bulk, multiple, batch, select, trash, move team]
files: [web/src/screens/issues/several.tsx, web/src/screens/issues/rows.ts, web/src/screens/issues/change-menu.tsx, web/src/screens/issues/trash-question.tsx]
gallery: [issues, issues?layout=board]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
You can select several issues on a board or list and update their status, priority, labels, project, or owners in a single step, or move and trash them together.

## Steps

1. Open `screen:/team/:team/issues` or a project’s issues.
2. Select issues by focusing a row or card and pressing `key:select`, or by holding Command or Shift while clicking. You can also hold Shift with the up and down arrows, or press `key:select-all` to select everything shown.
3. To change a field on all selected issues, press `button:Status` (`key:status`), `button:Priority` (`key:priority`), `button:Label` (`key:label`), `button:Project`, or `button:Owner` (`key:owner`) in the bar at the bottom.
4. To put them in the trash, press `button:Trash`. To move them to another team (when you have more than one), put your flag on them, or copy them as Markdown, press `button:More`.
5. If any selected issue is held by an agent and the change would end its `word:claim`, read the warning and confirm before anything changes.
6. To clear the selection, press `key:back` or the close button on the right end of the bar.

## Good to know

- While issues are selected, `key:select-all` selects only what is currently visible—folded columns and filtered-out issues are left untouched.
- A change to several issues is recorded as one step in `screen:/history`, so `key:undo` takes all of them back together.
- **Markdown** is plain text with simple marks (like `#` for headings) that pastes cleanly into notes or chats.
- To take your flag back off an issue, open the issue or use the [command menu](guide:command-menu) on one issue at a time.
