# Linear's features, and where each lands in Nonlinear

Listed 2026-12-24 from Linear's documentation menu, price list and changelog, and its integrations directory. Checked again on 2026-12-26 and 27: the changelog from April 2025 to 2026-12-17, 76 of the 103 documentation pages, and the add-ons on GitHub. Many entries still come from a page's title or from a summary of it, so details may be missing. For that reason, **read Linear's page for a feature before building it.**

Stage numbers match the design document. "1b" means the second part of stage 1. **"Not planned yet"** means that no plan has a task for it. If a plan already names it for later, the line says which one.

When a feature is finished, change its stage to **done** and link the pull request. Before starting stage 9, check Linear's changelog since 2026-12-17 and add what's new.

We copy what features do, in our own words, look and code. We never copy Linear's text, artwork or logo.

## Issues

| Feature | Stage |
|---|---|
| Create and edit issues, issue properties | 1b |
| Sub-issues, relations (blocks, related, duplicate) | 1b |
| Assign people; hand to agents | 1a. Several owners allowed. Linear has one responsible person and, beside that, one agent |
| Labels and label groups, with one or several labels of a group on an issue | 1b |
| Labels with a description that people and agents read; retired labels that stay on old issues | Not planned yet |
| Priority, due dates | 1b |
| Comments and reactions | Comments 1b, reactions 4 |
| Archive and delete | 1b, as a trash |
| Estimates | 9a |
| Issue templates, form templates, recurring issues | 9a |
| Drafts | 1b |
| Copy issue as Markdown | 1b |
| Response-time targets (SLAs) | 9b |
| History of every change | 1a |
| Earlier versions of a description, to look at and take back | 1b, change by change in the history |
| Time in each status: sort by it, filter by it, "in review for more than 7 days" | Not planned yet, named for later in 4 |
| Reminders on an issue, a document or a project. It stays in sight, while snooze hides it | Not planned yet, named for later in 4 |
| Comment threads that can be settled | 5 |
| Comments on a piece of the description | Not planned yet |
| An issue made out of a comment | 5 |
| An issue that is named in a text becomes "related" by itself | Not planned yet |
| Many issues from one pasted list | Not planned yet. 6a makes issues out of pasted notes |
| An issue with sub-issues becomes a project | Not planned yet |
| Quiet issues close by themselves; a parent closes with its last sub-issue, or the other way round | 9b lists quiet ones once a month and sends a finished parent to "Needs a check", both off at first. Closing by itself: not planned yet |
| A link that opens a new issue with fields filled in | 9e |

## Views and getting around

| Feature | Stage |
|---|---|
| List and board | 1b |
| Filters, grouping, sorting, display options | 1b |
| Filters with "and" and "or", also inside each other | Not planned yet, named for later in 4 |
| A filter made from a plain sentence | Not planned yet |
| A second grouping (rows inside the board), groups in your own order | Not planned yet, named for later in 4 |
| Sub-issues nested in a list, groups that fold | Not planned yet. 1b can group by parent |
| Search, including search inside a view and by issue number | 1b |
| Search by meaning, not only by words | [Finding things](superpowers/plans/2026-12-27-finding-things.md), part A, planned. In the [trial](notes/finding-trial.md) today's words with EmbeddingGemma 2 found 40 of 50 instead of 15. By words alone the new search found 19 |
| Command menu and keyboard shortcuts | 1b |
| A quick look at an issue with the space bar | Not planned yet, named for later in 4 |
| Jumping back to what you opened lately | Not planned yet |
| Acting on many issues at once | 1b |
| My issues | 1b |
| Favorites with folders | 4 |
| Custom views, shareable filtered views | 4 |
| A notice when an issue enters a saved view | Not planned yet, named for later in 4 |
| Timeline | 4 |
| Tabs, pinned tabs, reopening a closed tab | 4 |
| Inbox and notification settings | 1b on the Mac, 2 on the phone |
| Priority inbox, subscriptions | 2 |
| Pulse, the activity feed | 2, as "While you were away" at the top of the Inbox |
| Desktop app | 1b |
| Mobile app | 2 |
| Working without internet | 2 |
| Preferences and profile | 1b, with name, username and picture. A page for each person and each agent, with who can see each part: 9f |
| Underlined links, Enter sends a comment | Not planned yet |
| Emoji of your own | Not planned yet, named for later in 4 |

