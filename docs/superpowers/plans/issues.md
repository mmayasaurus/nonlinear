# What a script can't read in the plans

`scripts/bring-plans.py` makes an issue in Nonlinear for each task that isn't finished. Most of what it needs stands in the plans. This page has the rest:

- **A title,** where the plan has none that somebody understands who doesn't know the plan. Without one here, the title is the line under which the task is saved in git (`git commit -m "core: …"`, without what stands before the colon).
- **What a task waits for,** where the plan has no line "Waits for", or one that says it for only a part of the task. `nothing` means that it can begin now. A whole part of a plan stands as the task that ends it.
- **What "done" means,** where the task has no tests by name.
- **What only the owner can decide,** at the task that needs it first, with the plan's own recommendation as the pick.

A task is written `9e/10b`: the plan, then the number. The names of the plans stand at the head of the script. Whoever adds a task to a plan, or gives one another number, looks here too. `scripts/bring-plans.py --check` says what doesn't fit.

A question that was asked already keeps its words here. A new wording would be a new question to the owner.

## Titles, and what waits for what

| Task | Title | Waits for |
|---|---|---|
| 1a/2 | Try the hooks in the Claude app and in Codex, by hand | nothing |
| 1a/16 | Let real agents work from start to end, also with Nonlinear closed | nothing |
| 1b/7 | The Mac app: what is left to try by hand | nothing |
| 1b/9 | The list and the board, with your real issues | nothing |
| 1b/10 | The page of one issue, with everything on it | nothing |
| 1b/11 | New issue, search and the command menu | nothing |
| 1b/12 | Waiting on you, the inbox, flags, and notices on the Mac | nothing |
| 1b/13 | Teams, projects, the shared brain and My issues | nothing |
| 1b/14 | Look at the files of an issue, and add new ones | nothing |
| 1b/15 | History, undo and the trash in the window | nothing |
| 1b/16 | Crew, AI accounts and hooks in the window | nothing |
| 1b/17 | The first start, backups, looking inside one, and preferences | nothing |
| 1b/18 | Choose which GitHub repositories a team follows | nothing |
| 1b/18b | Usage and stats: what is left of each AI plan, and what was done | 1b/16 |
| 1b/19 | Prove that the window is safe enough for real work | 1b/7, 1b/9 to 18b, 13/1 |
| 1b/20 | First real use: close the first tables, and Nonlinear follows its own work | 1b/19 |
| 1c/1 | Try Linear's real interface with a key that can only read | nothing |
| 1c/3 | Keep in the practice copy what came from Linear, and from where | 1b/5 |
| 1c/4 | Turn what came from Linear into issues of ours | 1c/2, 1c/3 |
| 1c/5 | Give the practice copy a window and a place of its own | 1c/4, 1b/17 |
| 1c/6 | A report that compares Linear with the practice copy | 1c/2, 1c/4 |
| 1c/7 | The practice copy in the window, and the first real run | 1c/1, 1c/5, 1c/6, 1b/8 |
| 2/1 | | nothing |
| 2/2 | | nothing |
| 2/3 | Try on this Mac and a real iPhone what no page documents | 2/2 |
| 2/4 | Follow issues and projects, and see what happened while you were away | 1b/12 |
| 2/5 | | nothing |
| 2/6 | | 2/5 |
| 2/7 | Decide what the phone gets, and take in what it changes | 2/4, 2/5, 1b/5, 1b/12 |
| 2/8 | Pair a phone, cancel one, and exchange sealed messages with it | 2/5, 2/6, 2/7 |
| 2/9 | The phone's app works without internet | 1b/8, 2/1, 2/7, 2/8 |
| 2/10 | The phone's screens show your real board | 2/9 |
| 2/10b | | 13/1 |
| 2/10c | Lead the owner to a phone and to Cloudflare, step by step | |
| 2/10d | Lead the owner to an AI account and to GitHub, step by step | |
| 2/11 | Phones, following and "While you were away" on the Mac | 2/4, 2/8, 2/10b |
| 2/12 | Tell the phone when something needs you | 2/8 |
| 2/13 | Prove the phone with stand-ins, without the internet | 2/10, 2/11, 2/12 |
| 2/14 | Attack the way to the phone, and mend what is found | 2/13 |
| 2/15 | The owner's yes to the phone, and going live | 2/14 |
| 3/1 | Try how GitHub and git behave, and draw what is missing | nothing |
| 3/2 | | 3/1, 1b/18 |
| 3/3 | Ask GitHub how pull requests stand, within its limits | 3/2 |
| 3/4 | A merge finishes an issue only if its checks prove it | 3/2, 9h/4 |
| 3/5 | Start an issue, open its pull request and merge it, all with `non` | 3/2, 1a/15 |
| 3/6 | List the worktrees, and say which can go and why others stay | 3/2 |
| 3/7 | | 3/6 |
| 3/8 | | 3/3 |
| 3/9 | Show pull requests, worktrees and GitHub issues in the window | 3/3, 3/4, 3/5, 3/7, 3/8 |
| 3/10 | Pause a team, and lead the old command to the right board | 3/1 |
| 3/11 | | 3/10, 1c/7 |
| 3/12 | Prove that what is said about GitHub is true | 3/9, 3/10 |
| 3/13 | Move the first real team over from Linear | 3/11, 3/12 |
| 4/1 | Draw the views and the Appearance page: what is missing | nothing |
| 4/2 | Try what no page documents: tabs, the menu bar, fonts and big tables | 1b/7 |
| 4/3 | | 1b/20, 4/1 |
| 4/4 | Fields of your own on issues | 4/6 |
| 4/5 | Saved views, favorites and reactions, in the core and `non` | 4/4, 9h/5 |
| 4/6 | Keep looks and font files of your own | 4/3 |
| 4/8b | Wear your own colors, a font for each part, and an icon set | 4/6, 4/7b, 4/8a, 1b/17 |
| 4/8c | The Appearance page | 4/8b |
| 4/9 | | 4/1, 4/3, 4/4, 4/5 |
| 4/10 | See your issues as a table, and change them in it | 4/4, 1b/9 |
| 4/11 | See your issues in a calendar | 4/3, 1b/9 |
| 4/12 | See issues and projects on a timeline | 4/3, 1b/9 |
| 4/13 | See on a map what waits for what | 4/3, 1b/9 |
| 4/14 | Several tabs in one window | 4/1, 4/2 |
| 4/15 | | 4/14 |
| 4/16 | A small window for a new issue, from any app | 4/15 |
| 4/17 | Prove that own looks and the new views hold | 4/8c, 4/9 to 13, 4/16 |
| 5/1 | Try how a message reaches an agent that has finished | |
| 5/2 | Rooms where agents and you talk, with an issue's comments as its room | |
| 5/4 | Give an agent only those messages that are for it or new | |
| 5/5 | Turn a message into an issue, a fact or a decision | |
| 5/6 | Let the window and agents reach the rooms | |
| 5/7 | Let agents read and write in rooms with `non` | |
| 5/8 | An agent whose plan is used up rests and keeps its issues | |
| 5/11 | The rooms in the window | |
| 5/11b | Settle a thread in a room, and fold it away | |
| 5/13 | The crew page shows who rests, whose plan runs low, and pauses new work | |
| 5/14 | Read and write in rooms on the phone | |
| 5/15 | Wake an agent that has finished, when you ask for it | |
| 5/16 | Attack the rooms, prove them, and use them | 5/7 to 14 |
| 6/1 | Try what the orchestrator's program can do | |
| 6/2 | An orchestrator can put the issues of its project in order | |
| 6/3 | The orchestrator works with Nonlinear's own tools and nothing else | |
| 6/4 | The orchestrator offers a change, and you press the button | |
| 6/5 | The Plan page, where you talk with a project's orchestrator | |
| 6/7 | Prove the orchestrator's chat, and use it for the first time | 6/6 |
| 6/8 | Talk with a project's orchestrator from the phone | |
| 6/9 | | 6/7, 12/16, 3/2 to 5 |
| 6/10 | Keep a goal and the plan for it | |
| 6/11 | Nothing happens for a goal that your yes doesn't cover | |
| 6/12 | Show the whole plan of a goal, and take your yes in the app's own pane | |
| 6/13 | | 6/11, 12/12, 3/5 |
| 6/14 | Carry out an approved plan, step by step | |
| 6/15 | A goal rests at a limit, goes on later, and costs money only if you said so | |
| 6/16 | Notice an agent that hangs, and ask you after three tries | |
| 6/17 | Ask the orchestrator's model only where judgment is needed | |
| 6/18 | Somebody else checks each piece of a goal | |
| 6/22 | The Plan page shows how a goal goes, and why | |
| 6/23 | Attack goals, prove them, and ask the owner | 6/21, 6/22, 9h/22, 9h/23 |
| 6c/25 | Try how well a model can be picked for a question | |
| 6c/26 | Say which agent does which job, and which accounts may get work | |
| 6c/30 | Hand your instructions to every agent | |
| 6c/31 | Find out what may be read of the companies' own instructions | |
| 6c/32 | Read a company's own instructions for the installed version | |
| 6c/33 | Keep your changes to a company's instructions when a new version comes | |
| 6c/34 | Write instructions, and see what an agent really gets | |
| 6c/36 | Count how well each kind of work went, by who did it | |
| 6c/38 | Say yes once to "whoever suits", out of the accounts it names | |
| 6c/39 | Use every plan before a key that costs money | |
| 6c/40 | Agents hand questions on, and offer work with a button | |
| 6c/42 | Attack the picking, prove it, and ask the owner | 6c/41 |
| 6d/45 | Keep your rules, and let only you turn a protection off | |
| 6d/47 | Say a rule to an agent when it matters | |
| 6d/48 | Say which step of the work comes next | |
| 6d/50 | Run a command of your own as a step of the work | |
| 6d/54 | Set up ways of working and rules in the window | |
| 6d/54b | One box for every wish: "What should be different?" | |
| 6d/55 | Attack ways of working, prove them, and ask the owner | 6d/54b |
| 7/1 | A person reads what the trial for pages left open | nothing |
| 7/2 | | nothing |
| 7/4 | Keep every word when you and an agent write in the same page | 7/3, 1b/20 |
| 7/5 | A tree of pages, with somebody who looks after each | 7/4 |
| 7/6 | | 7/5 |
| 7/7 | The editor for pages | 7/1, 7/2, 1b/20 |
| 7/8 | | 7/4, 7/7 |
| 7/9 | "Docs" in the window: the tree, a page, and its versions | 7/5, 7/7 |
| 7/10 | | 7/5 |
| 7/11 | Write the text of an issue with the editor for pages | 7/7 |
| 7/12 | | 7/9, 7/11 |
| 7/13 | Attack pages, and prove that nothing written is lost | 7/6, 7/8, 7/9, 7/10, 7/12 |
| 7/14 | Write into your own folders only with a way back | 11/3, 11/9 |
| 7/15 | | 7/14 |
| 7/16 | | 7/2, 7/15 |
| 7/17 | | 7/16 |
| 7/18 | | 7/17 |
| 7/19 | | 3/5, 3/6, 11/9 |
| 7/20 | | 7/19 |
| 7/21 | | 7/8, 2/15 |
| 7/22 | | 7/9, 8/3, 11/3 |
| 7/23 | Attack folders and repository files, and prove them | 7/18, 7/20 |
| 8/1 | Draw the rest of the canvas, and try what nobody documents | nothing |
| 8/2 | Keep canvases, what is on them, and each change | 8/1, 1b/5, 1b/6, 1b/20 |
| 8/3 | Put screens and notes on a canvas | 8/2 |
| 8/4 | | 8/3 |
| 8/5 | Let the window and agents reach a canvas | 8/2 |
| 8/6 | | 8/5 |
| 8/7 | Draw on a canvas in the window | 8/5 |
| 8/8 | Working screens on a canvas, which you can try | 8/3, 8/7 |
| 8/9 | Mark a spot on the canvas, and write a note there | 8/3, 8/7 |
| 8/10 | | 8/8, 8/9 |
| 8/11 | Prove that the canvas loses nothing | 8/4, 8/6, 8/10 |
| 8/12 | | 8/11, 5/2 to 6 |
| 8/13 | | 8/12, 6/7 |
| 9a/1 | Draw the rest of planning: the small and the dark pages | nothing |
| 9a/2 | Estimates on a scale, and projects that hold their work back | |
| 9a/4 | Rules of your own that act when an issue comes in | |
| 9a/5 | What agents find waits in Triage for your yes | |
| 9a/7 | Triage, templates and rules in the window | |
| 9a/8 | Milestones, and projects that wait for each other | |
| 9a/11 | A project's page shows its steps, its course and its updates | |
| 9a/14 | Recurring issues and votes in the window | |
| 9a/15 | Cycles: what the team works on in these weeks | |
| 9a/16 | Initiatives: several projects with one aim | |
| 9a/17 | Cycles and the roadmap in the window, and a file for your calendar | |
| 9a/18 | Bring milestones, cycles, updates and templates over from Linear | |
| 9a/19 | Prove planning | 9a/7, 9a/11, 9a/14, 9a/17, 9a/18 |
| 9a/20 | Take turns in Triage, and initiatives that a team owns | 9a/19, 9f/13 |
| 9b/1 | Draw automation and reports, and try what no page documents | nothing |
| 9b/2 | Automations that begin with an event or at a time, tried on the past first | |
| 9b/6 | Make, try and switch automations in the window | |
| 9b/7 | Say when something urgent waits too long | |
| 9b/8 | Show in the window how long something may wait | |
| 9b/9 | Count everything about the work in one place | |
| 9b/10 | Charts about the work, with the issues behind each number | |
| 9b/11 | Dashboards: several charts on one page | |
| 9b/14 | Hours and reports in the window | |
| 9b/16 | Draft the "What is new" of a release from finished work | |
| 9b/18 | A hill chart: what is still being worked out, and what is only left to do | |
| 9b/19 | | 9b/6, 6/23, 12/16 |
| 9b/20 | Prove automation and reports | 9b/6, 9b/8, 9b/11, 9b/14, 9b/17, 9b/18 |
| 9b/21 | Targets, releases and dashboards for more than one person | 9b/20, 9f/13 |
| 9c/1 | Draw code review, and try what a reviewing agent can do | nothing |
| 9c/2 | | 9c/1, 11/4 |
| 9c/3 | | 9c/2, 8/3, 11/3 |
| 9c/4 | | 9c/3 |
| 9c/5 | | 9c/3, 12/9 |
| 9c/6 | | 9c/3, 11/6 |
| 9c/6b | See findings beside the code, and a queue sorted by risk | 9c/6, 11/20 |
| 9c/7 | | 9c/1, 3/12 |
| 9c/7b | | 9c/7, 11/20 |
| 9c/8 | Reviews that begin by themselves, where you want them | 9c/4, 9c/5 |
| 9c/9 | Attack code review, and try it on twenty real pull requests | 9c/4, 9c/6b, 9c/7b, 9c/8 |
| 9c/10 | | 9c/9, 2/15 |
| 9c/11 | Reviews for teams: who is asked, labels, and approving | 9c/10, 9f/13 |
| 9d/1 | Draw requests, and try how mail, pictures and forms come in | nothing |
| 9d/2 | | 9d/1, 1b/20 |
| 9d/3 | | 9d/1, 4/16 |
| 9d/4 | | 9d/2 |
| 9d/5 | | 9d/2 |
| 9d/6 | | 9d/2, 9a/3, 3/8 |
| 9d/7 | See requests, who asked, and what became of them | 9d/4, 9d/6 |
| 9d/8 | A public page about a project, with words written for the public | 9d/2 |
| 9d/8b | | 9d/8 |
| 9d/9 | | 9d/7 |
| 9d/10 | Use requests for two weeks, attack them, and count what came in | 9d/3, 9d/5, 9d/8b, 9d/9 |
| 9d/11 | | 9d/10, 2/15 |
| 9d/12 | Try what the letterbox needs from Cloudflare | 9d/11 |
| 9d/13 | | 9d/12 |
| 9d/14 | | 9d/13 |
| 9d/15 | What visitors see: a form, a private answer and the public plan | 9d/14 |
| 9d/15b | Open and close the letterbox in the window | 9d/15 |
| 9d/16 | Share one document with somebody outside | |
| 9d/17 | Attack the letterbox, ask the owner, and open it | 9d/15b, 9d/16 |
| 9d/19 | Send photos and files from the phone | |
| 9d/20 | Votes, guests, and requests from Slack: what one person doesn't need | 9d/17, 9f/13 |
| 9e/1 | Draw the connections, and try what they stand on | nothing |
| 9e/2 | Each program and agent reads only what it may see | 9e/1, 1b/20 |
| 9e/3 | | 9e/2 |
| 9e/4 | | 9e/3 |
| 9e/5 | | 9e/3 |
| 9e/6 | The page "Connections" | 9e/3 |
| 9e/8 | The page for webhooks | 9e/7 |
| 9e/9 | | 9e/1, 1c/4 |
| 9e/10 | | 9e/1, 1b/20 |
| 9e/10b | Look through a text for secrets before it leaves this Mac | 1b/20 |
| 9e/11 | | 9e/1, 4/16 |
| 9e/12 | | 9e/4 |
| 9e/13 | Bring in work from Jira, Asana and Shortcut | 9e/9 |
| 9e/15 | Connect named services such as Slack, one by one | 9e/6, 9e/8 |
| 9e/15b | A door from the internet for chosen programs, if you want one | 9e/4, 2/15 |
| 9e/16 | Attack the connections, and prove them | 9e/5, 9e/8, 9e/10c, 9e/11, 9e/12, 9e/13, 9e/15 |
| 9f/1 | | nothing |
| 9f/2 | A list of every way in, and a history that nobody can change unseen | 9f/1, 9e/2, 9e/3 |
| 9f/3 | | 9f/1, 9e/3 |
| 9f/4 | | 9f/2 |
| 9f/5 | | 9f/4, 2/15 |
| 9f/6 | People, roles, and what each may do | 9f/5 |
| 9f/6b | | 9f/6, runs/1b |
| 9f/7 | | 9f/13 |
| 9f/7b | | 9f/6b |
| 9f/7c | | 9f/7b, 9e/10b |
| 9f/7d | | 9f/7b |
| 9f/7e | | 9f/7b, 5/2 to 7 |
| 9f/7g | | 9f/7d, 9f/7e |
| 9f/7h | | 9f/7d, 9f/7e |
| 9f/7i | | 9f/7h |
| 9f/7j | Send each person only that part of a profile that is for them | 9f/7i |
| 9f/8 | An inbox, drafts and favorites for each person | 9f/13 |
| 9f/9 | | 9f/7b |
| 9f/10 | A person works on somebody else's board in the browser | 9f/7, 9f/8 |
| 9f/10b | | 9f/7b |
| 9f/10c | "Shared with me" in the window | 9f/10b |
| 9f/10d | News about what others share, and asking for more | 9f/10c, 1b/12 |
| 9f/10e | | 9f/10d |
| 9f/10f | | 9f/10d, 9f/13 |
| 9f/11 | The pages for people and their teams | 9f/7, 9f/8 |
| 9f/11b | The window "Share…" | 9f/7c |
| 9f/11c | The pages for people whom you share with, and their rooms | 9f/7d, 9f/7e |
| 9f/11d | Profiles in the window, for people and for agents | 9f/7j |
| 9f/11e | | 9f/11d |
| 9f/11f | | 9f/11 |
| 9f/11g | Lead people through inviting, joining and leaving, step by step | |
| 9f/12 | Attack sharing, and prove it | 9f/7f, 9f/7g, 9f/10e, 9f/11c, 9f/11e, 9f/11g |
| 9f/13 | The owner's yes to sharing, and the first weeks with somebody else | 9f/12 |
| 9f/13c | | 9f/13, 12/9 |
| 9f/13d | | 9f/13, runs/21 |
| 9f/13e | A budget on your key for somebody else | 9f/13c, keys/6 |
| 9f/13f | | 9f/13c, tools/9 |
| 9f/13b | | 9f/13, 10/13 |
| 9f/14 | | 9f/11, 9f/13 |
| 9f/15 | | 9f/14 |
| 9f/16 | Accounts that a company's system makes and ends, only if a group needs it | 9f/15 |
| 9f/17 | Attack the company sign-in, and ask the owner | 9f/15 |
| 9g/1 | Try how several can write in one page at the same moment | 7/8 |
| 9g/2 | | 9g/1, runs/1b |
| 9g/3 | | 9g/2, 7/3, 7/4, 7/7, 7/8, 8/8 |
| 9g/4 | | 9g/2, 8/11 |
| 9g/5 | | 9g/3, 9g/4 |
| 9g/6 | Attack working at the same time, prove it, and ask the owner | 9g/5 |
| 9h/1 | | nothing |
| 9h/5 | Views with "and" and "or", two groupings and parts in their place | |
| 9h/8 | Say how long an issue has been in its status | |
| 9h/12 | Remind me of an issue, without hiding it | |
| 9h/13 | Follow a saved view, and hear what comes into it | |
| 9h/14 | Copy how your window looks as one line, and paste it | |
| 9h/15 | Emoji of your own | |
| 9h/16 | A room for an initiative, and announcements | |
| 9h/17 | Sum up a talk in a room, with a source for each line | |
| 9h/19 | Open an issue in a tool of your own | |
| 9h/20 | Write the next message while the model still answers | |
| 9h/21 | Chats with agents on the phone | |
| 9h/22 | Give a project's tests the keys and services that they need | |
| 9h/24 | An agent tries the running app and proves a change with pictures | |
| 9h/28 | For each kind of suggestion: show it, do it or hide it | |
| 9h/33 | Say in your own words what a list should show | |
| 9h/35 | Bring in pages from Notion, Confluence and Google Docs | |
| 9h/37 | AI apps come in by a company's sign-in | |
| 9h/38 | Prove that nothing of Linear is missing | 9h/2 to 37 |
| 10/1 | Try what a computer in the cloud lets an agent do | 2/15, 3/12 |
| 10/2 | | 10/1 |
| 10/3 | Tickets that let an agent in the cloud in, for one team and for a time | 10/2, 9e/2 |
| 10/4 | | 10/2 |
| 10/5 | `non` works from a computer in the cloud | 10/2 |
| 10/6 | | 10/2 |
| 10/7 | The Mac takes calls from agents in the cloud | 10/3, 10/4 |
| 10/8 | | 10/3, 10/5 |
| 10/9 | The page for cloud agents | 10/7 |
| 10/10 | | 10/6, 10/7 |
| 10/11 | Prove cloud agents with stand-ins, without the internet | 10/8, 10/9, 10/10 |
| 10/12 | Attack the way in from the cloud, and mend what is found | 10/11 |
| 10/13 | The owner's yes to cloud agents, and going live | 10/12 |
| 11/1 | Draw the rest of the workbench, and try its editor and terminal | nothing |
| 11/2 | Write down who could attack the workbench | nothing |
| 11/3 | Notes on lines of code, and files that no agent may touch | 11/1, 11/2, 3/12, 1b/20 |
| 11/4 | Show what changes in a worktree while it happens | 11/3 |
| 11/5 | Agents read notes on lines and answer them | 11/3 |
| 11/6 | The Code screen: an issue's files and changes, live | 11/4, 11/5 |
| 11/7 | Prove that the owner can follow agents at work | 11/6 |
| 11/8 | Changes in the code on the phone | 11/7, 2/15 |
| 11/9 | | 11/2, 11/3 |
| 11/10 | Edit code in the window beside an agent | 11/9 |
| 11/11 | A pane for commands, with a terminal | 11/2 |
| 11/12 | | 11/11 |
| 11/13 | | 11/4 |
| 11/14 | Attack the editor and the terminal, prove them, and ask the owner | 11/10, 11/12 |
| 11/15 | | 11/4, 12/16 |
| 11/19 | The project's own language server helps in the editor | 11/9, 11/11 |
| 11/20 | | 11/6, 11/9 |
| 12/1 | Try with real accounts whether each program can just talk | nothing |
| 12/3b | | 12/1, 12/3 |
| 12/4 | Talk with Codex | 12/1, 12/3 |
| 12/5 | | 12/3 |
| 12/5a | Try the real Keychain once | nothing |
| 12/5b | Talk with a model that llama.cpp runs | |
| 12/5c | Talk with models in Ollama and LM Studio | |
| 12/5d | Talk with a model on another computer of yours | |
| 12/5e | Lead the owner to models of their own, step by step | 12/5d, 12/9b, 2/10b |
| 12/6 | The page of a chat, and the list of all models | 12/3, 1b/20 |
| 12/7 | Put many chats beside each other, and bring them up by tabs | 12/6 |
| 12/8 | The page where you set how a model thinks and answers | 12/5, 12/6 |
| 12/9 | Prove that chats lose nothing, and use them for the first time | 12/3b, 12/5, 12/7, 12/8 |
| 12/9c | Keep conversations for as long as you want | 12/2, 12/6, 12/9, 12/9b, programs/2 |
| 12/9d | Chat on a ChatGPT plan without Codex | 12/6, programs/8b |
| 12/10 | | 12/9 |
| 12/11 | A pane that the app draws itself, where agents are started | 12/10 |
| 12/12 | | 12/11 |
| 12/13 | Let Codex, Antigravity and other programs work in a project | 12/12 |
| 12/13b | Let an agent program work that Nonlinear doesn't know | 12/13, openrouter/6 |
| 12/14 | A chat shows its issues and pull requests beside it | 12/13 |
| 12/15 | "May I?": answer in the pane what an agent asks for | 12/14 |
| 12/15b | An agent hands a small task to a model of your own | |
| 12/16 | Let one of your own models work, then attack chats that work | 12/15 |
| 13/1 | Easy settings first, the rest folded, and words explained by a little "i" | |
| 13/2 | Get the certificate, and try the signed app | 1b/20 |
| 13/3 | Open the app on a Mac that has nothing else on it | 1b/20 |
| 13/4 | One file to download, signed on your Mac | |
| 13/5 | | 13/4 |
| 13/6 | Say what leaves this Mac, and take Nonlinear off a Mac again | 1b/20 |
| 13/7 | Report trouble without giving anything private away | 13/6 |
| 13/8 | Try the download on a Mac that has never seen Nonlinear | 13/3, 13/5, 13/7 |
| 13/8b | | 13/8 |
| 13/9 | One press sets up everything, and the setup goes on where it stopped | 13/8 |
| 13/10 | | 13/9 |
| 13/11 | | 13/9 |
| 13/12 | The pages of the setup | 13/8b, 13/9, 2/10b |
| 13/12b | "How am I set up?": what is connected and what isn't | 13/12 |
| 13/13 | "Set it up for me": a setup from your own words | 13/12 |
| 13/14 | The setup works for everybody: by keyboard, by voice, in large letters | 13/10, 13/11, 13/12b, 13/12c, 13/13 |
| 13/15 | Watch people who have never seen it, and mend where they stop | 13/14 |
| 13/16 | Attack the setup, and ask the owner | 13/15 |
| 14/1 | Draw add-ons, and write down who could misuse them | 14/3 |
| 14/2 | Named places in the window where an add-on can stand | |
| 14/3 | Add-ons without code: put in, switch off, take out | |
| 14/5 | Add-ons with a page of their own, behind glass | 14/2, 14/4 |
| 14/6 | Add-ons that run in a program of their own | 14/1, 14/4, 9e/7, 11/11, tools/13, openrouter/6 |
| 14/9 | The public list of add-ons, with an automatic check | |
| 14/11 | Attack add-ons, and ask the owner | 14/10 |
| 15/1 | Try what Windows does in another way | 1b/20 |
| 15/2 | One place for folders, files and who may read them | 15/1 |
| 15/3 | Move and swap files safely on Windows | 15/2 |
| 15/4 | | 15/3 |
| 15/5 | | 15/4 |
| 15/6 | The command, the hooks and the long proofs on Windows | 15/5 |
| 15/7 | | 15/1 |
| 15/8 | | 15/6 |
| 15/9 | The window as an app on Windows | 15/6, 15/7 |
| 15/10 | Attack the Windows version, prove it, and use it on a real PC | 15/8, 15/9 |
| tools/1 | Look at which tools the owner's accounts have already | 1b/16 |
| tools/2 | | tools/1 |
| tools/3 | | tools/2 |
| tools/4 | The page "Tools and skills" | tools/3 |
| tools/5 | Write down how an outside tool could be misused | tools/1 |
| tools/6 | Decide for each call which agent may use an outside tool | tools/5 |
| tools/7 | | tools/6 |
| tools/8 | | tools/7 |
| tools/9 | Agents use outside tools through `non mcp` | tools/6 |
| tools/10 | Add a tool in the app's own pane, and answer its questions there | tools/6, 12/11 |
| tools/11 | Agents that Nonlinear starts have all that their account has | tools/6, 12/12 |
| tools/12 | | tools/8, tools/9, tools/10, tools/11 |
| tools/13 | Attack outside tools, prove them, and ask the owner | tools/12 |
| tools/13b | | tools/6, tools/7, tools/9, tools/10, programs/3b |
| tools/14 | | 6c/26, 6c/29 |
| tools/15 | | tools/14 |
| tools/16 | | tools/15 |
| tools/17 | The library of skills in the window | tools/16 |
| tools/18 | | tools/4, tools/13, tools/17 |
| tools/19 | Attack skills and suggestions, and prove them | tools/18 |
| keys/1 | | nothing |
| keys/2 | Try whether the AI programs work with a meter in between | nothing |
| keys/3 | | keys/2 |
| keys/4 | Hold dollars before they are spent, so that a limit holds | keys/3, programs/2, programs/3, 1b/18b |
| keys/5 | | keys/4 |
| keys/6 | A meter between an agent and its key counts every dollar | keys/4, 12/16 |
| keys/6b | | keys/6 |
| keys/7 | | keys/6 |
| keys/8 | Work that runs only on a key, or on a key once the plan is used up | keys/4 |
| keys/9 | The page for keys, their limits and what they cost | keys/1, keys/5, keys/7, keys/8 |
| keys/10 | Attack the keys, prove them, and spend the first dollar | keys/6b, keys/9 |
| keys/11 | Try one session in a company's cloud | keys/10, 3/12 |
| keys/12 | Keep track of agents that run in a company's cloud | keys/11 |
| keys/13 | | keys/12 |
| keys/14 | | keys/12 |
| keys/15 | | keys/13, keys/14 |
| keys/16 | | keys/15 |
| keys/17 | Attack runs in a company's cloud, and ask the owner | keys/16 |
| openrouter/1 | Draw the last page for OpenRouter: more hosts | nothing |
| openrouter/3 | | openrouter/2 |
| openrouter/4 | Talk with any model of OpenRouter, and make an agent of it | openrouter/3, 12/3, 12/6 |
| openrouter/5 | Agents on OpenRouter's models work in a project | openrouter/4, keys/4, keys/6, keys/7, 12/16 |
| openrouter/6 | | openrouter/3, 12/5d, 12/13 |
| openrouter/7 | Attack OpenRouter, and use it with a free model | openrouter/5 |
| programs/2 | One table with all that is known of each AI program | 1b/16 |
| programs/3 | | programs/2 |
| programs/4 | | programs/3 |
| programs/5 | | programs/3 |
| programs/6 | | programs/3 |
| programs/7 | GLM: work in Codex too, and tell its two kinds of key apart | programs/3 |
| programs/8 | DeepSeek: work on a key, in one of three programs | programs/3, keys/10 |
| programs/9 | Attack the new AI programs, and try each with a real account | programs/4 to 8 |
| runs/1b | Open lines and rooms for phones and people, also at Cloudflare | runs/1 |
| runs/2 | A page that says what hangs on the makers of Nonlinear | nothing |
| runs/3 | Try how the ways to the phone behave: Supabase, Tailscale and a second place | runs/1 |
| runs/4 | Set up Cloudflare without Terminal, with a key that is used once | 2/6, runs/3 |
| runs/4b | Supabase as a way to the phone: messages | runs/1, runs/3 |
| runs/4c | Supabase as a way to the phone: open lines | |
| runs/4d | Put the phone's app at a second place | |
| runs/5 | A server of your own as a way to the phone | runs/1b |
| runs/6 | Straight to this Mac, with nobody in between | runs/5 |
| runs/7 | Move from one way to another without losing a phone | runs/4d, runs/6 |
| runs/8 | The page "How it gets to your phone and to other people" | runs/7 |
| runs/9 | Attack each way to the phone, prove it, and ask the owner | runs/8 |
| runs/13 | Nonlinear's core, server and command work on Linux | nothing |
| runs/14 | Design a home on a server, with the attacks first | runs/13, 9f/13, 10/13 |
| runs/15 | Who the owner is where there is no window | runs/14 |
| runs/16 | The Mac's app as the window of a home on a server | runs/15 |
| runs/17 | Agents work for a home on a server from their own computers | runs/16 |
| runs/18 | Tell people who can read a board that lives on a server | runs/17 |
| runs/19 | Hand a home over to another computer, so that there are never two | runs/18 |
| runs/20 | Attack the home on a server, and ask the owner | runs/19 |
| runs/21 | | 9f/10e |
| runs/22 | Lend a model of yours to somebody else | 12/16, runs/1b, 9f/13 |
| saved/10a | Try how other disks, clouds and storages take our files | 1b/20 |
| saved/10 | | saved/10a |
| saved/11 | | 1b/17, 2/5, saved/10a |
| saved/11b | Choose a place for work: for everything, a project or one issue | saved/11 |
| saved/11c | Save here first, then in the other place, then compare | saved/11b |
| saved/11d | Save work to iCloud, Google Drive and others, one by one | saved/11c |
| saved/11e | The pages where one chooses where work is saved | saved/11d |
| saved/12b | | saved/12 |
| saved/12c | Attack the places where work is saved, and ask the owner | saved/11e |
| finding/3 | | nothing |
| finding/4 | The program that finds by meaning, and when it works | finding/3, 12/2, 12/5, 12/5b, 12/5c |
| finding/5 | One search by words and by meaning | finding/4, 1b/20, 9e/2 |
| finding/6 | Agents find pages by meaning, and get those that fit with their work | finding/5 |
| finding/7 | The search page says why something was found, and a map of the pages | finding/5 |
| finding/8 | Attack finding by meaning, and prove what it brings | finding/6, finding/7 |
| finding/9 | A map of the code: what each file makes and uses | finding/4, 11/7 |
| finding/10 | Agents and you find a way through the code with that map | finding/9 |
| finding/11 | | finding/10 |
| finding/12 | Prove what the map of the code brings | finding/11 |


