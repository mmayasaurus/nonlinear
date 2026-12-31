---
title: Change an issue where it stands
chapter: Issues and the board
words: [edit, update, status, priority, description, comment, branch]
files: [web/src/screens/issue/screen.tsx, web/src/screens/issue/issue-page.tsx, web/src/screens/issue/in-place.tsx, web/src/screens/issue/facts.tsx, web/src/screens/issue/menu.tsx, web/src/screens/issue/activity.tsx, web/src/screens/issue/quote.ts, web/src/screens/issue/quote-button.tsx]
gallery: [issue?show=page, issue?show=free]
checked: 2026-12-30 9ffb9fce2
tried: not yet
---
Every part of an issue can be edited directly on `screen:/issue/:issue`, with no separate edit mode. Changes save automatically when you pick a value or leave a text field.

## Steps

1. Open the issue from any list, board, or search result.
2. To edit the title, click it and press Enter (or click away) to save. If you empty it by mistake, press `button:Take the old one back`.
3. To edit the description, click it—or press `button:Say what it is about`, or `button:Change it` beside it. Use `button:Preview` and `button:Write on` to check formatting, then click away or press `key:send` to save.
4. To change a detail in the right-hand column, press **Status** (`key:status`), **Priority** (`key:priority`), **Owner** (`key:owner`), **Labels** (`key:label`), **Due**, **Type**, **Area**, **Project**, **Checked by**, or **It changes** (file paths, one per line, saved with `button:Save`).
5. To leave a comment, scroll to **Activity**, type in **Leave a comment**, and press `button:Send` (`key:send`). To change or remove a comment, open its three-dots menu and choose `button:Edit it` (your own) or `button:Put it in the trash`.
6. To flag the issue, open `screen:/issue/:issue/history`, move it to another team, copy it as Markdown or copy a branch name, or trash it, press the three-dots menu at the top right.

## Good to know

- **Markdown** is plain text with simple marks (like `#` for headings). `button:Copy a name for its branch` copies a ready-to-use `word:branch` name.
- If changing **Status** or putting the issue in the trash would end an agent’s `word:claim`, Nonlinear asks first.
- Most field edits can be undone with `key:undo` or from `screen:/issue/:issue/history`.
- Select words in the description or a comment and press `button:Quote in a comment` (or pick it from `key:command`) to quote them in the comment box. Choose whether `key:send` or Enter sends comments under **Send with** in `screen:/preferences/general`.
