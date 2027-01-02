---
title: What you can undo
chapter: Issues and the board
words: [undo, revert, redo, history, take back, mistake]
files: [web/src/screens/shell/undoing.tsx, web/src/screens/shell/way-back.ts, crates/core/src/undo_rules.rs, web/src/screens/history/undo-changed.tsx]
gallery: [prefs?show=History, prefs?show=HistoryChanged]
checked: 2026-12-30 53a373a180
tried: not yet
---
Undo records a new entry in `screen:/history` and offers `button:Redo` if you change your mind.

## Ways to undo

- When you’re not typing in a text field, press `key:undo`. Undo starts with the most recent eligible change in this window, then works backward through your earlier changes. Something you added before this window opened, such as a team, isn’t among them: undo that in `screen:/history`. If Nonlinear can’t tell which came last, it asks you to try again.
- Press `button:Undo` on the message at the bottom that appears after moving, trashing, or filing an issue.
- Open the [command menu](guide:command-menu) (`key:command`) and choose `button:Undo last change`, which names the exact change it will revert.
- Open `screen:/issue/:issue/history` or `screen:/history` to undo any eligible change by you or an agent. Read [See who changed what and undo changes](guide:see-who-changed-what).

## What can be undone

- Edits to issue fields (title, description, status, priority, owners, labels, due date, project, type, area, **Done means** requirements, files it changes).
- Moving cards on a board, adding or removing issue links, moving issues to another team, merging labels, changing the limit on new work, and renaming agents or accounts.
- Resolving or reopening a note before anyone replies or changes it again. You can also undo `button:Skip next issue` before the original date and time, provided the schedule hasn’t changed or run since.
- Adding a comment, project, team, status, page, file, or web link. Undo moves it to `screen:/trash` if nobody has changed or used it since. If you added a new file version, open **Versions** to restore an earlier version. If you sent command output to an issue, both the comment and its file move.
- Putting something into `screen:/trash` or taking it back out, and a brand-new issue right after you file it (via its `button:Undo` message, which puts it in Trash).

## What cannot be undone

- **Claims, answers, deciding checks, and proof:** an agent went on from there. Give the issue another status, leave a comment, end or transfer the claim, or untick the line instead.
- For new labels and shared brain entries, use `button:Move to Trash`.
- **Settings, activity updates, removing an AI account, and emptying the trash:** Change settings and activity updates back where you set them. You can add a removed account again in `screen:/settings/accounts`. After you empty Trash, only an earlier backup can restore its contents.

## Safety checks

Changes made together go back together, and Nonlinear asks first in the history of one issue, if an undo affects issues not on your screen, or if someone changed the same field since.
