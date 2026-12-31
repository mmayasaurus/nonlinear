---
title: Roadmap
chapter: Issues and the board
screens: [/roadmap]
does: [make-a-project]
related: [project, project-settings, cycles]
words: [initiative, goal, timeline, dates, planning]
keys: []
files: [web/src/screens/initiatives/screen.tsx, web/src/screens/initiatives/roadmap.tsx, crates/core/src/initiatives.rs, crates/core/src/brief_facts.rs, web/src/screens/timeline/timeline.tsx]
gallery: [planning?show=Roadmap]
checked: 2026-12-31 c2a2120e79
tried: not yet
---
The roadmap groups projects into initiatives so you can see how work across teams contributes to a larger goal.

## Good to know

- Open `screen:/roadmap` in the sidebar. Choose `button:New initiative`, enter a name and goal, pick **Projects** and choose `button:Save initiative`.
- Choose a **Parent initiative** to put a smaller goal under a larger one. A project can belong to several initiatives. The parent counts it once.
- In **List**, select a progress count to see the issues behind it. Open a project’s [plan](guide:project-plan) to check its latest update.
- Choose a project’s end date or `button:Set dates…` to set its start and end. Switch to **Timeline** to compare dates. Drag a project’s bar to move it. Use `key:undo` to take the change back.
- If a project isn’t where you expect, look under **Projects without an initiative** or open `screen:/projects`. Moving an initiative to Trash leaves its projects in place. [Restore the initiative](guide:bring-back) to bring the group back.
- Agents can see initiatives and project dates with `non:roadmap`. When you add a project directly to an initiative, agents with access to the team also see the initiative’s goal in issue briefs.
