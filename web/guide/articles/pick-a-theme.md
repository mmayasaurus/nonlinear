---
title: Pick a theme, font, and row height
chapter: Preferences and backups
words: [theme, colors, dark mode, light mode, font, compact, roomy, appearance]
files: [web/src/screens/preferences/live.tsx, web/src/screens/preferences/look.tsx, web/src/screens/preferences/preferences.css, web/src/theme/palettes.ts, web/src/theme/fonts.ts, web/src/theme/look.ts]
gallery: [prefs?show=PreferencesLook]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Customize Nonlinear’s colors, light or dark appearance, font, and issue list density. Every choice takes effect immediately across all open windows.

## Steps

1. Open `screen:/preferences/look` (press **Preferences** in the sidebar, then **Appearance**).
2. Under **Theme**, pick one of the six color palettes: **Fleece**, **Black Sheep**, **Indigo**, **Madder**, **Marigold**, or **Sea Glass**.
3. Under **Light or dark**, choose `button:Light`, `button:Dark`, or `button:Like my Mac`.
4. Under **Font**, open the picker and choose one of the seven fonts (**Atkinson Hyperlegible Next**, **Inter**, **Lexend**, **Nunito**, **Literata**, **Shantell Sans**, or **Your Mac’s own font**).
5. Under **Height of a row**, choose `button:Roomy` or `button:Compact`.

## Good to know

- **What changes with Theme and Light or dark:** the background colors of the sidebar, panels, cards, and inputs, plus text, accent, status, and flag colors—both in light mode and dark mode.
- **What changes with Font:** the interface typeface across every screen and dialog.
- **What changes with Height of a row:** `button:Compact` shrinks issue rows in issue lists so about a third more issues fit on screen at once. Board cards keep their usual layout.
- Appearance choices save automatically in your database and are changed back here rather than with `key:undo`.
