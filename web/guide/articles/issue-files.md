---
title: A file of an issue
chapter: Issues and the board
screens: [/issue/:issue/file/:file]
does: [add-proof-file]
related: [proof, issue, trash]
words: [attachment, image, video, versions, download, finder]
files: [web/src/screens/files/live-file.tsx, web/src/screens/files/file-page.tsx, web/src/screens/files/kinds.ts]
gallery: [usage?show=FilePicture, usage?show=FileText, usage?show=FileFilm]
checked: 2026-12-30 2d388c0f10
tried: not yet
---
This screen shows one file attached to an issue, along with all of its versions and any **Done means** lines it proves. Open it by pressing any file card or proof link on `screen:/issue/:issue`.

## Good to know

- Pictures can switch between `button:Fit` and `button:Real size`. Videos and audio up to 200 MB play inside the window, and text files show their first 1 MB.
- Web pages and SVG pictures (drawings stored as text) are shown as plain text so nothing inside them can run.
- `button:Save as…` saves a copy where you choose. `button:Open` (when supported) and `button:Show in Finder` open a copy; to keep edits you make, press `button:Add a new version`.
- To remove the file, open the three-dots menu at the top right and choose `button:Put it in the trash`. Visiting a trashed file’s address offers `button:Put it back` to restore all of its versions.
