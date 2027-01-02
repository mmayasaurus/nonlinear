---
title: Check a design
chapter: Pages and Docs
related: [canvas]
words: [check a screen, findings, contrast, text cut off, overlap, phone, button size, project colors, ask for a fix, not a problem]
files: [web/src/screens/canvas/, crates/non/src/seeing.rs]
gallery: [canvas?has=screens]
checked: 2027-01-01 730bc16534
tried: not yet
---
Before you ask someone to build a design, check how it fits on different screens. A label that fits on a desktop might get cut off on a phone.

## Steps

1. Open the canvas. Click the number of findings below a screen, or choose `button:Check` from the screen’s menu.
2. Start with findings marked **Check first**. Each finding lists the screen widths affected. Select it to see the problem. If it appears only at another width, Nonlinear opens the comparison at that width.
3. Choose `button:Ask for a fix…` beside a finding, or `button:Ask to fix all…` to send the agent a separate note for each finding.
4. Check the recipient, choose a different agent if needed, then send the notes. When a new version fixes the problem, choose `button:Show notes` to review the change.
5. If the design is intentional, choose `button:Not a problem` instead. The finding stays hidden until the part or its appearance changes. Choose `button:Undo` to bring it back.

## Good to know

- **Not checked yet** means there are no results for this screen. Open the canvas and wait for the screen to load. Nonlinear can’t always measure text contrast, especially over a picture.
- If the project has saved styles, review the suggested colors, fonts and text sizes. Choose `button:Use suggested style` to preview a change on a named part. Choose `button:Undo screen edit` to undo it or `button:Save` to save a new version.
- You can turn a design into issues or send it to a chat even if some findings are unresolved.
