# Linear's features, and where each lands in Nonlinear

Listed 2026-12-24 from Linear's documentation menu, price list and changelog (June to December 2026), and its integrations directory. This covers every page in the documentation menu, but most entries come from page titles, so details may be missing. For that reason, **read Linear's page for a feature before building it.** Stage numbers match the design document. "1b" means the second part of stage 1.

When a feature is finished, change its stage to **done** and link the pull request. Before starting stage 9, check Linear's changelog again and add what's new.

We copy what features do, in our own words, look and code. We never copy Linear's text, artwork or logo.

## Issues

| Feature | Stage |
|---|---|
| Create and edit issues, issue properties | 1b |
| Sub-issues, relations (blocks, related, duplicate) | 1b |
| Assign people; hand to agents | 1a. Several owners allowed |
| Labels and label groups | 1b |
| Priority, due dates | 1b |
| Comments and reactions | Comments 1b, reactions 4 |
| Archive and delete | 1b, as a trash |
| Estimates | 9a |
| Issue templates, form templates, recurring issues | 9a |
| Drafts | 1b |
| Copy issue as Markdown | 1b |
| Response-time targets (SLAs) | 9b |
| History of every change | 1a |

## Views and getting around

| Feature | Stage |
|---|---|
| List and board | 1b |
| Filters, grouping, sorting, display options | 1b |
| Search, including search inside a view and by issue number | 1b |
| Command menu and keyboard shortcuts | 1b |
| Acting on many issues at once | 1b |
| My issues | 1b |
| Favorites with folders | 4 |
| Custom views, shareable filtered views | 4 |
| Timeline | 4 |
| Tabs, pinned tabs, reopening a closed tab | 4 |
| Inbox and notification settings | 1b on the Mac, 2 on the phone |
| Priority inbox, subscriptions | 2 |
| Pulse, the activity feed | 2, as "While you were away" at the top of the Inbox |
| Desktop app | 1b |
| Mobile app | 2 |
| Working without internet | 2 |
| Preferences and profile | 1b |

## Planning

| Feature | Stage |
|---|---|
| Projects | 1b |
| Project status, priority and labels | 1b |
| Project milestones, dependencies, templates | 9a |
| Project graph | 9a. Read the page first; the title doesn't say what it shows |
| Project notifications | 2 |
| Project and initiative updates, progress reports, updates drafted by an agent | 9a |
| Draft projects | 9a |
| Initiatives, sub-initiatives, team initiatives, initiative properties | 9a |
| Cycles | 9a |
| Triage, triage rules, triage responsibility | 9a |
| Triage suggestions (duplicates, labels, owner) | Duplicates 1a, the rest 9a |
| Releases and release pipelines | 9b |

## Documents

| Feature | Stage |
|---|---|
| Rich text editor with Markdown, tables, code, diagrams, embeds, emoji, mentions | Basic 1b, full 7 |
| Documents, nested pages, private drafts, callouts | 7 |
| Editing with an agent, with each author shown and versions kept | 7 |
| Sharing a document with someone outside | 9d |
| Document automations | 9b |
| File uploads | 1b |

## Agents and automation

Linear's AI features use Linear's credits. Here they run on the owner's own plans.

| Feature | Stage |
|---|---|
| Agent platform: agents as members, sessions, status | 1a and 5 |
| Tools for outside AI apps (MCP server), limited by team | 1a |
| Connecting outside tools to agents (MCP connectors) | 9e |
| A built-in agent to talk to | 6a, as the orchestrator's chat |
| Workbench: running several coding agents side by side | 11c |
| Cloud coding agent, coding environments, secrets, browser testing | 6b on the Mac; cloud agents 10 |
| Code intelligence: questions about the code | 6a |
| Automations and loops, scheduled or set off by an event, with trial runs | 9b |
| Choosing the model for each job | 6b |
| Usage explorer and spending limits | 1b, as "Usage and stats": what is left on each plan, tokens by day, agent, model and issue |
| Signals and Autopilot (announced, not released) | Watch, then decide |

## Code

| Feature | Stage |
|---|---|
| Pull requests linked to issues, status moves by itself | Basic 1b, full 3 |
| Two-way sync with GitHub issues | 3 |
| Preview links from deployments | 3 |
| Reading and reviewing changes in the app, review queue | 11a and 11d |
| Guided reviews | 9c |
| Review agent with your own rules | 9c |
| Stacked pull requests | 9c |
| Reviewing and merging from the phone | 9c |

## Customers and requests

| Feature | Stage |
|---|---|
| Customer requests, customer records | 9d |
| Requests from chat, email and web forms | 9d |
| Support tool connections | 9e |

## Reports

| Feature | Stage |
|---|---|
| Insights | A first page in 1b ("Usage and stats"), the full set in 9b |
| Dashboards | 9b |

## Teams, people and security

| Feature | Stage |
|---|---|
| Workspace and teams | 1a |
| Team pages, sub-teams, private teams | 9f |
| Members, roles, team owners, invitations, guests | 9f. Agents as crew 1a |
| Audit log | Recorded from 1a, its own page 9f |
| Sign-in methods, single sign-on (SAML), automatic accounts (SCIM), domain claiming, address limits | 9f |
| Approving outside apps | 9e |
| API keys, public API, webhooks | 9e |
| Export | 9e. Backups 1a |
| Importers: Linear, GitHub Issues, Jira, Asana, Shortcut, command line | Linear 1c, the rest 9e |

## Connections to other services

| Service | Stage |
|---|---|
| GitHub, including company versions | 3; company versions 9e |
| GitLab, Origin | 9e |
| Slack, Discord, Microsoft Teams | 9e |
| Figma, Notion, Google Sheets, Airbyte, Zapier | 9e |
| Sentry, Jira | 9e |
| Zendesk, Intercom, Front, Salesforce, Gong | 9e |
| Embedded Loom, YouTube, Descript and Figma | 7 |

Linear's directory lists about 400 connections, most made by other companies for their own product. Building each one would be endless, so stage 9e builds the public API, webhooks and tool connectors that let them all plug in. Then named ones are added in the order the owner uses them.

## Popular add-ons

What people have built on top of Linear. The Raycast extension's store page shows about 416,500 installs. The others have no public count that we found, so they are here because several separate tools offer the same thing.

| Add-on, and who shows it's wanted | In Nonlinear | Stage |
|---|---|---|
| Add or find an issue from anywhere on the Mac (Raycast) | A shortcut that works in any app | 4 |
| Unread items in the menu bar (Raycast, Neat) | Menu bar list of what's waiting | 4 |
| Start an issue, get a branch, open the pull request (several command-line tools) | `non start` and `non pr` | 3 |
| Turn GitHub issues and pull requests into issues from the browser (GitHub to Linear) | Browser button | 9e |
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
| Handing issues to coding agents (Cursor, Devin, Factory and many more) | The crew itself | 1a and 6b |

## On the price list, but not features

These are services a company sells. There is nothing to build: account manager, priority support, migration help, custom terms, invoice billing, uptime promises, HIPAA compliance. Linear's own billing, plans and AI credits have no use here either.
