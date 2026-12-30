---
title: What you can undo
chapter: Issues and the board
words: [undo, revert, redo, history, take back, mistake]
files: [web/src/screens/shell/undoing.tsx, web/src/screens/shell/way-back.ts, crates/core/src/undo_rules.rs, web/src/screens/history/undo-changed.tsx]
gallery: [prefs?show=History, prefs?show=HistoryChanged]
checked: 2026-12-30 53a373a180
tried: not yet
---
Most changes you or an agent make can be taken back without erasing the record. Every undo writes a new entry in `screen:/history` and offers `button:Do it again` if you change your mind.

## Ways to undo

- Press `key:undo` when not typing in a text field. It takes back the newest eligible change made in this window first, then walks back through your own earlier changes. If Nonlinear can’t say in time which change was the last one, nothing is taken back, and a message tells you to try again.
- Press `button:Undo` on the message at the bottom that appears after moving, trashing, or filing an issue.
- Open the [command menu](guide:command-menu) (`key:command`) and choose `button:Undo the last change`, which names the exact change it will revert.
- Open `screen:/issue/:issue/history` or `screen:/history` to undo any eligible change by you or an agent—see [See who changed what and take it back](guide:see-who-changed-what).

## What can be undone

- Edits to issue fields (title, description, status, priority, owners, labels, due date, project, type, area, **Done means** lines, files it changes).
- Moving cards on a board, tying or untying issues, moving issues to another team, joining labels, changing the limit on new work, and renaming agents or accounts.
- Putting something into `screen:/trash` or taking it back out, and a brand-new issue right after you file it (via its `button:Undo` message, which puts it in the trash).

## What cannot be undone

- **Claims, answers, deciding checks, and proof:** an agent went on from there. Give the issue another status, leave a comment, end or transfer the claim, or untick the line instead.
- **New items** (comments, files, labels, projects, teams, shared brain entries): put them in `screen:/trash` instead (or hide a new status).
- **Preferences, hooks, removing an AI account, and emptying the trash:** change settings or hooks back where they live; a removed account can be added again on `screen:/crew/accounts`, and anything emptied from the trash for good cannot come back except from an earlier backup.

## Safety checks

Changes made together go back together, and Nonlinear asks first in the history of one issue, if an undo affects issues not on your screen, or if someone changed the same field since.