## What "done" means, and questions

Each task has a heading of its own. The first answer is the pick.

### 1a/2

- Done: A session in the Claude desktop app is seen or not seen by its hooks, and the note says which.
- Done: It is written down whether a session in Codex keeps its number after it was shortened or cleared.
- Done: It is written down whether approved hooks run in `codex exec`.

### 1a/16

- Done: A real Claude session took the next issue, commented on it and finished it, and the history shows each step.
- Done: The same was done by a real Codex.
- Done: Nonlinear was closed while an agent worked, and the agent carried on.
- Done: What happened is in `docs/notes/stage-1a-results.md`.

### 1b/7

- Done: Opened, closed and opened again from the Dock, the menu bar and Spotlight, it comes up each time.
- Done: ⌘Q, signing out and in, and ten minutes of sleep lose nothing.
- Done: A disk with the data folder is pulled out, and the window says so and goes on after "Try again".
- Done: Two starts at once give one app.
- Done: An agent signs on from a folder in Documents, on the Desktop and in iCloud Drive.
- Done: What happened at each try is written down.

### 1b/20

- Done: Cut off at any moment, an upgrade leaves the old version or the new one, and one copy from before it.
- Done: The first file of the tables never changes again, and a test holds its checksum.
- Done: An older app refuses a newer database in plain words.
- Done: The release app is open on the owner's Mac, with a second backup folder off the Mac.
- Done: Every open task of the plans is an issue in it, brought by `scripts/bring-plans.py`. It ran in a test copy first, and the owner has seen the board there.
- Done: A backup from the same day was put back into another folder, and is the same.
- Done: `AGENTS.md` says how an agent finds its work with `non`.

