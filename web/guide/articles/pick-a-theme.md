---
title: Pick a theme, font, and row height
chapter: Settings and backups
words: [theme, colors, dark mode, light mode, font, compact, roomy, appearance, like my mac, row height]
files: [web/src/screens/preferences/live.tsx, web/src/screens/preferences/look.tsx, web/src/screens/preferences/preferences.css, web/src/theme/palettes.ts, web/src/theme/fonts.ts, web/src/theme/look.ts]
gallery: [prefs?show=PreferencesLook]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Customize Nonlinear’s colors, light or dark appearance, font, and issue list density. Every choice takes effect immediately across all open windows.

## Steps

1. Open `screen:/settings/appearance` (press **Settings** in the sidebar, then **Appearance**).
2. Under **Theme**, pick one of the six color palettes: **Fleece**, **Black Sheep**, **Indigo**, **Madder**, **Marigold**, or **Sea Glass**.
3. Beside **Theme**, choose `button:Light`, `button:Dark`, or `button:Match my Mac`.
4. In **Fonts**, open **Whole app** and choose one of the seven built-in fonts (**Atkinson Hyperlegible Next**, **Inter**, **Lexend**, **Nunito**, **Literata**, **Shantell Sans**, or **System font**).
5. Under **Icons and row height**, beside **Row height**, choose `button:Roomy` or `button:Compact`.

## Good to know

- **What changes with Theme and Light or dark:** the background colors of the sidebar, panels, cards, and inputs, plus text, accent, status, and flag colors—both in light mode and dark mode.
- **Whole app** sets the font across screens and dialogs. Open `button:More options` there to choose a different font for specific parts of the app.
- `button:Compact` fits about a third more issues on screen in lists. Board cards keep their usual layout.
- Appearance choices save automatically in your database and are changed back here rather than with `key:undo`.
