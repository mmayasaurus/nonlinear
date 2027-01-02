---
title: Add a picture or a file as proof
chapter: Issues and the board
words: [attach, upload, screenshot, video, proof, version, drop, paste]
files: [web/src/screens/files/player.tsx, web/src/screens/files/files.tsx, web/src/screens/files/drop.tsx, web/src/screens/files/file-page.tsx, web/src/screens/files/kinds.ts, web/src/screens/issue/means.tsx]
gallery: [usage?show=Files, usage?show=FilePicture]
checked: 2026-12-30 ed86b6ddee
tried: not yet
---
You can attach screenshots, videos, logs, or other files to an issue—either in its **Files** section or directly on a **Done means** requirement as proof that something works. Files are stored inside Nonlinear and keep every version you add.

## Steps

1. Open `screen:/issue/:issue` (or `screen:/new` while filing an issue).
2. To attach files to the issue itself, press `button:Attach` in **Files**, drag files onto the page, or paste a copied picture.
3. To attach proof to one **Done means** requirement, press its empty ring, press `button:Attach a file` (or paste a picture), optionally type what you saw, and press `button:Mark as met`.
4. To cancel an upload in progress, press `button:Stop` (or `button:Stop all`). If an upload is refused, press `button:Try again`.
5. To add a newer version of a file, drop a file with the same name onto the issue, or open it on `screen:/issue/:issue/file/:file` and press `button:Add a new version`.

## Good to know

- You can play a film or sound up to 200 MB right in a comment or check. For a PDF, press its name to read it and copy text.
- Each file can be up to 500 MB. Folders cannot be attached directly; attach the files inside or compress the folder into a zip file first.
- Pasted pictures get a name with the date and time automatically, so pasting a second one does not overwrite the first as a new version.
- Press `key:undo` to move a new file to `screen:/trash` before anyone uses it or adds another version. To bring back an earlier version, open **Versions** on `screen:/issue/:issue/file/:file`.