### 2/1

- Done: The plan is read against the code of the finished window, and corrected.
- Done: What the threat model asks for is drawn: canceling a phone, mail that waits, and pairing again.
- Done: The owner has said yes to each group of drawings.

### 2/3

- Question: May an empty test page go on the internet in the first week of the phone? It has no data and no way in.
- Pick: Yes, put it up
- Choice: No, find out on the day it goes live
- Because: An iPhone allows the camera, notices and keeping a key only on a secure address, and whether it keeps the key for weeks can only be seen after weeks.
- Question: Which Cloudflare account does the phone use?
- Pick: One on the free plan, with nothing else in it and no card
- Choice: An account that I have already
- Because: Everything in one account shares the same limits, and without a card nothing can be billed by mistake. Only you can make it.

### 2/7

- Question: How much text goes along to the phone at first? You can change it any day.
- Pick: All open work
- Choice: Questions and titles only
- Because: Without the text you can't judge a question on the phone. Titles alone leave less on a lost phone.

### 2/9

- Question: You answer on the phone and leave the app within the five seconds in which it can be taken back. What happens to the answer?
- Pick: It is sent then
- Choice: It waits until I open the app again
- Because: Else an agent may wait for hours.

### 2/14

- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: The packages are checked for known holes, and so is what is really in the built files.

