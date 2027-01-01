---
title: The command menu
chapter: Shortcuts and search
words: [palette, commands, quick switcher, jump, shortcuts, keyboard]
files: [web/src/screens/command/live.tsx, web/src/screens/command/command-menu.tsx, web/src/screens/command/commands.tsx, web/src/screens/command/about.ts, web/src/screens/command/lately.ts]
gallery: [new]
checked: 2026-12-30 2bca44ef07
tried: not yet
---
Use the command menu to find issues, open pages, or run actions. Press `key:command` or click **Command menu**. Press `key:back` to close it.

Actions for the item you’re working with appear first. To see only those actions, right-click, click **…**, or press Shift-F10. On your phone, press and hold the row.

## What appears in it

- **Recent** shows up to eight places you opened, newest first. It excludes the current page. Press Enter to open the highlighted page.
- **Issue actions** apply to the open, focused, or selected issues. You can preview an issue, change fields (including its start and due dates), flag it, end a claim, view history, move it to another team, copy Markdown or a `word:branch` name, or move it to Trash. Select text in a description or comment to use `button:Quote in a comment`.
- **Switch view** opens another [view](guide:issues) of this team or project.
- **Anywhere:** `button:New issue`, adding a team or project, `button:Search everything`, `button:Undo last change` (showing the exact change it will take back), and `button:Open guide for this screen`.
- **Go to:** every screen you can jump to directly, including `screen:/history` and `screen:/drafts`, which do not appear in the sidebar.
- **Issues:** start typing to match up to 30 open or recently finished issues by number or title.
- **Not there?:** below the issues while typing, jump to `screen:/search` with your words or start a new issue titled with them.
- **From the guide:** last of all while typing, up to four articles of this guide.

## Navigating safely

- Use the up and down arrow keys (or a mouse or trackpad) to highlight a line, and press Enter (or click) to run it.
- Actions that change something immediately without a second step—such as `button:Undo last change`, putting on or taking off a flag, ending a claim, or trashing an issue—are never highlighted by typing alone. Move to the line with an arrow key or click it so a stray Enter cannot trigger it by mistake.
- Commands that cannot run right now (for example, while Nonlinear does not answer, or when nothing can be undone) stay visible and say why.

## Seeing all shortcuts

Press `button:All shortcuts` at the bottom of the command menu—or press `key:shortcuts` anywhere outside a text field—to view the full shortcut list. See [How keyboard shortcuts work](guide:shortcuts).
