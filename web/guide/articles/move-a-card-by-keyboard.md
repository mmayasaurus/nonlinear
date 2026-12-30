---
title: Move a card with the keyboard
chapter: Issues and the board
words: [keyboard, reorder, column, space, arrows, accessible]
files: [web/src/screens/issues/board.tsx, web/src/screens/issues/carry.ts, web/src/keys.ts]
gallery: [issues?layout=board]
checked: 2026-12-30 7046526b4
tried: not yet
---
You can pick up any card on a status board and move it across columns or within a column using only the keyboard. Nothing is saved until you put the card down.

## Steps

1. Open `screen:/team/:team/issues` (or a project’s issues) in `button:Board` view, grouped by **Status**.
2. Move focus to the card you want using the arrow keys (or `key:up` and `key:down` inside a column).
3. To pick the card up, press `key:pick-up`.
4. To move between columns, press `key:move-left` and `key:move-right`. When **Sort by** is **By hand**, press `key:move-up` and `key:move-down` to change its spot in the column.
5. To put the card down, press `key:pick-up` or Enter. To cancel and return it, press `key:back`.
6. If the move would end an agent’s `word:claim`, press `button:Move it, end the claim` to confirm or `button:Leave it` to cancel.

## Good to know

- Folded columns (such as **Done**) open by themselves while you carry a card across them with the keyboard.
- Pressing Tab or clicking anywhere while carrying a card cancels the move and returns the card to its starting place.
- Pressing `key:pick-up` on a board grouped another way—or pressing `key:move-up` or `key:move-down` when **Sort by** is not **By hand**—shows a short message at the bottom explaining which setting to change.
- Moving a card with the keyboard can be undone with `key:undo` once it is put down.
