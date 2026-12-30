---
title: Rename, color, group, join, or trash labels
chapter: Issues and the board
words: [edit label, merge labels, join labels, label group, color, delete label]
files: [web/src/screens/team/live.tsx, web/src/screens/team/labels.tsx, web/src/screens/team/join.tsx, web/src/screens/team/label-groups.ts]
gallery: []
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Keep a team’s `word:label|labels` tidy by renaming them, changing their colors, organizing them into groups, joining duplicate labels without losing labels on issues, or moving unused ones to the trash. To create new labels or apply them to issues, see [Add a label or make a new one](guide:add-or-make-a-label).

## Steps

1. Open `screen:/team/:team/settings/labels` (press the team name at the top left, choose `button:Settings of this team`, then press the **Labels** tab).
2. To rename a label, click its name (or open its three-dots menu and choose `button:Change its name`), edit it, and press Enter.
3. To recolor or regroup a label, open its three-dots menu and pick `button:Change its color` or `button:Move it to a group` (choose **In no group** to take it out of a group).
4. To join one label into another, open the first label’s three-dots menu, choose `button:Join it with another label…`, pick the destination label, review how many issues and projects move over, and press `button:Join them`.
5. To change a label group, toggle **Only one of these on an issue** on its header row, or open the group’s three-dots menu and choose `button:Change its name…`, edit the name, and press `button:Save`.
6. To remove a label, open its three-dots menu, choose `button:Put it in the trash…`, check what wears it, and press `button:Put it in the trash`.

## Good to know

- Joining moves every issue and project from the first label onto the second and puts the unused first label in `screen:/trash`. If the destination group allows only one label per issue, the dialog tells you how many items will lose another label from that group.
- **I want to see it** cannot be renamed, moved into a group, or joined with another label because Nonlinear uses its name to require your own check.
- Renaming, recoloring, moving, joining, and trashing labels can all be undone with `key:undo`. Putting a trashed label back from `screen:/trash` restores it on items that still wore it when trashed (use `key:undo` to undo a join), unless another label now shares its name or a single-label group conflicts.
