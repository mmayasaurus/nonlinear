---
title: Find anything
chapter: Shortcuts and search
words: [search, lookup, filter, issues, comments, files, brain]
files: [web/src/screens/find/live.tsx, web/src/screens/find/search.tsx, web/src/screens/find/hits.ts, web/src/screens/issues/view-search.tsx]
gallery: [new, issues]
checked: 2026-12-30 53a373a180
tried: not yet
---
Use `screen:/search` to look across all teams—issues, comments, attached file names, and shared brain entries—or search inside a single board or list without leaving it.

## Steps

1. To open `screen:/search`, press `key:search` or the magnifying glass beside the team name.
2. Type a word, phrase, or issue number. Matches appear as you pause typing.
3. To narrow the results, press `button:Everything`, `button:Issues`, `button:Comments`, `button:Files`, or `button:Shared brain` under the search box.
4. To open a match, click it—or move to it with the arrow keys and press Enter. A shared brain entry that belongs to no project has no page, so it shows all of its text right there. Press Enter again to fold it.
5. To file what you searched for when nothing matches, press `button:New issue called`.
6. To search only inside `screen:/team/:team/issues` or a project’s issues, press `button:Search in this view` (the magnifying glass in the toolbar). Type to narrow titles and numbers, then press Enter or the down arrow to jump to the first match.

## Good to know

- On a board or list, `button:Search in this view` tells you below the bar if matches sit inside folded columns (pressing Enter opens the first one), and offers `button:Search everything` to continue in `screen:/search`.
- For quick jumps to open or recent issues by title or number, you can also type inside the [command menu](guide:command-menu) (`key:command`).
- See `screen:/search` for result limits and what search skips.
