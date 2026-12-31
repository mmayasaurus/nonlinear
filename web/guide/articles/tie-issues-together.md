---
title: Link two issues
chapter: Issues and the board
words: [link, blocks, blocked by, duplicate, sub-issue, parent, related, mention, named in, tie, ties]
files: [web/src/screens/issue/ties.tsx, web/src/screens/issue/screen.tsx]
gallery: [issue?show=page, issue?show=stuck]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
You can link issues to show what blocks what, mark duplicates, group sub-issues under a parent, or connect related work. Blocking ties automatically add a `flag:blocked` flag until the first issue finishes.

## Steps

1. Open `screen:/issue/:issue`.
2. To create a new sub-issue under this one, press `button:Add a sub-issue`. `screen:/new` opens with the parent, team, and project filled in.
3. To link an existing issue, press `button:Link issue` (or `button:Add another` under **Linked issues**).
4. Choose **Blocks**, **Blocked by**, **Sub-issue of**, **Duplicate of**, or **Related to**. Choose **Sub-issue of** to make the other issue the parent.
5. Search by issue number or title words, or pick from the recent open issues shown.
6. To remove a link, open the menu next to it and choose `button:Remove link`.

## Good to know

- **Mentioned in** lists issues that mention this one in their text or comments, newest first. Choose `button:Link to this issue` from an item’s menu to create a link. To link mentions automatically, turn on **Treat issue mentions as links** in `screen:/team/:team/settings`. This excludes outside submissions.
- An issue can belong to only one parent issue; choosing a new **Sub-issue of** replaces the current parent.
- Two issues can have different kinds of links. For example, a sub-issue can also block its parent. You can’t add the same link twice.
- Undo a link change with `key:undo` or from `screen:/issue/:issue/history`.
