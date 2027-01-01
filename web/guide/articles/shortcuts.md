---
title: How keyboard shortcuts work
chapter: Shortcuts and search
words: [keys, shortcuts, hotkeys, keyboard, navigation, focus, safe keys]
files: [web/src/keys.ts, web/src/screens/shortcuts/shortcuts.tsx, web/src/screens/shortcuts/live.tsx, web/src/screens/shortcuts/use-shortcuts.ts, web/src/screens/shell/own-keys.ts, web/src/screens/shell/list-keys.ts, web/src/parts/seen.ts]
gallery: [new]
checked: 2026-12-30 53a373a180
tried: not yet
---
Every screen in Nonlinear can be navigated from the keyboard. Shortcuts adapt to where your focus is, pause automatically while you type, and guard against accidental hits while agents update your board.

## Seeing the full list

Press `key:shortcuts` anywhere outside a text field—or press `button:All shortcuts` at the bottom of the [command menu](guide:command-menu)—to open **Shortcuts**. The list shows only keys for screens available in your window. At its bottom, `button:Open guide` (`key:guide`) closes the list and opens this guide for the screen behind it.

## How shortcuts are grouped

- **Anywhere:** `key:command` opens the command menu, `key:new` opens `screen:/new`, `key:search` opens `screen:/search`, `key:undo` undoes your last change, `key:shortcuts` shows the shortcut list, `key:guide` toggles this guide, and `key:back` closes what is open, or leaves settings or a page that you opened from another one, such as an issue. On a screen of the sidebar it only closes things.
- **Go to:** type the letter `G` outside a text field, then within 1.5 seconds type the second letter to jump straight to `screen:/waiting` (`key:waiting`), `screen:/inbox` (`key:inbox`), `screen:/mine` (`key:mine`), `screen:/team/:team/issues` (`key:all`), or `screen:/crew/crew` (`key:crew`). `key:back` cancels a waiting `G`.
- **Lists, boards, and issues:** move with `key:up` and `key:down` (if nothing has the focus yet, the first press goes to the line you left last, or else to the first one), open with `key:open`, select with `key:select` or `key:select-all`, look at an issue without opening it with `key:look`, move a card by holding Option and pressing an arrow key, and change an issue with `key:status`, `key:priority`, `key:label`, `key:owner`, or `key:send`.

## Typing, Mac navigation, and safety

- Single-letter shortcuts do nothing while you type in a field; `key:command`, `key:guide`, `key:send`, and `key:back` still work (inside a settings text field, `key:back` cancels your typing instead of leaving settings). Inside a text field, `key:undo` undoes typed text instead of board changes.
- Use Command with `[` or `]` (or mouse back and forward buttons) to move through screen history. Command-click or middle-click a link or issue to open it in a new tab. See [Work in tabs](guide:window-tabs). Backspace never leaves the current screen outside a text field.
- On non-Latin keyboards (such as Russian, Hebrew, or Thai), shortcuts match by physical key position.
- When an agent adds, moves, or removes rows moments before focus lands on a line, Nonlinear pauses action keys for 0.4 seconds so a quick keystroke never changes the wrong issue.
