# Linear's features, and where each lands in Nonlinear

Listed 2026-12-24 from Linear's documentation menu, price list and changelog, and its integrations directory. Checked again on 2026-12-26 and 27: the changelog from April 2025 to 2026-12-17, 76 of the 103 documentation pages, and the add-ons on GitHub. Once more on 2026-12-29: nothing newer than 2026-12-17 was in the changelog. Many entries still come from a page's title or from a summary of it, so details may be missing. For that reason, **read Linear's page for a feature before building it.**

Stage numbers match the design document. "1b" means the second part of stage 1. **"Not planned yet"** means that no plan has a task for it. Since 2026-12-29 no line says so: [9h](superpowers/plans/2026-12-29-stage-9h-the-rest-of-linear.md) has a task for everything that was left.

When a feature is finished, change its stage to **done** and link the pull request. Before starting stage 9, check Linear's changelog since 2026-12-17 and add what's new.

We copy what features do, in our own words, look and code. We never copy Linear's text, artwork or logo.

## Issues

| Feature | Stage |
|---|---|
| Create and edit issues, issue properties | **done** ([#116](https://github.com/mmayasaurus/nonlinear/pull/116), [#117](https://github.com/mmayasaurus/nonlinear/pull/117)) |
| Sub-issues, relations (blocks, related, duplicate) | **done** ([#116](https://github.com/mmayasaurus/nonlinear/pull/116)) |
| Assign people; hand to agents | **done** ([#5](https://github.com/mmayasaurus/nonlinear/pull/5), [#6](https://github.com/mmayasaurus/nonlinear/pull/6), [#116](https://github.com/mmayasaurus/nonlinear/pull/116)). Several owners allowed. Linear has one responsible person and, beside that, one agent |
| Labels and label groups, with one or several labels of a group on an issue | **done** ([#116](https://github.com/mmayasaurus/nonlinear/pull/116)) |
| Labels with a description that people and agents read; retired labels that stay on old issues | 9h, Task 2 |
| Priority, due dates | **done** ([#116](https://github.com/mmayasaurus/nonlinear/pull/116)) |
| Comments and reactions | Comments **done** ([#116](https://github.com/mmayasaurus/nonlinear/pull/116)), reactions 4 |
| Archive and delete | **done** ([#44](https://github.com/mmayasaurus/nonlinear/pull/44), [#111](https://github.com/mmayasaurus/nonlinear/pull/111)), as a trash |
| Estimates | 9a |
| Issue templates, form templates, recurring issues | 9a |
| Drafts | **done** ([#117](https://github.com/mmayasaurus/nonlinear/pull/117)) |
| Copy issue as Markdown | **done** ([#116](https://github.com/mmayasaurus/nonlinear/pull/116)) |
| Response-time targets (SLAs) | 9b |
| History of every change | **done** ([#3](https://github.com/mmayasaurus/nonlinear/pull/3), [#111](https://github.com/mmayasaurus/nonlinear/pull/111)) |
| Earlier versions of a description, to look at and take back | **done** ([#214](https://github.com/mmayasaurus/nonlinear/pull/214)), change by change in the history |
| Time in each status: sort by it, filter by it, "in review for more than 7 days" | 9h, Task 8 |
| Reminders on an issue, a document or a project. It stays in sight, while snooze hides it | 9h, Task 12 |
| Comment threads that can be settled | 5 |
| Comments on a piece of the description | 9h, Task 18. Quoting some words in a comment: 9h, Task 9 |
| An issue made out of a comment | 5 |
| An issue that is named in a text becomes "related" by itself | **done**. It stands under "Named in". Each team chooses whether it counts as related |
| Many issues from one pasted list | 9h, Task 3. Out of pasted notes: 6a |
| An issue with sub-issues becomes a project | 9h, Task 27 |
| Quiet issues close by themselves; a parent closes with its last sub-issue, or the other way round | Two recipes in 9b, off at first: once a month a list of quiet ones (Task 5), and a parent whose last part has ended goes to "Needs a check" (Task 2). Closing by itself, and what becomes of open parts: 9h, Task 29, off at first too |
| A link that opens a new issue with fields filled in | 9e, Task 11. It proposes team, project, labels, priority and estimate, never an owner or a status |

## Views and getting around

| Feature | Stage |
|---|---|
| List and board | **done** ([#116](https://github.com/mmayasaurus/nonlinear/pull/116)) |
| Filters, grouping, sorting, display options | **done** ([#116](https://github.com/mmayasaurus/nonlinear/pull/116)) |
| Filters with "and" and "or", also inside each other | 9h, Tasks 5 and 6 |
| A filter made from a plain sentence | 9h, Task 33 |
| A second grouping (rows inside the board), groups in your own order | 9h, Tasks 5 and 6 |
| Sub-issues nested in a list, groups that fold | 9h, Tasks 5 and 6 |
| Search, including search inside a view and by issue number | **done** ([#9](https://github.com/mmayasaurus/nonlinear/pull/9), [#116](https://github.com/mmayasaurus/nonlinear/pull/116), [#117](https://github.com/mmayasaurus/nonlinear/pull/117)) |
| Search by meaning, not only by words | [Finding things](superpowers/plans/2026-12-27-finding-things.md), part A, planned. In the [trial](notes/finding-trial.md) today's words with EmbeddingGemma 2 found 40 of 50 instead of 15. By words alone the new search found 19 |
| Command menu and keyboard shortcuts | **done** ([#117](https://github.com/mmayasaurus/nonlinear/pull/117)) |
| A quick look at an issue with the space bar | **done**: 9h, Task 7, in a list, on the board and in "My issues" |
| Jumping back to what you opened lately | 9h, Task 9 |
| Acting on many issues at once | **done** ([#116](https://github.com/mmayasaurus/nonlinear/pull/116)) |
| My issues | **done** ([#116](https://github.com/mmayasaurus/nonlinear/pull/116)) |
| Pinned items with folders | 4 |
| Custom views, shareable filtered views | 4 |
| A notice when an issue enters a saved view | 9h, Task 13: the bell at the view, which is two lines on the page "Automations" (9b, Task 2) |
| Timeline | 4 |
| Tabs, pinned tabs, reopening a closed tab | 4 |
| Inbox and notification settings | **done** on the Mac ([#47](https://github.com/mmayasaurus/nonlinear/pull/47), [#111](https://github.com/mmayasaurus/nonlinear/pull/111), [#193](https://github.com/mmayasaurus/nonlinear/pull/193)), 2 on the phone |
| Priority inbox, subscriptions | 2 |
| Pulse, the activity feed | 2, as "While you were away" at the top of the Inbox |
| Desktop app | **done** ([#35](https://github.com/mmayasaurus/nonlinear/pull/35), [#38](https://github.com/mmayasaurus/nonlinear/pull/38)) |
| Mobile app | 2 |
| Working without internet | 2 |
| Preferences and profile | Preferences with your name **done** ([#111](https://github.com/mmayasaurus/nonlinear/pull/111)). Username, picture and a page for each person and each agent, with who can see each part: 9f |
| Underlined links, Enter sends a comment | Links are underlined for everybody, **done** ([#37](https://github.com/mmayasaurus/nonlinear/pull/37)), without a switch, because color alone doesn't reach everybody. Enter: 9h, Task 9 |
| Emoji of your own | 9h, Task 15 |

## Planning

| Feature | Stage |
|---|---|
| Projects | **done** ([#116](https://github.com/mmayasaurus/nonlinear/pull/116)) |
| Project status, priority and labels | **done** ([#116](https://github.com/mmayasaurus/nonlinear/pull/116)) |
| Project milestones, dependencies, templates. A milestone can become a project, and a project that moves can take along those that wait for it | 9a |
| Project graph: how much belongs to it, how much is begun and done, and an early and a late date for the end | 9a |
| Project notifications | 2 |
| Project and initiative updates, progress reports, updates drafted by an agent | 9a |
| A reminder when an update is due, a mark when one is old | 9a |
| Comments on projects and initiatives | On a project 5, as its room, where a word about an update goes too (9a, Task 10). On an initiative 9h, Task 16 |
| Draft projects | 9a, Task 2: a real project in which no agent begins, and that only those who lead it see |
| Initiatives, sub-initiatives, team initiatives, initiative properties | 9a |
| Cycles, with a break between two, how much usually gets done in one, and unfinished work that moves on | 9a |
| Cycles in another calendar program | 9a, Task 17, as a file; 9e, Task 10e, as an address that a calendar program follows |
| Triage, triage rules, triage responsibility | 9a. What happens in Triage by itself are lines on the page "Automations" |
| Triage suggestions (duplicates, related issues, team, project, labels, owner), each with its reason | Likely duplicates **done** ([#5](https://github.com/mmayasaurus/nonlinear/pull/5), [#117](https://github.com/mmayasaurus/nonlinear/pull/117)), the rest 9a, Task 6, also for issues that aren't in Triage |
| For each kind of suggestion: show it, do it by itself, or hide it | 9h, Task 28 |
| Releases and release pipelines, a stage that takes nothing new any more, and a list of what is new for each release. In Linear the build reports what went out; here Nonlinear looks at GitHub | 9b |

## Documents

| Feature | Stage |
|---|---|
| Rich text editor with Markdown, tables, code, diagrams, embeds, emoji, mentions | Basic **done** ([#37](https://github.com/mmayasaurus/nonlinear/pull/37), [#116](https://github.com/mmayasaurus/nonlinear/pull/116)), full 7 |
| Documents, nested pages, private drafts, callouts | 7 |
| Editing with an agent, with each author shown and versions kept | 7 |
| Several people in the same document or issue text at the same time, with their cursors (in Linear since 2023-12-06) | 9g |
| Sharing a document with someone outside | 9d, as a page behind a link. With somebody who has a Nonlinear, too: as a locked file 9e, live 9f |
| Document automations | 9b, Task 18b |
| Bringing documents over from Notion, Confluence and Google Docs | 9h, Task 35, from the files that each of them hands out |
| File uploads | **done** ([#116](https://github.com/mmayasaurus/nonlinear/pull/116), [#215](https://github.com/mmayasaurus/nonlinear/pull/215)) |

## Agents and automation

Four of Linear's AI features use Linear's credits: the cloud agent, automations, the review agent and questions about the code. The others are part of its plan. Its Workbench, a beta that has to be turned on, can also run Codex and Claude Code on your own computer and your own plan. So running on your own plan doesn't set us apart by itself any more. Here nothing uses credits, unless you put in an API key of your own and choose what runs on it. Nothing is locked because of a company's rule. Where a choice can cost you an account, one sentence says so when you pick it.

| Feature | Stage |
|---|---|
| Agent platform: agents as members, sessions, status | Agents as members, sessions and status **done** ([#4](https://github.com/mmayasaurus/nonlinear/pull/4), [#197](https://github.com/mmayasaurus/nonlinear/pull/197)), resting, pausing and rooms 5 |
| Tools for outside AI apps (MCP server), limited by team | **done** for what an agent changes ([#43](https://github.com/mmayasaurus/nonlinear/pull/43)). It can still read the issues of other teams until 9f, Task 3 |
| Connecting outside tools to agents (MCP connectors) | [Tools and skills](superpowers/plans/2026-12-27-tools-and-skills.md), part B |
| A built-in agent to talk to | 6a, as the orchestrator's chat |
| Skills: a chat that went well is saved as a way of working, for you or for a team | Skills: the same plan, part C. Making one from a chat: 9h, Task 26 |
| Instructions for agents: for everything, for a team, for one person | 6c, on the one page "Rules": for every agent, or for a team, a project, a model, one agent and more. "Custom instructions" where a model is picked is a door to it. Until its Task 34 a project has "How to work here" (**done**, [#116](https://github.com/mmayasaurus/nonlinear/pull/116)). For a second person: 9f, Task 7e |
| A summary of a long discussion, with its sources | 9h, Task 17 |
| Workbench: running several coding agents side by side | 12b |
| Opening an issue in your own coding tool, with the prompt filled in and your own words around it; copying it as a prompt; a link or a script of your own | 9h, Task 19: "Open in…", with "Copy for an agent". `non start` (3) makes the branch and the folder |
| The next message waits in line while an agent works | 9h, Task 20. Speaking to an agent in the middle of its work: 12b, and 6b for a goal |
| Following, steering and starting an agent from the phone | Who is at work 2, writing to the orchestrator 6a, stopping a goal 6b, changes and notes on them 11a. If the phone may: saying yes to a plan 6b, and to what an agent asks 12b. Other chats, and giving an issue to an agent that then begins: 9h, Task 21 |
| Cloud coding agent, coding environments | 6b on the Mac; cloud agents 10, also started from here if you put in an API key of Anthropic, OpenAI or Google |
| Secrets for a project's tests, browser testing | 9h, Tasks 22 and 24 |
| An agent that repairs its own pull request: failed checks, conflicts, comments | 6b, inside a goal |
| Signed commits by agents | Agents use the Mac's own git. Whether its signing works in a run without a window, nobody has tried. The trial, and a choice for each repository: 9h, Task 23 |
| Code intelligence: questions about the code | For agents: [Finding things](superpowers/plans/2026-12-27-finding-things.md), Task 10. In a chat: 9h, Task 25 |
| Automations and loops, scheduled or set off by an event, with trial runs and older versions. Linear calls both automations now | 9b |
| For each automation: what it may touch, and questions about a run | What it may touch: 9b, Task 19; the others only do what their own sentence names. What a run did, and questions about it: 9h, Task 30 |
| An automation that a call from another program sets off | 9b, Task 2, and 9e, Task 4, for a program on this Mac. From the internet only through the door that you open yourself: 9e, Task 15b |
| Choosing the model for each job | 6b for a goal; 6c, "Who does what", for all work |
| Usage explorer and spending limits | **done** ([#68](https://github.com/mmayasaurus/nonlinear/pull/68), [#117](https://github.com/mmayasaurus/nonlinear/pull/117), [#191](https://github.com/mmayasaurus/nonlinear/pull/191)) but for spending limits, which come with API keys. It is "Usage and stats": what is left on each allowance of each account, tokens by day, agent, model and issue |
| Signals (a preview with a waiting list), Autopilot (announced), feature flags (hardly documented) | Watch, then decide |

## Code

| Feature | Stage |
|---|---|
| Pull requests linked to issues, status moves by itself | Basic **done** ([#66](https://github.com/mmayasaurus/nonlinear/pull/66), [#116](https://github.com/mmayasaurus/nonlinear/pull/116)), full 3 |
| Four kinds of link: finishes the issue, part of it, only related, not this one | Database (**done**, [#66](https://github.com/mmayasaurus/nonlinear/pull/66)) and reading all four kinds of words (**done**, [#163](https://github.com/mmayasaurus/nonlinear/pull/163)); a bare number in a branch or title still counts as "finishes it". By hand: 3, Task 4 |
| Words in a commit, and a status for each target branch ("in testing", "out") | 9b, Task 4, as "Branch checks" under a team's "Proof", also for a merge that takes work back |
| Canceling an issue closes its pull requests | 9h, Task 31, after a question |
| Pull requests without an issue, and making an issue from one | 3 |
| Two-way sync with GitHub issues | 3 |
| Preview links from deployments | 3 |
| Reading and reviewing changes in the app, review queue | 11a and 11d |
| Files sorted into code, tests and generated ones | 9c |
| Differences by meaning instead of by line, one commit at a time, putting a review off | One commit at a time, and putting a review off: 9c, Task 6b. By meaning: 9h, Task 32 |
| Guided reviews | 9c |
| Review agent with your own rules, and how risky a change is, in four steps | 9c. The rules stand on the page "Rules" (6c) |
| The review agent approves changes by itself, up to a risk that you choose. In another mode it only shows what it would approve | 9c, last and off: GitHub lets nobody approve their own pull request, and all agents use the owner's account |
| Stacked pull requests | 9c |
| Reviewing and merging from the phone | 9c |

## Customers and requests

| Feature | Stage |
|---|---|
| Customer requests, customer records | 9d, also those that come over from Linear (Task 2b) |
| Requests from chat, email and web forms | 9d |
| Support tool connections | 9e |
| Recordings with subtitles that search can read | 9h, Task 34 |

## Reports

| Feature | Stage |
|---|---|
| Insights | A first page ("Usage and stats") **done** ([#68](https://github.com/mmayasaurus/nonlinear/pull/68), [#117](https://github.com/mmayasaurus/nonlinear/pull/117), [#191](https://github.com/mmayasaurus/nonlinear/pull/191)), the full set in 9b |
| Dashboards | 9b |

## Teams, people and security

| Feature | Stage |
|---|---|
| Workspace and teams | **done** ([#5](https://github.com/mmayasaurus/nonlinear/pull/5), [#116](https://github.com/mmayasaurus/nonlinear/pull/116)) |
| Team pages, sub-teams (in Linear one level on Business and five on Enterprise, as many as you like here), private teams, sharing one issue from a private team, retired teams | 9f. Beyond Linear: sharing everything, one project, or one page, file, canvas, room or chat with people who have a Nonlinear of their own |
| Copying a team's settings, announcements | 9h, Tasks 11 and 16. As a file: 13, Task 10 |
| Members, roles, team owners, invitations, guests | 9f. Agents as crew **done** ([#4](https://github.com/mmayasaurus/nonlinear/pull/4), [#197](https://github.com/mmayasaurus/nonlinear/pull/197)). The owner is whoever has the Mac, so there is no role for that |
| Audit log | Recording **done** ([#3](https://github.com/mmayasaurus/nonlinear/pull/3)), its own page 9f |
| Sign-in methods, single sign-on (SAML), automatic accounts (SCIM), domain claiming, address limits | 9f: a company's account by OpenID Connect (Task 14), and people who come and go with it (Task 15). SAML goes through a free program in between, and SCIM only if a group can't do without it. **Left out:** claiming a domain, because it only keeps companies apart that share one service, and here everybody has a copy of their own; and limits by internet address, because each device has a key that can't be copied out, and a wrong list would lock out your own phone |
| Approving outside apps | 9e, Tasks 3 and 6: only you connect one, and an agent can ask you to |
| Signing in to the MCP server through a company's own service | Not needed on your own Mac: `non mcp` has a key for each agent, and nobody signs in. For a company with a home on a server: 9h, Task 37 |
| API keys, public API, webhooks | 9e |
| Export: everything, a list as a table file (CSV), an issue as PDF | 9e. Backups **done** ([#11](https://github.com/mmayasaurus/nonlinear/pull/11), [#192](https://github.com/mmayasaurus/nonlinear/pull/192)). Beyond Linear: one project, page or chat as a locked file for another Nonlinear, 9e |
| Importers: Linear, GitHub Issues, Jira, Asana, Shortcut, command line | Linear 1c, the rest 9e, as a page in the window, also the files of Trello, Pivotal Tracker and GitLab. No command is planned for it |

## Connections to other services

| Service | Stage |
|---|---|
| GitHub, including company versions | 3; company versions 9e, Task 15c |
| GitLab, Origin | GitLab 9e. Origin later in 9e, because it is still a beta that may change |
| Slack, Discord, Microsoft Teams | 9e |
| A Slack channel for each project, an agent that takes requests in Slack | Notices for each project, then requests from a message, which become an issue by a press: 9e, Tasks 7, 8 and 15. A channel made for each project, and an agent that answers and takes requests there: 9h, Task 36, off at first. **Left out:** starting an agent on code from there, because what comes from outside starts nothing |
| Figma, Notion, Google Sheets, Airbyte, Zapier | 9e |
| Sentry, Jira | 9e |
| Zendesk, Intercom, Front, Salesforce, Gong | 9e |
| Embedded Loom, YouTube, Descript and Figma | 7 |

Linear's directory lists several hundred connections, most made by other companies for their own product. Building each one would be endless, so stage 9e builds the public API, webhooks and tool connectors that let them all plug in. Then named ones are added in the order the owner uses them.

## Popular add-ons

What people have built on top of Linear. The Raycast extension's store page showed about 464,500 installs on 2026-12-27. On GitHub, on 2026-12-26, Symphony had about 28,700 stars, Emdash 6,400, linear-cli 1,100, Cyrus 950 and OpenSwarm 880. Most of the others have no public count or a small one, so they are here because several separate tools offer the same thing.

| Add-on, and who shows it's wanted | In Nonlinear | Stage |
|---|---|---|
| Add or find an issue from anywhere on the Mac (Raycast) | A shortcut that works in any app | 4 |
| Unread items in the menu bar (Raycast, Neat) | Menu bar list of what's waiting | 4 |
| Start an issue, get a branch, open the pull request (several command-line tools) | `non start` and `non pr` | 3 |
| Turn GitHub issues and pull requests into issues from the browser (GitHub to Linear) | Browser button. Such extensions have few users, so it can come last | 9e |
| Open the issue for the current branch from the editor (VS Code, Neovim) | Editor extension | 9e |
| Two-way sync with notes (Obsidian plugins) | Sync with a folder of Markdown files | 7 |
| Time tracking (Everhour, Harvest, TMetric, Timely, DoneThat and more) | Measured from claims, with corrections and reports | Measuring **done** ([#6](https://github.com/mmayasaurus/nonlinear/pull/6)), corrections and reports 9b |
| Planning poker (Kollabe, PlanningPoker.live, Team O'clock) | You and your agents vote on size | 9a |
| Hill charts (Curious Lab, Routific) | Hill chart view | 9b |
| Issues on a calendar (LinCal, Morgen, Sunsama) | Calendar view with drag to plan | 4 |
| Critical path across teams (Plandeck) | On the dependency map | 4 |
| Public roadmap, client portal, voting (Productlane, Roadmark, Lucidlane) | Read-only public pages you choose to share, also of what is new. A page for a client, and votes, come last | 9d, Tasks 8, 15 and 20 |
| Changelog written from finished work (Productlane, Ducalis, Shipam) | Drafted by an agent, approved by you | 9b |
| Daily standups and check-ins (DailyBot, One Horizon, Range) | "While you were away" and a daily report | 2 and 9b |
| Cycle and progress reports (Screenful, Cycle Report) | Scheduled reports | 9b |
| Bug reports with a screenshot or recording (Jam, Marker.io, Midge) | Capture button: picture, recording, notes | 9d |
| Required fields and rules before an issue moves (Required, LineGuard) | "Required before moving", under a team's "Proof" | 9b |
| Daily backups with restore (BackupLatte, ProBackup, SimpleBackups) | Built in | **done** ([#11](https://github.com/mmayasaurus/nonlinear/pull/11), [#89](https://github.com/mmayasaurus/nonlinear/pull/89), [#192](https://github.com/mmayasaurus/nonlinear/pull/192)) |
| Turning code comments into issues (Todo comments) | `non` command | 9e |
| Hold an issue until a date (SnoozeThis) | Snooze | 4 |
| Whiteboard planning (Miro, Spreo) | On the canvas | 8 |
| Notes pinned to a spot of a design (Marker.io, Midge, Figma) | On the canvas, answered by the agent that drew it | 8 |
| Meeting notes into issues (Circleback, Fireflies, Tactiq) | Paste or drop notes in the orchestrator's chat | 6a |
| Handing issues to coding agents (Cursor, Devin, Factory and many more) | The crew itself, on accounts of Claude, Codex, Gemini and GLM. OpenRouter with all its models, Kimi, Grok, Muse, DeepSeek and any other service are planned, and keys for all of them | The crew and accounts of Claude, Codex, Gemini and GLM **done** ([#4](https://github.com/mmayasaurus/nonlinear/pull/4), [#197](https://github.com/mmayasaurus/nonlinear/pull/197)), goals 6b; the others after 1b |
| A board that starts an agent for each issue, in a folder of its own, and again after an error (Symphony by OpenAI, Cyrus, OpenSwarm) | The orchestrator and its goals | 6b |
| The rules for agents and the settings as one file in the repository (Symphony) | A way of working as a file, taken from a repository after a press | 6d, last |
| Many coding agents beside each other, each in its own worktree, with issues handed over (Emdash) | The workbench and the chats | 11 and 12b |
| Your own script before every change, which can say no (linear-cli) | Your own commands as a step in a way of working | 6d |
| A guide that teaches an agent the tool (linear-cli, a Linear skill for Claude) | `non --help`, and [a guide for agents](guide/for-agents.md) | **done** ([#14](https://github.com/mmayasaurus/nonlinear/pull/14), [#41](https://github.com/mmayasaurus/nonlinear/pull/41)) |
| Themes to share as one line of text (linear.style) | Copy and paste a look | 9h, Task 14. As a file: 9e, Task 10d |

## On the price list, but not features

These are services a company sells. There is nothing to build: account manager, priority support, migration help, custom terms, invoice billing, uptime promises, HIPAA compliance. Linear's own billing, plans and AI credits have no use here either.
