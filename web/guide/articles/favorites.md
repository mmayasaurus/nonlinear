---
title: Pin to sidebar
chapter: Issues and the board
words: [pin, sidebar, folders, sections, hide, shortcuts]
files: [web/src/screens/yours/own-sidebar.tsx, web/src/screens/yours/live-favorites.tsx, web/src/screens/yours/favorites-list.tsx, crates/core/src/favorites.rs]
gallery: [yours?show=favorites]
checked: 2026-12-31 c2a2120e79
tried: not yet
---
Keep the places you use most together in the sidebar.

## Steps

1. Open an issue, page, project or [saved view](guide:saved-views). Choose **Pin to sidebar** at the top of the page or in its menu.
2. Open the menu of a sidebar entry with a right-click, the three dots or Shift-F10. Choose **New section**, give it a name and choose **Add section**.
3. Drag a link into the section or choose **Move to section**. To change the order of links or sections, drag them or choose **Move up** or **Move down**.
4. Choose **Hide from sidebar** to hide a place. You can still open it with `key:command`. Choose **Hidden places** in another entry’s menu to bring it back.

## Good to know

When you choose **Remove section**, what happens depends on the section.

- A section you made disappears. Its places go back where they usually stand. Its other links move to **Pinned** in the same order.
- Removing **Pinned** unpins its loose links.
- Removing **Saved views** or **Projects** hides that section. Choose **Hidden places** to bring it back. You can still open the list of all projects.

**Reset sidebar** restores the usual order and shows hidden places again. It keeps your sections, their names and your pins. Use `key:undo` to undo a change.

Drag the sidebar’s right edge to the left for icons only. Double-click the edge for the usual width. When the sidebar is hidden, point at the left edge of the window to see it.

If a pinned link says the page is unavailable, check `screen:/trash`. You can [restore an item](guide:bring-back) while it’s there.
