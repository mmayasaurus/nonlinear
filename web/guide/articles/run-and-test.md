---
title: Run an app or its tests
chapter: Working with agents
related: [code-tab, edit-code, stop-everything]
words: [run and test, app, command, go to the first error, output, restart]
files: [web/src/screens/code/screen.tsx, web/src/screens/code/runs.tsx, web/src/screens/code/writing.tsx, crates/app/src/desk.rs, crates/server/src/code/runs.rs, crates/server/src/code/commands.rs, crates/server/src/runner.rs]
gallery: [code?show=runs, code?show=runs&send=1]
checked: 2027-01-02 8f53095ee9
tried: not yet
---
You can run the app or its tests in the same copy of the code an agent is working on. This is available only in the trial app.

## Steps

1. Open the issue’s **Code** tab. Choose a linked Git worktree, a separate copy of the code. Click `button:App` or `button:Tests`.
2. The first time, choose `button:Set app command…` or `button:Set test command…`. Nonlinear looks for suggestions in project files such as `package.json` and `Cargo.toml`. On your Mac, edit the suggestion or enter your own command.
3. Check the command, folder and any changes to scripts before you agree. The program can do anything you can on this Mac. Choose `button:Run` or `button:Run tests` on your Mac.
4. Read the output below the files. **Passed** means the test command succeeded. **Finished** means the app exited normally. If a test fails, look for the first error. There’s no automatic jump to the error. If it gives a file and line number, open `button:Find files`, choose the file and use `button:Go to line` in the [editor](guide:edit-code).
5. To ask the agent for help, choose `button:Send output to issue…`. Check who claimed the issue and edit the comment. Look for passwords or keys in the preview. `button:Send` attaches the command and up to the last 200 lines as a file. Anyone who can read the issue can read it.
6. Choose `button:Stop` if the command is still running. Choose `button:Change command…` to edit it or `button:Run again…` to repeat it. Your Mac asks each time.

## Good to know

The app and tests have separate commands. All work folders for the same repository share them on this Mac. They survive a restart. After restoring a backup, enter them again.

Closing the panel leaves the command running. Closing Nonlinear’s last window or quitting stops it. After a restart, the output is gone. The comment and file you sent stay on the issue.
