---
title: Work in tabs
chapter: Shortcuts and search
words: [tabs, pin tab, switch tabs, reopen, new window, move tabs]
files: [web/src/screens/tabs/, web/src/screens/shell/shell.tsx, web/src/screens/shell/own-keys.ts, web/src/parts/actions/tabs.tsx, web/src/parts/actions/actions.tsx, web/src/screens/shortcuts/shortcuts.tsx, crates/app/src/menu.rs, crates/server/src/tabs.rs]
gallery: []
checked: 2026-12-31 de45b9f589
tried: not yet
related: [favorites, shortcuts, command-menu]
---
Keep several pages open in one window. Each tab has its own Back and Forward history. When you reopen Nonlinear, your tabs and panes come back where you left them, including the conversations inside Chats.

## Steps

1. Command-click a link or choose `button:Open in new tab` from its menu. You can also click the plus (`button:New tab`) at the end of the row, then choose a page in the sidebar.
2. To keep a page handy, right-click its tab and choose `button:Pin tab`. Its icon stays on the left. Following a link opens another tab. Choose `button:Unpin tab` to put it back with the other tabs.
3. Drag a tab along the row. With the keyboard, focus the tab, hold Option and press the left or right arrow. Pinned tabs move among other pinned tabs.
4. To switch tabs on the Mac, hold Command and press a number from 1 to 8. Keep Command down and press 9 for the last tab. To cycle through tabs, hold Control and press Tab. Hold Shift as well to go backward.
5. To open the same page in a separate window, right-click its tab and choose `button:Open in new window`. The original tab stays open.
6. Click the × on a tab or choose `button:Close tab` from its menu. Closing the last tab closes the window. To bring a tab back, right-click another tab in that window and choose `button:Reopen closed tab`.

## Good to know

- Choose `button:Open beside` to see two pages at once. Drag the line between them to change their widths. If the window gets too small, panes go back into the tab row until there’s room again.
- `button:Pin to sidebar` adds a [link under Pinned](guide:favorites). It stays there even if you close the tab.
- `button:Close other tabs` leaves pinned tabs open.
- In a browser, use the backquote key instead of Tab to cycle through tabs. Press `key:shortcuts` to see the shortcuts in your window.
