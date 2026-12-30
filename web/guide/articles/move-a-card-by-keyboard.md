---
title: Move a card with the keyboard
chapter: Issues and the board
words: [keyboard, reorder, column, space, arrows, accessible]
files: [web/src/screens/issues/board.tsx, web/src/screens/issues/carry.ts, web/src/keys.ts]
gallery: [issues?layout=board]
checked: 2026-12-30 2d388c0f10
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
- Moving a card with the keyboard can be undone with `key:undo` once it is put down.
