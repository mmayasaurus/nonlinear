---
title: Move a card with the keyboard
chapter: Issues and the board
words: [keyboard, reorder, column, option, arrows, accessible]
files: [web/src/screens/issues/board.tsx, web/src/screens/issues/carry.ts, web/src/keys.ts]
gallery: [issues?layout=board]
checked: 2026-12-30 7cdcd0371
tried: not yet
---
You can move any card on a board that is grouped by status with the keyboard alone, to another column or to another place in its own. The card goes along for as long as you hold Option, and nothing is saved until you let go.

## Steps

1. Open `screen:/team/:team/issues` (or a project’s issues) in `button:Board` view, grouped by **Status**.
2. Go to the card with the arrow keys, or with `key:up` and `key:down` inside a column.
3. Hold Option and press the left or right arrow (`key:move-left`, `key:move-right`) until the card is in the column where you want it.
4. To change its place in the column, press `key:move-up` or `key:move-down`. That works while **Sort by** is **By hand**.
5. Let go of Option to put the card down. To put it back where it was, press `key:back` before you let go.
6. If the move would end an agent’s `word:claim`, press `button:Move it, end the claim` to confirm or `button:Leave it` to cancel.

## Good to know

- Folded columns, such as **Done**, open by themselves while you carry a card across them. A column that you only pass changes nothing.
- If you click somewhere else while you hold a card, it stays where you see it. If a window opens over the board, the card goes back to where it was.
- If a card can’t go there, a short message at the bottom says which setting to change: the board is grouped another way, or **Sort by** is not **By hand**.
- After you put a card down, `key:undo` takes the move back.
- With several cards selected, all of them go to the new status together.
