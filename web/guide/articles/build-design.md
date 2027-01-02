---
title: Build a design
chapter: Pages and Docs
related: [canvas, check-design, canvases]
words: [build this, picked design, turn into issues, done means, add to existing issue, not yet, send back, stop waiting, remind an agent, compare with the design]
files: [web/src/screens/canvas/, web/src/parts/notes/, crates/core/src/canvas/filed.rs, crates/core/src/canvas/waits.rs]
gallery: [canvas?has=screens]
checked: 2027-01-01 dd2884401e
tried: not yet
---
Once you’ve picked a design, turn it into an issue with everything needed to build it. The issue and the canvas link to each other.

## Steps

1. Below a screen, choose `button:Pick this design…`. Enter a reason if you like, then choose **Pick design**.
2. Choose `button:Build this…`. Review the title, description and available attachments. These can include the screen’s HTML, a picture and the project’s colors and fonts.
3. Choose a project and who does it. With **Whoever is free**, any agent on the team can claim the issue. Work starts when an agent claims it.
4. Under **Done means**, select the notes to include as requirements. Notes from agents are unchecked by default. If you select one, the requirement says who wrote it.
5. Choose `button:Create issue`. You can undo this until someone claims or changes the issue.

## Good to know

- The issue gets the version you picked, even if the screen has changed since. **Build this…** tells you when that’s the case. Later, the issue shows both version numbers.
- If you pick something else while the window is open, nothing is created. Close it and try again.
- The agent who builds it sees only the notes you selected, unless the canvas belongs to that issue.
- If a design has two issues because you restored one from Trash, only one counts. The other says which.
- If Nonlinear finds a similar issue, choose `button:Add to existing issue`. Nonlinear links the design and adds the description and selected requirements as a comment. It doesn’t attach the files or change the issue’s requirements. You can undo this until someone edits or answers the comment.
- To create a separate issue for each note, choose `button:Turn into issues…`. Set the project, status and who does it for each issue.
- When an agent says a note is done and it isn’t, choose `button:Not yet`, write what’s missing and choose `button:Send back`. If nobody would be notified, choose an agent there.
- An empty screen shows which agent you asked. Choose `button:Details` to remind them, ask another agent, copy the request or stop waiting. After a day, any agent can make the screen. Then choose **Show options**.
- When an agent attaches a picture as proof of a requirement, choose `button:Compare` on the issue to see it beside the design.
