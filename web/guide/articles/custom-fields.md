---
title: Add a custom field
chapter: Issues and the board
words: [columns, choices, checkbox, person, number]
files: [web/src/screens/yours/live-fields.tsx, web/src/screens/table/field-new.tsx, crates/core/src/own_fields.rs]
gallery: []
checked: 2026-12-30 36f887d6f6
tried: not yet
---
Use a custom field for information you want to track on issues, such as a size or review date.

## Steps

1. In **All issues**, choose **Table**. You can also open `button:Custom fields` in team settings.
2. Choose `button:Add a field`. Give it a name and pick the type of value. For a choice field, enter the choices.
3. Choose whether all teams use it and whether agents can fill it in.
4. Choose `button:Add field`. Fill it in on an issue or add its column in the table.

## Good to know

Agents can use `non:fields` to see choices and `non:set` to fill in a field on an issue they can edit. They can’t replace a value you entered. Moving a field to Trash hides its values until you restore it or empty Trash.
