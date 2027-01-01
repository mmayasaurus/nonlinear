---
title: Filter an issue view
chapter: Issues and the board
words: [narrow, hide, condition, query, status, priority, label, waiting]
files: [web/src/screens/issues/filter.tsx, web/src/screens/issues/choices.tsx, web/src/screens/issues/view.ts]
gallery: [issues]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
Filters narrow `screen:/team/:team/issues`, a project’s issues, or `screen:/mine` to only the issues that match what you care about right now. Each place remembers its own filters.

## Steps

1. To open the filter menu, press `button:Filter` in the top bar.
2. Pick what to filter by: **Flag**, **Status**, **Claimed by**, **Priority**, **Label**, **Due**, **Owner**, **Type**, **Area**, or an available custom field. You can also choose **Cycle** when cycles are available, **Estimate** when a team uses [estimates](guide:estimates), **Milestone** when a project has milestones, and **Project** in views that show multiple projects.
3. To hide matching issues instead of showing them, switch `button:is` to `button:is not` at the top of the submenu.
4. Tick one or more values. The list updates at once and shows a count beside each choice. **In this status for more than … days** asks for a number instead, and helps to find what has been waiting.
5. To combine conditions, add another filter, or press any active filter below the bar to change it.
6. To remove one filter, press the cross on it. To clear every filter at once, press `button:Show all`.

## Good to know

- Within one filter (such as two priorities), an issue matches if it has **either** value. Across different filters (such as Priority and Label), an issue must match **all** of them.
- The counter beside `button:Show all` shows how many issues match out of all issues in that view.
- Filters stay saved for that team, project, or `screen:/mine`, and pressing `button:Reset display` in `button:Display` leaves your filters alone.