### 3/3

- Question: Which repositories can be chosen for a team?
- Pick: All that I may open, also those of an organization
- Choice: Only my own
- Because: Nonlinear only sees what your own GitHub sign-in sees anyway.

### 3/6

- Question: What may vanish together with a finished worktree without asking you?
- Pick: Only what tools can make again
- Choice: Nothing, always ask
- Choice: I will name more folders
- Because: That is `node_modules`, `.DS_Store` and folders with the usual mark for throwaway files. Anything else keeps the worktree.

### 3/8

- Question: Which repositories keep their issues in step with GitHub at first?
- Pick: None. I turn it on where strangers report things
- Choice: All of them, from GitHub to here
- Because: It makes sense for a public project. Both ways needs a yes of its own for each repository.
- Question: GitHub has one name for you and all your agents. What stands at a comment there?
- Pick: "From your account"
- Choice: A line with the agent's name below each comment
- Because: The second way makes the names of your agents public.

### 3/13

- Done: The way in and back was rehearsed with the real choices, and each step was timed.
- Done: The team's other ways into Linear are closed.
- Done: The owner has said yes on that day, and the team has moved.
- Done: In the first hour each live claim was heard from, and one issue was claimed, finished and merged.
- Done: A week later the owner has said whether the team stays or goes back.
- Question: Which team moves over from Linear first, and when?
- Pick: The smallest, once Nonlinear has carried its own work for two weeks
- Choice: Another team, which I will name
- Choice: None for now
- Because: What goes wrong then goes wrong with little work, and there is a way back.

