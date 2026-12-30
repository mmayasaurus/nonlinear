---
title: Go back to a saved draft
chapter: Issues and the board
words: [drafts, resume, unfinished, unsent, discard, recover]
files: [web/src/screens/new/live-drafts.tsx, web/src/screens/new/drafts-page.tsx, web/src/screens/new/drafts.tsx, web/src/screens/new/thrown-drafts.ts]
gallery: [new]
checked: 2026-12-30 7046526b4
tried: not yet
---
Nonlinear saves unfinished text automatically as a draft in `screen:/new`, comment boxes, and other forms. You can return to any draft from `screen:/drafts`, or switch between new-issue drafts inside `screen:/new`.

## Steps

1. To open `screen:/drafts`, press the drafts button at the top right of `screen:/new` and choose `button:All drafts`—or press `key:command`, type **Drafts**, and press Enter.
2. Find the draft you want in the list. The most recently edited draft stands at the top.
3. To keep writing where you left off, press `button:Go on writing`.
4. If the issue or item it belonged to is gone or in the trash, press `button:Copy it` to copy your words for pasting elsewhere.
5. To switch or discard new-issue drafts inside `screen:/new`, press the drafts count button at the top right (shown as soon as any draft exists, including the one you are writing) under **Kept for later**.
6. To discard a draft, press the trash icon beside it. If you change your mind right away, press `button:Put it back` on the message at the bottom.

## Good to know

- Throwing a draft away removes it once the message at the bottom disappears; it does not go to `screen:/trash`.
- When only other drafts (such as unsent comments or settings) exist while `screen:/new` is empty, the top right shows `button:All drafts` to open `screen:/drafts` directly.
