---
title: Canvas
chapter: Pages and Docs
screens: [/canvas/:canvas]
does: [check-design, build-design]
related: [canvases, pages, chats]
words: [design, sketch, mockup, screen, note, drawing, touch up, send, export, PNG, SVG, duplicate a part, delete a part, move note, send text only, add a note to these marks, custom size, request a change for all, undo screen edit, redo screen edit, show original, show changes, resume edits]
files: [web/src/screens/canvas/, web/src/screens/canvas/picture/editor.tsx]
gallery: [canvas]
tip: { rule: canvas, says: "You can design this together on a canvas.", action: canvas }
checked: 2027-01-01 730bc16534
tried: not yet
---
Sketch, compare screens and leave feedback on a canvas.

## Good to know

- In a project or issue, open **Canvases**. Choose an existing canvas. To create one, choose `button:New canvas`, enter a title and choose `button:Create canvas`.
- Choose `button:Start drawing` to draw by hand or use **Shapes**. To ask for alternatives, choose **Add a screen** → `button:Ask agents for a screen…` and describe the screen you want.
- Choose **More** → `button:Colors and fonts…`, then **Import CSS…** for a style sheet or **More** for picture colors, a logo or DESIGN.md. Review anything skipped or changed and choose which conflicting values to keep. Choose **Use these styles**, then **Save**.
- Select a named part to change its spacing, text size or border. Choose `button:More` for colors. To select several parts on the same screen, Shift-click each one. In **Things**, press Shift-Space on each part, then Enter.
- Double-click a label or choose `button:Edit text…`. Paste as plain text. Press Enter to keep changes or Escape to cancel.
- Switch between `button:Show original` and `button:Show changes`. Before you choose `button:Save`, you can undo or redo individual edits. In **Changes**, you can undo or redo whole versions. If edits conflict, Nonlinear keeps both versions under `button:Compare versions…` in the screen’s menu.
- To continue an unfinished edit, reopen the canvas and choose `button:Resume edits…`, then choose a draft.
- Choose **Write a note**, then **A part of a screen**. Click the part, write your feedback and choose `button:Add note`. If you can’t select a part, try **An area** and drag around it.
- Click the number of findings below a screen to [check a design](guide:check-design). Keep a Nonlinear window open so agents can check their designs too. Agents can see what you select on the canvas, even when you’re chatting with them in another app.
- Drop a picture on the canvas, select it and choose `button:Touch up…`. Crop, paint or choose `button:Remove background`. Choose `button:Save as a copy` to keep both pictures.
- Open **More** → `button:Send to…`. Choose what to send and where. For an issue, **Current drawing** sends a copy and **Linked** shows the latest drawing. For a page or room, choose **Whole canvas**. Choose `button:Send`.
- To keep a file, choose **More** → `button:Save as…`. Pick a format and choose `button:Save…`. Choose a single HTML screen if you want the HTML option.
