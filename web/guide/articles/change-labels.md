---
title: Rename, color, group, merge, or remove labels
chapter: Issues and the board
words: [edit label, merge labels, join labels, label group, color, delete label]
files: [web/src/screens/team/live.tsx, web/src/screens/team/labels.tsx, web/src/screens/team/join.tsx, web/src/screens/team/label-groups.ts]
gallery: []
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Organize your team’s `word:label|labels` into groups, change their names or colors, and merge duplicates.

## Steps

1. Open `screen:/team/:team/settings/issue-fields` (press the team name at the top left, choose `button:Team settings`, then **Issue fields**) and find **Labels**.
2. To rename a label, click its name (or open its menu and choose `button:Rename`), edit it, and press Enter.
3. To recolor or regroup a label, open its menu and pick `button:Change color` or `button:Move to group` (choose **Ungrouped** to take it out of a group).
4. To merge two labels, open the first label’s menu and choose `button:Merge labels…`. Pick the label to keep, review the changes, and choose `button:Merge labels`.
5. To change a label group, toggle **Only one of these on an issue** on its header row, or open the group’s three-dots menu and choose `button:Rename…`, edit the name, and press `button:Save`.
6. To remove a label, choose `button:Move to Trash…` from its menu. Check which issues and projects use it, then choose `button:Move to Trash`.

## Good to know

- Merging moves every issue and project from the first label onto the second and puts the unused first label in `screen:/trash`. If the destination group allows only one label per issue, the dialog tells you how many items will lose another label from that group.
- **I want to see it** cannot be renamed, moved into a group, or merged with another label because Nonlinear uses its name to require your own check.
- Use `key:undo` to reverse a change. Restoring a label from `screen:/trash` also restores it on the items that had it when you removed it.
