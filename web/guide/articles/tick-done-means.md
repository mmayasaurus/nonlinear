---
title: Tick a line of “Done means”
chapter: Issues and the board
words: [checklist, criteria, proof, verify, done means, untick]
files: [web/src/screens/issue/means.tsx, web/src/screens/issue/means-changes.ts, crates/core/src/proof.rs]
gallery: [issue?show=page, issue?show=check]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
**Done means** is the checklist of what must be true for an issue to count as done. You can tick off any line yourself—with a short note, a file as proof, or without proof—and add, reword, reorder, or untick lines on the issue’s page.

## Steps

1. Open `screen:/issue/:issue` and find **Done means** below the description.
2. To tick off an unfinished line, press the empty ring on its left. **What shows that it works?** opens.
3. To add proof, type what you saw, optionally press `button:Attach a file` (or paste a picture), and press `button:Tick it`.
4. To tick the line without attaching words or a file, press `button:Tick it without proof`.
5. To add a new line, press `button:Add a line`, type what has to be true, and press Enter.
6. To reword, reorder, untick, or remove a line, open the three-dots menu on its right and choose `button:Change its words`, `button:Move it up`, `button:Move it down`, `button:It has to be shown again`, or `button:Take it away`.

## Good to know

- If you reword a line that was already shown to work, Nonlinear asks whether the earlier proof still counts: choose `button:Yes, it still counts` or `button:No, show it again`.
- A **Done means** line takes at most one attached file; attach extra files to the issue itself—see [Add a picture or a file as proof](guide:add-proof-file).
- Closing the tick window with `button:Cancel` keeps any words you typed as a draft on that line.
- Editing, adding, moving, unticking, or removing lines can be undone with `key:undo`; proof attached to a line stays in the history—use `button:It has to be shown again` if it needs to be re-checked.
