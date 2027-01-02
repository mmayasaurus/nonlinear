---
title: Triage
chapter: Issues and the board
screens: [/triage]
does: [change-a-team]
related: [team-settings, new-issue, issue-history]
words: [review, intake, accept, decline, duplicate, snooze, finding]
keys: [triage]
files: [web/src/screens/triage/live.tsx, web/src/screens/triage/answers.tsx, web/src/screens/team/planning.tsx, crates/core/src/triage.rs]
gallery: [Triage, TriageOutside, TriagePutAway, TriageTeams]
checked: 2026-12-30 f2bbcffc2
tried: not yet
---
Use Triage to review new work before an agent can start it. In `screen:/team/:team/settings/planning`, turn on **Use Triage**. Open `screen:/triage` in the sidebar to see what’s waiting across your teams.

## Good to know

- Outside reports wait here. By default, so do findings from agents, unless the agent files a sub-issue of work it has claimed on that team. You can also set an issue’s status to **Triage** yourself.
- Choose **To do** or **Backlog** and press `key:take` to accept. Press `key:decline` to close the issue with a reason, or `key:duplicate` to link it to the original. The original and the duplicate keep their own comments and files.
- In **Team settings > Planning**, choose **Required fields for To do** to specify what an issue needs before it can move there. If anything is missing, **Accept** asks you to fill it in. You can still move the issue to **Backlog**.
- When at least three of five similar issues share a label, project, priority, or owner, review the suggestion. Choose **Use it** to apply it, **Change it** to choose another value first, or **Leave it** to dismiss it.
- Press `key:put-away` to **Snooze** an issue until a time you choose or the next update. `button:Ask a question` posts a comment and snoozes the issue until the next update. Issues in **Snoozed** stay at the bottom of Triage and don’t count toward the sidebar number.
- Use `button:Undo` to take back a decision, including the reason or question you added.
- You can let one or more agents review other agents’ findings. Each issue goes to one reviewer, and Triage shows who that is. If that agent isn’t on shift, another reviewer can take it. Only you can approve outside reports. Agents can see the list with `non:triage`.
- Turning off Triage leaves existing issues where they are. Review them when you’re ready.