### 4/2

- Done: Each question of the plan's table has an answer that was seen, not read: shortcuts from any app, a small window over full screen, fonts, a big table, dragging, the map, the menu bar and tabs.
- Done: Where something doesn't work, the plan has the other way in its place.
- Done: The notes are in `docs/notes/stage-4-trial.md`.

### 4/3

- Question: Should an issue that you put away come back early when something happens on it?
- Pick: Yes, with a line in the inbox that says why
- Choice: No, only on its day
- Because: Else an answer could lie there until the day comes.

### 4/4

- Question: May agents fill in the fields that you made yourself?
- Pick: Yes, with a switch at each field, and never over a value of mine
- Choice: No
- Because: Agents often know the value. What you set stays.

### 4/8b

- Question: Is there one thing to save for how it looks, or two?
- Pick: Only looks: colors, fonts, icons and row height together
- Choice: Looks, and themes with only the colors
- Because: One thing to understand in place of two.

### 4/8c

- Question: You color one side, light or dark. Is the other side made by itself?
- Pick: Yes, in the same colors, and I can change it
- Choice: No, I color both
- Because: Else half of the day looks unfinished.
- Question: May a color stay hard to read if you want it so?
- Pick: Yes, with a warning that can always be read
- Choice: No
- Because: Nonlinear offers to mend it and never forbids it.

### 4/15

- Question: Do the titles of issues show in the list of the menu bar?
- Pick: Yes, with a switch to show only the number
- Choice: No, only how many
- Because: Somebody who looks over your shoulder can read them once the menu is open.

### 4/16

- Question: Which keys open the small window for a new issue from any app?
- Pick: Shift, Option, Command and N
- Choice: Others, which I will name
- Choice: None
- Because: It isn't on Apple's list of shortcuts. Without an answer it stays off.

### 5/8

- Question: A plan is nearly used up. Does Nonlinear only warn, or stop new work by itself?
- Pick: Only warn
- Choice: Stop new work by itself
- Because: A small job may still fit, and the pause is one press.
- Question: An agent rests for days because its week is used up, and it has an issue. Does it keep it?
- Pick: Yes, but from 6 hours on I am asked once, with "Give it to…"
- Choice: It lets go of it by itself
- Choice: It keeps it, and I am not asked
- Because: Nobody loses work, and nothing lies there unseen.

### 5/13

- Question: Claude Code's own sessions can send each other messages, which Nonlinear doesn't see. How is that at first?
- Pick: Off for sessions that Nonlinear starts, with a switch at each account
- Choice: On everywhere
- Because: They are on by themselves and start turns. None of your own settings are changed.

### 5/15

- Question: May a message of yours wake an agent that has finished?
- Pick: Yes, by a button "Wake it" beside the message
- Choice: Yes, by itself
- Choice: No
- Because: It costs a turn of your plan each time and needs one more hook in Claude's settings.

### 6/13

- Question: How free is an agent that works for a goal?
- Pick: In its own copy of the code it works without asking, and the internet is open only for addresses that I allowed
- Choice: Every command asks me
- Because: With the second one a goal needs you beside it the whole time.

### 6/14

- Question: May Nonlinear keep the Mac awake while a goal runs?
- Pick: Yes, only while it is plugged in
- Choice: Yes, also on battery
- Choice: No
- Because: The screen may still go dark. Closing the lid should still put it to sleep, which isn't tried.

### 6/18

- Done: Somebody who never worked on the piece checks it, from another family of models if the yes has one.
- Done: If only the same family is there, the check says so. If nobody is, the owner checks.
- Done: The orchestrator never checks, nor does whoever planned it, helped or gave the opinion.
- Done: The check happens before the merge, and a new commit makes it old.
- Done: When a check fails, another family is asked for an opinion.
- Done: All other tests that the plan names for this task pass, too.

### 6/19

- Question: May the orchestrator merge what is clean and proven by itself?
- Pick: Yes, but for the first three goals I press each merge
- Choice: Yes, from the start
- Choice: No, I always press
- Because: Three goals show whether "clean" holds.
- Question: To be clean, review comments need an answer, and it is written in your name. Which may the agents answer?
- Pick: Those by programs, marked "Written by an agent". Those by people wait for me
- Choice: All of them
- Choice: None
- Because: In a public repository everybody can read them.

### 6c/25

- Done: The plan is read against the code as it is by then.
- Done: It is known how long each program takes to answer with one word, warm and cold.
- Done: It is known how often the answer is a word from the list.
- Done: The owner has compared 20 real first messages with what was picked.
- Done: What the numbers change in the plan is corrected there.

### 6c/27

- Done: Each case in the plan's table gives the accounts that the table says, in that order.
- Done: An account without room is left out, and the reason names the limit that stopped it.
- Done: Paid use comes last, and only where the owner turned it on.
- Done: Who had a part in the work doesn't check it, unless the team takes anybody.
- Done: A choice of the owner's with several names keeps their order.

### 6d/46

- Done: Each sentence in the plan's table is heard in the way that the table says.
- Done: What can be made sure is made sure, and what can't is said at the moment that counts.
- Done: A rule for one project, one agent or one kind of work reaches nobody else.
- Done: Where a program can't be told in one way, it is told in the next.

### 7/1

- Done: A person has read the 40 joined pages and said where they read badly.
- Done: It is written down what VoiceOver says of a page with each kind of block.
- Done: Dictation, the Mac's spelling help and a Japanese keyboard were each tried in the editor.
- Done: What is wrong there gets the way out that the plan names.

### 7/2

- Done: The plan is read against the code, and its names are right.
- Done: Every page, folder and file view that the plan names is drawn, light and dark, large and small.
- Done: The owner has said yes or no to each group.

### 7/4

- Question: May agents change a page of yours at once, or does each change wait for your yes?
- Pick: At once, with "Take back" and a switch "Only I write here" at each page
- Choice: Each change waits for my yes
- Because: Waiting makes two steps of every change.

### 7/14

- Question: May agents see the folders that you add?
- Pick: No, until I turn it on for that folder, first to read and then to write
- Choice: Yes, from the start
- Because: Your notes can be private.
- Question: May Nonlinear write in a folder that you add?
- Pick: Yes, for my notes
- Choice: No, only look at it
- Because: It then keeps the files as they were, also in your backups. That is what makes the way back.

### 7/19

- Question: May there be a button that makes a pull request in your name from a changed file?
- Pick: Yes, and the Mac asks each time and names the repository and the file
- Choice: No, the button makes an issue and an agent does the rest
- Because: It is the shortest way from a wrong word to a mended one.

### 8/2

- Question: Agents change what you drew on a canvas. Does it show at once?
- Pick: At once, each with "Take back"
- Choice: It waits for my yes
- Because: Waiting makes two steps of every change.

### 8/6

- Done: The text of a canvas says what is on it in under 1,500 words, and what it left out.
- Done: Every text that somebody wrote is quoted.
- Done: A change that comes too late says what stands there now, and which number to use next.
- Done: Waiting ends by itself, after the time that the plan names.
- Done: A picture comes as an image in the answer.
- Done: Each command can answer as JSON.
- Done: All other tests that the plan names for this task pass, too.

### 8/7

- Question: Every page works with the keyboard and VoiceOver. May the drawing area be the one exception, with a list of all its things beside it?
- Pick: Yes
- Choice: No, then no drawing area
- Because: Excalidraw can't do it. Each new version of it is looked at again.
- Question: The drawing area needs two more licenses on the list of what may ship: CC0-1.0 and 0BSD. Both ask for less than MIT.
- Pick: Yes, add both
- Choice: No
- Because: Without them Excalidraw can't be used.

### 8/13

- Question: What does "talking" beside the canvas mean?
- Pick: I type, or speak with the Mac's own Dictation
- Choice: A voice of Nonlinear's own
- Because: Dictation works anywhere you can type, and costs nothing.

### 9a/2

- Question: Does a paused project stop its agents?
- Pick: No new work begins there, and who is at it finishes
- Choice: Everything stops at once
- Choice: Nothing changes for agents, as today
- Because: Half-done work is worse than work that is finished an hour later.

### 9a/5

