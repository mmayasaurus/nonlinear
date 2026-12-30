---
title: Mark a requirement as met
chapter: Issues and the board
words: [checklist, criteria, proof, verify, done means, untick, tick, mark as unmet, requirement]
files: [web/src/screens/issue/means.tsx, web/src/screens/issue/means-changes.ts, crates/core/src/proof.rs]
gallery: [issue?show=page, issue?show=check]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
**Done means** lists the requirements for completing an issue. You can mark a requirement as met with or without proof.

## Steps

1. Open `screen:/issue/:issue` and find **Done means** below the description.
2. Select the empty ring next to a requirement. **What shows that you met this requirement?** opens.
3. Describe what you verified, choose `button:Attach a file`, or paste a picture. Choose `button:Mark as met`.
4. To skip the note and file, choose `button:Mark as met without proof` instead.
5. To add a requirement, choose `button:Add requirement`, enter what must be true, and press Enter.
6. Open the menu next to a requirement to choose `button:Edit requirement`, `button:Move up`, `button:Move down`, `button:Mark as unmet`, or `button:Remove requirement`.

## Good to know

- If you edit a requirement that’s already met, Nonlinear asks whether the proof still applies. Choose `button:Yes, it still counts` or `button:No, show it again`.
- Each requirement can have one file. [Attach other files to the issue](guide:add-proof-file).
- `button:Cancel` keeps your note as a draft on that requirement.
- Use `key:undo` to undo changes to the list. Proof stays in the history. Choose `button:Mark as unmet` to require another check.