## Planning

| Feature | Stage |
|---|---|
| Projects | 1b |
| Project status, priority and labels | 1b |
| Project milestones, dependencies, templates. A milestone can become a project, and a project that moves can take along those that wait for it | 9a |
| Project graph: how much belongs to it, how much is begun and done, and an early and a late date for the end | 9a |
| Project notifications | 2 |
| Project and initiative updates, progress reports, updates drafted by an agent | 9a |
| A reminder when an update is due, a mark when one is old | 9a |
| Comments on projects and initiatives | Not planned yet |
| Draft projects | 9a |
| Initiatives, sub-initiatives, team initiatives, initiative properties | 9a |
| Cycles, with a break between two, how much usually gets done in one, and unfinished work that moves on | 9a |
| Cycles in another calendar program | 9a, its last part, which hands it on to 9e |
| Triage, triage rules, triage responsibility | 9a |
| Triage suggestions (duplicates, labels, owner), each with its reason | Duplicates 1a, the rest 9a |
| For each kind of suggestion: show it, do it by itself, or hide it | Not planned yet |
| Releases and release pipelines, a stage that takes nothing new any more, and a list of what is new for each release. In Linear the build reports what went out; here Nonlinear looks at GitHub | 9b |

## Documents

| Feature | Stage |
|---|---|
| Rich text editor with Markdown, tables, code, diagrams, embeds, emoji, mentions | Basic 1b, full 7 |
| Documents, nested pages, private drafts, callouts | 7 |
| Editing with an agent, with each author shown and versions kept | 7 |
| Several people in the same document or issue text at the same time, with their cursors (in Linear since 2023-12-06) | 9g |
| Sharing a document with someone outside | 9d, as a page behind a link. With somebody who has a Nonlinear, too: as a locked file 9e, live 9f |
| Document automations | 9b |
| Bringing documents over from Notion, Confluence and Google Docs | Not planned yet. An export from Notion is named for later in 7 |
| File uploads | 1b |

## Agents and automation

Four of Linear's AI features use Linear's credits: the cloud agent, automations, the review agent and questions about the code. The others are part of its plan. Its Workbench, a beta that has to be turned on, can also run Codex and Claude Code on your own computer and your own plan. So running on your own plan doesn't set us apart by itself any more. Here nothing uses credits, unless you put in an API key of your own and choose what runs on it. Nothing is locked because of a company's rule. Where a choice can cost you an account, one sentence says so when you pick it.

