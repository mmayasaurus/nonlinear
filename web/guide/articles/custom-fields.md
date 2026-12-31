---
title: Custom fields
chapter: Issues and the board
screens: [/team/:team/settings/fields]
related: [issues, filter-issues, automations]
words: [columns, choices, checkbox, person, number]
files: [web/src/screens/yours/live-fields.tsx, web/src/screens/yours/team-fields.tsx, web/src/screens/table/field-new.tsx]
gallery: [yours?show=fields, table]
checked: 2026-12-31 f922f5c5a7
tried: not yet
---
Custom fields let you track details on issues, such as a review date or a choice from a list.

## Good to know

- Open **Custom fields** in team settings and choose `button:Add a field`. Enter a **Field name** and pick a **Field type**.
- For **One choice** or **Several choices**, enter the choices in order of preference. Choose `button:Add choice` for another.
- Turn on **Use in all teams** to share the field. **Allow agents to set this field** lets agents fill it in. They can’t replace a value you chose.
- Choose `button:Add field`. Fill it in on an issue or in **Table**. Back in **Custom fields**, select the issue count to see where the field is used.
- To correct a name, open the field’s menu and choose `button:Rename field`. If you chose the wrong type, add a new field. An existing field keeps its type.
