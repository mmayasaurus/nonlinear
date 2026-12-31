---
title: Templates
chapter: Issues and the board
screens: [/team/:team/settings/templates]
does: [write-an-issue]
related: [new-issue, team-settings, trash]
words: [issue template, default, reusable, checklist, done means]
files: [web/src/screens/templates/, web/src/screens/team/planning.tsx, web/src/screens/issue/menu.tsx, web/src/screens/new/]
gallery: [Templates, TemplatesNone]
checked: 2026-12-31 f922f5c5a7
tried: not yet
---
Templates give new issues a starting title, description, requirements and other details you use often.

## Good to know

- In team settings, open **General** → **More options** → **Templates**. Choose **This team** or **All teams**. Choose `button:New template`, give it a name and choose `button:Create template`.
- Fill in the parts you want to reuse, such as **Done means**, priority and labels. To start from an existing issue, open its menu and choose `button:Save as a template…`, then `button:Save template`.
- Under **Default for**, choose **Me**, **My agents** or **Both**. If a template keeps appearing when you don’t want it, choose **Nobody** to use it only on request.
- In `screen:/new`, choose **Use a template** or start with `key:new-template`. Your existing title and description stay in place. Review the requirements before creating the issue.
- To create an issue regularly from a template, [set a schedule](guide:schedules).
- Changing a template leaves existing issues alone. If you moved a template to Trash, [restore it](guide:bring-back) to use it again.
