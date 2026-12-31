---
title: Save an issue view
chapter: Issues and the board
words: [filters, sorting, grouping, columns, layout]
files: [web/src/screens/yours/saved-views.tsx, web/src/screens/issues/kept-view.ts, crates/core/src/views_saved.rs]
gallery: []
checked: 2026-12-30 36f887d6f6
tried: not yet
---
Save a view to return to the same filters, order, groups, layout, and table columns. The issues in it stay up to date.

## Steps

1. Open a team or project’s issues and choose what to show.
2. Choose `button:Save as a view` beside the filters or in the toolbar. Enter a name and choose an icon.
3. Pick a team or choose `button:All teams`. A project view stays within its project.
4. Choose `button:Save`. Open the view again from the sidebar or the command menu.

## Good to know

Choose `button:Unsaved changes` to update a view or save a new one under another name. To rename a view or move it to Trash, choose `button:Edit saved view`.

An agent can use `non:list` with the --view option and the view’s name to list matching open issues.
