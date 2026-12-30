---
title: Look at an issue without opening it
chapter: Issues and the board
words: [preview, peek, quick look, glance, space bar, read]
files: [web/src/screens/issues/look.tsx, web/src/screens/issues/look-inside.tsx, web/src/screens/issues/rows.ts, web/src/screens/mine/mine.tsx]
gallery: [issues, issues?layout=board, MyIssues]
checked: 2026-12-30 7cdcd0371
tried: not yet
---
A look shows what matters about an issue over its list or board, so you keep your place. You see an open question first, then who has it, what has to be true for it to be done, its text, its sub-issues, and the last comment.

## Steps

1. Open `screen:/team/:team/issues`, a project’s issues, or `screen:/mine`.
2. Go to an issue with the arrow keys and press `key:look`.
3. To see another one, go on with the arrow keys, or with `key:down` and `key:up`. The look goes along.
4. If not all of it fits, press Tab to read on. Shift and Tab bring you back to the list.
5. To open the issue, press `key:open`.
6. To close the look, press `key:look` again or `key:back`.

## Good to know

- For a short glance, hold `key:look`. The look closes when you let go.
- You can’t write in a look, but the keys of the list still work: `key:status`, `key:priority`, `key:label`, and `key:owner` change the issue that shows. While several issues are selected, they change those instead.
- The clock beside the status says how long the issue has been in it.
- If an issue leaves the list while you look at it, the look closes. It never changes to another issue by itself.
- You also find `button:Look at it, without opening it` in the [command menu](guide:command-menu).
- The guide opens beside a look or over it, and the look is still there when you close the guide.