| Feature | Stage |
|---|---|
| Agent platform: agents as members, sessions, status | 1a and 5 |
| Tools for outside AI apps (MCP server), limited by team | 1a |
| Connecting outside tools to agents (MCP connectors) | [Tools and skills](superpowers/plans/2026-12-27-tools-and-skills.md), part B |
| A built-in agent to talk to | 6a, as the orchestrator's chat |
| Skills: a chat that went well is saved as a way of working, for you or for a team | Skills: the same plan, part C. Making one from a chat isn't planned yet |
| Instructions for agents: for everything, for a team, for one person | For a project 1b, as "How to work here". For everything, a team and one agent: 6c. For a second person: with 9f |
| A summary of a long discussion, with its sources | Not planned yet |
| Workbench: running several coding agents side by side | 12b |
| Opening an issue in your own coding tool, with the prompt filled in and your own words around it; copying it as a prompt; a link or a script of your own | Not planned yet. 1b has a text to paste, and `non start` (3) makes the branch and the folder |
| The next message waits in line while an agent works | Not planned yet |
| Following, steering and starting an agent from the phone | Who is at work 2, writing to the orchestrator 6a, stopping a goal 6b, changes and notes on them 11a. Other chats: not planned yet, named for later in 12. Starting one: the plan for 6 recommends against it |
| Cloud coding agent, coding environments | 6b on the Mac; cloud agents 10, also started from here if you put in an API key of Anthropic, OpenAI or Google |
| Secrets for a project's tests, browser testing | Not planned yet, named for later in 6 |
| An agent that repairs its own pull request: failed checks, conflicts, comments | 6b, inside a goal |
| Signed commits by agents | Not planned yet |
| Code intelligence: questions about the code | Not planned yet, named for later in 6 and 11. The chat of 6a comes without it |
| Automations and loops, scheduled or set off by an event, with trial runs and older versions. Linear calls both automations now | 9b |
| For each automation: what it may touch, and questions about a run | Not planned yet. Ours only do the fixed things that their own sentence names |
| An automation that a call from another program sets off | Not planned yet. 9e lets a service call in only if you switch that on (its Task 15b) |
| Choosing the model for each job | 6b for a goal; 6c, "Who does what", for all work |
| Usage explorer and spending limits | 1b, as "Usage and stats": what is left on each allowance of each account, tokens by day, agent, model and issue |
| Signals (a preview with a waiting list), Autopilot (announced), feature flags (hardly documented) | Watch, then decide |

## Code

| Feature | Stage |
|---|---|
| Pull requests linked to issues, status moves by itself | Basic 1b, full 3 |
| Four kinds of link: finishes the issue, part of it, only related, not this one | Not planned yet. In 1b every link counts as "finishes it" |
| Words in a commit, and a status for each target branch ("in testing", "out") | 9b |
| Canceling an issue closes its pull requests | Not planned yet. The plan for 3 leaves it out, because Nonlinear writes nothing on pull requests |
| Pull requests without an issue, and making an issue from one | 3 |
| Two-way sync with GitHub issues | 3 |
| Preview links from deployments | 3 |
| Reading and reviewing changes in the app, review queue | 11a and 11d |
| Files sorted into code, tests and generated ones | 9c |
| Differences by meaning instead of by line, one commit at a time, putting a review off | Not planned yet |
| Guided reviews | 9c |
| Review agent with your own rules, and how risky a change is, in four steps | 9c |
| The review agent approves small changes by itself, after a time in which it only shows what it would approve | 9c, last and off: GitHub lets nobody approve their own pull request, and all agents use the owner's account |
| Stacked pull requests | 9c |
| Reviewing and merging from the phone | 9c |

## Customers and requests

| Feature | Stage |
|---|---|
| Customer requests, customer records | 9d |
| Requests from chat, email and web forms | 9d |
| Support tool connections | 9e |
| Recordings with subtitles that search can read | Not planned yet |

## Reports

| Feature | Stage |
|---|---|
| Insights | A first page in 1b ("Usage and stats"), the full set in 9b |
| Dashboards | 9b |

## Teams, people and security

| Feature | Stage |
|---|---|
| Workspace and teams | 1a |
| Team pages, sub-teams (five levels in Linear, as many as you like here), private teams, sharing one issue from a private team, retired teams | 9f. Beyond Linear: sharing everything, one project, or one page, file, canvas, room or chat with people who have a Nonlinear of their own |
| Copying a team's settings, announcements | Not planned yet |
| Members, roles, team owners, invitations, guests | 9f. Agents as crew 1a. The owner is whoever has the Mac, so there is no role for that |
| Audit log | Recorded from 1a, its own page 9f |
| Sign-in methods, single sign-on (SAML), automatic accounts (SCIM), domain claiming, address limits | 9f |
| Approving outside apps | 9e |
| Signing in to the MCP server through a company's own service | Not planned yet |
| API keys, public API, webhooks | 9e |
| Export: everything, a list as a table file (CSV), an issue as PDF | 9e. Backups 1a. Beyond Linear: one project, page or chat as a locked file for another Nonlinear, 9e |
| Importers: Linear, GitHub Issues, Jira, Asana, Shortcut, command line | Linear 1c, the rest 9e |

