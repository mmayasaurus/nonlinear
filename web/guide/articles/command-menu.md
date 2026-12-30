---
title: The command menu
chapter: Shortcuts and search
words: [palette, commands, quick switcher, jump, shortcuts, keyboard]
files: [web/src/screens/command/live.tsx, web/src/screens/command/command-menu.tsx, web/src/screens/command/commands.tsx, web/src/screens/command/about.ts, web/src/screens/command/lately.ts]
gallery: [new]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
The command menu lets you run actions, switch screens, or jump straight to an issue from the keyboard anywhere in Nonlinear. Open it with `key:command` (even while typing in a field) and close it with `key:back`.

## What appears in it

- **Lately:** with nothing typed, up to eight places you opened recently, newest first, without the screen you are on. Press Enter on the first line to return to the last place.
- **Issue actions** let you edit the focused or selected issues, including their start and due dates. You can also end a claim, open history, move or trash issues, copy Markdown or a `word:branch` name, and quote selected text with `button:Quote in a comment`.
- **Switch issue views** lets you choose a [view](guide:issues) for this team or project.
- **Anywhere:** `button:New issue`, adding a team or project, `button:Search everything`, `button:Undo the last change` (showing the exact change it will take back), and `button:Open the guide for this screen`.
- **Go to:** every screen you can jump to directly, including `screen:/history` and `screen:/drafts`, which do not appear in the sidebar.
- **Issues:** start typing to match up to 30 open or recently finished issues by number or title.
- **Not there?:** below the issues while typing, jump to `screen:/search` with your words or start a new issue titled with them.
- **From the guide:** last of all while typing, up to four articles of this guide.

## Navigating safely

- Use the up and down arrow keys (or a mouse or trackpad) to highlight a line, and press Enter (or click) to run it.
- Actions that change something immediately without a second step—such as `button:Undo the last change`, putting on or taking off a flag, ending a claim, or trashing an issue—are never highlighted by typing alone. Move to the line with an arrow key or click it so a stray Enter cannot trigger it by mistake.
- Commands that cannot run right now (for example, while Nonlinear does not answer, or when nothing can be undone) stay visible and say why.

## Seeing all shortcuts

Press `button:All shortcuts` at the bottom of the command menu—or press `key:shortcuts` anywhere outside a text field—to view the full shortcut list. See [How keyboard shortcuts work](guide:shortcuts).