- Question: Does what agents file on their own wait for your yes?
- Pick: Yes, in each team that has more than one agent
- Choice: No, as today
- Choice: Yes, in every team
- Because: Parts of an issue that an agent has don't wait.
- Question: May one agent sort Triage for you? It never decides on what it filed itself or on what came from outside.
- Pick: Yes, once I have looked at its suggestions for two weeks
- Choice: Yes, from the start
- Choice: No
- Because: You see each decision, and one press takes it back.

### 9a/10

- Question: May an agent publish the update of a project?
- Pick: Not at first. It drafts, and I press "Publish"
- Choice: Yes
- Because: You can give that right away later.

### 9a/15

- Question: In a cycle, does `non next` offer only what is in the cycle?
- Pick: No, that comes first and then the rest
- Choice: Yes, only that
- Because: Otherwise agents stand still on Thursday.

### 9a/20

- Done: It has a page of its own with files and tests before it is begun.
- Done: Several people sort Triage in turn, with days on which somebody is away.
- Done: A team can own an initiative, and a private one is named only to those who may see it.
- Done: An initiative can show under two others.

### 9b/2

- Question: Which of the ready automations are switched on at the start?
- Pick: "Tell me when a check was sent back twice" and "A fact to check again makes an issue"
- Choice: None
- Choice: All of them
- Because: These two only tell you something and change no work.

### 9b/7

- Question: How long may something wait before you hear of it?
- Pick: Urgent: taken within 1 hour and done within 24. High: done within a week. The rest: no target
- Choice: No targets
- Choice: Others, which I will name
- Because: It is a first guess, and you can change it any day.

### 9b/9

- Question: May the numbers about the work compare agents?
- Pick: Yes, without a ranking
- Choice: No
- Because: It shows which model is good at what.

### 9b/13

- Question: Which reports come by themselves, and when?
- Pick: One for everything, each Monday at 8:00
- Choice: None
- Choice: One each day
- Because: "While you were away" does it for a day.

### 9b/15

- Question: Does "Done" wait until something is out in a release?
- Pick: No. The card says "Not out yet" or "Out in 1.4"
- Choice: Yes
- Because: "Done" goes on meaning that somebody checked it.

### 9b/21

- Done: It has a page of its own with files and tests before it is begun.
- Done: Targets count working days, with each person's days off.
- Done: The stages of a release each have somebody who looks after them.
- Done: Dashboards of one's own stand beside shared ones.
- Done: It can be said who may make automations.

### 9c/3

- Question: A review says that something must be mended. Is the pull request still "Clean"?
- Pick: No, until it is mended or an agent without a part in it says why it isn't true
- Choice: Yes, it is only a hint
- Because: Agents merge what is clean. To accept a true finding is yours.

### 9c/5

- Question: Who writes the guide to a change, if two families of models have room?
- Pick: The family that didn't write the code
- Choice: The one with more room
- Because: Whoever wrote it often misses the same thing twice.
- Question: May code of a private repository go to a model for a quick read?
- Pick: Yes, only to accounts that already work on that repository
- Choice: No
- Because: Your agents send it there already, by the same accounts.

### 9c/8

- Question: May a review start by itself?
- Pick: Only where I switch it on, once for each pull request that is ready, at most 10 a day
- Choice: No, I press or an agent takes one
- Choice: Yes, everywhere
- Because: Each review uses some of a plan.

### 9c/9

- Done: A fresh agent has attacked it with pull requests that try to talk a reviewer into praise or hide a change.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: Twenty pull requests that were merged long ago are reviewed again, and it is written down what was found, missed and wrong.
- Done: The owner has read five guides without help and could say what will be different.

### 9c/10

- Question: May Nonlinear merge after your press?
- Pick: Yes, only when it is clean, and after the attack on this part
- Choice: No, the button asks the agent to merge
- Because: Linear has such a button too, also on the phone.

### 9c/11

- Done: Each row of the plan's table is a pull request of its own, with the test that it names.
- Done: A review can be asked of a person or a team, and counts in the badge only if that is switched on.
- Done: A pull request that belongs to no issue is offered and never linked by itself.
- Done: Another tool's mark can raise how risky a change looks, and never lower it.
- Done: Approving by itself is off as long as author and reviewer use the same account.

### 9d/1

- Done: The plan is read against the code and the plans that it touches.
- Done: Every page that the plan names is drawn, and the owner has said yes.
- Done: It is written down what the Mac allows for pictures and films of the screen.
- Done: It is known what is in a mail that is dragged in from Mail and from a browser.
- Done: It is known how the answers of a GitHub form stand in the issue.

### 9d/2

- Question: What do we keep about people who ask for something?
- Pick: Name and address only if they give them, and "Forget this person" really removes them
- Choice: Nothing about them, only the words
- Because: Before a form is open to everybody, somebody who knows the law where your visitors live should read its sentence.

### 9d/5

- Question: Do agents see who asked?
- Pick: Their words, yes. Names and addresses not at first
- Choice: Everything
- Choice: Nothing
- Because: An agent needs the wish and not the person.

### 9d/8

- Question: May the word on the page of a request change by itself, such as "Planned" or "Done"?
- Pick: Yes, those five words only
- Choice: No, each waits for my press
- Because: Every sentence stays yours.

### 9d/10

- Done: A fresh agent has attacked it with requests by mail, by GitHub and pasted, on a test copy only.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: The owner has used it for two weeks, and it is counted how many requests became work.
- Done: If fewer than five came in, it is said plainly that the letterbox isn't worth its door yet.

### 9d/11

- Question: Is there a letterbox on the internet at all?
- Pick: Not yet. Once people without a GitHub account use one of my projects
- Choice: Yes, now
- Choice: No, never
- Because: Requests by hand, by mail and by GitHub do most of it.

### 9d/12

- Question: In which account does the letterbox stand?
- Pick: A second one on Cloudflare's free plan, only for this
- Choice: The same as the phone
- Because: Then strangers can never stop your phone. Whether one person may have two free accounts is looked up first.

### 9d/17

- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: It was tried with a test copy and made-up letters first, then with people whom the owner knows.
- Done: Cloudflare's numbers are compared with ours.
- Done: The owner has read one page about it, and has said yes to that page.

### 9d/18

- Question: How does mail about a project come in by itself?
- Pick: By a rule in the Mac's Mail program
- Choice: By a domain that I have already
- Choice: Not at all, I drop it in
- Because: It costs nothing and needs no way in from the internet.

### 9d/20

- Done: Each row of the plan's table is a pull request of its own, with the test that it names.
- Done: A vote changes no order and is shown as "about".
- Done: A guest sees no customer and no count.
- Done: A file in a request is kept only after a tick.
- Done: Answers by mail stay off as long as there is no free way to send them, and the page says so.
- Question: Can visitors vote on the public page?
- Pick: No
- Choice: Yes
- Because: Votes say little with few visitors, and are easy to fake.

### 9e/5

- Question: May AI apps that run only on the web read your board?
- Pick: No, at first. It is a setting
- Choice: Yes
- Because: It needs a door from the internet, which gets an attack of its own.

### 9e/7

- Question: May services on the internet send something to Nonlinear?
- Pick: No, at first. Nonlinear asks them
- Choice: Yes
- Because: News comes some minutes later that way, and nobody gets a way in.
- Question: May a message to another service carry words?
- Pick: Numbers and kinds only. Words for each service by itself, after I have seen an example
- Choice: Yes, everything
- Choice: Never words
- Because: Titles can say things that shouldn't leave this Mac.

### 9e/10c

- Question: May the package `age` lock the copies that you send? What we have can't do it with words that one says on the phone.
- Pick: Yes, once it was tried against another program of the same format
- Choice: No, only open copies
- Because: Its makers call it a beta for testing as long as it is below 1.0, and as far as we found nobody from outside has examined it. The format itself has been in use for years.

### 9e/11

- Question: How do you get the browser button?
- Pick: A bookmark, and an extension that I load by hand
- Choice: From the Chrome Web Store
- Because: Both cost nothing. The store asks a fee once.

### 9e/12

- Done: The issue is found by the claim in this worktree, and else by the name of the branch.
- Done: A branch whose name looks like a command is only a name.
- Done: Without Nonlinear the editor says one quiet line and tries again after a minute.
- Done: One command copies `Fixes TST-12`.
- Done: The path of `non` can't come from the settings of a folder.
- Done: The panel shows title, state, "Done means", the last handoff and open questions, and marks text from outside.
- Done: All other tests that the plan names for this task pass, too.
- Question: Do the extensions go into a public store under the name Nonlinear?
- Pick: Not before somebody has checked the name
- Choice: Yes
- Because: Two companies already sell AI software under that name.

### 9e/15

- Question: Which services are connected by name, and which one first?
- Pick: Slack or Discord, if I use one of them
- Choice: None for now
- Choice: Others, which I will name
- Because: Only one with an account can be tried. GitHub is there already by then.

### 9e/16

- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: The seven points of "It works when" are shown, with numbers.
- Done: `docs/linear-parity.md` says for each row whether it was tried.

### 9f/1

- Done: The plan is read against the code, and its names are right.
- Done: "Who can get in" and the log are drawn, light and dark, with one of each kind of way in.
- Done: The owner has said yes to the drawings.

### 9f/5

- Done: Each attack has a line: what somebody wants, what stops them, what stays possible, and the test that shows it.
- Done: An agent of another model family has read it and named what is missing.
- Done: Each point that it named is answered in the file.
- Question: Is sharing with other people built now?
- Pick: First for people who each have a Nonlinear, once the phone, pages and chats are in use
- Choice: Also for people without one
- Choice: Not yet
- Because: Built without anybody who needs it, nobody would try it.

### 9f/6

- Question: Outside of rooms, do your agents do what other people ask?
- Pick: No, at first. For agents it is information
- Choice: Yes
- Because: You can switch it on for one person, one share or everywhere.

