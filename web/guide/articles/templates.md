---
title: Templates
chapter: Issues and the board
screens: [/team/:team/settings/templates]
does: [write-an-issue]
related: [new-issue, team-settings, trash]
words: [issue template, default, reusable, checklist, done means]
files: [web/src/screens/templates/templates.tsx, web/src/screens/templates/live.tsx, web/src/screens/new/draft.ts, crates/core/src/templates.rs]
gallery: [Templates, TemplatesNone]
checked: 2026-12-30 f2bbcffc2
tried: not yet
---
Use a template to start new issues with a title, description, **Done means** checklist, type, priority, labels, project, and owner. In team settings, go to **General** → **More options** and open `screen:/team/:team/settings/templates`. Choose **This team** or **All teams**, then press `button:New template`.

## Good to know

- You can also open an issue’s menu and choose `button:Save as a template`.
- Under **Default for**, choose **Me**, **My agents**, or **Both**. Choose **Nobody** to use the template only when you select it. A team’s own default takes precedence over a shared default. Opening and closing a new issue leaves no draft if you haven’t changed anything.
- Press `key:new-template` or choose `button:Use a template` in `screen:/new`. Your existing title and description stay in place. Review the checklist and fill in the blanks in single brackets.
- Use double brackets around a page name, like [[Delivery notes]], in the description. The link follows page renames once you file the issue. Update the template yourself if the page name changes.
- Agents can list templates with `non:templates` and choose one with `non:create` and the `--template` option. An agent’s own title and description take precedence. The two checklists are combined.
- Changing a template or moving it to Trash leaves existing issues alone. You can restore a template from `screen:/trash`.
