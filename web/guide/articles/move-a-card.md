---
title: Move a card on the board
chapter: Issues and the board
words: [drag, drop, reorder, column, status, claim]
files: [web/src/screens/issues/board.tsx, web/src/screens/issues/carry.ts, web/src/screens/issues/claim-question.tsx, web/src/screens/issues/ends.ts]
gallery: [issues?layout=board]
checked: 2026-12-30 7046526b4
tried: not yet
---
On a board grouped by status, you can drag a card into another column to change its status, or drag it up and down within a column to set its order by hand. A status shows what stage a piece of work is in, such as **To do** or **In progress**.

## Steps

1. Open `screen:/team/:team/issues` (or a project’s issues) and switch to `button:Board`.
2. Make sure `button:Display` has **Group by** set to **Status**.
3. To change an issue’s status, drag its card into another column—or onto a folded column strip like **Done**—and let go.
4. To reorder cards inside one column, set **Sort by** to **By hand** in `button:Display`, then drag a card above or below another card.
5. If an agent holds a `word:claim` on the issue and the new status ends that claim, press `button:Move it, end the claim` to confirm or `button:Leave it` to cancel.

## Good to know

- Moving an issue from **In progress** to **In review** keeps the agent’s claim. Moving it back to **Triage**, **Backlog**, or **To do**, into or out of **Needs a check**, or to a finished status asks before ending the claim. The agent’s notes stay with the issue.
- If several cards are selected, dragging one moves all selected cards to that status together.
- Moving a card can be undone with `key:undo` or from the issue’s history, though an ended claim does not restart.
- When **Group by** is not **Status**, cards cannot be dragged and no grab cursor appears. When **Sort by** is not **By hand**, you can still drag a card into another status column, but not reorder inside its own column.
- To move a card without a mouse or trackpad, see [Move a card with the keyboard](guide:move-a-card-by-keyboard).