### 9f/7c

- Question: You read something once and shared it. Do later changes go out by themselves?
- Pick: Yes, if the look-through finds nothing. What it finds waits for me
- Choice: No, each waits for my yes
- Because: Else you would press for every word.

### 9f/9

- Question: An admin invites somebody. Does that need your yes, too?
- Pick: Yes
- Choice: No
- Because: Each person who gets in can read what you wrote.

### 9f/10b

- Question: May your agents read what others share with you?
- Pick: No, until I turn it on for one thing
- Choice: Yes
- Because: What they read goes to their company, as everything that they read.

### 9f/12

- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: Two real servers, with agents of both, shared one project through 200 changes and hard stops, and nothing was lost.

### 9f/13

- Done: One page says what changes when something is shared, what the attack found, and how to end it.
- Done: There is the same page for whoever is on the other side.
- Done: The owner has said yes to that page. Without it sharing stays switched off.
- Done: It was tried with a test copy and one real person first, then for a week with the real board.

### 9f/13b

- Question: May the agents of somebody else take issues of a project that you share?
- Pick: Later, if both of us want it
- Choice: Yes
- Choice: Never
- Because: It lets another person's programs take part in your work.

### 9f/16

- Done: The owner knows a group that can't do without it. Else this is closed.
- Done: Its first step is a design of its own, with the attacks first.
- Done: The owner has said yes to that design before any code.
- Question: Are accounts that a company's system makes by itself (SCIM) built?
- Pick: No, unless a group can't do without it
- Choice: Yes
- Because: It needs a way in with readable text.

### 9f/17

- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: One of the attacks comes from the company's own service, and one from an account that was taken over.
- Done: The owner has said yes to one page about it, and one real group has used it for a week.

### 9g/1

- Done: Every question of the plan's table has an answer that was seen.
- Done: It is known whether a page comes back byte for byte after several wrote in it.
- Done: It is known how long writing down and sealing take on the slowest Mac and an iPhone.
- Done: Where something doesn't work, the plan has the other way in its place.

### 9g/6

- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: Two real servers changed one page through hard stops, and every word is there once.
- Done: The owner has said yes, and has spent an hour with real people in one page and one canvas.

### 9h/1

- Done: Each task is read against the code and the newest plan of its stage right before it is built.
- Done: The pages of its seven groups are drawn, each when its first task is near.
- Done: The owner has said yes or no to each group.

### 10/1

- Question: Are agents in the cloud built at all?
- Pick: Only if one of my projects uses them
- Choice: Yes
- Choice: No
- Because: If all your agents run on the Mac, it gives you nothing but one more thing to look after.

### 10/2

- Done: Each attack has a line: what somebody wants, what stops them, what stays possible, and the test that shows it.
- Done: An agent of another model family has read it and named what is missing.
- Done: Each point that it named is answered in the file.
- Done: What is left over stands there in plain sentences for the owner.

### 10/3

- Question: May an agent in the cloud write facts into the shared brain, or check others' work?
- Pick: Facts wait for my yes, and it checks nothing at first
- Choice: Both
- Choice: Neither
- Because: Its text comes from a computer that isn't yours.

### 10/9

- Question: Which team may agents in the cloud see?
- Pick: A public project, which I will name
- Choice: Another team, which I will name
- Because: Choose one whose words wouldn't hurt if a stranger read them.

### 10/12

- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: Nothing was tried against Cloudflare, Anthropic or OpenAI, only against copies on this Mac.

### 11/1

- Done: The plan is read against the code and the plans that it touches.
- Done: Every question of the plan's table has an answer that was seen, or the other way is taken.
- Done: It is known whether the terminal can be kept apart from our own page and from the running app.
- Done: The owner has said yes to each drawing before it is built.
- Question: Codex can use one of your usage resets by a button in Nonlinear. May there be one?
- Pick: Yes, with a question each time
- Choice: No, only show how many there are
- Because: It saves the way to another app, and a reset is gone once it is used.

### 11/3

- Question: Drafts, notes on lines and versions of code that you saved go into the backups, also into the second folder. Is that fine?
- Pick: Yes
- Choice: No, keep code out of the backups
- Because: It is what makes "nothing lost" true.

### 11/8

- Question: May code go to the phone?
- Pick: Yes, sealed, only what I open there, and off for each repository until I turn it on
- Choice: No, only names of files and my notes
- Because: Nobody on the way can read it, but it is on the phone then.

### 11/20

- Question: May Nonlinear answer review comments on GitHub in your name?
- Pick: Yes, collected and after one question
- Choice: No, only show them with a link
- Because: Everybody can read them in a public repository.

### 12/1

- Done: The owner has run the trial with real accounts, and it is written down whether each program can be kept from using tools.
- Done: A model on this Mac was tried, first Splash and then llama.cpp, Ollama and LM Studio, each on a quiet Mac.
- Done: A model on another computer was tried, if there is one.
- Done: It is written down how tabs that can be dragged work in the Mac's own web view, also with VoiceOver.
- Done: The results are in `docs/notes/stage-12-trial.md`, and the plan is corrected.
- Question: May a model on this Mac be started for a few minutes to try it, when nothing else is running?
- Pick: Yes, I will say when
- Choice: No, build it with a stand-in
- Because: It takes much of the memory. Without it the page says "Not tried yet".

### 12/3b

- Question: Claude Code and Codex keep a copy of each chat of their own. What does Nonlinear say when you empty the trash?
- Pick: That they are there and where, so that I can remove them
- Choice: Nothing
- Because: Nonlinear removes only what it made itself.

### 12/5a

- Done: The owner has run the test `the_real_keychain` once.
- Done: It is written down whether the Mac asks again after the app was built anew.
- Done: What the Mac asked, and when, is written down.

### 12/5e

- Done: The ways to a model on this Mac, to another computer and to old conversations are walks, one thing on each page.
- Done: Each step is looked at by Nonlinear, not only ticked by hand.
- Done: Each likely failure was made to happen once, and the page says what to try first.
- Done: Taking one away says what stays on this Mac.
- Done: The tests that hold for every walk pass for these three.

### 12/9d

- Done: A chat can use a ChatGPT plan without the Codex program, and sends no tool along.
- Done: Each message sends the chat so far, and a long chat that is shortened says so.
- Done: The page says "Using ChatGPT plan", and never that OpenAI keeps nothing.
- Done: When the plan is used up, the chat keeps what was typed and offers a key or Codex. Neither happens by itself.
- Done: One real sign-in and one real answer were tried.

### 12/11

- Done: The app draws a pane that no page of ours can reach.
- Done: An agent is started only from there.
- Done: The tests of the workbench's pane pass here, but for those about a terminal.
- Done: It stays switched off until the attack on chats that work.

### 12/13b

- Done: It is the same work as in "OpenRouter and other services", Task 6, and closes with it.
- Done: The page on which a program is added is drawn, and the owner has said yes to it.
- Done: A program that nobody tried says so, and can be used.

### 13/2

- Done: A guide leads the owner through it, one small step after the other, with no name in it.
- Done: The owner has the certificate, and a copy of it in a safe place.
- Done: It is written down what the signed app may do: start other programs, show notices, use the Keychain.
- Done: It is known whether a second signed version keeps what the Mac allowed the first.
- Question: Whose name may stand in the signature of the app? Everybody who downloads it can read it.
- Pick: I will look up whether the membership is mine or an organization's
- Choice: My own name is fine
- Choice: An organization's
- Because: It has to be decided before the first download, because a later change makes Macs take it for another app.
- Question: When does the signature come?
- Pick: Soon after I begin to use Nonlinear, and before the phone
- Choice: With the first download
- Because: Your Mac ties what you allowed to the signature, and asks again when that changes.

### 13/3

- Done: Opened from the disk image, from Downloads or from a folder where nobody can write, the app says what is so there.
- Done: Without `git`, `gh` or an AI program it opens, and says what works without them.
- Done: The owner has made a second user on this Mac for the tries.

### 13/4

- Question: Does the name "Nonlinear" stay?
- Pick: Yes, while only people I know use it. Then somebody who knows the law looks
- Choice: Yes, for good
- Choice: No
- Because: Two companies already sell AI software under it, and it is close to "Linear".

### 13/5

- Question: Does Nonlinear look for new versions by itself at first?
- Pick: No, and the setup asks once
- Choice: Yes
- Because: GitHub then sees the internet address of your Mac, as with every page that you open there.

### 13/7

- Done: The details for a report have versions, numbers and kinds only, and nothing that a person or an agent wrote.
- Done: What more goes along is ticked by the owner, one by one.
- Done: The forms on GitHub say at the top that everybody can read them.
- Done: `SECURITY.md` says how to report a hole, and the private way is switched on.

### 13/8

- Done: It was installed in a second user account from the downloaded file.
- Done: A fresh agent has tried to get a changed app past the update, and to find the signer's name outside of the app.
- Done: The owner has said yes to one page about it. Without that there is no download.
- Done: Somebody else has installed it on their own Mac without help, and each stop is mended.

### 13/8b

- Done: The plan is read against what is built by then. What isn't built has no page.
- Done: Every page of the setup is drawn, light and dark, large and small.
- Done: The owner has said yes to them.

### 13/15

- Done: Three agents that had never seen it went through the setup with the page alone.
- Done: What stopped them is mended, and three new ones went through it.
- Done: The owner went through it alone, from the downloaded file on.
- Done: One real person who had never seen it did the same, and each stop is mended.

### 13/16

- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: The owner has read one page about it. Only their yes puts the setup in place of the first start.

