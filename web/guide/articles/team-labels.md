---
title: "Team settings: Labels"
chapter: Issues and the board
screens: [/team/:team/settings/labels]
does: [add-or-make-a-label, change-labels]
related: [team-settings, team-proof, issues]
words: [tags, categories, label groups, merge labels, join labels, colors]
files: [web/src/screens/team/live.tsx, web/src/screens/team/labels.tsx, web/src/screens/team/join.tsx, web/src/screens/team/label-groups.ts]
gallery: []
checked: 2026-12-30 2bca44ef07
tried: not yet
---
This screen manages all labels and label groups available in a team, including shared labels marked **For every team**. A label is a short colored tag you put on issues or projects to group and filter them.

## Good to know

- Each label row shows how many issues currently wear it and has a three-dots menu to rename it, change its color, move it to another group, join it into another label, or put it in `screen:/trash`.
- A label group can turn on **Only one of these on an issue** so picking a second label from that group replaces the first.
- **I want to see it** is reserved for requiring your own review before an issue is done; it cannot be renamed, moved into a group, or joined with another label.
- If a label you were editing disappears in another window, your unsaved words appear at the top of the screen so nothing is lost.
