---
title: Change an issue view
chapter: Issues and the board
words: [display, group, sort, order, finished, cards, rows, waiting]
files: [web/src/screens/issues/display.tsx, web/src/screens/issues/view.ts, web/src/screens/issues/kept-view.ts]
gallery: [issues, issues?layout=board]
checked: 2026-12-30 6e01e3f69f
tried: not yet
---
You can choose how issues are grouped and ordered, whether finished work appears, and which details show on each card or row. Each team and each project keeps its own display settings.

## Steps

1. Open `screen:/team/:team/issues` or a project’s issues.
2. Choose [List, Board, Table, Calendar, Timeline, or Map](guide:issues) at the top left.
3. To open the display menu, press `button:Display` at the top right. The options below depend on the view. Map lets you choose how to measure the longest chain.
4. Choose **Group by** (**Status**, **Claimed by**, **Priority**, **Project** on a team view, **Label** or a label group, **Area**, **Parent issue**, or **Nothing**).
5. Choose **Sort by** (**By hand**, **Priority**, **Last changed**, **Newest**, **Oldest**, **Due**, **Title**, or **Longest in status**) and **Finished issues** (**None**, **Last 2 weeks**, or **All**).
6. Turn on or off what shows under **Show on each card** (or **Show on each row**): **Number**, **Priority**, **Claimed by**, **Labels**, **Due**, **Done means**, **Files**, **Comments**, and **Time in status**.
7. To reset grouping, sorting, finished issues, and card fields while keeping your layout and filters, press `button:Reset display`.

## Good to know

- In Table, choose columns under **Display**. Select a column heading to sort, move, resize, or hide the column.
- In Calendar, choose **Week begins on**, **Sort within a day**, and **Project bars**. In Timeline, choose **Sort issues by** and whether to show the count of issues without dates.
- Flags always show on cards and rows and cannot be turned off here.
- Moving cards requires **Board** grouped by **Status**—see [Move a card on the board](guide:move-a-card).
- Two windows can show the same team or project in different ways. The newest choice becomes the starting view for the next window you open.
