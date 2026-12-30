---
title: What the flags mean
chapter: Issues and the board
words: [flags, stuck, blocked, overdue, quiet, badges, marks, icons]
files: [web/src/icons/marks.tsx, web/src/screens/issues/flags.ts, web/src/screens/issues/words.tsx, web/src/screens/issue/why.tsx, crates/core/src/views.rs, crates/core/src/clock.rs]
gallery: [issues, issue?show=stuck]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
Flags are automatic marks (plus one mark of your own) that tell you why an issue needs a look. They always show on cards, rows, and the issue page, and cannot be hidden in `button:Display`.

## Flags in order of priority

- `flag:stuck` — An agent hit a wall and marked the issue stuck. Open the issue to read why, and press `button:It isn’t stuck any more` once the blocker is resolved.
- `flag:waiting_on_you` — An agent asked an open question on this issue. Answer it in `screen:/waiting` or near the top of the issue page.
- `flag:needs_your_check` — The work is finished and only you can accept it. Review and press `button:Accept` or `button:Send back…` in `screen:/waiting` or at the bottom of the issue.
- `flag:needs_owner` — The issue is in **In review** and nobody holds a `word:claim` on it. Choose an owner or give it to an agent.
- `flag:running_quiet` — The agent’s program may still be running, but nothing has moved for a long time. Claims end on their own after 30 minutes quiet when Nonlinear gets activity updates from the agent’s program (or 2 hours without them), keeping the agent’s notes.
- `flag:blocked` — Another issue tied as blocking this one has to finish first.
- `flag:same_files` — Another open issue lists some of the same code files under **It changes**, so two agents working at once could collide.
- `flag:overdue` — The issue’s due date has passed and it is not finished yet.
- `flag:flagged` — A personal mark you put on the issue yourself to keep it on `screen:/mine` and in sight on boards.

## Seeing every flag on an issue

See [Read the flags on a card or row](guide:read-flags) to open the full list of flags on a card or row and read the reason for each one.
