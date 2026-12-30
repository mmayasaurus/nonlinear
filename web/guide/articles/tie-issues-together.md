---
title: Tie two issues together
chapter: Issues and the board
words: [link, blocks, blocked by, duplicate, sub-issue, parent, related, mention, named in]
files: [web/src/screens/issue/ties.tsx, web/src/screens/issue/screen.tsx]
gallery: [issue?show=page, issue?show=stuck]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
You can link issues to show what blocks what, mark duplicates, group sub-issues under a parent, or connect related work. Blocking ties automatically add a `flag:blocked` flag until the first issue finishes.

## Steps

1. Open `screen:/issue/:issue`.
2. To create a new sub-issue under this one, press `button:Add a sub-issue`. `screen:/new` opens with the parent, team, and project filled in.
3. To link an existing issue, press `button:Tie it to another issue` (or `button:Add another` under **Other issues**).
4. Pick how they relate: **Blocks**, **Is blocked by**, **Belongs to** (makes this a sub-issue), **Is the same as** (duplicate), or **Has to do with**.
5. Search by issue number or title words, or pick from the recent open issues shown.
6. To remove a tie or parent link, open the three-dots menu beside it and choose `button:Take it away`.

## Good to know

- **Named in** lists the issues that name this one in their text or in a comment, the newest first. That alone ties nothing: open the three-dots menu beside a line and choose `button:Tie it to this issue`. A team can let every naming count as a tie: turn on **Issues that name each other count as tied** in `screen:/team/:team/settings`. Issues from outside never tie themselves that way.
- An issue can belong to only one parent issue; choosing a new **Belongs to** replaces the current parent.
- You can tie the same two issues in more than one way (for example, a sub-issue can also block its parent), though not twice with the same link kind.
- Tying and untying issues can be undone with `key:undo` or from `screen:/issue/:issue/history`.
