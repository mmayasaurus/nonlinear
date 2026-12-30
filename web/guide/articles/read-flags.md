---
title: Read the flags on a card or row
chapter: Issues and the board
words: [flags, warning, badges, blocked, stuck, overdue, more]
files: [web/src/screens/issues/row.tsx, web/src/screens/issues/words.tsx, web/src/screens/issue/why.tsx]
gallery: [issues, issue?show=stuck]
checked: 2026-12-30 7046526b4
tried: not yet
---
Flags are short marks on cards and rows that point out why an issue needs attention—such as being stuck, waiting on you, blocked, or overdue. Cards and wide rows show up to two flags at a time, with any others tucked behind a numbered button.

## Steps

1. Look at the colored marks along the bottom of a card or the middle of a row.
2. To see hidden flags and a one-sentence reason for each, press the **+1** or **+2** button beside them.
3. To take off your own mark inside that popup, press `button:Take it off` beside `flag:flagged`.
4. To read the full details—such as why an agent marked the issue stuck—open the issue and check **Why it needs a look** near the top.
5. To clear a stuck flag once the problem is fixed, press `button:It isn’t stuck any more` on the issue’s page.

## Good to know

- In a narrow window, a list row shows one flag and puts the rest behind the **+1** / **+2** button.
- Flags always appear on cards and rows in priority order, starting with `flag:stuck` and `flag:waiting_on_you`.
- You can also put your flag on or take it off for one or several selected issues using `button:More` in the bottom bar or the [command menu](guide:command-menu).
- See [What the flags mean](guide:flags) for every flag and what triggers it.