## Connections to other services

| Service | Stage |
|---|---|
| GitHub, including company versions | 3; company versions 9e |
| GitLab, Origin | 9e |
| Slack, Discord, Microsoft Teams | 9e |
| A Slack channel for each project, an agent that takes requests in Slack | Not planned yet. In 9e notices come first, then issues from a message |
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
| Turn GitHub issues and pull requests into issues from the browser (GitHub to Linear) | Browser button. Three such extensions that show a number have 11 to 80 users, so it can come last | 9e |
| Open the issue for the current branch from the editor (VS Code, Neovim) | Editor extension | 9e |
| Two-way sync with notes (Obsidian plugins) | Sync with a folder of Markdown files | 7 |
| Time tracking (Everhour, Harvest, TMetric, Timely, DoneThat and more) | Measured from claims, with corrections and reports | 1a, reports 9b |
| Planning poker (Kollabe, PlanningPoker.live, Team O'clock) | You and your agents vote on size | 9a |
| Hill charts (Curious Lab, Routific) | Hill chart view | 9b |
| Issues on a calendar (LinCal, Morgen, Sunsama) | Calendar view with drag to plan | 4 |
| Critical path across teams (Plandeck) | On the dependency map | 4 |
| Public roadmap, client portal, voting (Productlane, Roadmark, Lucidlane) | Read-only public pages you choose to share | 9d |
| Changelog written from finished work (Productlane, Ducalis, Shipam) | Drafted by an agent, approved by you | 9b |
| Daily standups and check-ins (DailyBot, One Horizon, Range) | "While you were away" and a daily report | 2 and 9b |
| Cycle and progress reports (Screenful, Cycle Report) | Scheduled reports | 9b |
| Bug reports with a screenshot or recording (Jam, Marker.io, Midge) | Capture button: picture, recording, notes | 9d |
| Required fields and rules before an issue moves (Required, LineGuard) | Team rules | 9b |
| Daily backups with restore (BackupLatte, ProBackup, SimpleBackups) | Built in | 1a |
| Turning code comments into issues (Todo comments) | `non` command | 9e |
| Hold an issue until a date (SnoozeThis) | Snooze | 4 |
| Whiteboard planning (Miro, Spreo) | On the canvas | 8 |
| Notes pinned to a spot of a design (Marker.io, Midge, Figma) | On the canvas, answered by the agent that drew it | 8 |
| Meeting notes into issues (Circleback, Fireflies, Tactiq) | Paste or drop notes in the orchestrator's chat | 6a |
| Handing issues to coding agents (Cursor, Devin, Factory and many more) | The crew itself, on accounts of Claude, Codex, Gemini and GLM. OpenRouter with all its models, Kimi, Grok, Muse, DeepSeek and any other service are planned, and keys for all of them | 1a and 6b; the others after 1b |
| A board that starts an agent for each issue, in a folder of its own, and again after an error (Symphony by OpenAI, Cyrus, OpenSwarm) | The orchestrator and its goals | 6b |
| The rules for agents and the settings as one file in the repository (Symphony) | A way of working as a file, taken from a repository after a press | 6d, last |
| Many coding agents beside each other, each in its own worktree, with issues handed over (Emdash) | The workbench and the chats | 11 and 12b |
| Your own script before every change, which can say no (linear-cli) | Your own commands as a step in a way of working | 6d |
| A guide that teaches an agent the tool (linear-cli, a Linear skill for Claude) | `non --help`, and [a guide for agents](guide/for-agents.md) | 1a |
| Themes to share as one line of text (linear.style) | Copy and paste a look | Not planned yet, named for later in 4 |

## On the price list, but not features

These are services a company sells. There is nothing to build: account manager, priority support, migration help, custom terms, invoice billing, uptime promises, HIPAA compliance. Linear's own billing, plans and AI credits have no use here either.
