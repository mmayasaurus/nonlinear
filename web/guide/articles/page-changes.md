---
title: Changes on a page
chapter: Pages and Docs
screens: [/project/:project/pages]
related: [pages, inbox, docs]
words: [suggestions, suggesting, suggest a change, accept, decline, unread changes, what changed, mark as read, next change, past suggestions]
files: [web/src/screens/docs/suggestions.tsx, web/src/screens/docs/suggesting.tsx, web/src/screens/docs/change-strip.tsx, web/src/screens/docs/since.ts, web/src/screens/docs/in-front.ts]
gallery: [docs]
checked: 2027-01-01 91c8475a75
tried: not yet
---
See what others changed on a [page](guide:pages) since you last read it, and decide on what they suggest.

## Good to know

- When somebody else has changed a page, the changes are marked when you open it, with who made them. Your own changes are never marked. `button:Next change` goes from one to the next.
- A change counts as read once it has been in view for a moment. The marks stay while you’re on the page and are gone the next time. `button:Mark as read` ends them at once.
- `button:Undo` takes the marked changes back and keeps everything else. If an agent removed something you wrote, `button:Restore` puts it back.
- With **Can suggest** under `button:Share…`, what an agent writes waits beside the page. Choose `button:Accept`, `button:Edit` or `button:Decline` there, or in the [Inbox](guide:inbox) under **Suggested**.
- If the passage has changed since, both texts show and you edit the suggestion first. Use `button:Undo` under **Past suggestions** to take an answer back.
- Under **Share…**, tick the agents that can decide on suggestions for this page. An agent never decides on its own.
- To suggest a change yourself, choose **Suggesting** above the text. What you write stays a draft and never goes into the page by itself. `button:Suggest…` shows your changes, asks why and puts them beside the page.