### 14/3

- Question: Where does "Add-ons" stand in the settings?
- Pick: Under "This Mac", between "Finding" and "New versions"
- Choice: Somewhere else, which I will name
- Because: There are quiet links to it from the pages where one would look for them.

### 14/6

- Question: May the license "Apache-2.0 WITH LLVM-exception" go on the list of what may ship?
- Pick: Yes
- Choice: No
- Because: It asks for less than Apache-2.0, which is on the list. Without it add-ons run in the Mac's older fence.
- Question: An add-on that watches what agents do has 2 seconds to answer. Can that be changed?
- Pick: No
- Choice: Yes
- Because: An add-on that hangs would hold up every agent, also at night.

### 14/9

- Question: When does the public list of add-ons open to everybody?
- Pick: Not at first, only my own add-ons
- Choice: As soon as it is there
- Because: It stands in your name, and something bad has to come out of it quickly.

### 14/10

- Question: Do new versions of an add-on with full access go in by themselves?
- Pick: No, I look at each
- Choice: Yes
- Because: Such an add-on can do what you can do.

### 14/11

- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: The 11 attacks of the plan's table are tests, with add-ons made to do harm.
- Done: The five points of "It works when" are shown, with numbers.
- Done: The owner has said whether add-ons with code by others may be put in, and whether the list opens.

### 15/1

- Done: The questions that need no PC are tried on GitHub's Windows computers.
- Done: The rest is tried on the owner's PC, about two hours in all.
- Done: Each answer says whether it was seen, read or isn't known.
- Done: What failed is corrected in the task that stands on it.
- Question: Which Windows does it have to run on?
- Pick: Windows 11, and the last version of Windows 10, on an ordinary PC
- Choice: Windows 11 only
- Because: Microsoft keeps what our window needs up to date on both until at least October 2028.
- Question: "Smart App Control" on your PC may block every program without a signature. May it be off while you try?
- Pick: I will look first whether it is on, and turn it on again afterwards
- Choice: No, leave it on
- Because: While it is on, nothing can be tried on that PC. The virus scanner stays on.

### 15/8

- Done: Every Rust test runs on Windows with each pull request, or is named as one that can't.
- Done: A program with an address that isn't on the list fails the check there, too.
- Done: A pull request waits no longer than today for its last check.

### 15/9

- Question: May the first version for Windows be without a signature?
- Pick: Yes, for me and people who know the warning
- Choice: No, wait for a signature
- Because: Windows warns at the first start. SignPath Foundation signs open projects for nothing, which can come before strangers get it.
- Question: Do you try Nonlinear in the browser on Windows before the app is built?
- Pick: Yes, about an hour
- Choice: No
- Because: What goes wrong with disks, keys and AI programs shows there first.

### 15/10

- Done: The long proofs with hard stops pass on Windows, and once more on the PC with its virus scanner on.
- Done: A fresh agent has attacked it as a second person on the same PC.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: The owner has gone through the plan's list on the PC: first start, tray, keys, files, going back, AI programs, sleep, notices, shutdown.
- Done: Taking the app away leaves the owner's data where it was.

### tools/13

- Done: A fresh agent has attacked it as a tool, as a sign-in page and as an agent without the right.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: Of 1,000 calls with 50 hard stops, each that changes something was done once or says that it isn't known.
- Done: One real service that only reads was used on two accounts for a day.
- Done: The owner has read one page about it, and only their yes turns it on.

### keys/1

- Done: The pages for runs in the cloud are drawn: before the first one, while one runs, asleep, done, and what is left there.
- Done: A key at an address that nobody knows is drawn, too.
- Done: The owner has said yes to them.

### keys/10

- Done: A made-up month with six agents on three keys, 5,000 requests and 200 hard stops ends with the right number on every page.
- Done: A fresh agent has tried to read a key and to spend beyond a limit, on a made-up key.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: The owner has read one page about it, and then put in the first key.
- Done: The first real run used a free model, and the second had a limit of $2.

### keys/16

- Done: The clouds of OpenAI and Google were each tried once by the owner.
- Done: Each one that passed can be chosen, with a budget that holds.
- Done: One that didn't pass isn't offered, and the page says why.

### keys/17

- Done: A fresh agent has played the agent in the cloud and tried to change another repository, get at the key and make the Mac run something.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: The owner has read one page about it, and has said yes or no.

### openrouter/1

- Done: The page "More hosts" is drawn, or it is said which drawing stands for it.
- Done: Whatever changed in the plan since the drawings is drawn, too.
- Done: The owner has said yes to it.

### openrouter/2

- Done: The whole way works with a program that stands in for OpenRouter.
- Done: No answer, a late one, a wrong one and one from another page each end in a plain sentence.
- Done: "No" pressed at OpenRouter ends it without an account.
- Done: The code can be typed by hand, too.
- Done: The key is in no address, log, answer or error.
- Done: The way back into Nonlinear is open only while it waits.
- Done: A limit is kept as picked, also "No limit".

### openrouter/5

- Question: May agents pick up free models by themselves?
- Pick: Yes, for small chores and questions, and the issue says so
- Choice: For everything
- Choice: No
- Because: They cost nothing, and are weaker and slower.

### openrouter/7

- Done: A fresh agent has tried to get the key during the sign-in and to send a private project to a host against the choice.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: The owner has signed in once, talked with a free model, made an agent of it and let it do one small issue.
- Done: It is written down what it cost, which should be nothing.

### programs/4

- Question: Which AI program is tried first with a real account? Buy nothing for it.
- Pick: OpenRouter with a free model, then whichever I have already
- Choice: Kimi
- Choice: Grok
- Choice: Muse
- Because: It costs nothing and needs only a sign-in.

### programs/9

- Done: A fresh agent has tried to make a run on a plan use a key, and to get a sign-in or an address into a page or a log.
- Done: With three programs that hang, the page of the accounts still answers within 4 seconds.
- Done: The owner has read one page that says which programs were tried with a real account, and when.
- Done: What wasn't tried says "Not tried yet" and can be used.

### runs/2

- Done: Preferences has a page "What hangs on the makers", made from the same list as `docs/hosting.md`.
- Done: Each line says who asks, when, what goes along and how to change it.
- Done: A test fails if an address is on the page and not in the list, or the other way round.

### runs/3

- Done: Each question of the plan's table has an answer that was seen, for Supabase, Tailscale, an own server and a second place for the phone's app.
- Done: What needs an iPhone or an account was tried by the owner, with made-up words.
- Done: Where something doesn't work, the plan has the other way in its place.

### runs/9

- Done: Each way was attacked by a fresh agent and by one of another model family.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: The points of "It works when" are shown 20 times each, with 2, 5 and 25 people.
- Done: The owner has said yes to one page for each way. Until then that way says "Not yet".

### runs/13

- Done: The core, the server, `non` and the proofs are built on Linux, and their tests pass there.
- Done: A network drive is known as one on Linux, too.
- Done: 200 programs that want one issue at once get one claim there, too.
- Done: A download has its mark, or a sentence where Linux knows none.

### runs/14

- Done: The design says who could attack a home on a server, before it says how it works.
- Done: It settles who the owner is, how windows get in, where agents run and how a home is handed over.
- Done: The owner has said yes to it. Nothing is built before.

### runs/15

- Done: At the first start the server shows a picture, and whoever scans it and compares six digits is the owner.
- Done: A second device needs a yes from the first.
- Done: If all devices are lost, a command on the server itself makes a new owner.
- Done: A key is never in the database or a backup.
- Done: Two who scan at once don't both become the owner, and an old backup brings no owner back.

### runs/16

- Done: The Mac's app shows a home on a server, and says which home it shows.
- Done: Every call of the window gives the same there as here.
- Done: What only a Mac can do happens on the Mac of whoever pressed.
- Done: If the line breaks, nothing is lost.

### runs/17

- Done: An agent works for the home with a ticket, from the computer of whoever owns it.
- Done: Ten agents of three people on three computers work on one board.
- Done: 1,000 times one issue is wanted by several, and each time one has it.
- Done: A helper on the Mac starts programs and watches folders for the home, as a piece of its own.

### runs/18

- Done: Before somebody joins they read: "This board is on a server that somebody looks after. They can read all of it." The name stands in it.
- Done: Whoever joined before the board moved to a server reads it, too, before they go on.
- Done: Everything else is as with people on a board that lives on a Mac.

### runs/19

- Done: Two handings over that begin at the same moment end with one new home.
- Done: Cut off at any step, there is one home or none, and never two. If there is none, one press mends it.
- Done: An old backup that is started somewhere gets no message.
- Done: Agents, phones and people go on without pairing again, and a live claim stays live.
- Done: Keys travel only sealed from one home to the other.

### runs/20

- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: The owner has said yes, and has used it with a test copy for a week first.

### saved/10a

- Done: It is known what our database does on a network drive and on a disk that is pulled out.
- Done: It is known what the Mac asks when Nonlinear first writes to a cloud's folder.
- Done: It is known whether a cloud says that a file has gone up.
- Done: The owner has tried one cloud and an empty project at Supabase, with made-up words.
- Done: Where something doesn't work, the plan has the other way in its place.

### saved/12c

- Done: A fresh agent that built nothing here has attacked it on a test copy.
- Done: An agent of another model family has done the same, without the first one's findings.
- Done: Each finding has a test that failed first, its repair, and the same attack once more.
- Done: What isn't repaired is written down, with the reason.
- Done: The points of "It works when" are shown 20 times each.
- Done: The owner has said yes to one page: what leaves this Mac now, who can read it, and how to stop it.
