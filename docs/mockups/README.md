# Mockups

The approved look, and the scripts that draw it.

- `kit.py`: palettes for every theme (light and dark), all three icon sets, status marks, crew portraits
- `board.py`, `screens.py`, `more.py`: the screens
- `daily.py`: the screens that stage 1b adds for every day: flags, New issue, menus, the bar for several issues, `⌘K`, both values.
- `waited.py`: how long an issue has been in its status, in the list and on the board, with its switch under Display
- `needs_you.py`: what needs you: Inbox, a notice on the Mac, My issues, the strip with an agent's work, the history of an issue, the trash, moving a card that an agent has, search, the list of shortcuts
- `setup.py`: setting up: the first start, the team switcher
- `accounts.py`: AI accounts, hooks, adding an agent, retiring one
- `accounts_more.py`: several accounts: renaming and removing one, which account an agent gets and how much of each is used, moving agents to another one by hand, by a suggestion or by itself, tokens by account
- `agent_choices.py` and `choices_more.py` draw the shared picker, teams and the choices described [below](#choosing-agents).
- `teams.py`: a team's settings, a project's settings, linking GitHub
- `usage.py`: Usage and stats: how full the AI plans are, tokens, and the work that was done
- `page_foot.py` (set `foot31`) shows word counts and save status while editing.
- `other_halves.py` (set `ends31`) shows access requests, project offers, long jobs, an expired permission and a changed code quote.
- Docs headings show the last edit with links to Versions and the writer’s profile. Folder notes can show an outside edit. Imported chats start private. Each project lists its imported chats. A tick applies to one chat only.
- `at_api_prices.py` (set `prices31`) shares the periods, totals and units with `usage.py`, `keys.py` and `token_use.py`.
- `rest.py`: preferences, what the window says before the Mac asks about notifications, backups, looking inside one, the bars of the copies, empty screens, Nonlinear stopped, the menu in the Mac's menu bar
- `easy.py`: easy first on the page Preferences: what most people set is in sight, each section folds the rest under its own line, and the command menu finds what is folded
- `issue.py`: the page of an issue: reading it, changing it where it stands, its menu, who has it, an issue that nobody has
- `issue_states.py`: the page of an issue that is stuck, and of one that needs your check; ticking a line of "Done means"; tying an issue to another one
- `day.py`: a day to pick, at "Due" of an issue and at "From, to" of a project
- `waiting.py`: Waiting on you: a question, a check, an answer that was passed on, a notice of Nonlinear itself
- `files.py`: the files of an issue: a picture, a PDF, text, a film, sound, what is only shown as text or not at all, adding several, a proof that is in the trash
- `small_ones.py`: Nonlinear doesn't answer, searching inside a view, drafts, the menu of All issues, making a project or a team, the shared brain, moving an issue to another team, the link for `non`, a paid key in the crew list, two backups on the same disk, two states of Usage and stats
- `chats.py`: Chats: you and one AI at a time, on an AI account or on this Mac, several beside each other
- `usage_line.py` draws [account limits in chats](#account-limits-in-chats).
- `chat_states.py`: chats when something comes in between, finding one, files that go along, adding a model of this Mac
- `phone.py`: stage 2, the phone: pairing, Waiting on you, Inbox, issues, no internet, the locked screen, its settings; the crew; and on the Mac the page Phones, Notices at night (off at first) and the bell of an issue
- `phone_more.py`: stage 2 and stage 9h (Task 21), the missing and updated phone screens (set `phone2`): `PhonesNow` (+ Dark, + Small) in the grouped left-list Preferences frame with the four permission levels per phone, Notices at night (off at first), folded More options and away-from-Mac note; `PhoneLevelPane` confirming a phone's level in the Mac window; `PhonesCancelNow` listing what came from that phone (agents first, then undoable changes) and the 30-day rule; `PhonesReplace` ("Is this in the place of an older phone?"); `PhonesNoKey` (copied to another Mac and missing key in Keychain); `PhonesFilesWrong` (+ Dark) stopping sending and taking when online files don't match, offering "Put our files up again…" only after looking at Cloudflare; `MailWaits` in Inbox with "Do it" and "Leave it"; `ProjectBell` with its three levels; updated `PhoneListNow` (NON-21 as Stuck) and `PhoneSettingsNow` (Notices at night off at first, answer wait 5 sec / Other… / Not at all, Guide row, folded 30 days / Never, and Disconnect this phone explaining how to cancel on the Mac); 3-phone flows `PhonePairTrouble` (camera refused, unknown box keeping local data, Mac put back), `PhoneCopyLimits` (4 KB cut text and Mac-only files, waiting mail "Do it again" / "Leave it", accept came too late), and `PhoneChatWays` (Give and start naming branch and folder, read-only below 3rd level with Stop, chats off for a repository); `PhoneChat` (+ Dark) with load earlier, yesterday stamp, redacted secret, waiting message and Stop; and the four remaining 320 × 568 small screens (`PhoneWaitsSmall`, `PhoneInboxSmall`, `PhoneListSmall`, `PhoneIssueSmall`)
- `github.py`: stage 3, GitHub in full: how a pull request stands on cards, in rows and on the page of an issue; comments to answer; two agents at the same files; starting an issue; finished worktrees; GitHub when it doesn't answer; who may merge
- `github_on_issue.py` shows one pull request on every issue it links to, with its checks and conversations.
- `github_issues.py`: stage 3, a repository and its issues on GitHub, an issue that is on both sides, one from a stranger
- `moving.py`: stage 3, a team moves over from Linear: the rehearsal, the report, the yes, the last minutes, and the way back
- `yours.py`: stage 4, make it yours: Appearance with own colors, fonts and icon sets, two more themes, calendar, table, timeline, map, saved views and favorites, tabs, the menu bar's list, a new issue from any app. Six icons are in this file and not in `kit.py` yet
- `views.py`: stage 4, what `yours.py` left open (set `views`): the table's columns and a cell for several issues, a week and a whole day in the calendar, week and quarter in the timeline, a map that is too big, all four while they are empty; snooze, reactions, a folder of favorites, own fields; the small window from any app, and its keys. The rest of Appearance is at the end of `yours.py`
- `rooms.py`: stages 5 and 6: rooms, who is on shift, stopping everything, and the orchestrator: giving a project one, its chat, a goal that becomes a plan, the plan while it runs
- `lead_more.py`: stage 6, what was still missing of the orchestrator: its chat as a panel beside a board and beside an issue, what it changed with an undo for each change, a button that it offers beside a question of its own, notes that become issues, a goal while it is written; the whole plan before the yes, what changed since, a crew that is too small, a pause with an agent that rests, everything stopped, three tries that didn't work, a main branch that fails, and the log with its reasons
- `rooms_more.py`: stage 5, what `rooms.py` doesn't have: writing `@` and a name, how far each name got, two agents that go back and forth, settled threads, an empty room, the talk between two agents, letters to an agent in another app, a plan that is nearly used up, pausing, how much agents talk with each other, taking back since a time; and the rooms on the phone, inside the tab Inbox
- `routing.py`: stages 6c and 6d: the page Who does what, choosing the main agent, handing work on in its chat and why, a chat that picks its model itself; the page Ways of working, one way step by step, stronger-way offers ("Change how…") on Rules, one box for every wish on Rules, and an issue on its way; revising what a company wrote; the little i (`Instructions*`, `RuleNew*`, `RuleOwn*` and `WaysMore` moved to `rules_page.py` and `ways_more.py`)
- `tools.py`: tools and skills, the part of stage 9e that moves forward: what the accounts have already and on which of them it works, one tool opened, one sign-in for all accounts, a key that is made by hand, three suggestions and one of them before it is added; skills at the first look, the library, and the skills that one issue got
- `company.py`: a company's rule, said only where an account is at risk and only when the choice is picked that brings the risk: one part for every company (`companyrule`), while an account is added, at the switch for changing accounts, and a key, where there is none
- `together.py`: stage 9f, working together, for any number of people: a page and a canvas with several people in them, how much each person gets, and people in rooms
- `canvas.py`, `canvas_states.py`: stage 8, the canvas: sketching with the agents, marking a spot and writing a note, talking beside it, versions, what changed, issues, "Try it"; and a note whose spot has changed or is gone, everything as a list
- `workbench.py`, `workbench_more.py`: stage 11, the workbench: the code of an issue, notes on lines, writing by hand, the terminal, the running app, tests, several agents at work, what changed in words and pictures; before a command runs, the main copy, a review, code on the phone
- `watch.py`: a browser for agents, and what works for an agent right now (set `watch`): `WatchBrowser` (+ `WatchBrowserDark` in Indigo dark) with chat at the left, Browser pane at the right, two tabs (running app and documentation website), agent press mark, "Take over" and what it did here; `WatchAsks` asking to open a new website with full address and "No", "Once", "Always this website"; `WatchYours` when you took over to sign in ("You have this page. Merino waits.", "Give it back", quiet privacy line); `WatchWebsites` on Rules beside "What protects you" (ask for each website or none, always allowed and never open lists, shared or per-agent/project sign-ins, "Forget what it stored"); `WatchSide` with Issues, Pull requests, Helpers (working, waiting for a yes, done), In the background (tests with last line, server) and folded "3 finished"; `WatchHelper` opened read-only with what it was told, what it says, back link and "Stop"; `WatchCommand` opened with output, elapsed time and confirmation before stopping a server Shetland uses; `WatchHidden` with the side panel toggle button and its small count; `WatchCrew` with everybody's helpers and commands under each agent and "5 agents, 9 helpers, 3 commands"; and on the phone `WatchPhone` (helpers and commands, one stopping) and `WatchPhonePage` (newest picture with time taken and "Stop"). Two icons (`globe`, `sidepanel`) are in this file and not in `kit.py` yet
- `finding.py`: finding things: search by words and by meaning with a marked preview, nothing fits, words only while the Mac reads, the map of pages in Docs, a briefing with pages that fit, the page Finding (before, ready with all options, trouble), the switch at a folder, the switches at a repository, the code map beside the Code tab, and `⌘K` with a name from the code
- `practice.py`: stage 1c, filling Practice from Linear: where it is found in Preferences, the read-only key and when it doesn't work, choosing teams, who is who and what statuses mean, running and waiting on Linear's hourly allowance, the report with both sides counted, Compare 20, running again, and throwing Practice away
- `keys.py`: API keys, first group: the keys page, no keys yet on AI accounts, adding a key (Anthropic, free Google key, DeepSeek public or private projects, untried xAI key with $2), No limit, all limits with how strict they are, the Mac's confirmation window, the unusual spend notice, handing a key to Muse Code, a month with requests whose cost nobody told, testing what you build, the $200 plan credit offer, and the limit for all keys together; second half: wrong key, replacing a key, taking a key away, a key at its limit with the four buttons, keys paused after a backup, what an issue runs on, API keys for a project, an issue that went on with a key, an agent on a key, a run on a key beside the chat, a stopped run, and Usage and stats in dollars with its table
- `companies.py`: adding accounts of more AI companies (set `companies1`): picking among nine companies plus another service or program, Sign in or API key, DeepSeek with Sign in unavailable, a company's rule in its four states beside each other plus a second line with no rule, Kimi at first and with "Also by itself" picked, Muse with Contributor mode, GLM with key of your plan and Codex or Claude Code, OpenAI with three ways including Sign in with ChatGPT, the ChatGPT account page and a ChatGPT chat when used up, choosing a program for DeepSeek, choosing a new or existing sign-in, and when a program isn't on this Mac; second half (set `companies2`, living with several accounts): letting agents sign in for you with More options open, signed-out states (asking you, password wanted, another account in the browser, confirming the same account on Kimi, and the one line of news in Inbox), an account's quiet choices, moving agents between accounts before and after, an account limited by its company, nine accounts of six companies, optional quiet hours under More options, a setting changed in another window, hooks with six programs, Runs on grouped by company, and Usage and stats when a program doesn't tell
- `gets_there.py`: how Nonlinear gets to your phone and to other people (set `getsthere`): all ways in the decided order with their five lines (one in use, one "Not yet"), before anything is chosen, one way opened with allowance, who has moved and "Try it", adding another way with what won't work over it, moving to another way, ending one, the guided way for Cloudflare (steps 1 and 3, auto-check and "It looks different at mine"), and when it doesn't get through right now
- `careful.py`: small ones that are still missing (set `rest1`): a careful first choice with its reason and what can happen before and after it was changed, waiting on OpenRouter's sign-in with "Type the code instead", the OpenRouter account and key page with both limits and "Which hosts", and "More options" opened for the OpenRouter account, Places and your own profile
- `own_models.py`: your own models, first half (set `own1`): the page "Your own models" beside "AI accounts" with "On this Mac" (Shut in switches in sight, Helper badge, Start/Stop or "Unload…", Ollama's cloud count) and "On your other computers" (`gpu-box` and `attic`), empty state with the four Mac engines and "Add a computer…", choosing an engine on this Mac, where LM Studio's models run, adding a computer, the six address states on one sheet, the Mac's own confirmation window in its five forms, before the Mac asks for the home network, models found on a computer with crew capability and typing a name, five trouble states on another computer, and four care states on this Mac; second half (set `own2`): Ollama's cloud before and after showing them, adding an unknown program (`Tangle`), changed New chat and Tuning grouped by computer with "Costs money by use", a chat elsewhere and when `gpu-box` doesn't answer, changed before-a-big-model-starts with "Unload" for Ollama, waiting in line across chat/agent/page, Runs on with your own models (oversight, rights, small-context warning, Codex vs Claude Code), "Nobody checked this" on an issue, moving the helper to another computer, an agent's switch to ask helpers, a helper task folded and open on an issue and in chat, and Usage and stats for your own models
- `bring_in.py`: bringing in old conversations (set `bringin`): the five sources with how long each takes and what other companies offer, getting and dropping a Claude export with two files there and one missing, what was found on this Mac with Claude Code's 30-day removal and "Keep chats", choosing conversations with search over words, "All", per-row or bulk project, already here and unreadable notices, an opened brought conversation with a missing picture and editable summary for "Go on from here", and the updated empty Chats page offering "Bring in conversations…" beside "New chat"
- `walks.py`: the shared screens for every guided way (set `walks`), using Cloudflare as the example: before you begin (with no unmeasured duration), one step on its own page with schematic picture, "You should see this now", "Do it for me" preview, "It looks different here" and "Ask an agent", a failed step with plain words and the company's raw answer with "Copy", the end checked green with "Delete the key now", "I know how this works" with every field on one sheet and no steps, "Ask an agent" beside a failed step without showing or copying a key, returning to a half-done walk after a restart, and "Connect here" on Preferences, Phones before a phone is connected
- `release.py`: signed download, updates, leaving this Mac, and trouble reports (set `release`, Stage 13 part two): the Finder window of the disk image, opened from the wrong place, Preferences, Version with a new update, downloading while agents keep working, ready to put in while 3 agents work with backup-first note, all four Version settings (including another update address and its public key), going back to an older version with its pre-update backup, taking Nonlinear off this Mac with user work unticked at first and "Save everything as files…", and reporting trouble with fixed non-personal facts, unticked optional logs, exact preview, "Copy" and "Open page"
- `github_fixes.py`: stage 3 fixes against the plan and the screens still missing (set `github2`): `TeamProofChecks` with GitHub automatic checks counted, `PullOutside` marked as outside text without moving the issue to In review, `PullThreadsAccount` with "from your account", bots and outside logins, `PullIssueFixed` removing `sync.rs` from the conflict line and adding manual link and unlink, `MergeWhoFixed` with "Was that you?" in Inbox and GitHub Pro / branch protection limits, `GitHubLimitFixed` attributing the non-Nonlinear share to agents and other programs on GraphQL's 5,000 points, `RepoSyncFull` with owner-only "Also on GitHub", People you trust, whose pull requests count, public repository titles, the "Secret files" section and folded branch/allowance/late-check options, `WorktreesAuto` with automatic clearing, quiet time and "Take it away anyway" moving the folder to the Mac's Trash, and `MoveStoppedAnyway` with "Move anyway" beside "Wait"
- `tools_more.py`: tools and skills, second set (set `tools2`): `ToolsUpdated` (+ Small) with the two-group rule in sight, "Not for me" and "Show more" on suggestions, folded company plug-ins and "Search the Registry, too", "Are these the same?", and "Sign-ins of other apps" with recent uses and Mac confirmation note for "Yes, without asking"; `ToolOpenTwoGroups` (+ Dark, + Small) with two groups only ("Only reads" and "Can change things"), all "always allowed" rows in sight with use count and "Ask me again", "All projects" with one press to narrow, "Also for agents that I open myself", and per-section "More options"; `ToolAddChecked` with two groups, "Says that it only reads (Nobody here has checked)", "Nobody here has looked at this one", "Keep its own" vs "Use the new one", and pinned version vs "Always the newest"; `ToolChanged` with old vs new side by side and "Always" ended; `MayToolPane` (+ Dark) for a changing tool action with exact payload, red sends-to-others warning and finished-agent note; `MaySignInPane` (+ Dark) and `MaySignInMore` for another app's sign-in; `SignInTrouble` with the two end states; and `AddSkillOdd` listing odd skills first with the three choices for a key in text (including "Not a key")
- `settings_one.py` (set `unified`) draws [Settings, team settings and Crew](#settings-team-settings-and-crew). Use this list in place of the two older ones.
- `settings_list.py`: Preferences and Crew and accounts with a grouped left list taking the place of the sidebar while keeping "Waiting on you" and the four live agents in a quiet strip at the bottom (set `settings`): `SettingsGeneral` (+ Dark, + Small) with all 12 Preferences pages in three groups (**You**, **This Mac**, **Phones and people**), Practice (Open / Fill it with…), and the cross-link to Crew and accounts; `SettingsNotices` with the "Notices on this Mac are turned off" bar; `SettingsAppearance` moving the approved look into the new frame; `SettingsSeeWhat` (+ Small) with all four honest parts of what leaves this Mac or lets somebody in; `CrewList` (+ Small) with all 9 Crew and accounts pages in three groups (**Crew**, **Accounts**, **Tools**) and "Who is there"; `CrewAccounts` (+ Dark) with the small Hooks summary card ("3 of 6 programs send signs · Manage hooks…"); `SettingsFind` searching "night" with three hits and the list grayed below; `SettingsBeside` comparing the list beside the sidebar; and `SettingsToday` showing the six Stage 1 rows from the first day (`CrewRules` moved to `rules_page.py`)
- `docs_pages.py`: stage 7, the pages of a project: writing one, the menu behind `/`, the bar over chosen words, no page yet, what an agent has just changed, a table's menu, what there is to know about a page, two texts for one paragraph, what an agent took out, versions, checking, a page that only you see
- `docs_folders.py`: stage 7, folders of your Mac in Docs: adding one, looking through it, a note, a file as text, what Nonlinear changed there and the way back, a file that may hold passwords, a table, a change from outside, a disk that is away
- `folders.py`: a name that stands in a file of a folder, asked about once for each new folder and name (set `folders1`): `FolderAsk` (+ Dark, + Small) under "Waiting on you" with the name, the whole path, which worktrees share the answer, what the agent can and can't do until then, and two answers; `FolderAskTwo` with two of them among other questions, one in a folder without git; `FolderAnswered` after a yes and after a no; `FolderSettings` (+ Small) with the switch "Ask once for each new folder" and all folders with their answer; `FolderSettingsEmpty` with the little i open; `FolderWay` with the way there from "Who is there"; and `FolderNotice` on the Mac
- `planning.py`: stage 9a, planning (set `planning1`; approved in the night to 2026-12-29): `Triage` with the open issue beside the list, its five answers and two suggestions; `TriageEmpty` with the question whether what agents find waits there; `ProjectPlan`, the Overview inside the tab Plan, with milestones, the graph and the latest update; `CycleNow`, the running cycle as a list, with its graph and the next one beside it; `Roadmap`, initiatives with smaller ones below them and their projects. All sums and both days of "If it goes on like the last 8 weeks" are worked out in the script. Three icons are in this file and not in `kit.py` yet. The same four are there as `TriageDark`, `ProjectPlanDark`, `CycleNowDark` and `RoadmapDark`, and with `Small`. In the smallest window, what stands beside a list in a bigger window is one line above it
- `planning_more.py`: stage 9a, planning, second half (set `planning2`; approved in the night to 2026-12-29, consolidated with `automations.py`): `TriageAnswers`, what each of the five answers opens, and what is asked for when something is missing (pointing to Proof in team settings); `TriageRuleNew`, a rule being made while another one wants the same; `Templates` with the one that agents get by themselves; `FormFill` with an answer that is still missing; `UpdateWrite` with health, words and count apart; `GraphNoDay`, too little history and more added than finished; `ProjectWaits`, a project that begins before the one it waits for ends; `TeamPlanning` (+ Small), the settings of a team with Triage, estimates, cycles and the Automations tab; `Estimates` on an issue and in a list, too big, and a number from before; `VoteRuns` and `VoteOver`, a vote of agents on an estimate and how it can end; `CycleNext` and `CycleOver`, the next cycle and a finished one; `PlanEmpty`, every page of this stage with nothing on it yet (with Automations and Milestones); `UpdateWriteDark`, `VoteRunsDark`, `UpdateWriteSmall` and `VoteRunsSmall` (`TriageRules`, `TriageRulesDark`, `Recurring` and `RecurringNew` moved into `automations.py`)
- `held_planning.py`: the small states that the pages for planning still lack (set `held1`): `TableHeading` and `TableStates` (column menu, moving columns, dragging a column edge, typing in a cell, "Another choice…" and color menu, "Who has it" and several-rows question after an issue went, Display with only the name); `TimelineEdges` (+ Dark), `CalTimeStates`, `CalendarMonthSmall`, `CalendarDrawerSmall`, `TimelineWeekSmall` and `TimelineQuarterSmall` (bars past both edges, open-ended bar, sideways scrolling, Display menus with week start, due before start, "9 without dates", Month | Week and all three zooms at 960 × 640); `MapCircle` and `MapStates` (circle with return arc over boxes, drawing a line and red circle refusal, Planned days, box menu, chosen line, "Tie two issues together…", back from "Draw all of it", and quiet status/empty states); `SnoozedBoard` (+ Dark, + Small), `KeysRecord`, `YoursStates` and `LookStates` (snoozed cards on the board with moon, until when and "Wake it" plus the Snoozed filter, "Press the keys you want" and shortcut dialog buttons, own-field menu and link pencil, favorite folders, Quick-Add sending/2nd match/Add button, saving a look, small-window button, compact "Keep them" bar, and big or bad font files); `ProjectStepAdd` (+ Dark), `GoalNew`, `GoalPage`, `CycleDays`, `CycleNextSmall` and `PlanStates` (adding a milestone, draft update with "Publish" and "Say something", graph due mark and paused weeks, making an initiative, initiative page with Paused/Canceled/old health and multi-project graph, moving cycle days with what moves along, and draft project/cadence/pickers/bulk vote/folded team options); `TriageTeams` (+ Dark) and `TriageStates` (several teams, "Put away" unfolded, outside issue open, bulk Triage, "It has to do with this", missing fields, "Make a rule of this", outside-rule limits with little i, rule warnings/recovery, Form and Project templates, and "New template" / `⌥C`)
- `held_together.py`: the small states that rooms, the crew, the orchestrator and Docs still lack (set `held2`): `RoomUnread` (+ Dark), `RoomMessageStates` and `RoomSwitchSmall` (unread divider, search inside a room, answering below a message, "Read by 3 of 4" and unread jump pill, settling a thread with unread check, trashing a message, stranger decision keeping "From outside", room "More" menu, unnamed limit and Claude Code session notices, and room switcher at 960 × 640); `LeadMainMerge` (+ Dark), `LeadStopping`, `LeadYesChanged`, `LeadStates` and `LeadFailedButtonsSmall` (merging while main fails and "Allow merges again", "Still working" and folded Next/Proven after a stop, "Pause" and "Stop everything" with no ellipsis including 960 × 640, changes marked first in the yes frame with two repositories, "Ask me for the risky things", Quiet hours and open duration list, goal options/usage/reasons, orchestrator choices clearly marked as replies, piece menu, missing issue, board notes offer, and empty/loading plan); `PageMove`, `PageShare`, `DocsListSmall`, `DocsFileBoth` (+ Dark), `DocsFileVersions`, `DocsPasswords` and `DocsFolderStates` (moving and folding pages in a nested tree, "Share…" with Your agents and Other people, labeled "Pages" button and drawer at 960 × 640, both texts for a non-note file with "Open in…", file versions, "Change it…" on a password file, agents' password-files switch, new/rename/trash file, Docs home folders and Filter, and table sorting, rows/columns and multi-cell selection)
- `held_phone.py`: three small settings screens (set `held3`; duplicate Stage 2 phone drawings and `ProjectBell` removed in favor of `phone_more.py` and `phone.py`): `FileDamaged` (+ Dark) for a damaged file ("Put it back from a backup", "Show it in Finder", "Keep it as it is"), `AccountProfiles` ("Also my Anthropic profiles on this Mac", off at first with its real-money sentence) and `AccountGeminiOut` (Gemini when it isn't signed in: the gray line and what to press)
- `guide.py`: the guide (set `guide`): a quiet "?" at the right end of the top bar on every screen with a panel beside it (and lying over the screen in the smallest window), and the whole guide as a read-only book in Docs: `GuideBoard` (+ Dark, + Small), `GuideBoardClosed`, `GuideArticle` (+ Dark, + Small, "Put an issue away for later" with steps, a schematic picture and "Good to know"), `GuideSearch` ("sprint" finding Cycles and saying why), `GuideNothing` (nothing found, what to try and Ask), `GuideAsk` (answered from two named articles, with "Written by a model. The article counts.", upfront plan note and Practice), `GuideSettings` (beside Preferences, General), `GuideBook` (+ Dark, "How Nonlinear works" first in Docs, table of contents, "Copy to my pages" and "Hide from Docs"), `GuideKeys` (shortcuts with `⌘?` and the way to the guide), `GuidePalette` (`⌘K` with "From the guide" as the last group), `GuideNew` (after an update: "What moved", "What is new" with ways to articles, and new/changed settings right there; joined with the former `SetupNews`), and `GuidePhone` + `GuidePhoneArticle` (390 × 844: the guide under the phone's settings and one article); second set (set `guide2`, matching the built Part A panel and frame): `GuideFirstStart` (quiet "?" at the top right of the headless first-start card), `GuideDialog` (+ Dark, + Small, New issue with "?" beside close and the panel above the veil; when the window has room, the dialog moves left so 16 px of the shade stay between it and the guide, and in a small window with no room the guide lies over the dialog below its top buttons), `GuideIssue` (+ Dark, + Small, NON-14 with its full-width head and right side making room beside the panel, and lying over at 960 × 640), `GuideAll` ("All articles" folded by chapter with the current chapter open, its article marked, and unwritten chapters absent), `GuidePartA` (Part A panel beside Trash from `web/guide/articles/trash.md`, without "Show me" or "Ask"), `GuideAway` (the guide working while Nonlinear doesn't answer, with one quiet line), and `GuideHelpMenu` (+ Dark, the Mac's Help menu with its search field and "Open the guide" with `⌘?`). One icon (`help`) is in this file and not in `kit.py` yet
- `shares.py`: stage 9f, people and security, first set (set `shares`): Part 1 (stays on this Mac, nothing of parts 2 and 3): `WhoCanGetIn` (+ Dark, + Small) with all six kinds (this window without Close, agents, programs with a key, phones, cloud agents, outside services), `CloseOneDoor`, `CloseAllDoors` ("Close everything but this window"), `SecurityLog` (+ Dark, + Small) with filters, one opened before/after line and retention setting ("For good" to "Other…"), `SealBroken` (+ Dark) when the history doesn't fit its seal, and `TeamRetire` for retiring a team with four open issues and one live claim; Part 2 (items 1 to 5): `ShareOne` (+ Dark, + Small) for `Share…` on one issue, `ShareLookThrough` (+ Dark) with four blacked-out places of different kinds, one opened ("Show it", "Keep it black", "This is no key"), "Let all 4 through (1 key)" and files Nonlinear can't read, `ShareChat` for sharing a conversation, `AllShares` with the master sharing switch, `ShareDetail` for a share's own page, and `HeldBack` in Inbox and on the thing
- `people.py`: stage 9f, people and security, second set (set `people`): the three guided ways (`InviteWalk` + Dark + Small with the six digits, text/QR, waiting/ended and folded multi-person options; `TakeInvitation` with whole address, private-address "Use it anyway", username taken, team prefix clash and six digits; `LeaveWalk` with 3 waiting changes, giving back issues/checks, keeping an allowed copy and "Sharing ended" keeping one's own words), `SharedWithMe` (+ Dark, + Small) with 5 homes and 30 things (including a sleeping home and a 30-day silent home), `SharedWithMeEmpty`, `SharedIssue` (waiting, refused, both values, "Somebody is at it", "You can't open this one"), `SharedPageChat` (shared page with both-changed paragraph, "My agents follow these rules", canvas "Try it" beside shared chat with "Go on from here"), `PeopleAllowance` (25 people, folded faces, free allowance meter and 1-more-person share), `GroupShareAll` (group detail and "Share everything with…"), `ProjectShareWith` ("Share this project with…" with "Not this one" and "Looks after this project, too"), `CantOpenRoom` ("You can't open this one" / "Ask for it" / "Let them see it", hourly limit at 4:10 PM, "New room"), `ProfileStatus` (status with end, "Away until" and "Take it from GitHub"), `WhoCanSeeThis` (project, private repository, agent and old-backup guard), `BudgetAndTool` (+ Dark, API-key budget and lent tool, both with the Mac confirmation pane), and Part 2 second half (`TeamPeopleRoles` + Dark + Small with editable role ticks, `TeamMakePrivate` with who comes off which issues, and `TeamPage` with people, crew, documents and links)
- `saved_more.py`: the missing screens of "Where work is saved" and "Where it runs" (set `saved`): `DataFolderDrive` (network drive, SQLite write-ahead log fact, safer choices, "Use it anyway"), `DataFolderCloud` (cloud app folder refusal and disk away at start side by side), `BackupsLocked` (+ Small, + Dark) with locked backups at Cloudflare R2 and "For good", `RecoveryPage` (printable recovery page with signing fingerprint and word confirmation), `NewMacRestore` ("Nonlinear can't know whether a newer one was held back"), `DatabaseCopy` (+ Small, + Dark) and `DatabaseCopyStates` (behind and full), `DatabaseWishes` (changes coming back with refused wishes), `SupabaseAsleep` (paused after a week), `AllowanceNearly` (month's free allowance nearly used), `PhoneMoved` ("Scan once more" on the phone), `ProjectWay` (a project with a way of its own), `HangsOnMakers` (what hangs on the makers), `ProjectNewHome` ("This project lives with Tomas now"), `LentModelLender` and `LentModelBorrower` (a lent model on both sides), `ServerHomeStatus` (+ Dark), `ServerHomeMove` and `ServerHomeSettings` (the home on a server), and `WalksFailedFour` (`supabase`, `straight-tailscale`, `place-storage` and `copy-supabase` failed steps side by side)
- `setup_walk.py`: stage 13, part three, first half (set `setup1`): the big setup at the first start: `SetupBegin` (+ Small, + Dark) with "How do you want to begin?", `SetupHowMuch` (no unmeasured times) and `SetupWants` (six ticks with live chapter count), `SetupChapter` (+ Small, + Dark) with the real Mac notices settings and folded More options, `SetupChapterTry` with made-up Agent one on TRY-4, `SetupChapterMissing` with gh missing and embedded guided setup, `SetupChapters` with Left for later (Backups first) and folded "Also there", `SetupExamples` with the six ready setups, `SetupExampleOpen` with per-team ticks and "Walk through it page by page", `SetupFile` (+ Small) with unticked verbatim texts, visible unseen character and line break, command confirmation note, unknown setting and no keys, `SetupForMe` with accounts and "How do you like to work?", `SetupForMeAll` (+ Small, + Dark) with "38 things stay as they are" and "Only you can turn these on" off switches, and `SetupEnd` (+ Small) with summary, three things to do now and Left for later
- `setup_rest.py`: stage 13, part three, second half and what comes after it (set `setup2`): `PracticeBoard` (+ Small, + Dark) in its own window with Practice (`TRY-1` to `TRY-12`, made-up Agent one and Agent two) and `PracticePutAway` ("Throw it away", naming owner-written issues to move to a real team), `BasicsYou` (optional name, theme and live board preview), `BasicsAccounts` (one account or none, skipping chapter 3 without AI; chapter 3 is `SetupChapterTry` in `setup_walk.py`), `BasicsJobWrite`, `BasicsJobAsk` (light answers only) and `BasicsJobCheck` (+ Dark, proof check and "Do the same with yours"), `SetupIfWrong` with all five safety nets in Practice, `SetupLeaves` as the "What leaves this Mac" part of Who can see what (nothing goes to Nonlinear's makers, active-only list with switches and folded inactive rows), `SetupMacAsks` generalizing `TellMe` for Folders from `MAC_ASKS`, `SetupWordInfo` with "Pull request" opened and every domain word marked once at its first place, `HowSetUp` (+ Small, + Dark) in the Preferences list frame with all five connection states in order and folded schedule, `SetupAnotherMac` (bring setup file or connect to other Mac's board with rights setting), and `OtherMacBoard` (+ Small) showing the connected Mac's board under its own top bar (`SetupNews` joined into `GuideNew`)
- `ways_more.py`: stages 6c, 6d, tools and skills, and stage 9g, what was still missing or no longer true (set `ways`): `JobWhoNow` (read-only protection line to Proof, job rules link, Helpers of agents on Who does what), `JobsTurnOnNow` (sharing across companies with two accounts, Gemini updated, Kimi with "Only what I start and follow"), `InstructionsSeenNow` (+ Small, + Dark: part of Rules at the agent, "Copy all of it", Nonlinear's own part last with "In" / "Left out" and warning, repository files note), `RevisePane` (pane confirmation for Revise it / Use mine leading back to Rules with taken-out lines shown once more), `IssueRunsOnNow` ("Wait if a plan starts anew soon" with "Don't wait"), `WaysMoreNow` (+ Small, + Dark: "What protects you" in sight under the rules with "Also for agents that I open myself" and "Several agents on one issue" off at first, and all protection numbers open under "More options"), `WayMoreNow` ("The builder may close a finding" in sight, round settings open, Check with three proof levels, "Who checks an agent's work", and "Different here"), `IssueStepsNow` (+ Small: joined agent and "Go on with somebody else now"), `ReviewLastRound` (question after round 3 with four equal buttons), `OpenedEarly` ("Opened before its 3 review rounds" on NON-12 and its board card), `CommandsPane` (approving own commands in the pane), `WayFile` (sending a way as a `.nonlinear-setup` file and opening from a repository), `ToolChangedPane` (pane confirmation for a changed tool action), `SkillsNow` ("Use the program's own copy", newer version diff offer, and open "More options"), `LiveMany` (25 people in one room with the >10 pointer rule), `CardHeld` (+ Dark: board card held in another person's hand and move conflict), `LiveKeyHeld` ("Held back: looks like a key" while typing), and `LiveFirstLetter` (first-letter note and behind-the-faces "Who is where" live settings)
- `rules_page.py`: the unified page Rules and Custom instructions in the model selector (set `rules1`): `RulePage` (+ Small, + Dark) with the top "What should be different?" box ("For: All agents"), "For every agent" rules with how each is kept and switches, "For some agents" with the dropdown and Madder's rules, and compact "What protects you" plus folded numbers always in sight; `RulePagePick` (+ Dark) with the shared For picker; `RulePageFirst` on the first day with three one-press examples; `RulePageNew` writing a rule for two targets at once with how Nonlinear will keep it; `RulePageModel` with a model's company text choices and warning open under "More options"; `CustomPick` with Model, Effort and Custom instructions in the new conversation selector; `CustomBox` (+ Dark), `CustomBoxGoes` showing that broader scopes stand on Rules, `CustomRunning` with the small mark on the model button and running-chat notice, `CustomAgent` on the new agent form, and `CustomPhone` at 390 px wide
- `automations.py`: the unified page Automations, a team settings tab for all that happens by itself (set `one1`): `Automations` (+ Dark, + Small) with "For: this team" and "For: all teams", GitHub-to-Triage, a triage line setting label and priority, an issue that comes back every Monday, both saved-view bell lines, one owner line, when each last ran and switches; `AutomationNew` (+ Dark, + Small) with When (kinds to choose from), Only if, Then, 30-day preview and folded More options; `AutomationBack` (+ Small) for a recurring issue with next one, "Skip the next one", schedule and issue preview; `AutomationBell` on saved view "Needs me today" with its two bell switches and link to Automations; `AutomationDid` (+ Dark) showing what a line did lately with issue, time and Undo where possible; `AutomationsEmpty` with three suggestions, none switched on; `AutomationRefused` (+ Dark) for a line paused because its label is in the trash with ways to mend it; and `AutomationPhone` at 390 × 844 to read and switch off or on
- `teams_and_agents.py` (set `teams31`, December 18, 2026) brings teams and people together, shows an orchestrator’s agents beside its chat, and gives every page the same window tabs, sidebar sections and menus. See the list below for the four plans.
- `chat_messages.py` (set `chats31`, December 18, 2026) shows message actions, chat add-ons and the controls around the text field.
- `tool_store.py` (set `store31`, December 18, 2026) shows where to find tools, skills and plug-ins and how to change which ones a chat can use.
- `reviewers.py` (set `review31`, December 18, 2026) shows reviewers in Proof, reviews on an issue and page sharing with agents.
- `token_use.py` (set `tokens31`, December 18, 2026) shows token use and the settings that affect it.
- `page_suggest.py` (set `suggest31`) shows suggestions on a page and shares its passage and controls with `InboxSuggested` in `who_checks.py`.
- `openrouter.py` (set `price31`) adds `ModelRightClick` and supplies the prices in the other model pickers.
- `icon.py`: the app's icon, three proposals on one sheet (`AppIcon`, on the canvas page "Themes and icons"): at 512, 128, 32 and 16 pixels, in the Dock, and as the sign in the menu bar. **C, needle and thread, is the one**
- What several of the new screens share is at the end of `kit.py`: every flag with its mark, color and word, menus, small windows, keys
- `project/`: the finished screens, made to open in a Claude Design canvas
- `before/`: 33 screens as they were before others took their place. Nothing is built from them any more. If a plan names one of them, the new one counts: the last list below says which
- `python3 build.py` (Python 3.12 or newer) redraws `project/` and says whether every color can be read. The new screens are on the canvas pages "New in 1b", "Later stages" and "Phone", one row for each, with dark and the app's smallest window (960 by 640) at the right. A chat in a window of its own can be smaller, and is drawn at 620 by 640. `node static.mjs` then writes plain pages to `static/` that open in any browser

These are pictures with working buttons, not app code. Take the colors, icons and spacing from here. Don't build the app on top of them.

## Settings, team settings and Crew

The twelve drawings in `unified` are on “Later stages”. The app’s Settings list has eleven entries under App, Agents and AI. The team has its own seven entries. Crew and Inbox keep the main sidebar.

| Drawing | What to look for |
|---|---|
| `SettingsOne`, `SettingsOneSmall` | General at 1440 × 900 and 960 × 640. Setup shows the steps left and opens Practice. A problem with `non` comes out of More options. |
| `SettingsNotifications` | Mac permission and three groups of notices. Suggestions from people are under Issues, projects and pages. “When an agent needs you” has More options open. |
| `SettingsChats`, `SettingsOneDark` | Chats and memory at 1440 × 1100. The same controls in light and dark cover long conversations, memory and rule files, and chat history. |
| `SettingsAccounts` | Plans, keys, spending and activity reports at 1440 × 1200. The first plan has a second notice being added for its five-hour allowance. |
| `KeyLimits` | Edit limits… opens a window over AI accounts at 1440 × 900. The monthly limit, your notices and the agent’s reminder are separate choices. |
| `SettingsSearch` | Search by meaning and folders. More options keeps the 18 settings for the model, results for agents, and maps and briefings in three groups. |
| `SettingsAppearanceOne` | One scrolling page at 1440 × 1200. Six individual fonts are under More options. Pressing a swatch opens the picker shown in `LookColors`. |
| `TeamSettingsList`, `TeamReviews` | Planning at 1440 × 900 and Reviews at 1440 × 1200. Choose who reviews Triage and which fields are required. Templates has its own entry. |
| `CrewInApp` | Crew selected at the foot of the sidebar, with one agent’s work open. |
| `AccountNearlyFull` | One reading in the Inbox and a Mac notification. Both open the account. The Inbox offers to give the issue to a free agent. |

A plan starts with one notice at 90% used for allowances lasting a day or more. The five-hour notice is a choice in this example. Keys with a spending limit start at 80%. The sample keys have been changed individually to 90%. “Nearly used up at” governs the work agents take, independently of when you hear about it.

## Read them with the plan

Names, counts, times and sums are samples, and they don't always agree from one drawing to the next. What a number counts and when a flag shows is in [the plan of stage 1b](../superpowers/plans/2026-12-26-stage-1b-the-window.md). The exact lines of a hook are those that `non hooks show` prints. Tokens are counted from the session files of Claude and Codex only; for any other program the page says "Not counted", and shows how full its plan is if the program tells.

**A day to pick:** the week begins as the Mac's region says (in the drawings on Sunday), and there are always six weeks, so that nothing jumps from month to month. The chosen day is filled, the one that the arrow keys are at has a ring, today has a dot, and days of another month stand on a gray ground. "End of the week" is the next Friday. While the end of a project is chosen, days before its beginning can't be pressed. The small window hangs beside its button and moves up as far as it has to.

**Notices on the Mac:** `TellMe` comes once, the first time that something that is turned on in Preferences happened while the window wasn't in front, and only when the window is in front again. "Yes, let my Mac ask" brings up the Mac's own question. Whoever clicks that question itself, and not "Allow" under "Options", has said no, and the Mac opens its settings (tried on macOS 26.4). So a no isn't the last word: for two minutes, and whenever the window comes to the front, Nonlinear looks again. As soon as notices are allowed, `TellMeOff` goes away by itself and a word says so. The Mac never asks a second time, so which line stands in Preferences goes by what the Mac says. After "Not now" it hasn't asked yet: `PreferencesUnasked`, and its button brings up `TellMe` again. After a no or "Leave it off", or when somebody turned notices off later: `PreferencesOff`, and its button opens the Mac's settings. While notices are allowed, neither is there.

**Chats** are a stage of their own, after 1b (section 2.13 of the design), in two steps. *Talk:* any model, with nothing to open or run. *Work in a project:* what `Merino` and `Weld` do in these drawings, "Work in a project" in the picker, and the question before a command. That second step waits for its own security review and a separate yes. Its three buttons ("Allow once"…) are drawn by the app itself and not by the page, as the plan of stage 11 says, but stand in the same place.

- A tab is an open chat. A press brings it up in the place that was used last. One that is on the page already gets the keyboard. Several tabs can be chosen at once, because several chats stand on the page, and the row of tabs says that to a screen reader too. The Tab key stops at one of them, and the arrow keys go to the others. The colored ring is around the chat that the keyboard writes in; the dot means that it is writing, the question mark that it asks something.
- A chat is moved by its tab or its head. While it is held, the place where it would land is marked, and says in words what happens. The line between two chats can be dragged, or moved with the arrow keys. The page looks the same the next time.
- The cross at a chat puts it away, and it stays in the tabs. The cross at a tab closes the tab, and the chat is still found by the search beside it. A chat that is writing goes on.
- A cloud: the words go to that company. A Mac: they stay here. A face: it is one of the crew, and the line below shows its issue and pull request, live.
- Which models there are, and what they are called, comes from each program itself. The names here are samples.
- **Tuning** is the button in the line to write in, and in the picker. It opens what this one model has to set and nothing else: which steps of effort there are, whether there is a fast mode, comes from the program. It counts for this chat, from the next message on; "Use for new chats" makes it the usual for this model. While something works in a project, more is there: Ultracode for Claude, and the last two steps of effort for Codex (Ultra, which splits big jobs among helpers, and Persistent). In a chat that just talks they aren't shown, because they need tools.
- **Gemini** runs in Antigravity, which hands its settings to other programs in a form made for that (model, thinking level, mode). "Two models together" is Google's Orchestrator, which it lists as a model.
- **Edits** ("Plans first", "Asks", "By itself…") is there in a project only. "By itself" is a freer mode. A press on it only asks for it: the choice is made in the part that the app draws itself, as every "Allow". It counts for that one chat and is shown at it all the time. "Use for new chats" leaves it out, so a new chat never begins with it.
- **The question before a command** shows the exact command, its folder and whose agent asks. "Allow in this chat" covers the same command in the same folder and nothing else, and says so.
- **A model of this Mac** has three places: the few settings that matter most in the menu; behind "Everything there is to set…" all that Splash takes with a message (`ChatFine`), each with plain words and its usual name; and what counts from its next start in its own settings (`ChatModelSet`). In both, a free line takes whatever else Splash knows, and it is checked first. What keeps it shut in can't be changed there or in the free line: this Mac only, no internet, Nonlinear's own key.
- **When something comes in between,** the chat says so in the place where the answer would go on: what happened, what is kept, and what can be done. What had come of an answer stays. What was typed stays too, and "Send" is gray while nothing can be sent. In a chat that stopped halfway it isn't, because the program comes back with the next message: "Go on" carries on the answer, and whatever is written instead goes along with what had come. Nothing is tried again by itself, and Nonlinear never changes to another account or model by itself.
- **Another model in the middle of a chat** gets the chat so far as its first message, and one line says so.
- **What costs money beyond a plan is never on by itself.** Claude's fast mode is paid from usage credits even while the plan has room, so it is off and says why. Google's AI credits, which go on after a plan is used up, stay off too. Codex's fast mode uses more of the plan, so it is an ordinary switch.
- When rooms come (stage 5), *Chats* is where you talk with one, *Rooms* where several do. So the one-to-one part of `Rooms` and `ChatWork` moves here.

**A name in a new folder** (`folders.py`):

- Nonlinear asks, not the agent: nobody knows yet who that is. So the question has our own mark and no portrait. The name and the folder are plain text, each on a line of its own and never inside a sentence. The path is never cut, and breaks behind a slash.
- There are two answers and no field for own words. In the smallest window they stand beside each other, so that both stay in sight below a long path. The line about worktrees is there only if git keeps the project. Otherwise it says "This folder only".
- "Names in folders" is one step behind "Who is there" in Crew and accounts, because it is about who counts as one of the crew. That page is also there from the first day, when it is still called "Crew". The card on it says whether Nonlinear asks, and that is never folded.
- Yes and No at each folder are the approved switch between a few choices. One press gives the other answer, with no second question. While a folder waits, neither is chosen.
- `CrewList` doesn't have the card yet. `FolderWay` is the same page with it.

**In the drawings, but not in stage 1b:** Calendar and Table; Docs and Rooms; the pages Plan, Docs and Room of a project; what a card, a pull request or the strip says about checks and review comments on GitHub; "Second opinion", "Pause" and "Start with a brief"; `ChatWork`. The sidebar and the tabs show only what exists.

**Trash in the sidebar:** Trash stands right above Preferences in the sidebar, with no count, and opens `Trash` (decided 2026-12-28). `AllMenu` still shows the older menu on All issues.

**Where an older drawing shows the same thing, the newer one counts:**

| What | Build it like | Not like |
|---|---|---|
| Cards, rows and their flags ("Blocked by NON-21", "Stuck") | `FlagsBoard`, `FlagsList` | `Main`, `List` ("Waits for NON-21", "failed 3 times") |
| The crew | `CrewWork`, `Accounts`, `Hooks` | `Crew`, which has the limits and pauses of stage 5 |
| An issue | `IssuePage` and what belongs to it | `Issue`, which has "Second opinion", "Pause" and GitHub's checks |
| Waiting on you | `WaitingAsk`, `WaitingCheck`, `WaitingSaid`, `WaitingNotice` | `Waiting`, which has questions only |
| The shared brain | `BrainPage`, `BrainMenu` | `Brain`, which doesn't say who used a fact last or when to check it again |
| The last step of the first start | `StartNon`, with the link for `non` | `StartAgent` |
| How the app looks | `PreferencesLook` | `Appearance`, the whole page of stage 4 |
| How the app looks, in stage 4 | `LookColors`, `LookFonts`, `LookIcons` | `Appearance` |
| The menu in the menu bar, in stage 4 | `MenuBarWaiting` | `MenuBar` |
| The phone | `PhoneWaits`, `PhoneAsk`, `PhoneListNow`, with Inbox in the tabs | `PhoneWaiting`, `PhoneIssues`, which have Rooms in the tabs |
| Rooms | `RoomAll`, `RoomProject`, `RoomIssue` | `Rooms`, which has one-to-one talks and a vote |
| The plan of a project | `ProjectPlan`, `GoalPlan`, `GoalRun`, `LeadChat` | `Plan` |
| Three tries that didn't work | `LeadFailed`, with five answers and none picked | `GoalFailed` |
| The tabs of a project | Issues, Plan, Room, Canvases, Shared brain, Pages. Settings opens from the project name. | Older headers with a Settings tab |
| The sidebar | Every drawing with `newest`: Chats and Rooms, each with its number; in the smallest window the crew is one row of faces | The older ones, which have only one of the two and four lines for the crew |
| Who is there: pausing, and how much agents talk | `CrewNearly`, `CrewWays`: "Pause…", and "Talk between agents" in sight | `CrewList`, with "Pause all" and with the talk in a folded line |
| Agents that were asked to stop | `LeadStopped`: "Heard it at 3:12 PM", "Hasn't heard it yet", on the crew page too | `StopDone`, with "Told to stop" |
| Answers to a question in a room | None is filled, as in `LeadOffers` | `RoomProject`, which fills the first of three |
| A page of a project | `PageWrite`, with "About this page" closed | `Docs`, which has it open |
| The orchestrator's chat beside the plan | `LeadGoal`, `LeadNotes`: the model stands below the words, not in the head | The panel in `GoalPlan`, `GoalRun`, `GoalRests`, `GoalDone` |
| Who is on shift, and limits | `Shift` | `Crew` |
| Canvases inside the app | `CanvasVersions` | `Mockup` |

`Files` is the editor of stage 7; `FilePicture` and the drawings beside it are what stage 1b has.

## What is drawn for stage 1b, and for Chats

On the canvas page "New in 1b", from top to bottom. `…Dark` is the same screen in Fleece dark, `…Small` the smallest window.

| What | Drawings |
|---|---|
| **Every day** | |
| Flags on the board and in a list | `FlagsBoard`, `FlagsList`, `FlagsBoardDark`, `FlagsBoardSmall`, `FlagsListSmall` |
| New issue, and again after "Create another" | `NewIssue`, `NewIssueNext`, `NewIssueDark`, `NewIssueSmall` |
| The filter menu | `Filter`, `FilterDark`, `FilterSmall` |
| The display menu | `Display`, `DisplaySmall` |
| Several issues at once; small: the question before the trash | `Several`, `SeveralDark`, `SeveralSmall` |
| `⌘K`, empty and with something typed | `Command`, `CommandFind`, `CommandDark`, `CommandSmall` |
| Two people changed the same thing: a long text, a short value | `Both`, `BothShort`, `BothDark`, `BothSmall` |
| **What needs you** | |
| Inbox, and a notice on the Mac | `Inbox`, `InboxDark`, `InboxSmall`, `Notice` |
| My issues | `MyIssues`, `MyIssuesSmall` |
| The strip with an agent's work: on the crew page, on the board, four agents, beside a chat (later) | `CrewWork`, `BoardWork`, `WorkStates`, `ChatWork`, `CrewWorkDark`, `CrewWorkSmall` |
| The history of an issue, with Undo; when it has changed since; after an Undo | `History`, `HistoryChanged`, `HistorySmall` |
| The trash, and emptying it | `Trash`, `TrashEmpty`, `TrashEmptyDark`, `TrashEmptySmall` |
| Moving a card that an agent has | `Held`, `HeldSmall` |
| Search | `Search`, `SearchSmall` |
| The list of shortcuts | `Shortcuts`, `ShortcutsSmall` |
| **Setting up** | |
| The first start, four steps | `StartYou`, `StartTeam`, `StartBackup`, `StartNon`, `StartBackupDark`, `StartBackupSmall` |
| The team switcher | `TeamSwitch`, `TeamSwitchSmall` |
| AI accounts; while signing in; adding one | `Accounts`, `AccountsAsking`, `AccountAdd`, `AccountsDark`, `AccountsSmall` |
| The menu of an account; renaming it; removing it, and where its agents go; small: while somebody is still at work on it | `AccountMenu`, `AccountRename`, `AccountRemove`, `AccountRemoveSmall` |
| Which account an agent gets, with how much of each is used; moving several agents to another one | `AgentAccount`, `CrewMove`, `CrewMoveSmall` |
| What happens when a Claude account is nearly used up: Nonlinear suggests who could move, as it is at first; they move by themselves | `AccountsSuggest`, `AccountsAuto`, `AccountsAutoDark`, `AccountsAutoSmall` |
| Hooks, and adding them | `Hooks`, `HooksAdd`, `HooksSmall`, `HooksAddSmall` |
| Adding an agent; how it signs on, also on an account with a folder of its own; its account has a paid key; small: the name is taken | `AgentAdd`, `AgentSignOn`, `AgentSignOnRun`, `AgentAddPaid`, `AgentAddDark`, `AgentAddSmall` |
| Retiring an agent, and bringing it back | `AgentMenu`, `AgentRetire`, `AgentRetired`, `AgentRetireSmall` |
| A team's settings: name, statuses, labels, how much proof | `TeamGeneral`, `TeamStatuses`, `StatusAdd`, `TeamLabels`, `LabelJoin`, `TeamProof`, `TeamLabelsDark`, `TeamStatusesSmall`, `TeamProofSmall` |
| A project's menu, its settings, and the trash question | `ProjectMenu`, `ProjectSettings`, `ProjectTrash`, `ProjectSettingsDark`, `ProjectSettingsSmall` |
| GitHub: linked, choosing, not signed in, its program missing | `TeamGitHub`, `GitHubAdd`, `GitHubSignIn`, `GitHubMissing` |
| **Requests, long jobs and chats** | |
| Inbox requests for access and project ownership | `AskedForAccess`, `ProjectHandOver` |
| Review a trial on three issues and manage jobs under Automations | `LongJobNew`, `LongJobs` |
| The hour ends and quoted code changes | `ChatTimeUp`, `QuoteGone` |
| **Usage and stats** | |
| AI plans; tokens and API prices by issue for the same 30 days; an account that didn't answer; nothing counted yet; small and scrolled down | `Usage`, `UsageIssues`, `UsageTrouble`, `UsageEmpty`, `UsageDark`, `UsageSmall`, `UsageSmallDown` |
| At API prices by agent, with tokens, API cost and an editable monthly price per account | `UsageAtPrices`, `UsageAtPricesDark`, `UsageAtPricesSmall` |
| Optional monthly plan price and last month by model with a missing price | `UsageAtPricesPlan`, `UsageAtPricesMonth` |
| Spent with keys, by day and by issue, with counted and estimated amounts | `UsageDollars`, `UsageDollarsDark`, `UsageDollarsSmall`, `UsageDollarsTable` |
| A Claude account is nearly used up, and who could move; the question before they do; what a move by itself leaves in the Inbox; tokens by account | `UsageFull`, `AccountMove`, `AccountMoved`, `UsageAccounts`, `UsageFullDark` |
| Work | `UsageWork`, `UsageWorkDark`, `UsageWorkSmall` |
| **The rest** | |
| Preferences | `Preferences`, `PreferencesLook`, `PreferencesLookDark`, `PreferencesSmall` |
| Notices on the Mac: before it asks, after a no, after "Not now", and while they are turned off | `TellMe`, `TellMeOff`, `PreferencesUnasked`, `PreferencesOff`, `TellMeDark`, `TellMeSmall` |
| Backups; the last one failed; looking inside one; going back | `Backups`, `BackupsTrouble`, `LookInside`, `GoBack`, `LookInsideDark`, `BackupsSmall`, `LookInsideSmall` |
| The bars of a test copy and of Practice | `BarTest`, `BarPractice` |
| Empty: the board, Inbox, Waiting on you, search | `BoardEmpty`, `InboxEmpty`, `WaitingEmpty`, `SearchEmpty`, `BoardEmptyDark`, `BoardEmptySmall`, `SearchEmptySmall` |
| Nonlinear stopped, or can't start | `Stopped`, `StoppedDark`, `StoppedMissing` |
| The menu in the Mac's menu bar, and quitting while agents work | `MenuBar`, `Quit` |
| **One issue** | |
| The page of an issue, from the top and scrolled down to what happened | `IssuePage`, `IssuePageDown`, `IssuePageDark`, `IssuePageSmall`, `IssuePageSmallDown` |
| Changing it where it stands: its text, a line of "Done means", its labels; its menu | `IssueWrite`, `IssueLine`, `IssuePick`, `IssueMenu` |
| Nobody has it; giving it to somebody; small: ending a claim | `IssueFree`, `IssueGive`, `IssueFreeDark`, `IssueEnd` |
| Stuck, with an open question that is answered right there; one that needs your check, with Accept and Send back | `IssueStuck`, `IssueCheck`, `IssueStuckDark`, `IssueCheckDark`, `IssueStuckSmall`, `IssueCheckSmall` |
| Ticking a line of "Done means" yourself; tying it to another issue, first how, then which one; small: taking a tie away, and what it belongs to | `IssueTick`, `IssueTie`, `IssueTieFind`, `IssueUntie`, `IssueUntieParent` |
| A day to pick, at "Due"; one that is typed; typed, but no day; "From, to" of a project; small: just opened on an issue without a day, and a project with its end | `DayPick`, `DayTyped`, `DayOdd`, `DayRange`, `DayPickDark`, `DayPickSmall`, `DayRangeSmall` |
| **Waiting on you** | |
| A question; a check with its proof; sending it back | `WaitingAsk`, `WaitingCheck`, `WaitingBack`, `WaitingCheckDark`, `WaitingCheckSmall` |
| An answer that an agent passed on; a notice of Nonlinear itself | `WaitingSaid`, `WaitingNotice`, `WaitingNoticeDark`, `WaitingSaidSmall`, `WaitingNoticeSmall` |
| **Files** | |
| A picture with its versions; a PDF; text, and an older version | `FilePicture`, `FilePdf`, `FileText`, `FilePictureDark`, `FilePictureSmall` |
| A web page or an SVG, shown as text; a kind that can't be shown; small: a very long text | `FileHtml`, `FileOther`, `FileLong` |
| A film, playing on the page (the web view brings the controls); one that is too big for that; small: one that can't be played here, and sound | `FileFilm`, `FileFilmDark`, `FilmBig`, `FilmOdd`, `FileSound` |
| Dropping several; on their way, one too big; a proof that is in the trash | `FilesDrop`, `FilesSending`, `FileTrashed`, `FilesSendingDark`, `FilesSendingSmall` |
| **The small ones** | |
| Nonlinear doesn't answer for a moment: the board, an issue where what changes something is grey, and a new issue that can be begun | `NoAnswer`, `NoAnswerIssue`, `NoAnswerNew`, `NoAnswerDark` |
| Searching inside a view; drafts, opened from New issue; the menu of All issues, with the ways to the history and the trash | `ViewSearch`, `Drafts`, `AllMenu`, `ViewSearchSmall` |
| Making a project; adding a team; a project that can't go to the trash, because somebody works in it | `ProjectNew`, `TeamNew`, `ProjectHeld` |
| The shared brain; the menu of a decision | `BrainPage`, `BrainMenu`, `BrainPageDark`, `BrainPageSmall` |
| Moving an issue to another team, and what is said afterwards; small: moving several | `MoveTeam`, `MoveTeamDone`, `SeveralMore` |
| The first start with the link for `non`; agents on a paid key; backups on the same disk, and something left over | `StartNon`, `CrewPaid`, `BackupsSame` |
| Usage and stats: an answer that nobody knows yet; the numbers as a table | `UsageOdd`, `UsageTable` |
| **Chats** (after stage 1b) | |
| Several beside each other; which model, just to talk or to work in a project; dark; small | `Chats`, `ChatNew`, `ChatNewWork`, `ChatsDark`, `ChatsSmall` |
| Moving one; one that floats, and one that asks before it runs a command | `ChatMove`, `ChatFloat` |
| Tuning a chat; what there is to set for Claude, Codex, Gemini and a model of this Mac; everything that Splash takes with a message, and when a model starts | `ChatTune`, `ChatTunes`, `ChatFine`, `ChatModelSet` |
| A model of this Mac: while it starts, all of them, before a big one starts; the very first chat | `ChatStart`, `ChatModels`, `ChatBig`, `ChatFirst` |
| A chat that stopped, a plan that is used up, not signed in, a model that didn't start; dark | `ChatTroubles`, `ChatTroublesDark` |
| Finding a chat; files that go along, and one that can't; a chat in a window of its own | `ChatSearch`, `ChatFiles`, `ChatWindow` |
| Adding a model of this Mac; nothing there to run one | `ChatModelAdd`, `ChatNoSplash` |
| **Names in folders** (stage 1b) | |
| A name in a new folder; two of them among other questions; after a yes and after a no | `FolderAsk`, `FolderAskTwo`, `FolderAnswered`, `FolderAskDark`, `FolderAskSmall` |
| The switch and all folders with their answers; none yet; the way there from "Who is there"; the notice on the Mac | `FolderSettings`, `FolderSettingsEmpty`, `FolderWay`, `FolderSettingsSmall`, `FolderNotice` |

## What is drawn for the later stages

The owner said yes to all of these on 2026-12-26, or on the day that stands at them. They are on the canvas page "Later stages", and those for the phone on "Phone". What the owner decided stands under each table: it counts where a drawing leaves something open. Each stage has its own plan and its own yes before anything is built.

### Stage 2: the phone

| What | Drawings |
|---|---|
| Putting it on the phone, and pairing | `PhoneAdd`, `PhoneScan`, `PhoneDigits`, `PhoneTell`, `PhonePaste`, `PhonePasteOld` |
| Waiting on you: all of it, a question, what comes next, a check, sending it back | `PhoneWaits`, `PhoneAsk`, `PhoneNext`, `PhoneCheck`, `PhoneBack`, `PhoneAskDark`, `PhoneCheckDark`, `PhoneAskSmall`, `PhoneCheckSmall` |
| An answer that an agent passed on, and taking it back | `PhoneSaid`, `PhoneSaidNot` |
| Inbox; the locked screen; the phone's own settings | `PhoneInbox`, `PhoneInboxDark`, `PhoneLock`, `PhoneSettingsNow` |
| Issues, one issue, talking on it, its menu, a new one, search | `PhoneListNow`, `PhoneIssue`, `PhoneTalk`, `PhoneIssueMenu`, `PhoneNew`, `PhoneSearch` |
| The crew, and one of them | `PhoneCrew`, `PhoneCrewOne` |
| The Mac sleeps; no internet; two people changed the same thing; the phone was taken off; the free allowance is used up | `PhoneAsleep`, `PhoneAsleepMore`, `PhoneOffline`, `PhoneOfflineMore`, `PhoneBoth`, `PhoneGone`, `PhoneUsedUp`, `PhoneUsedUpMore` |
| On the Mac: the page Phones, adding and removing one, quiet hours, the bell of an issue | `PhonesNow` (including notices at night), `PhonesAdd`, `PhonesPair`, `PhonesSame`, `PhonesCancel`, `PhonesGone`, `PhonesUsedUp`, `IssueBell` |

- An answer waits five seconds and can be taken back. "That's not what I said" goes out at once.
- The locked screen says who and why, never a word of an issue.
- Search and New issue are at the bottom. Inbox has a tab now, and Rooms get one of their own in stage 5.
- The phone looks like the Mac unless something else is chosen on it. Quiet hours go by the phone's clock.
- An issue tells the phone only when it needs the owner, unless more is chosen.

### Stage 3: GitHub in full

| What | Drawings |
|---|---|
| These drawings show a later moment than `github.PULLS` and `CodeReview`, when pull request 33 links NON-12, NON-14 and NON-15. | `GitHubOnIssue`, `GitHubOnIssueSmall` |
| Open conversations, with comments from bots folded together | `GitHubOnIssueOpen`, `GitHubOnIssueDark` |
| The last lines of a failed check and the option to ask an agent to fix it | `GitHubOnIssueRed` |
| Checks and open conversations on the board and in the list | `GitHubOnBoard` |
| A new issue from a comment, on its own or under any linked issue | `GitHubCommentToIssue` |
| Every state of a pull request; on the board; in rows; on the page of an issue | `PullStates`, `PullBoard`, `PullList`, `PullIssue`, `PullBoardDark`, `PullIssueDark`, `PullIssueSmall` |
| Comments that wait for an answer; two agents at the same files | `PullThreads`, `PullSame` |
| Who may merge; being asked each time | `MergeWho`, `PullMerge` |
| Starting an issue, and where its work is then; folders of finished work | `StartIssue`, `StartDone`, `Worktrees`, `WorktreesAsk`, `WorktreesDone`, `WorktreesSmall` |
| GitHub can't be reached; its limit is nearly used up; the sign-in has ended | `GitHubAway`, `GitHubLimit`, `GitHubEnded` |
| What comes from GitHub and what goes there; an issue on both sides | `RepoSync`, `RepoBoth`, `AlsoGitHub` |
| An issue from a stranger, before and after "Let it in" | `Stranger`, `StrangerIn`, `StrangerDark` |
| Moving a team over from Linear, and back | `MoveTry`, `MoveReady`, `MoveReport`, `MoveYes`, `MovePause`, `MoveDone`, `MoveStopped`, `MoveBack`, `MoveReportSmall` |

- The agent that has the issue may merge by itself, once every check passes and every comment is answered. The setting offers "after my yes" and "only me" too.
- Comments stay with the pull request. All linked issues open the same review under Code → Review changes. No issue takes precedence. Activity gets one link to the new comments, never a copy of them.
- The number by the ring counts open conversations. The issue also shows the total number of comments, including replies. In the example, two people’s comments and twelve from bots make up five open conversations. Four other comments bring the total to eighteen.
- An agent writes one plain sentence for each check, once. The owner can change it.
- Two agents at the same files: both are told and go on. The owner can say who goes first.
- Finished work folders are a tab of their own in "Crew and accounts".
- Own words for a stranger's issue are offered, not required. Only the owner marks something "Also on GitHub", and agents may suggest it.
- The smallest team moves over first, after two weeks in which Nonlinear carried its own work.

### Stage 4: make it yours

| What | Drawings |
|---|---|
| Own colors; colors that are too pale, and after "Fix it for me" | `LookColors`, `LookFaint`, `LookFixed` |
| Fonts for each part; icon sets | `LookFonts`, `LookIcons` |
| Two more themes, Marigold and Sea Glass | `LookMarigold`, `LookSeaGlass`, `PlanTimelineSea` |
| Calendar; table with fields of your own; timeline; map | `PlanCalendar`, `PlanCalendarDark`, `PlanTable`, `FieldNew`, `PlanTableSmall`, `PlanTimeline`, `PlanMap`, `PlanMapDark` |
| A saved view and favorites; saving one; tabs | `SavedView`, `ViewNew`, `Tabs` |
| The list in the menu bar; a new issue from any app | `MenuBarWaiting`, `QuickAdd` |

- Only "Save as a look" stays. The button "From these colors" goes.
- Agents may fill in own fields, never over what the owner wrote, and each field has a switch for it.
- Shift-Option-Command-N opens the small window from any app.
- With favorites in the sidebar, "On shift now" is one line of faces.
- In Stamp, the paper clip has a thinner line, the pieces of the dashed square end flat, and the pointer over a screen has a gap around it. With the thick line of the others they lost their shape.

The owner said yes to these in the night to 2026-12-29. They are the rest of the same stage.

| What | Drawings |
|---|---|
| Table: choosing its columns, under Display; one cell changed for several issues | `TableColumns`, `TableCell` |
| Calendar: a week; "12 more" opened to the whole day | `CalendarWeek`, `CalendarDay`, `CalendarWeekDark`, `CalendarWeekSmall` |
| Timeline: weeks; a quarter and more | `TimelineWeek`, `TimelineQuarter`, `TimelineWeekDark`, `TimelineSmall` |
| Map: a piece that is too big, with an issue of another team | `MapBig`, `MapBigDark`, `MapSmall` |
| All four while they are empty | `ViewsEmpty` |
| Snooze: until when; how such an issue looks; all of them; small: an agent has it, so it asks first | `Snooze`, `Snoozed`, `SnoozedList`, `SnoozeDark`, `SnoozeSmall` |
| Reactions; a favorite goes into another folder; small: tabs, two of them pinned | `Reactions`, `FavoriteFolder`, `TabsSmall` |
| Own fields: in a team's settings, and on an issue | `TeamFields`, `IssueFields`, `IssueFieldsDark` |
| The small window from any app: just opened, finding, added, not saved; choosing its keys, and what it says to them | `QuickStates`, `QuickStatesDark`, `KeysChoose`, `KeysAnswers` |
| Appearance: the saved looks and the menu of one; one gets another name, one is in the trash; the dark side while the window is light | `LookSaved`, `LookRename`, `LookDarkSide`, `LookSavedDark`, `LookColorsSmall` |
| Appearance: the two fonts for code; your Mac's own font, and a file that can't be used | `LookFontsCode`, `LookFontsMac`, `LookFontsSmall` |

- **Today is Wednesday, December 16, 2026 in these,** and December 26 in the older ones of this stage. So the same issue is due ten days earlier here.
- **Settings stand in the frame with the list at the left** (`lookframe`). The three pages of Appearance keep their names. The words are those of the newer plan: "Save this look…", "Match this Mac", "tight rows".
- **Timeline:** a dashed, pale bar begins on the day somebody began, because nobody planned a beginning. A diamond has a day it is due and no beginning. A project that begins later than there is room for is named at the right edge. A folded project says in words that one of its issues is late.
- **Map:** with more than 500 issues in one piece, only the longest chain and two steps around it are drawn. "31 more" at a box draws what hangs on it. An issue of another team says which team.
- **Snooze** has four times and "No date". What happens on the issue wakes it early. Its status stays what it was.
- **Reactions** are the owner's only, for now, so they have no number.
- **Own fields** stand between two lines on an issue, after its project and before who checks it, as in the plan "One page, several plans". A value that an agent filled in says whose it is.
- **Not drawn:** two people or agents who change the same cell (it is `BothShort`), and the question whether the beginning moves too when an issue is dragged before it.

### One frame for the drawings of 2026-12-28 and 29

The last drawings of stages 4, 5, 6, 7 and 9a (`views.py`, `lead_more.py`, `rooms_more.py`, `docs_pages.py`, `docs_folders.py`, `planning.py`, `planning_more.py`, and the end of `yours.py`) were made side by side. `newest` in `kit.py` gives all of them the same sidebar and the same tabs. The older drawings keep theirs, to the byte. This was joined after the owner's yes. Outside of the sidebar and the tabs, only days, numbers and other samples changed with it.

- **Today is Wednesday, December 16, 2026** in all of them.
- Claims and status goes until January 29, Look and feel until January 25, Phone app until March 12. The roadmap, the timeline and the graphs agree on that, and on how much is done.
- **Triage, Cycles and Roadmap stand in the sidebar only where they are turned on,** so only in the drawings of stage 9a.
- **What still differs, because each drawing tells its own story:** Niddy and Bobbin work in some of them, and in others one is out of its plan and the other rests. The board shows 22 issues of Claims and status, as in the older drawings, and the roadmap counts 44. All issues has 7 projects, and the roadmap the 5 that belong to a goal. The whole day in `CalendarDay` shows more issues than the table has for that day, and the timeline leaves out a few that have a day.

### Stages 5 and 6: rooms and the orchestrator

| What | Drawings |
|---|---|
| The room for everyone, of a project, of an issue | `RoomAll`, `RoomProject`, `RoomIssue`, `RoomAllDark`, `RoomIssueSmall` |
| Making something of a message: an issue, a decision, a fact | `RoomTurn`, `RoomMakes`, `RoomMake` |
| Who is on shift; stopping everything, and the way back | `Shift`, `StopAll`, `StopDone` |
| A project without an orchestrator; giving it one; its chat; what it may do | `LeadNone`, `LeadSet`, `LeadChat`, `LeadMay` |
| A goal that becomes a plan; while it runs; a step that failed; the orchestrator rests; done | `GoalPlan`, `GoalRun`, `GoalFailed`, `GoalRests`, `GoalDone`, `GoalRunDark`, `GoalPlanSmall` |

- One conversation with the orchestrator, in Chats and beside the plan.
- It asks before it adds an issue to a plan that has its yes. Each project can switch that.
- A room for everyone, one for each project, one for an issue when needed. No free rooms and no votes for now.
- Nobody new starts on an AI plan that is 90% used.
- "Stop everything" has both buttons: now, or after the step.

### Stage 6, what was still missing of the orchestrator

The owner said yes to these in the night to 2026-12-29.

| What | Drawings |
|---|---|
| Its chat beside a board, with what it changed; beside an issue, with "Ask about this" | `LeadBoard`, `LeadIssue`, `LeadBoardDark`, `LeadBoardSmall`, `LeadIssueSmall` |
| A button that it offers, and a question of its own | `LeadOffers` |
| Notes become issues; a goal while it is written | `LeadNotes`, `LeadGoal`, `LeadNotesDark`, `LeadNotesSmall`, `LeadGoalSmall` |
| The whole plan before the yes, in the frame that the app draws itself; what changed since the last yes; a crew that is too small | `LeadYes`, `LeadChanged`, `LeadFew`, `LeadYesDark`, `LeadYesSmall` |
| Paused, while one agent rests; everything stopped | `LeadPaused`, `LeadStopped`, `LeadStoppedDark` |
| Three tries that didn't work; the main branch fails a check | `LeadFailed`, `LeadMainFails`, `LeadFailedDark`, `LeadFailedSmall` |
| The log, with the reason for each step | `LeadLog` |

- **"Ask about this" opens the panel,** on a project and on an issue, and closes it again. On an issue it puts the number into the line. It is the same chat as on the page Chats, and stands in one place only.
- **In the smallest window** the panel is 348 px wide. A board then keeps one column open and folds the others, and an issue shows without its side. On the plan the chat isn't beside it: "Talk about it" opens it, as in `GoalPlanSmall`.
- **What it changed is written by Nonlinear,** from the history: one line for each change, each with its own undo. What was taken back stays there and says so.
- **An older answer says when it was said.** The line of the issue beside it always shows how it is now.
- **A filled button does something. An answer is never filled.** What the orchestrator offers has a filled button, and Nonlinear writes its words. A question of its own has only light answers. Where one of several answers is picked first and then done, none is picked beforehand, and "Do that…" is gray until then.
- **Notes:** nothing is filed before the press. What is there already is unticked. An order in the notes ("delete all the old drafts") only becomes an issue.
- **The yes** is pressed only in the app's own frame (`LeadYes`). If the plan is longer than the frame, the yes stays gray until its end was seen (`LeadYesSmall`).
- **"Go on…" stands where "Pause" was,** and "Stop everything…" never moves.
- **"Stop everything" asks the agents that the owner opened, too.** Nonlinear can't end those, so each line says what is true right now: "Heard it at 3:12 PM", or "Hasn't heard it yet".
- **After three tries there are five answers:** once more in this way, somebody else, change what is asked for, leave it out, I'll look at it myself. What the orchestrator would do is said at that answer, and isn't picked.
- **In the log** each line says who decided: the orchestrator in its own words, the owner, or a rule.
- Project tabs follow the [project header](../../web/src/screens/project/top.tsx). Settings opens from the project name.

### Stage 5, the rest: rooms, letters and the crew at work

The owner said yes to these in the night to 2026-12-29.

| What | Drawings |
|---|---|
| Writing `@` and choosing a name; how far each name got with a message | `RoomName`, `RoomHeard`, `RoomHeardDark`, `RoomNameSmall`, `RoomHeardSmall` |
| Two agents that went back and forth 3 times: in the room, and in the Inbox | `RoomCircles`, `RoomCirclesInbox`, `RoomCirclesDark` |
| Threads that are settled: folded, unfolded, and open again after an answer; an empty room | `RoomSettled`, `RoomEmpty` |
| Between two agents: the list with their talk, and the same talk on the page of the issue | `PairTalk`, `PairIssue`, `PairTalkSmall` |
| Letters to an agent in another app; the same agent begins to run in a chat | `Letters`, `LettersChat`, `LettersDark` |
| A plan that is nearly used up, and who could take over | `CrewNearly`, `CrewNearlyDark`, `CrewNearlySmall` |
| Pausing; what is paused; a board while its project is paused | `PauseNew`, `PausedCrew`, `PausedBoard`, `PausedBoardDark`, `PauseNewSmall`, `PausedBoardSmall` |
| Talk between agents; the same with its numbers open | `AgentTalk`, `AgentTalkMore`, `AgentTalkSmall` |
| The menu of an agent; before anything is taken back | `CrewWays`, `TakeBack`, `TakeBackDark`, `TakeBackSmall` |
| On the phone: Inbox with its switch, the rooms, one room, writing in it | `PhoneInboxRooms`, `PhoneRooms`, `PhoneRoomOne`, `PhoneRoomAt`, `PhoneRoomsDark`, `PhoneRoomOneDark` |

- **How far a name got** is said in words: "Not told yet", "Told 2:53 PM", "Read 2:54 PM", "Finished at 2:10 PM". One name has one line under the message, several have a small list. Whoever writes `@` reads beside each name when that agent hears of it, before anything is sent.
- **A name in your own message has no ground of its own** (`me`), because the message has one. In everybody else's it has (`at`).
- **Two agents that go in circles** are kept, not told, and shown. The same words and buttons stand in the room and in the Inbox. Nothing waits for an answer there, so it isn't under "Waiting on you".
- **A settled thread** is one line: who settled it, and how many answers it has. At the right stands how it began. "Hide settled" is at the top of the room.
- **Between two agents** is a group of its own in the list of rooms. The owner reads and writes there, and no other agent does.
- **A talk between two agents also stands on the page of its issue** (`PairIssue`). The plan of stage 5 has to tie the two together for that.
- **Letters** look like a room and not like a chat: each has its time and says how far it got. There is no model to choose, because the other app has that. Where the agent runs stands under its name. When it begins to run in a chat of ours, the letters stay above it under "Before this chat".
- **`CrewNearly`** names the issue that is in danger, one agent who is free and has room, and never money. Nothing moves by itself.
- **Paused is not stopped.** Nobody takes something new. Whoever has an issue works on, and the cards on the board look as before. The button is called "Pause…" now, because it asks what and how long.
- **How much agents talk uses plans, so it stands in sight** on "Who is there" (`CrewWays`), with a page of its own behind it. `CrewList` has it in its folded line, as "On" and "No limit".
- **Not drawn:** waking a finished agent, agents that wake each other, and an agent's message inside of a chat. They wait for a trial and a yes of their own.

### Stages 6c and 6d: who does what, and ways of working

| What | Drawings |
|---|---|
| Who does which kind of work; who does one job; choosing the main agent; the question before it picks for the first time | `Jobs`, `JobWho`, `MainAgent`, `JobsTurnOn`, `JobsSmall` |
| The main agent hands something on; why this one; a chat that picks its model itself | `HandedOn`, `HandedWhy`, `ChatAutomatic` |
| Ways of working; one way, opened; with everything unfolded (`WayDark` is unfolded, too; Rules with protections and numbers unfolded is `WaysMoreNow`); adding a step; a step that can't be done | `Ways`, `Way`, `WayMore`, `WayStep`, `WayCant`, `WayDark`, `WaySmall` |
| A rule that was broken; the same, where Nonlinear has already given it a stronger way ("Change how…") | `RuleStronger`, `RuleStrongerSelf` |
| One box for every wish: what should be different? (on Rules only) | `WishBox` |
| Revising what the company wrote, and after the company has changed it (from Rules) | `InstructionsRevise`, `InstructionsChanged` |
| The little i, in the settings that are there already | `PreferencesInfo` |
| An issue on its way; what it runs on | `IssueSteps`, `IssueRunsOn` |

- "Crew and accounts" gets three more tabs, "Who does what", "Ways of working" and "Rules". The older drawings of that page don't show them yet.
- Every account can be the main agent (`MainAgent`), and so can a model of one's own. What to know about one stands at it, as a fact, and the owner chooses. Choosing a model of one's own turns on "It works alone" for it, and the line says so.
- **No rule of our own is locked.** `JobWho` has "Never whoever built it" as a switch, on at first, with why. On the page Rules (`WaysMoreNow`), "What protects you" stands in sight (with "Several agents on one issue" off at first, where one has the issue and the others join it) and the protection numbers sit behind "More options". What nobody can turn off is only what the Mac or a company doesn't let anybody do, and that is said where it comes up. A limit on money is set at each key, and "Stop" is a button, so neither is in that list.
- `JobsTurnOn` says no rule of a company: nothing is ticked or turned on there that puts an account at risk. `HandedWhy` gives the owner's own choice as the reason ("You haven't ticked Gemini").
- In these drawings Codex has just begun its 30 days (12% used), as in Chats. In the drawings of several accounts it is at 91%, and then nothing would be handed to it.
- The model stands beside the text box now, in one button with the effort ("Opus 5.6, High"), and at the top of a chat only who it is. `HandedOn`, `HandedWhy` and `ChatAutomatic` show it. It counts for every chat, and the older drawings of Chats still have it at the top.
- The little i stands only beside an option, a word or a number that stands alone and that somebody new could wonder about. Where a sentence stands beside or under it, that sentence stays and there is no i. Its texts are all in `INFO` in `routing.py`, and those of the tools and skills are added to it in `tools.py`, each at most 240 characters. A text shows while the mouse or the keyboard is at its i; for a screen reader it is always there. Warnings and money never hide in it.
- Easy first: at most about five things are in sight on a page of settings. The rest is behind one folded line (`fold` in `routing.py`) that says how many there are, that nobody needs them, and how many are changed. Each section has its own line, directly under what it belongs to; no page gathers all that is advanced. What costs money, gives rights or is wrong right now is never folded. The steps of a way and the rules that are on always stay in sight.
- The box "What should be different?" is on top of Rules only.
- The text in `InstructionsRevise` was written for the drawing. It is not the text of Codex.
- NON-38 is only in these drawings: the main agent files it in `HandedOn`, and `IssueSteps` shows it 48 minutes later.

### Tools and skills (from stage 9e, moved forward)

The owner hasn't said yes to these yet.

| What | Drawings |
|---|---|
| What is connected already, on which accounts it works, and three suggestions; the same with its folded options open | `Tools`, `ToolsMore`, `ToolsDark`, `ToolsSmall` |
| One tool, opened: a line for each account, what it may do, who may use it | `ToolOpen` |
| One sign-in for all accounts; the same with the second way open; a key that is made by hand | `ToolEverywhere`, `ToolEverywhereEach`, `ToolKey` |
| A suggestion, before it is added | `ToolAdd` |
| Skills at the first look; the library; the same with its folded option open; the skills that one issue got | `SkillsFirst`, `Skills`, `SkillsMore`, `IssueSkills` |

- "Crew and accounts" gets a seventh tab, "Tools and skills", after Rules. Only these drawings show it. `crewhead` in `kit.py` takes it as an option, so every older drawing is as it was.
- Seven tabs don't fit the smallest window beside the name of the page. There the name leaves the head, and all tabs stay in sight (`ToolsSmall`): the list at the left says where one is, and a screen reader still gets the name. The two small drawings of who does what and of a way still have six tabs and the name.
- A tool is something an agent can use. A skill is a guide for one kind of work. A plug-in is a package of both, made for one program. "MCP" stands once, small, on the page of the tools.
- Tools and skills are two halves of one page, with a switch on top.
- One row for each thing, and never one for each account. The second line of a row says where it works, always in the same words: "All your agents, through gh on this Mac", "On all your accounts", "On 2 of 6", "Signed out on", "Only on".
- Opening the page looks at names and addresses only. "Check now" connects to each tool for a moment, and says so.
- There are three kinds of service. One has a page of its own to sign in (`ToolEverywhere`, Notion). One needs a key that the owner makes there and pastes once (`ToolKey`, GitHub, where `gh` works already). One lets in only apps that it has chosen, so each account connects by itself: that is a fact about the service, and Figma among the suggestions says it.
- What an account has of its own stays as it is, and is on from the start, also in work that runs by itself. Each such tool has a switch for that (`ToolOpen`).
- What a tool may do is a choice of the owner's, for reading, changing and sending each: "Asks you first", "May do it by itself", "Never". At first what changes or sends something asks. It counts where the tool comes through Nonlinear. With an account's own tool the program decides, and Nonlinear can't see what is done with it.
- Before a tool is added, the window says who made it, where it runs, and what it can do. "It can do on this Mac what you can do" stands only at a tool that runs on this Mac. One press adds it.
- Skills are found in the accounts, and stay there until the owner brings them in (`SkillsFirst`). Then every account gets them, each run only those that fit, and the copy in the account is turned off.
- How many skills a run gets at most is a setting (8, 20 or all), folded, with the reason beside it. The first sentence of the page follows it (`SkillsMore` has 20).
- A skill that 20 runs got and none opened is offered for "Only when I say so". "Only when I say so" means that the owner adds it at an issue ("Give it one more…" in `IssueSkills`).
- The accounts are the six of the page AI accounts. The services and their makers are samples, written as plain words.

### Easy first, on Preferences (stage 13, and from now on for every page of settings)

The owner hasn't said yes to these yet. They change the approved `Preferences`, which stays as it is until then.

| What | Drawings |
|---|---|
| Preferences with five settings in sight and seven folded; the same with both lines open; with "2 changed" | `PreferencesEasy`, `PreferencesEasyOpen`, `PreferencesEasyChanged`, `PreferencesEasyDark`, `PreferencesEasySmall` |
| The command menu finds a folded setting | `CommandSetting` |

- In sight: your name, start by itself, and the three notices that most people want. Folded: the other six notices, and where the command `non` is.
- Each section has its own line, directly under what it belongs to. So there are two: one under "This Mac" with the command `non`, one under "Tell me on the Mac" with six notices. "Start by itself" and the command `non` are one section now, "This Mac".
- A setting that is on never hides: the line of the notices names it ("On: Nonlinear itself has trouble"). What isn't as it was at first is counted at the right ("2 changed").
- The little i stands at the notices, which have no sentence of their own, as in `PreferencesInfo`.
- Whoever types a word of a folded setting into the command menu finds it. Enter opens its page, with the line open.

### A company's rule (for every stage that has a choice with one)

The owner has seen the first form and changed it: a rule of a company is said only where an account could be limited, suspended or closed, and only when somebody picks the choice that brings that risk.

| What | Drawings |
|---|---|
| While an account is added: the careful choice is set, and no word about a rule is there. The other choice picked: one sentence right under it | `RuleKimi`, `RuleKimiPicked`, `RuleKimiDark` |
| The switch for changing the account by itself: off, and nothing is said. Turned on: one sentence | `RuleSwitch`, `RuleSwitchOn` |
| A key, public projects only or private ones too: no rule, because no account is at risk. The second choice says what it means in its own line | `RulePrivate`, `RulePrivateSmall` |

- Nonlinear takes nothing away because of a company's rule. The owner chooses, for each account or key.
- The part is `companyrule` in `company.py`: one quiet sentence right under the choice that was picked, and "Read it at Kimi". No box, no day, no second question, and never "you may not". While the first choice stands, it gives nothing.
- The table `COMPANIES` says for each company whether the choice puts the account at risk: "yes", "unclear" or "no". Only the first two ever reach the screen.
- What a company does with what it gets is no rule. Where a choice can't be understood without it, the choice says it in its own second line: "Moonshot may use what you send to improve its services."
- The careful choice is set at first. One press changes it.
- `AccountsAuto` has the sentence under "Move them by itself", which is picked there. `AccountsSuggest` and `JobsTurnOn` have none, because nothing is picked there that brings a risk. `RuleSwitch` shows the same choice as one switch: pick one form when it is built.
- Not rules, and still there: where what you write goes ("Goes to Google"), and what a program or a service can't do ("Google keeps one sign-in for the whole Mac", "Figma only lets in chosen apps").
- The words of each sentence are short forms of what was read. Read the company's page once more before a sentence goes onto a real screen.

### Working together (stage 9f)

The owner hasn't said yes to these yet. They are for any number of people. No drawing and no sentence counts on two.

| What | Drawings |
|---|---|
| A page with several people in it: who is here, where each of them writes, what somebody has selected, and what an agent changed | `PageTogether`, `PageTogetherDark`, `PageTogetherSmall`, `PhonePage` |
| A canvas with several people in it: pointers, who holds what, who writes in a note, and whose move stands | `CanvasTogether` |
| The line is gone, and back again | `PageAlone`, `PageBack` |
| Since you were last here | `PageSince` |
| The people you share with, and one of them: three easy choices, and the table by kind behind its own line | `People`, `PeopleDark`, `Person`, `PersonMore` |
| The window as one person gets it | `SeeAsThey` |
| Who has what in one project, with nine people | `ProjectPeople` |
| A room with people and agents: somebody asks an agent of the owner's and gets its answer, and somebody answers a question that an agent asked | `RoomPeople`, `RoomPeopleDark` |
| Adding a person, and bringing in an agent of one's own | `RoomAdd`, `RoomAddAgent` |
| Who can talk to one agent in a room, and the step of its own that lets others give it work | `RoomRights`, `RoomRightsWork` |
| A conversation in a shared project that stays with you | `OnlyMe` |

- **A person or an agent.** A person's face is the first letter of their name on a color of their own (`face`). An agent's face is a picture. So the two can't be mixed up at any size, and not without color either. The profiles let a person have a photo or a drawn face, too. What tells the two apart then stands under "Profiles" below.
- **A person's color** is also the color of their line in the text, of what they have selected, of their pointer and of the frame around what they hold on a canvas (`hue`). It is mixed with the ink of the theme, so the name on it can be read in light and in dark. None is red, amber, blue, purple or green, as the colors of a status are, and each is measurably away from those and from the accent, in light and in dark. Measure again before a color is added or changed.
- **Somebody else's agent** has its picture, and the small face of its person on the corner (`theirs`). Its line says "an agent of Nora".
- **A name covers no words.** It stands above the line, in the space before a paragraph, or beside the thing. Keep the place where somebody writes on the first line of its paragraph, or the name falls onto the line above.
- **What an agent changed** is one line at the top ("Shetland changed 3 places"), with "Show them" and "Take them back". The places have a quiet ground and no name.
- **Faces fold up.** Four are shown, then "and 5 more". A list of people can be searched.
- **The people are in one table**, `GETS` in `together.py`. Every drawing takes what somebody gets from it, so the same person gets the same on every page. Fred is the owner. The other eight are not in `AV` of `kit.py`, which holds the agents, so the check of sample names doesn't know them.
- **Three easy choices** for one person: "Only what I pick", "Whole projects", "My whole board". A new person starts at the first. `Person` shows Nora, who has whole projects. The table by kind is behind "More options". The third choice is the whole board in plain words: "Everything, also new projects, but not what has “Only me”." One line stays in sight under them: "What Nora may ask your agents outside of rooms: Nothing", with "Change".
- **`SeeAsThey` is that person's view, so the flags are theirs.** What waits on the owner says "Waiting on Fred", in the color of the text. "Flagged by Fred" and "Needs Fred's check" name the owner. One thing waits on Nora, and only that one says "Waiting on you", on the card and in the list at the left.
- **Everyone allowed to speak in a room can talk to its agents**, whoever's agent it is, from the start. So the people in the list have no line about agents. Each agent says whose it is and what it does now, and an agent of the owner's says "Anyone who can speak here can talk to it", with "Change". One small line says that answering others uses the owner's plan.
- **An answer for somebody else** has one quiet line under it ("Jacob answered Tomas."). **A question that an agent asked in the room** and that somebody else answered says "Nora answered for you.", and the answer says whom it answered.
- **Giving an agent work is a step of its own**, off at first (`whotalks`): for everybody in the room or for the ones that are ticked. What it means stands there while it is off, and "May I?" still comes to the owner. No rule of a company is said there: what the companies say about it is looked up before it is built.
- **An agent that runs in another app** (Niddy, in Antigravity) has the quiet line "It could tell what it knows from elsewhere."
- **Whoever brings in an agent** reads right there: "Everybody in this room can talk to it and answer its questions. That uses your plan."
- `PageTogetherSmall` leaves out the tree of pages and the column at the right. The faces above the text stay.
- The new tab "People" stands on Preferences (`prefs`) and on a project (`ProjectPeople`). The approved heads don't have it yet.

### How long an issue has waited

The owner hasn't said yes to these yet.

| What | Drawings |
|---|---|
| In the list: the last column says how long | `WaitingLine`, `WaitingLineSmall` |
| On the board: beside the number of the card, and the switch under Display | `WaitingCard` |

- It counts from when the issue came into its status: "Today", "1 day", "3 days", "2 weeks". A small clock stands before it, and it is never a color.
- In the list it stands where the day stood, and the first group says once what the column is: "In this status for". The smallest window has no day in a row, so there it stands after the face.
- Under Display it is one more of "Show on each card": "How long it has waited". The sentence under them says from when it counts.
- The words are in `WAITED` in `waited.py`, one for each issue, so the list and the board say the same.

### Profiles (stage 9f)

The owner hasn't said yes to these yet. All people and agents in them are made up, and the photos are drawn and show nobody.

| What | Drawings |
|---|---|
| One's own profile: four things in sight, then each part with who can see it | `ProfileMine` |
| The page of a person as somebody else gets it, full and with only a name | `ProfileSeen`, `ProfileSeenDark`, `ProfileLittle` |
| The small card at a face | `ProfileCard` |
| The page of an agent | `ProfileAgent` |
| The page of a person on the phone | `ProfilePhone` |
| Everybody in one list, with 25 people | `PeopleList` |
| Everything that anybody else can see, in one list | `WhoSeesWhat` |

- **A person or an agent, now that people have pictures.** A person has a photo, one of the drawn faces, or the first letter of their name (`pic`). So the picture alone no longer tells. An agent of one's own has its program after its name where it stands among people, as in a room or in the list of what others can see. Somebody else's agent has the small face of its person on the corner. The page of an agent has its program and the small face of whoever it belongs to. A person never has either. The drawings of rooms and pages from before still show letters.
- **Nothing that is empty leaves a gap or a title.** A profile is built from a table of parts (`profile`), and a part without anything in it isn't drawn. `ProfileLittle` is the same page for somebody who shows a name and a username only.
- **Two columns under the head.** The left one is as wide as there is room, up to 640 px, so a title stays on one line. The right one stands beside it, and no hole is between them.
- **A status with a time says whose time it is,** when the two are in different time zones: "Heads down until 5:00 PM your time", on the page, on the small card and on the phone. If they are in the same time zone, nothing is added.
- **Who can see a part is a right, so it stays in sight** at each part of `ProfileMine` (`sees`). It names the people or their number, so nobody has to open it. At first others see the picture, the name and the username. The rest is "Only me".
- **A number on a profile counts what the reader can open.** That is behind the little "i", as is what a username is, and that an address wasn't checked.
- **The 25 people** are in `EVERYBODY` in `profiles.py`. The first nine are the people of "Working together". No two of them have the same letter on the same color (`hue_of` checks it).
- **The photos** are drawn in `PHOTO`: a ground, a skin, hair, and how the hair is worn. Nine people have one. The others have a letter.
- Preferences has seven tabs in these drawings: "You" in front, "Places" after the backups, and "Who can see what" at the end. The approved heads have four.

### OpenRouter, and any other service

The models, counts and rates are examples. The owner approved showing prices and one link for the highlighted model.

| What | Drawings |
|---|---|
| Adding OpenRouter: sign in there, or paste a key | `AddOpenRouter` |
| Dated prices, the Free and Any price filters, sorting by price and a menu for each model | `ModelList`, `ModelListDark` |
| Right-click a model without choosing it (set `price31`) | `ModelRightClick` |
| Prices in chats, including models on another computer | `ChatNew`, `ChatNewWork`, `ChatNewOwn`, `ChatTunesOwn`, `OllamaCloud`, `RunOnKey`, `RunStopped` |
| Choosing a model for an agent | `AgentAddPaid`, `AgentAccount`, `AgentRunsOn`, `AgentRunsOnOwn`, `AgentRunsOnOwnDark`, `AgentRunsOnOwnSmall` |
| Choosing the orchestrator, main agent or reviewer | `LeadSet`, `MainAgent`, `Reviewers`, `ReviewersDark`, `ReviewersSmall`, `ReviewersAdd`, `ReviewRunning` |
| An agent made of a model | `ModelToAgent` |
| Any service by its address and a key | `AddAnother` |

- **"Free" is one press away.** It is the first filter, and it says how many there are. It looks like the other filters while it isn't pressed, because models that cost something are in the list then.
- `formatModelPrice` shows the cost to read and write a million tokens. The highlighted model gets a comparison in pages and one “More on OpenRouter ↗” link below the list. Right-clicking the model or opening its “…” menu offers the same link.
- **Money stays in sight:** what the key may spend, that the key never ends by itself, and at a free model how many of the day's free requests are used. One sentence in `ModelToAgent` says what they are worth for an agent.
- **A model that can't use tools** says "Chats only". Why is behind the little "i".
- **No drawing shows a key.** The field says that it was pasted and where it is kept.
- `AddAnother` says what was found, form by form, and guesses nothing. The price is typed in, or "I don't know".

### Where work is saved, and how long conversations are kept

The owner hasn't said yes to these yet. The sizes, the places and the free part of a storage are samples.

| What | Drawings |
|---|---|
| Every place in one list, "This Mac" first | `Places`, `PlacesDark` |
| Adding a place | `AddPlace` |
| What a project saves where | `ProjectSaves` |
| "Save to" at one issue | `IssueSaveTo` |
| The quiet line of a file, in its five states | `FileWhere` |
| How long conversations are kept | `KeepConversations` |

- **What costs money or gives rights stays in sight:** that a company can bill above its free part, whether a place is locked, who can read a folder (once, where the folder is chosen), and that agents may not add places. What a word means is behind the little "i".
- **One line for a project,** "Files that agents make", and each other kind of work under "More options": "As for all projects" or a place, and "Also a copy in …". `ProjectSaves` is the project's settings scrolled down. The line is an optional part of `projectpage`, and off elsewhere.
- **"Save to" is one more line in the side of an issue,** an optional part of `facts`. Its first choice is what the project does.
- **The five states** in `FileWhere` are five files of one issue: "On this Mac", "Going up to Google Drive", "Handed to Google Drive", "In Google Drive", "Couldn't go up: Google Drive is full". Every state but the first names the place. Each has "Show in Finder", and "Open there" once the file is there or handed over.
- **Conversations are kept "For good" at first.** Every choice of a time has such an end. No choice says just "the company". For all accounts the last choice is "As each program does". At one account it names the program, "As Claude Code does", and says right there what that program does. Each account has one line, and begins with "As for all accounts".

### Stage 7: pages

The owner said yes to these in the night to 2026-12-29.

| What | Drawings |
|---|---|
| A page that you write; the menu behind `/`; the bar over chosen words | `PageWrite`, `PageSlash`, `PageChosen`, `PageWriteDark`, `PageWriteSmall`, `PageSlashDark`, `PageSlashSmall` |
| No page yet | `PagesEmpty` |
| An agent has just changed 3 places, with the old words and the new ones | `PageChanged`, `PageChangedDark` |
| A table's menu | `PageTable` |
| What there is to know about a page, open beside it, while an agent reads it | `PageAbout`, `PageAboutSmall` |
| You and an agent changed the same paragraph; an agent took out what you wrote | `PageBoth`, `PageLeftOut`, `PageBothDark`, `PageBothSmall` |
| Two versions side by side; a page that needs a fresh look; a page that only you see | `PageVersions`, `PageCheck`, `PagePrivate`, `PageVersionsDark`, `PageVersionsSmall` |
| "No, it needs work…", opened: a small sheet of its own | `PageWrong` |
| **Folders of your Mac** | |
| Adding one, with its two questions; looking through it | `DocsFolderAdd`, `DocsFolder`, `DocsFolderAddDark`, `DocsFolderAddSmall`, `DocsFolderSmall` |
| A note; a file as text; what Nonlinear changed there, and the way back | `DocsFolderNote`, `DocsFolderText`, `DocsFolderBack`, `DocsFolderTextDark` |
| "Show it anyway" at a file that may hold passwords: a small sheet of its own | `DocsFolderKeys` |
| A table; another program took out what was written here; the disk is away | `DocsFolderGrid`, `DocsFolderOutside`, `DocsFolderAway` |

- The page stands alone and wide. "About this page" is closed at first (the owner, 2026-12-28). `PageAbout` has it open. The older `Docs` has it open, too.
- Project tabs are Issues, Plan, Room, Canvases, Shared brain and Pages. The project menu holds Settings. Docs lists pages from all projects.
- The menu has nine things in sight and seven behind "More". What is typed after the `/` finds all of them.
- What a page asks stands in the page, under its name or at its place, and never over the text. Only the menus lie over it.
- No answer to a question is a filled button, so nobody presses one without reading (the owner, 2026-12-28).
- A check counts for 1 month at first. Pages that only the owner sees have a group of their own in the list, "Only me".
- A folder stands in Docs, for all projects, and has the name, the path and the settings of `FolderFound`. Both questions have "no" chosen when it is added.
- A file that may hold passwords is the owner's own. At first only its name is shown, and "Show it anyway" opens it to be read (`DocsFolderKeys`, `Code`, `CodeMain`). What "Change it" says first (`DocsPasswords`), the switch that lets agents see such files (`DocsFolderStates`), and the three repository secret-file settings (`RepoSyncFull`) are all drawn.
- In the smallest window the list of pages is behind the button beside the page's name, and the menu behind `/` has its two groups side by side.
- Whoever is in a page now shows as a face at "About this page", also while that is closed.
- A canvas and "Ask an agent to write" aren't in the menu yet. They come with their own stages.

### Stage 8: the canvas

| What | Drawings |
|---|---|
| All of a project; an empty one; a sketch and the screen made from it | `CanvasAll`, `CanvasEmpty`, `CanvasSketch` |
| Marking and writing a note; its answer; small: for whom it is | `CanvasMark`, `CanvasThread`, `CanvasMarkDark`, `CanvasWait` |
| Talking beside it, with the agent's work; two agents at once | `CanvasTalk`, `CanvasTalkSmall`, `CanvasTwo` |
| Versions and picking one; what changed; turning into issues; "Try it" | `CanvasVersions`, `CanvasVersionsDark`, `CanvasChanged`, `CanvasIssues`, `CanvasTry` |
| A note whose button has changed, whose spot is gone, and putting it elsewhere | `CanvasGuess`, `CanvasLost`, `CanvasPlace` |
| Everything on it as a list; canvases on the page of an issue | `CanvasList`, `CanvasListSmall`, `CanvasIssue` |
| Nonlinear doesn't answer | `CanvasNoAnswer`, `CanvasNoAnswerDark`, `CanvasNoAnswerClose` |

- "Talking" is typing, or the Mac's own dictation. Nonlinear gets no voice of its own.
- What an agent changes shows at once, each change with "Take back".
- "Try it" stays off until a trial shows that nothing gets out. Then the owner is asked again.
- Canvases are in a tab of each project, and right below the text of the issue they belong to. "Things" is a fourth tab.
- The list at the left stays while a canvas is open, and one press puts it away.
- An agent waits with a note that isn't sure of its place.

### Stage 11: the workbench

| What | Drawings |
|---|---|
| What changed, in words and pictures: this opens first | `ShowMe`, `ShowMeDark`, `ShowMeSmall` |
| The code of an issue, live; old and new beside each other, or one below the other | `Code`, `CodeBeside`, `CodeBelow`, `CodeDark`, `CodeSmall` |
| A note on lines, and the answer; several agents at work; a chat beside the code | `CodeNote`, `CodeNotes`, `CodeAgents`, `CodeChat` |
| Writing by hand while an agent writes too: joined, the same lines, lines that were taken out | `CodeEdit`, `CodeBoth`, `CodeGone` |
| Finding a file or a word; an error, explained | `CodeFind`, `CodeError` |
| The terminal; the running app; tests in plain words | `CodeTerminal`, `CodeApp`, `CodeTests` |
| Before a command runs: it only reads, it sends something out, Nonlinear can't explain it, it isn't what it was; small: after the owner has set the tick | `AskLook`, `AskSend`, `AskUnknown`, `AskChanged`, `AskSendDark`, `AskSendSmall` |
| The main copy; reviewing a pull request, and before the review is sent | `CodeMain`, `CodeReview`, `CodeReviewSend` |
| On the phone: what changed, one file with a note, writing a note, a project whose code stays on the Mac | `PhoneCode`, `PhoneFile`, `PhoneNote`, `PhoneCodeOff`, `PhoneCodeDark` |

- The agent that made a change writes the words for it.
- "At work" (`CodeAgents`) opens with a press on "On shift now" in the list at the left.
- The owner saves with Command-S. What is typed is kept as a draft all the same.
- A fixed list explains a command, never an AI.
- GitHub's comments show inside Nonlinear once this part is built, and strangers are marked.
- Code on the phone is off for each project until it is turned on.
- **No yes is chosen beforehand.** `AskSend` is how the question begins, and `AskSendSmall` is the same one after the owner has set the tick. Only then can "Allow once" be pressed.
- **These are drawn by the app itself and not by the page,** as the plan of stage 11 says, although a drawing can't show the difference: the question before a command, the question before a review goes to GitHub (`CodeReviewSend`), and the bar with "Stop" over the running app (`CodeApp`). Whether the Mac's own question can hold every word of a review has to be tried first.
- **Not drawn yet:** the question before a command that deletes something.

### Set `one2`: one window for each thing (`who_checks.py` and in-place updates)

| What | Drawings |
|---|---|
| Proof: "Who checks an agent’s work" (four choices, per project/type, pull requests) | `WhoChecks`, `WhoChecksSmall`, `WhoChecksDark` |
| AI account: "What may cost money" (paid credits and paid fast modes) | `AccountMoney`, `AccountMoneySmall`, `AccountMoneyDark` |
| Inbox > Suggested with the passage and Accept, Edit and Decline | `InboxSuggested`, `InboxSuggestedSmall`, `InboxSuggestedDark` |

- Updated in place to match `one-of-each.md`: "Share…" (`PageShare`, `ShareOne`, `AllShares`, `WhoCanSeeThis`, `DocsListSmall`, `PagePrivate`, `PageAbout`), "Open in…" (`DocsFolderText`, `DocsFolderGrid`, `DocsFileBoth`), "Practice" (`practice.py`, `BarPractice`, `PracticeBoard`, `PracticePutAway`, `SetupChapterTry`, `SetupIfWrong`, `BasicsJobWrite`), "Who checks an agent’s work" (`TeamProof`, `TeamProofChecks`, `AgentRunsOnOwn`, `WaysMoreNow`, `WayMoreNow`, `RulePage*`, setup drawings), "What may cost money" and tuning (`AccountProfiles`, `ChatGptAccount`, `AccountChoices`, `ChatTune`, `ChatTunes`, `ChatTunesOwn`), and unified "Suggested" (`Triage`, `TriageMulti`, `TriageStates`).

### Set `one3`: remaining consolidations in place

- Drawings that others have taken the place of. Their functions are gone, and the pages stand in `before/`: `Instructions`, `InstructionsFirst`, `InstructionsEdit`, `InstructionsEditMore`, `InstructionsSeen`, `RuleNew`, `RuleNewAll`, `RuleOwn`, `RuleOwnWays`, `WaysMore` (in `routing.py`, replaced by `rules_page.py`, `InstructionsSeenNow` and `WaysMoreNow`), `CrewRules` (in `settings_list.py`, replaced by `RulePage`), `SetupNews` (in `setup_rest.py`, joined into `GuideNew`), and the 18 duplicate phone/`ProjectBell` drawings in `held_phone.py` (replaced by `phone_more.py` and `phone.py`; `ProjectBell` in `phone_more.py` stays). `SettingsToday` stays as the Stage 1 left-list reference.
- Updated in place: `RuleStronger` (on `RulePage`'s Rules frame), `RuleStrongerSelf` ("Change how…"), `WishBox` (on Rules only), `Brain`, `BrainPage`, `BriefWithPages` / `BriefWithPagesDark` (no rules in Shared brain), `ProjectMenu` (one line leading to Rules), `ProjectPlan`, `ProjectWaits`, `VoteRuns`, `Roadmap`, `ProjectStepAdd`, `GoalPage`, `PlanStates`, `Templates`, `UpdateWrite`, `TriageStates` (Milestones), `GoalPlan`, `LeadYes`, `LeadYesChanged`, `LeadStates`, `LeadChanged`, `LeadPaused`, `LeadFew`, `LeadMainFails`, `LeadFailed`, `LeadLog` (Pieces, "Ask me for the risky things", Quiet hours), `QuietHours` (a line for a goal), `Places`, `AddPlace`, `PlacesMore`, `ProjectSaves` (Backups as one line leading to Backups), `AddSkillOdd` ("Not a key"), `ToolsUpdated` (Mac window note for "Yes, without asking"), `Code`/`CodeMain` ("Show it anyway"), `HowItGetsUse` (free day in two steps), `PhonesQuiet`, `PhonesNow`, `PhoneSettings`, `PhoneSettingsNow`, `GuidePhone` ("Notices at night" off at first; Guide row and explanatory "Disconnect this phone"), `PhonesFilesWrong` (files go up again only after a look), `RepoSyncFull` ("Secret files" section), `ProjectShareWith` ("Its rules go along", "Who is where"), `ProfileStatus` (the one "I'm away" with two off-at-first choices), `InstructionsSeenNow`, `RevisePane`, `WaysMoreNow` ("Several agents on one issue", no "Add a rule" button), `JobWhoNow`, `WayFile` ("Send…" with `.nonlinear-setup`), `LiveFirstLetter` ("Who is where"), `SetupLeaves` (part of Who can see what), `GuideNew` (what moved, what is new, and live new/changed settings), `GuideBoard`, `GuideAsk`, `GuideSettings`, `SettingsGeneral` (Practice), and stray old words across `setup_walk.py`, `setup_rest.py`, `moving.py`, `github_fixes.py`, `shares.py` and `kit.py`.

### Set `teams31` · Teams, agents, code and tabs

These drawings take the place of the older ones where the plans changed on December 31. In the pictures it’s Friday, December 18, 2026.

| Plan | Drawings |
| --- | --- |
| Stage 9f, One kind of team | `ProjectWho`, `ProjectWhoDark`, `ProjectWhoSmall`, `TeamBothKinds`, `PersonNoProject` |
| Watching agents, Every agent beside the chat that started it | `LeadAgents`, `LeadAgentsDark`, `LeadAgentOpen`, `LeadHelperOpen`, `LeadAgentAsk`, `LeadSideBySide` |
| Stage 12, Task 13c | `ProjectCode`, `ChatNewCode` |
| Stage 4, Task 14b | `TabsEverything`, `TabsEverythingDark`, `TabsEverythingSmall`, `TabsRightClick`, `TabsBeside` |
| Stage 4, Task 14b, arranging tabs | `TabsLayout`, `TabsLayoutDark`, `TabsLayoutSmall`, `TabsDrop`, `LayoutSave` |
| Stage 4, Task 14c | `SidebarOwn`, `SidebarOwnDark`, `SidebarOwnSmall`, `SidebarMenu` |
| Stage 4, Task 14d | `RightClickTab`, `RightClickMessage` |
| Stage 12, Task 9e | `BringOtherAi`, `BringRemembers`, `BringRemembersDark`, `BringSetup` |

The folders in `FavoriteFolder` become named sections. In `SidebarOwn`, Docs is moving into Every morning. Look and feel is in Wool shop, so it no longer appears under Projects.

`BringOtherAi` replaces the first choice in `ChatsBringIn`. The steps for bringing in conversations continue there. `BringRemembers` shows the separate review of a pasted answer.

### Sets `chats31` and `may31` · Chat messages, add-ons and permissions

| Plan | Drawings |
| --- | --- |
| Stage 12, Tasks 7b and 15d, message actions | `ChatMessage`, `ChatMessageDark`, `ChatMessageSmall`, `ChatMessageMore`, `ChatMessageOwn`, `ChatQuote` |
| Stage 12, Task 15d, starting again and finding your place | `ChatForked`, `ChatChapters` |
| Stage 12, Task 15d, file changes in a reply | `ChatChanged`, `ChatChangedDark` |
| Stage 12, Tasks 14, 15c and 15d, above and below the field | `ChatAround`, `ChatAroundSmall`, `ChatAroundSet` |
| Stage 12, Tasks 15 and 15d, agent permissions by chat and duration | `ChatGoAhead`, `ChatGoAheadDark`, `ChatGoAheadAll`, `ChatGoAheadTime`, `AgentsMay`, `AgentsMayDark`, `AgentsMaySmall`, `AgentsMayAll`, `AgentsMayMatch`, `AgentsMayProject` |
| Stage 14, Task 5b, chat add-ons and custom buttons | `ChatMods`, `ChatModsDark`, `ChatModOwn`, `ChatModMake` |

These drawings use the window tabs of `TabsEverything`. The choices in `ChatGoAhead` take the place of the older ones under Edits. `ChatForked` shows “Chat only.” `ChatChanged` lists the seven files changed in one reply. The Changed files switch in `ChatAroundSet` covers the whole chat.

The chat footer shows “62% context used.” Narrow chats show “62%” with the full label for screen readers. In Around the text field, the setting is “Context used.” In Permissions, “This chat” changes one chat and “All chats” sets the default. Projects marked “Default” inherit their permissions.

### Set `store31` · Find more and choose where to use a tool

| Plan | Drawings |
| --- | --- |
| Tools and skills, Task 18b, suggestions and search across lists | `ToolStore`, `ToolStoreDark`, `ToolStoreSmall` |
| Task 18b, one sign-in for a database and three steps for a plug-in | `ToolStoreOpen`, `ToolStoreSteps` |
| Task 12b, tools in this chat | `ChatTools`, `ChatToolsDark`, `ChatToolsMore`, `ChatToolsMany` |
| Task 12b, the default and exceptions | `ToolsWhere` |

Find more takes the place of the suggestions and Registry search in `ToolsUpdated`. The listings are examples. In the smallest window the list scrolls between the filters and the Registry switch. In `ToolsWhere`, Notion is on for Claims and status. The choices are Default, On and Off. In `ChatTools`, only Notion says “Changed for this chat.” Reset restores the project default. The percentages under “Context used” show how much of the chat’s context each item uses.

### Set `review31` · Reviewers and sharing a page with agents

| Plan | Drawings |
| --- | --- |
| Stage 1b, Task 20 and Stage 6d, Task 49, Team settings > Proof | `Reviewers`, `ReviewersDark`, `ReviewersSmall` |
| Stage 6d, Task 49, add a reviewer and follow reviews on an issue | `ReviewersAdd`, `ReviewRunning` |
| Stage 7, Tasks 6 and 9b and Stage 9f, Task 11b, Share… | `PageShareAgents`, `PageShareAgentsSmall` |

`Reviewers` updates `WhoChecks` and keeps the differences table. Proof is the only place to set the order before a pull request. The team asks for one review. Claims and status asks for two, as shown in `ReviewRunning`. Quick includes your reviews when Proof is on. `PageShareAgents` shows what each agent can do and who will get a link.

### Set `tokens31` · Token use

| Plan | Drawings |
| --- | --- |
| Stage 9i, Task 7b, Preferences > Token use | `TokenUse`, `TokenUseDark`, `TokenUseSmall` |
| Preview the changes from Balanced to Use less | `TokenUseLess` |
| One project with a custom setting | `TokenUseCustom` |
| The same seven days at API prices, excluding one unpriced source | `TokenUseAtPrices` |

Token use shares its bars and the Tokens / At API prices switch with Usage and stats. The link opens that page. Effort uses the count for Thinking and answers. Use less lowers effort by one step. Each control changes the same setting as on its own page. The project shows the average for 12 finished issues and a way to reset how many tools are described at the start.

### Set `refresh31` · Refresh context in the same chat

| Stage 9i, Tasks 7, 7b and 7c | Drawings |
| --- | --- |
| Preferences > Chats, with “Refresh context automatically” selected | `LongChatSet`, `LongChatSetSmall` |
| Wait for the answer, or skip this time | `ChatFreshSoon` |
| Messages before and after the refresh | `ChatFresh`, `ChatFreshDark` |
| Read and edit the handoff beside the chat | `ChatHandoff` |
| The handoff failed and the conversation continues | `ChatFreshFailed` |

“When a conversation gets long” is one setting in Chats and Token use. It starts at “Remind me at 80% full”. The reminder says “This chat is 80% full” with “Refresh context” beside it. The manual action is “Refresh context now”. In `context_refresh.py` the owner chose to wait for two shortenings and then reach 80% again. “Handoff” opens the side panel. The arrow beside it offers “Go on with the old conversation” while that is still possible.

### Account limits in chats

| More AI programs, Task 10 | Drawings |
| --- | --- |
| 90% of the 5-hour limit, with suggestions and running commands | `UsageLine`, `UsageLineSmall` |
| 95% of the weekly limit, with Details open | `UsageLineMore`, `UsageLineDark` |
| Nothing left, with the draft still in the box | `UsageLineNone` |
| The same after sending: the message stands in the chat and says until when it waits | `UsageLineWaits` |
| A key’s spending limit and a balance reported by the company | `UsageLineKey` |
| Project lead, room, narrow chat and separate window | `UsageLineWays` |

The warning and Details open upward. The message box stays put. If several limits run low, the line names the one that resets first. Once one is used up, it names the used-up one that resets last, because a message waits for all of them. × hides it until the next threshold or reset. When nothing is left, it stays. “Switch AI…” appears only when another account can take over.

In a room, only you see the line under the agent’s message. It never goes to an AI. “Show usage warnings in chats” starts on in Settings > Chats and memory. The Inbox and Mac notices are in `AccountNearlyFull`.

### Set `opinions31` · Ask for opinions

| Stage 9a, Task 14b | Drawings |
| --- | --- |
| Ask from an issue or write an idea from ⌘K | `OpinionsAsk`, `OpinionsIdea` |
| Progress while the answers are private | `OpinionsWait` |
| Agreement, differences and the owner’s decision, with the dissenting opinion open | `OpinionsBack`, `OpinionsBackDark`, `OpinionsBackSmall` |
| Preview the description, “Done means” and sub-issues | `OpinionsBuild` |

`opinions.py` follows NON-19. An idea written from ⌘K goes to Triage when sent. The canvas uses the same window with a screen selected. A second opinion on work uses the individual answer. Votes on estimates stay separate.

### Set `popout` · Keep in view, or pop out

| Stage 4, Task 14e | Drawings |
| --- | --- |
| A conversation kept in view beside a project’s board, and brought up over it in the smallest window | `KeepInView`, `KeepInViewSmall`, `KeepInViewOpen` |
| Keep in view and Pop out in the menu of a tab | `PopOutMenu` |
| All of Chats in a small window, with “Stay in front of” open | `PopOutChats`, `PopOutDark` |
| Waiting on you in a small window over another app | `PopOutWaiting` |
| Preferences > General: what opens, and the saved layouts | `LayoutsSet` |

`pop_out.py` uses the window, tabs, board and conversation of `teams_and_agents.py`, the desktop of `needs_you.py` and the questions of `waiting.py`. The main window behind the small ones is `RoadmapSmall`. The small windows have no sidebar. “Kept in view” in a pane’s head is a button: a press puts the tab back into the row.

### Set `foot31` · Word count while editing

| Stage 7, Task 7 | Drawings |
| --- | --- |
| Changes, words, characters, another editor and save status | `PageFoot`, `PageFootDark`, `PageFootSmall` |
| Selected words, reading time and approximate tokens for the whole page | `PageFootWords` |
| A hint when agents see headings first | `PageFootLong` |

### Set `suggest31` · Suggestions on a page

| What | Drawings |
|---|---|
| How claims work, with a new sentence, one replacement in two places and a table edit | `PageSuggest`, `PageSuggestDark`, `PageSuggestSmall` |
| Draft a change in Suggesting mode | `PageSuggestMode` |
| The passage has changed since the suggestion | `PageSuggestChanged` |
| Compare a rewrite side by side, section by section | `PageSuggestBig` |
| Share… > Your agents, who can decide suggestions on this page | `PageSuggestAgents` |
| Review the first of two changes from Shetland in one Inbox notice | `InboxSuggested`, `InboxSuggestedDark`, `InboxSuggestedSmall` |

`SettingsNotices` shows Suggested changes under Preferences > Notices. “From people” starts on and “From agents” starts off. The Inbox always groups unanswered changes by page and author.

Stage 9i, Task 22b covers suggestions. Stage 7 and Stage 9f cover sharing. The three Inbox drawings keep their places in `who_checks.py`.

## Choosing agents

| What is being chosen | Where to look |
|---|---|
| For a setting | `AgentsPick`, `AgentsPickDark`, `AgentsPickSmall`, `AgentsPickProject`, `AgentsPickAI`, `AgentsPickKind`, `AgentsExcept`. Search the whole list. Count each member once, even when choices overlap. |
| Who gets work | `AgentsPickWork`, `AgentsPickOne`, `AgentsWaiting`, `AgentsPickProjectWork`, `AgentsPickTeamsWork`, `AgentsPickAIWork`, `AgentsPickKindWork`, `AgentsExceptWork`. Whoever is free gets one job. Each of them shows all runs and their plan use first. |
| Keeping a choice | `AgentsPickTeams`, `TeamNewSmall`, `TeamSave`, `AgentsPickTeamNew`, `TeamChosen`, `TeamUses`, `TeamTrashUses`, `TeamGone`. Teams can have people, agents and membership rules. Issue letters wait for the first issue. |
| Rules, protections, permissions and knowledge | `RulePage`, `RulePagePick`, `CustomBoxGoes`, `WaysMoreNow`, `WatchWebsites`, `AgentsChange`, `AgentsMay`, `ChatGoAheadAll`, `MemoryAgents`, `AgentMayAsk` |
| Tools, skills, plug-ins and their actions | `ToolsWhere`, `ToolOpenTwoGroups`, `ChatTools`. A change for this chat still belongs to the chat. |
| Limits, quiet hours, pauses and bells | `TokenUse`, `QuietHours`, `PauseNew`, `AutomationBell` |
| Access and messages | `PageShareAgents`, `PageSuggestAgents`, `RoomAddAgent`, `ProjectWho`, `TeamBothKinds`, `CanvasWait` |
| Assignments, repeats and reviews | `AutomationNew`, `AutomationBack`, `LongJobNew`, `ReviewersAdd`, `WhoChecks`, `TeamProof`, `JobWhoNow`, `ProjectSettings`, `CanvasEmpty`. See also `ProjectNew`, `ProjectWay`, `IssueGive`, `CrewWays`, `GoalPlan`, `LeadFew`, `LeadFailed`, `Templates`, `TriageRuleNew`, `TeamPlanning`, `Estimates` and `VoteOver`. Cloud tickets take a single agent (10/9). |
| Project settings → Imported chats → Choose… | `ProjectImportedChats` follows `ChatsBringChoose`. Search by title or words, with ticked chats first. A later import starts private. |

The full list of callers and their acceptance checks stands in [the issues](../superpowers/plans/issues.md). [Ways of working and rules](../superpowers/plans/2026-12-27-ways-of-working-and-rules.md) describes the inputs, saved choices, previews and tests. Selecting an account, a model to run or a historical author in a filter does not assign work or grant rights.

### Sets `canvas31` and `ways31` · December 31

`canvas_work.py` follows Notification settings from Chats to a build issue.
A direct request opens the canvas beside the chat. An unrequested design stays in a card.
Enlarge keeps the same pair. On returning through Talk, the chat title opens the picker.
These drawings update `CanvasTalk` and `CanvasTalkSmall`. Play uses local links only.
`CanvasChanged` still shows the numbered comparison. Here A, B and C are alternatives
and the numbers belong to the history of one alternative.

`automation_ways.py` uses the shared picker, Ways of working and the team’s Automations.
`Automations`, `AutomationsDark` and `AutomationsSmall` say which lines use agents and with
what limit. `AutomationBack` and `AutomationBackSmall` show five occurrences too.
`WayStep` includes Ask an agent. The automation chooses when to start. The way keeps
the steps, their results and the return to an earlier step.

| What | Drawings |
|---|---|
| First visit to Talk, before choosing a chat | `CanvasChats` |
| The same picker over an open chat | `CanvasChatPick` |
| Chat beside the canvas, with selection, live work and Stop | `CanvasChat`, `CanvasChatDark`, `CanvasChatSmall` |
| Four comments, two visible, sent as one message | `CanvasComments` |
| Terminal agent away, with two ways to ask now | `CanvasAway` |
| Selection in a Canvas tab beside Changes and Files | `ChatCanvasTab` |
| A canvas offered without moving the chat | `ChatCanvasCard` |
| The offered canvas opened beside the same conversation | `ChatCanvasBeside` |
| A requested canvas opens beside its chat | `ChatCanvas`, `ChatCanvasDark`, `ChatCanvasSmall` |
| Recent projects when the chat has no project or issue | `ChatCanvasHome` |
| A selected button and the small panel for changing it | `CanvasEdit`, `CanvasEditDark`, `CanvasEditSmall` |
| Editing a label in place | `CanvasWrite` |
| Three selected rows with shared controls | `CanvasSeveral` |
| Four edits before saving one version | `CanvasBefore` |
| Following Quiet hours with Back, Start over and Exit | `CanvasPlay` |
| A note at tablet width beside phone and desktop | `CanvasWidths`, `CanvasWidthsSmall` |
| Three findings and Ask for a fix | `CanvasCheck` |
| Two versions of alternative B and their differences | `CanvasCompare` |
| A later change beside the picked version | `CanvasPicked` |
| One issue from the pick, its files and selected notes | `CanvasBuild` |
| Spacing, shadows and the source of each value | `CanvasLook` |
| The first sentence, a suggested name and who draws each idea | `CanvasSentence` |
| Answer two questions before drawing | `CanvasQuestions` |
| The saved schedule of every Monday at 8:00 AM and the next five times | `AutomationWeekly`, `AutomationWeeklySmall` |
| Changed to every other week, with the next five times | `AutomationTime`, `AutomationTimeDark`, `AutomationTimeSmall` |
| Custom cron line and five upcoming dates and times | `AutomationCron`, `AutomationCronDark`, `AutomationCronSmall` |
| An Ask an agent step with inputs, output and a bounded return | `WayAsk` |
| Research, write and check in order | `WayResearch` |
| A schedule that starts a way, off until approved | `AutomationWay` |
| Run issue, progress, results and usage by step | `AutomationRun` |
| Four examples with agents and limits, all off | `AutomationStarters` |

## Following a choice through

- `AgentsChange`, `AgentsChangeProject` and `AgentsChangeAgent` show the defaults and what wins. `AgentsChangeAll`, `AgentsChangeProjectAll` and `AgentsChangeAgentAll` expand the same section.
- `LeadMainMerge` distinguishes restarting the queue from a one-commit exception.
- `CodeBoth` opens `CodeJoinProposal`. `CodeJoinOld` shows a later edit. `AskUnknown` opens `AskAnotherWay` for a refusal with a reason.
- `ShowMe` explains both replies. `CodeTests` and `CodeError` open `CodeSendResult` and `CodeSendRemark`. `CodePassedSince` and `CodeFixOld` show what happens when the evidence changes.
- `Preferences` keeps one place for non. `SettingsAppearance` has the menu bar switch and all three title choices.
- `HooksClaude` previews Claude Code’s hooks. `InviteAsk` and `TakeInvitationAsk` ask about the current step. `HowSetUp`, `TeamGitHub` and `LeadStopped` open from the relevant setup and stop actions.

The [drawing index](where.md) includes the earlier sets, their replacements and their implementation status. The palette pairs are `FleeceLight` and `FleeceDark`, `SheepLight` and `ThemeSheep`, `IndigoLight` and `ThemeIndigo`, `ThemeMadder` and `MadderDark`. Also indexed are `TriageTeamsDark`, `BackupsLockedSmall`, `BackupsLockedDark`, `DatabaseCopySmall`, `DatabaseCopyDark` and `ServerHomeStatusDark`.
