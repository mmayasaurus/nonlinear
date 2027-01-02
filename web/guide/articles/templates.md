---
title: Templates
chapter: Issues and the board
screens: [/team/:team/settings/templates]
does: [write-an-issue]
related: [new-issue, team-settings, trash]
words: [issue template, default, reusable, checklist, done means]
files: [web/src/screens/templates/, web/src/screens/team/planning.tsx, web/src/screens/issue/menu.tsx, web/src/screens/new/, crates/core/src/templates.rs, web/src/screens/docs/about-page.tsx]
gallery: [Templates, TemplatesNone]
checked: 2026-12-31 c2a2120e79
tried: not yet
---
Templates give new issues a starting title, description, requirements and other details you use often.

## Good to know

- In team settings, open **General** → **More options** → **Templates**. Choose **This team** or **All teams**. Choose `button:New template`, give it a name and choose `button:Create template`.
- Fill in the parts you want to reuse, such as **Done means**, priority and labels. To start from an existing issue, open its three-dot menu and choose `button:Save as a template…`, then `button:Save template`.
- Under **Default for**, choose **Me**, **My agents** or **Both**. If another template is the default, choose **Replace** to switch. Undo restores the previous default settings for all affected templates. A team’s own default takes priority over a shared one. Choose **Nobody** to use the template only on request. Opening and closing a new issue with a default leaves no draft if you change nothing.
- In `screen:/new`, choose **Use a template** or start with `key:new-template`. Your existing title and description stay in place. Review the checklist and fill in the blanks in single brackets.
- To link a page in the description, put its name in double brackets, like `[[Delivery notes]]`. After you file the issue, its link follows page renames. Update the name in the template yourself.
- Agents can list templates with `non:templates` and choose one with `non:create` and `--template`. Their own title and description take priority. Nonlinear combines both checklists.
- To create an issue regularly from a template, [set a schedule](guide:schedules).
- Changing a template or moving it to Trash leaves existing issues alone. You can [restore the template](guide:bring-back) to use it again.
