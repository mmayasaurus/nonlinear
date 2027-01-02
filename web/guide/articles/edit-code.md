---
title: Edit a file in an issue’s work folder
chapter: Working with agents
related: [code-tab, run-and-test, worktrees]
words: [edit code, drafts, earlier versions, go to line, find files, conflicts, save]
files: [web/src/screens/code/code.tsx, web/src/screens/code/screen.tsx, web/src/screens/code/Find.tsx, web/src/screens/code/writing.tsx, web/tests/code.spec.ts]
gallery: [code?show=writes]
checked: 2027-01-02 8f53095ee9
tried: not yet
---
You can edit the same file as the agent working on an issue. Saving changes the file in that work folder.

## Steps

1. Open the issue’s **Code** tab. Choose the linked worktree you want to edit. The main copy is read-only.
2. Select a changed text file and click `button:Edit`. For a file that hasn’t changed, choose `button:Find files`, select **Everywhere** and search for the name or a line of code. Choose a result.
3. Use `button:Find` to search inside the file or `button:Go to line` if you know the line number. Edit the text. Until you save, your edits are a draft.
4. Click `button:Save`. If someone changed other lines, Nonlinear brings the edits together. If you both changed the same lines, compare them. Choose `button:Take mine` or `button:Take both` as appropriate. Read the result and save again.

## Good to know

- To check a previous save, choose `button:Earlier versions`. Compare `button:Before save` with `button:After save`. Choose `button:Back to writing` to return.
- If the file disappears, use `button:Copy draft` to keep your edits elsewhere.
